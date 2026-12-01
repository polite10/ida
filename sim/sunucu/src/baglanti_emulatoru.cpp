#include "baglanti_emulatoru.hpp"

#include "senaryo_plani.hpp"

#include <algorithm>
#include <cmath>
#include <limits>

namespace ida::sunucu {
namespace {

constexpr std::int64_t kSonsuz = std::numeric_limits<std::int64_t>::max();

std::int64_t doygun_topla(std::int64_t a, std::int64_t b)   // a, b >= 0
{
    return a > kSonsuz - b ? kSonsuz : a + b;
}

// Negatif olmayan binary64 ns değerini yukarı yuvarlar; i64'e sığmayan doyar.
std::int64_t ns_tavan(double d)
{
    const double c = std::ceil(d);
    return c >= 9.0e18 ? kSonsuz : static_cast<std::int64_t>(c);
}

std::string akis_adi(const std::string& profil, const char* yon, const char* dizi)
{
    return "baglanti/" + profil + "/" + yon + "/" + dizi;
}

using senaryo::Deger;

std::string_view dizgi(const Deger* d)
{
    return d != nullptr ? std::string_view(d->dizgi) : std::string_view{};
}

std::int64_t tam(const Deger& d, const char* ad)
{
    const Deger* v = d.bul(ad);
    if (v == nullptr) {
        return 0;
    }
    return v->tur == senaryo::Tur::tamsayi ? v->tam : static_cast<std::int64_t>(std::llround(v->sayi));
}

double sayi(const Deger& d, const char* ad)
{
    const Deger* v = d.bul(ad);
    return v != nullptr ? v->cift() : 0.0;
}

bool yon_oku(const Deger* d, const std::string& yer, YonAyari& y, std::string& hata)
{
    if (d == nullptr) {
        return true;   // A5-K99: boş yön ideal
    }
    y.gecikme_taban_ns = tam(*d, "gecikme_taban_ns");
    y.titresim_ns = tam(*d, "titresim_ns");
    y.bant_genisligi = sayi(*d, "bant_genisligi");
    y.kuyruk_siniri = static_cast<std::uint64_t>(tam(*d, "kuyruk_siniri"));
    y.hava_paketi = static_cast<std::uint32_t>(tam(*d, "hava_paketi"));
    y.bayt_bozma_orani = sayi(*d, "bayt_bozma_orani");
    const std::string_view model = dizgi(d->bul("kayip_modeli"));
    if (model == "bernoulli") {
        y.kayip = KayipModeli::bernoulli;
        y.kayip_p = sayi(*d, "kayip_p");
    } else if (model == "gilbert_elliott") {
        y.kayip = KayipModeli::gilbert_elliott;
        y.ge_lambda_gb = sayi(*d, "ge_lambda_gb");
        y.ge_lambda_bg = sayi(*d, "ge_lambda_bg");
        y.ge_k = sayi(*d, "ge_k");
        y.ge_h = sayi(*d, "ge_h");
        // Geçişler tek tek yürütülür (ilk dilimin üst sınırı).
        constexpr double kAzamiLambda = 1.0e5;
        if (!(y.ge_lambda_gb > 0.0 && y.ge_lambda_gb <= kAzamiLambda && y.ge_lambda_bg > 0.0 &&
              y.ge_lambda_bg <= kAzamiLambda)) {
            hata = yer + ": ge_lambda_gb ve ge_lambda_bg bu dilimde (0, 1e5] 1/s olmalı";
            return false;
        }
    } else if (!model.empty() && model != "yok") {
        hata = yer + ".kayip_modeli = " + std::string(model) + " bilinmiyor";
        return false;
    }
    return true;
}

bool profil_oku(const Deger& d, BaglantiProfili& p, std::string& hata)
{
    const std::string yer = "baglanti.profiller." + p.profil;
    const auto tasima = dizgi(d.bul("tasima"));
    if (!tasima.empty() && tasima != "datagram") {
        hata = yer + ".tasima = " + std::string(tasima) + ": bu dilimde yalnız datagram";
        return false;
    }
    if (d.bul("telsiz") != nullptr) {
        hata = yer + ".telsiz: telsiz marjı bu dilimde yürütülemez";
        return false;
    }
    return yon_oku(d.bul("yukari"), yer + ".yukari", p.yukari, hata) &&
           yon_oku(d.bul("asagi"), yer + ".asagi", p.asagi, hata);
}

const Deger* profil_bul(const Deger& kok, std::string_view ad)
{
    const Deger* profiller = kok.yol_bul("baglanti.profiller");
    return profiller != nullptr ? profiller->bul(ad) : nullptr;
}

}  // namespace

bool baglanti_plani_kur(const senaryo::Deger& kok, BaglantiAyari& a, std::string& hata)
{
    const std::string_view ad = dizgi(kok.yol_bul("baglanti.etkin_profil"));
    const Deger* d = profil_bul(kok, ad);
    if (d == nullptr) {
        hata = "baglanti.etkin_profil " + std::string(ad) + " baglanti.profiller içinde yok";
        return false;
    }
    if (dizgi(d->bul("kademe")) == "L0") {
        return true;   // L0 için boş plan ve emülatörsüz çalışma
    }
    BaglantiProfili p{std::string(ad), {}, {}};
    if (!profil_oku(*d, p, hata)) {
        return false;
    }
    a.profiller.push_back(std::move(p));
    return true;
}

bool baglanti_olayi_ekle(const senaryo::Deger& kok, const senaryo::Deger& olay, const PlanOlayi& tetik,
                        BaglantiAyari& a, std::string& hata)
{
    const std::string on = "olaylar[" + tetik.kimlik + "]: ";
    const auto tur = dizgi(olay.bul("tur"));
    if (tur != "kesinti" && tur != "profil_degisimi") {
        hata = on + "bağlantı olayı " + std::string(tur) + " bu dilimde yürütülemez";
        return false;
    }
    if (!a.etkin()) {
        hata = on + "bağlantı olayları L1 veya L2 datagram başlangıç profili ister";
        return false;
    }
    BaglantiOlayi o;
    o.kimlik = tetik.kimlik;
    o.zaman_ns = tetik.zaman_ns;
    o.sure_ns = tetik.sure_ns;
    if (tetik.kosul) {
        const Kosul k = *tetik.kosul;
        const bool gorev_ogesi = k.buyukluk == KosulBuyuklugu::gorev_ogesi;
        a.gorev_ogesi_izle = a.gorev_ogesi_izle || gorev_ogesi;
        o.kosul = [k, gorev_ogesi](double derinlik, std::optional<std::uint16_t> gorev) {
            return gorev_ogesi ? gorev.has_value() && k.sagliyor(static_cast<double>(*gorev)) : k.sagliyor(derinlik);
        };
    }
    if (tur == "kesinti") {
        const auto yon = dizgi(olay.bul("yon"));
        o.yonler = yon == "yukari" ? 1u : yon == "asagi" ? 2u : 3u;
    } else {
        const std::string_view ad = dizgi(olay.bul("profil"));
        const auto it = std::find_if(a.profiller.begin(), a.profiller.end(),
                                     [ad](const BaglantiProfili& p) { return p.profil == ad; });
        o.profil = static_cast<std::size_t>(it - a.profiller.begin());
        if (it == a.profiller.end()) {
            const Deger* d = profil_bul(kok, ad);
            if (d == nullptr || dizgi(d->bul("kademe")) == "L0") {
                hata = on + "hedef profil L1 veya L2 datagram olmalı (L0 yolu emülatörsüz)";
                return false;
            }
            BaglantiProfili p{std::string(ad), {}, {}};
            if (!profil_oku(*d, p, hata)) {
                hata.insert(0, on);
                return false;
            }
            a.profiller.push_back(std::move(p));
        }
    }
    a.olaylar.push_back(std::move(o));
    return true;
}

BaglantiYonu::BaglantiYonu(const YonAyari& a, std::uint64_t ana_tohum, const std::string& profil, const char* yon)
    : a_(a), cerceve_(ana_tohum, akis_adi(profil, yon, "cerceve")), gecis_(ana_tohum, akis_adi(profil, yon, "gecis"))
{
    if (a_.bant_genisligi > 0.0) {
        hatta_.reserve(kAzamiHatta);
    }
}

// D.5: d_i = max(1, ⌈−log(u(w0)) · m_i⌉) ns; m_i = 1e9 / λ.
std::int64_t BaglantiYonu::kalis_suresi(std::uint64_t i) const
{
    const double m = 1e9 / ((i % 2u) == 0u ? a_.ge_lambda_gb : a_.ge_lambda_bg);
    return std::max<std::int64_t>(1, ns_tavan(gecis_.ustel(i, 0u) * m));
}

bool BaglantiYonu::ge_iyi(std::int64_t t_ns)
{
    if (!ge_basladi_) {
        ge_basladi_ = true;
        kalis_ = 0;
        kalis_bitis_ = kalis_suresi(0);
    }
    while (t_ns >= kalis_bitis_ && kalis_bitis_ != kSonsuz) {
        ++kalis_;
        kalis_bitis_ = doygun_topla(kalis_bitis_, kalis_suresi(kalis_));
    }
    return (kalis_ % 2u) == 0u;
}

BaglantiYonu::Karar BaglantiYonu::gonder(std::int64_t t_ns, std::uint32_t bayt)
{
    PaketUyesi u{bayt};
    gonder(t_ns, std::span(&u, 1u));
    return u.karar;
}

void BaglantiYonu::gonder(std::int64_t t_ns, std::span<PaketUyesi> cerceveler)
{
    while (!cerceveler.empty()) {
        std::uint32_t boy = cerceveler.front().bayt;
        std::size_t adet = 1;
        // Sınırı aşan tek çerçeve kendine ait bir datagram olarak kalır.
        while (adet < cerceveler.size() && static_cast<std::uint64_t>(boy) + cerceveler[adet].bayt <= a_.hava_paketi) {
            boy += cerceveler[adet++].bayt;
        }
        const Karar paket = datagram_gonder(t_ns, boy, n_);
        for (auto& uye : cerceveler.first(adet)) {
            uye.karar = paket;
            // D.4: CRC reddi, paket kaybından ayrı ve aynı çerçeve sırasıyla, çekiliş 1.
            if (paket.sonuc == Sonuc::teslim && a_.bayt_bozma_orani > 0.0 &&
                cerceve_.duzgun(n_, 1u) < a_.bayt_bozma_orani) {
                uye.karar = {Sonuc::kayip, 0};
            }
            ++n_;
        }
        cerceveler = cerceveler.subspan(adet);
    }
}

BaglantiYonu::Karar BaglantiYonu::datagram_gonder(std::int64_t t_ns, std::uint32_t bayt, std::uint64_t n)
{
    std::size_t biten = 0;
    while (biten < hatta_.size() && hatta_[biten].first <= t_ns) {
        ++biten;
    }
    hatta_.erase(hatta_.begin(), hatta_.begin() + static_cast<std::ptrdiff_t>(biten));
    // Kuyruk sınırı (sondan düşürme): yeni çerçeve sığmıyorsa hiç hatta girmez.
    if ((a_.kuyruk_siniri != 0u && std::uint64_t{kuyruk_bayt(t_ns)} + bayt > a_.kuyruk_siniri) ||
        hatta_.size() >= kAzamiHatta) {
        return Karar{Sonuc::kuyruk_dolu, 0};
    }
    // Serileştirme: bayt × 8 / hız. Havada kaybolacak çerçeve de hattı meşgul eder.
    std::int64_t bitis = t_ns;
    if (a_.bant_genisligi > 0.0) {
        const std::int64_t bas = std::max(t_ns, hat_bos_ns_);
        bitis = doygun_topla(bas, ns_tavan(static_cast<double>(bayt) * 8.0 * 1e9 / a_.bant_genisligi));
        hat_bos_ns_ = bitis;
        hatta_.emplace_back(bitis, bayt);
    }
    // D.4: w0 kayıp, w1 titreşim. Bir hava paketi için ilk üyenin sıra numarası kullanılır.
    const auto w = cerceve_.sozcukler(n, 0u);
    bool gecti = true;
    if (a_.kayip == KayipModeli::bernoulli) {
        gecti = !(sensor::duzgun_donusum(w[0]) < a_.kayip_p);
    } else if (a_.kayip == KayipModeli::gilbert_elliott) {
        const bool iyi = ge_iyi(t_ns);   // durum gönderim anındaki kalıştan
        gecti = sensor::duzgun_donusum(w[0]) < (iyi ? a_.ge_k : a_.ge_h);
    }
    if (!gecti) {
        return Karar{Sonuc::kayip, 0};
    }
    std::int64_t gecikme = a_.gecikme_taban_ns;
    if (a_.titresim_ns > 0) {
        const double aralik = 2.0 * static_cast<double>(a_.titresim_ns) + 1.0;
        gecikme += static_cast<std::int64_t>(std::floor(sensor::duzgun_donusum(w[1]) * aralik)) - a_.titresim_ns;
    }
    return Karar{Sonuc::teslim, doygun_topla(bitis, std::max<std::int64_t>(0, gecikme))};
}

std::uint32_t BaglantiYonu::kuyruk_bayt(std::int64_t t_ns) const
{
    std::uint64_t toplam = 0;
    for (const auto& [bitis, bayt] : hatta_) {
        if (bitis > t_ns) {
            toplam += bayt;
        }
    }
    return static_cast<std::uint32_t>(std::min<std::uint64_t>(toplam, std::numeric_limits<std::uint32_t>::max()));
}

BaglantiModeli::BaglantiModeli(const BaglantiAyari& a, std::uint64_t ana_tohum)
    : ayar_(a), olay_durumlari_(a.olaylar.size())
{
    baslayanlar_.reserve(a.olaylar.size());
    profil_celiskisi_.reserve(a.olaylar.size());
    profiller_.reserve(a.profiller.size());
    for (const BaglantiProfili& p : a.profiller) {
        profiller_.push_back({BaglantiYonu(p.yukari, ana_tohum, p.profil, "yukari"),
                              BaglantiYonu(p.asagi, ana_tohum, p.profil, "asagi")});
    }
}

void BaglantiModeli::kosul_degerlendir(std::int64_t sonraki_ns, double derinlik, std::optional<std::uint16_t> gorev)
{
    for (std::size_t i = 0; i < ayar_.olaylar.size(); ++i) {
        const BaglantiOlayi& o = ayar_.olaylar[i];
        OlayDurumu& d = olay_durumlari_[i];
        if (!d.tetik_ns && o.kosul && o.kosul(derinlik, gorev)) {
            d.tetik_ns = sonraki_ns;
        }
    }
}

std::span<const std::size_t> BaglantiModeli::sinir(std::int64_t t_ns)
{
    baslayanlar_.clear();
    profil_celiskisi_.clear();
    bool profil_celisti = false;
    for (std::size_t i = 0; i < ayar_.olaylar.size(); ++i) {
        const BaglantiOlayi& o = ayar_.olaylar[i];
        OlayDurumu& d = olay_durumlari_[i];
        const auto baslangic = o.zaman_ns ? o.zaman_ns : d.tetik_ns;
        if (d.uygulama_ns || !baslangic || *baslangic > t_ns) {
            continue;
        }
        d.uygulama_ns = t_ns;
        baslayanlar_.push_back(i);
        if (o.profil) {
            profil_celisti = profil_celisti || (!profil_celiskisi_.empty() && profil_ != *o.profil);
            profil_celiskisi_.push_back(i);
            profil_ = *o.profil;  // dosya sırasındaki son atama, yalnız yeni gönderimler (A5-K63)
        } else {
            const auto bitis = o.sure_ns > 0 ? doygun_topla(t_ns, o.sure_ns) : kSonsuz;
            for (std::size_t yon = 0; yon < kesinti_bitis_ns_.size(); ++yon) {
                if ((o.yonler & (1u << yon)) != 0u) {
                    kesinti_bitis_ns_[yon] = std::max(kesinti_bitis_ns_[yon], bitis);
                }
            }
        }
    }
    if (profil_celisti) {
        ++profil_celiski_adet_;
    } else {
        profil_celiskisi_.clear();
    }
    return baslayanlar_;
}

bool BaglantiModeli::kesik(BaglantiYon yon, std::int64_t t_ns) const
{
    return t_ns < kesinti_bitis_ns_[static_cast<std::size_t>(yon)];
}

BaglantiYonu& BaglantiModeli::yon_modeli(BaglantiYon yon, std::size_t profil)
{
    return profiller_[profil][static_cast<std::size_t>(yon)];
}

std::uint32_t BaglantiModeli::kuyruk_bayt(BaglantiYon yon, std::int64_t t_ns) const
{
    std::uint64_t toplam = 0;
    for (const auto& p : profiller_) {
        toplam += p[static_cast<std::size_t>(yon)].kuyruk_bayt(t_ns);
    }
    return static_cast<std::uint32_t>(std::min<std::uint64_t>(toplam, std::numeric_limits<std::uint32_t>::max()));
}

}  // namespace ida::sunucu
