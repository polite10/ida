#include "izleme_surucu.hpp"

#include "ida/a3/katalog.hpp"
#include "ida/a3/kodlayici.hpp"
#include "ida/sunucu/sunucu.hpp"
#include "kayit_uclari.hpp"

#include <algorithm>
#include <limits>
#include <map>
#include <thread>
#include <utility>
#include <vector>

namespace ida::sunucu {
namespace {

using a3::CalistirmaDurumu;
using a3::KomutTuru;
using namespace std::chrono_literals;

constexpr std::uint64_t kAdimYok = std::numeric_limits<std::uint64_t>::max();
constexpr std::int64_t kOlayKonumSiniri = 9'007'199'254'740'991;

void olay(a3::Yayinci& yayin, std::int64_t t, std::uint16_t tur, std::string_view ayrinti,
          const a3::Komut* k = nullptr)
{
    a3::yuk_olay o;
    o.tur = tur;
    o.onem = tur == 22 ? 1u : 0u;
    o.kaynak = 0;
    o.adim_no = kAdimYok;
    o.komut_no = k ? k->komut_no : 0;
    o.istemci_id = k ? k->istemci_id : 0;
    o.ayrinti = ayrinti;
    (void)yayin.olay(t, o);
}

// Arama ve kip geçişinde çerçeve sınırı izleme halkasındaki verilerle aynı
// sırada kalmalı. Bekleme yalnız çalıştırma durmuşken yapılır.
template <typename Yaz>
void halka_bekle(Yaz yaz)
{
    while (!kapanis_istendi() && !yaz()) {
        std::this_thread::sleep_for(1ms);
    }
}

// A6 mesajı A3'e kanaldaki adı ve yük sürümü aynen eşleşiyorsa taşınır.
const a3::KanalTanimi* ortak_kanal(const kayit::Ileti& i)
{
    if (i.kanal == nullptr || !i.kanal->a3_ortak || i.veri.size() > a3::kYukAzamiBayt) {
        return nullptr;
    }
    const auto* k = a3::kanal_bul(i.kanal->ad);
    return k && k->kanal_surumu == i.kanal_surumu ? k : nullptr;
}

std::optional<std::uint64_t> anahtar(const a3::KanalTanimi& k, const kayit::Ileti& i)
{
    if (k.anahtar_sayisi == 0) {
        return 0;
    }
    // A3'ün anahtarlı ortak kanalları yükün ilk üç baytında sensor_id:u16
    // ve inst:u8 taşır. KanalYuku ile aynı anahtar birleştirmesi.
    if (k.anahtar_sayisi != 2 || k.anahtar[0] != "sensor_id" || k.anahtar[1] != "inst") {
        return std::nullopt;
    }
    a3::Okuyucu r(i.veri.data(), i.veri.size());
    const auto sensor = r.u16();
    const auto inst = r.u8();
    if (!r.tamam()) {
        return std::nullopt;
    }
    a3::yuk_imu y;
    y.sensor_id = sensor;
    y.inst = inst;
    return a3::KanalYuku<a3::Kanal::sensor_imu>::anahtar(y);
}

struct OzetKaresi {
    std::int64_t t = 0;
    std::uint32_t sira = 0;
    std::vector<std::uint8_t> yuk;
};

}  // namespace

bool izleme_gecerli(CalistirmaDurumu durum, KomutTuru tur) noexcept
{
    using D = CalistirmaDurumu;
    if (tur == KomutTuru::izleme_baslat) {
        return durum == D::bos || durum == D::yuklendi || durum == D::bitti ||
               durum == D::durduruldu || durum == D::hata;
    }
    return a3::izleme_mi(tur) && durum == D::izleme;
}

std::optional<a3::AlimSonucu> izleme_canli_reddi(CalistirmaDurumu durum, KomutTuru tur)
{
    if (durum == CalistirmaDurumu::izleme && !a3::izleme_mi(tur)) {
        return a3::AlimSonucu{a3::AlimSonucu::Tur::ret, "izleme_etkin", "izleme sürüyor (A3-K69)", {}};
    }
    return std::nullopt;
}

std::optional<a3::AlimSonucu> izleme_giris_reddi(const a3::AnlikDurum& durum, KomutTuru tur, bool bekliyor)
{
    if (!bekliyor || durum.kuruluyor || !izleme_gecerli(durum.durum, tur)) {
        return a3::AlimSonucu{a3::AlimSonucu::Tur::ret, "gecersiz_durum",
                              "komut bu çalıştırma durumunda geçersiz (Tablo 4.7a)", {}};
    }
    return std::nullopt;
}

const char* izleme_komut_adi(KomutTuru tur) noexcept
{
    switch (tur) {
    case KomutTuru::izleme_baslat: return "izleme/baslat";
    case KomutTuru::izleme_oynat: return "izleme/oynat";
    case KomutTuru::izleme_duraklat: return "izleme/duraklat";
    case KomutTuru::izleme_ara: return "izleme/ara";
    case KomutTuru::izleme_hiz: return "izleme/hiz";
    case KomutTuru::izleme_bitir: return "izleme/bitir";
    default: return nullptr;
    }
}

IzlemeBeklemesi::IzlemeBeklemesi(A3Alici& alici) : alici_(alici)
{
    alici_.izleme_bekleme_ayarla(true);
}

IzlemeBeklemesi::~IzlemeBeklemesi()
{
    alici_.izleme_bekleme_ayarla(false);
}

void IzlemeSurucu::sonraki()
{
    kayit::Ileti i;
    if (okuyucu_->sonraki(i)) {
        siradaki_ = i;
    } else {
        siradaki_.reset();
    }
}

void IzlemeSurucu::basa_sar()
{
    okuyucu_->basa_sar();
    kayit_adimi_ = 0;
    kayit_gecerli_ = true;
    kayit_rt_kacirdi_ = false;
    kayit_gecerlilik_nedenleri_ = 0;
    sonraki();
}

void IzlemeSurucu::kayit_durumu_oku(const kayit::Ileti& i)
{
    a3::yuk_calistirma_durum c;
    if (a3::coz(i.veri.data(), i.veri.size(), c)) {
        kayit_adimi_ = c.adim_no;
        kayit_gecerli_ = c.gecerli != 0;
        kayit_rt_kacirdi_ = c.gercek_zamani_kacirdi != 0;
        kayit_gecerlilik_nedenleri_ = c.gecerlilik_nedenleri;
    }
}

void IzlemeSurucu::durum_yaz(Dunya d)
{
    AnlikPod& p = d.anlik;
    if (etkin()) {
        p.durum = static_cast<std::uint8_t>(CalistirmaDurumu::izleme);
        p.kip = static_cast<std::uint8_t>(a3::ZamanKipi::yok);
        p.run_var = false;
        p.a1_run_id = 0;
        p.sim_t_ns = konum_;
        p.adim_no = kayit_adimi_;
        p.gecerli = kayit_gecerli_;
        p.gercek_zamani_kacirdi = kayit_rt_kacirdi_;
        p.gecerlilik_nedenleri = kayit_gecerlilik_nedenleri_;
        p.sayac = {};
        p.kademe_gorunum = 0;
        p.kademe_sonar = 0;
        p.kademe_kayit = kademe_;
        p.ozet_var = false;
    }
    p.durum_rev = d.rev;
    d.alici.anlik_yaz(p);

    a3::yuk_calistirma_durum y;
    y.durum = p.durum;
    y.kip = p.kip;
    y.run_id = p.run_var ? std::string_view(p.run_id.data()) : std::string_view{};
    y.adim_no = p.adim_no;
    y.hedef_carpan = etkin() ? static_cast<float>(hiz_) : d.canli_hiz;
    if (etkin() && !oynuyor_) {
        y.gerceklesen_carpan = 0.0F;
    }
    y.gecerli = p.gecerli ? 1u : 0u;
    y.gercek_zamani_kacirdi = p.gercek_zamani_kacirdi ? 1u : 0u;
    y.gecerlilik_nedenleri = p.gecerlilik_nedenleri;
    y.tekrar_guvencesi = etkin() ? guvence_ : 0u;
    y.kademe_gorunum = p.kademe_gorunum;
    y.kademe_sonar = p.kademe_sonar;
    y.kademe_kayit = p.kademe_kayit;
    y.a1_oturum = 255;
    y.son_komut_no = d.son_komut_no;
    y.durum_rev = d.rev;
    halka_bekle([&] { return d.yayin.yayinla<a3::Kanal::calistirma_durum>(p.sim_t_ns, y); });
    son_durum_yayini_ = Saat::now();
}

void IzlemeSurucu::konum_olayi(Dunya d, std::string_view islem, const a3::Komut* k)
{
    a3b::JsonYaz j;
    j.metin("islem", islem).metin("run_id", run_id_);
    if (konum_ <= kOlayKonumSiniri) {
        j.sayi("konum_ns", konum_);
    }
    olay(d.yayin, konum_, 20, j.bitir(), k);
}

void IzlemeSurucu::uyari(Dunya d, std::string_view kod, std::string_view ileti)
{
    a3b::JsonYaz j;
    j.metin("kod", kod).metin("ileti", ileti);
    olay(d.yayin, konum_, 22, j.bitir());
}

void IzlemeSurucu::gecis(Dunya d, CalistirmaDurumu eski, const a3::Komut& k)
{
    a3b::JsonYaz j;
    j.metin("onceki", a3b::durum_adi(eski)).metin("sonraki", a3b::durum_adi(d.durum));
    olay(d.yayin, d.anlik.sim_t_ns, 1, j.bitir(), &k);
}

void IzlemeSurucu::sonuc(Dunya d, const a3::Komut& k, std::string_view kod, std::string_view ileti)
{
    a3b::JsonYaz j;
    if (!kod.empty()) {
        j.sayi_u("guncel_durum_rev", d.rev);
        if (!ileti.empty()) {
            j.metin("neden", ileti);
        }
    }
    a3::KomutSonucuGirdisi s;
    s.komut_no = k.komut_no;
    s.uygulandi = kod.empty();
    s.t_ns = d.anlik.sim_t_ns;
    s.adim_no = kAdimYok;
    s.hata_kodu = kod;
    s.sonuc_ayrinti_json = j.bitir();
    (void)d.yayin.komut_sonucu(s);
}

void IzlemeSurucu::saati_kur()
{
    bas_konum_ = konum_;
    bas_zaman_ = Saat::now();
}

void IzlemeSurucu::kayda_git(Dunya d, std::int64_t hedef)
{
    basa_sar();
    std::map<std::pair<std::uint16_t, std::uint64_t>, OzetKaresi> ozet;
    std::int64_t okunan_konum = 0;
    while (siradaki_ && siradaki_->log_time <= hedef && !kapanis_istendi()) {
        const auto& i = *siradaki_;
        okunan_konum = i.log_time;
        const auto* k = ortak_kanal(i);
        if (k && k->sinif == a3::Sinif::durum) {
            if (k->indeks == a3::KanalYuku<a3::Kanal::calistirma_durum>::indeks) {
                kayit_durumu_oku(i);
            } else if (const auto a = anahtar(*k, i)) {
                auto& kare = ozet[{k->indeks, *a}];
                kare.t = i.log_time;
                kare.sira = i.sequence;
                kare.yuk.assign(i.veri.begin(), i.veri.end());
            }
        }
        sonraki();
    }
    konum_ = hedef;
    if (!okuyucu_->okuma_hatasi().empty()) {
        konum_ = okunan_konum;
        son_ = okunan_konum;
        uyari(d, "kayit_okunamadi", okuyucu_->okuma_hatasi());
        okuma_hatasi_bildirildi_ = true;
    }
    halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::arandi); });
    for (const auto& [ka, kare] : ozet) {
        halka_bekle([&] { return d.yayin.izleme_kare(ka.first, ka.second, kare.t, kare.sira, kare.yuk); });
    }
    durum_yaz(d);
    halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::ozet); });
}

void IzlemeSurucu::sonu_bildir(Dunya d)
{
    oynuyor_ = false;
    if (!okuma_hatasi_bildirildi_ && !okuyucu_->okuma_hatasi().empty()) {
        uyari(d, "kayit_okunamadi", okuyucu_->okuma_hatasi());
        okuma_hatasi_bildirildi_ = true;
    }
    durum_yaz(d);
    if (!kayit_sonu_bildirildi_) {
        konum_olayi(d, "kayit_sonu");
        kayit_sonu_bildirildi_ = true;
    }
}

void IzlemeSurucu::ilerlet(Dunya d)
{
    if (!oynuyor_) {
        return;
    }
    const auto simdi = Saat::now();
    const auto gecen = std::chrono::duration_cast<std::chrono::nanoseconds>(simdi - bas_zaman_).count();
    const auto kalan = son_ - bas_konum_;
    const double artim = static_cast<double>(gecen) * hiz_;
    const auto hedef = artim < static_cast<double>(kalan) ? bas_konum_ + static_cast<std::int64_t>(artim) : son_;

    // Bir turdaki iş sınırlı. Halka doluysa mesaj tutulur ve sonraki
    // bekleme turunda tekrar denenir. Saat, son okunan mesajı geçmez.
    constexpr std::size_t kTurIletisi = 512;
    std::size_t n = 0;
    while (siradaki_ && siradaki_->log_time <= hedef && n < kTurIletisi) {
        const auto& i = *siradaki_;
        if (const auto* k = ortak_kanal(i)) {
            if (k->indeks == a3::KanalYuku<a3::Kanal::calistirma_durum>::indeks) {
                kayit_durumu_oku(i);
            } else if (const auto a = anahtar(*k, i)) {
                if (!d.yayin.izleme_kare(k->indeks, *a, i.log_time, i.sequence, i.veri)) {
                    break;
                }
            }
        }
        konum_ = i.log_time;
        sonraki();
        ++n;
    }
    if (!okuyucu_->okuma_hatasi().empty()) {
        son_ = konum_;
        sonu_bildir(d);
        return;
    }
    if (!siradaki_ || siradaki_->log_time > hedef) {
        konum_ = hedef;
    }
    // Kayıt sonu: konum son noktaya ulaştı ve ondan sonra yayınlanacak ileti kalmadı. `son_` ötesinde
    // damgalı bir ileti (kapanış zamanından sonraki) oynatmayı sonsuza dek "oynuyor" bırakmasın.
    if (konum_ == son_ && (!siradaki_ || siradaki_->log_time > son_)) {
        sonu_bildir(d);
    } else if (simdi - son_durum_yayini_ >= 100ms) {
        durum_yaz(d);
    }
}

void IzlemeSurucu::komut(const a3::Komut& k, const KayitUclari& kayitlar, Dunya d, bool uygulanabilir)
{
    if (k.beklenen_durum_rev != d.rev) {
        sonuc(d, k, "durum_rev_uyusmuyor");
        return;
    }
    if (k.beklenen_run_id.has_value() != d.run_var ||
        (d.run_var && *k.beklenen_run_id != d.anlik.run_id.data())) {
        sonuc(d, k, "beklenen_durum_uyusmuyor");
        return;
    }
    if (!uygulanabilir || !izleme_gecerli(d.durum, k.tur) || d.anlik.kuruluyor) {
        sonuc(d, k, "gecersiz_durum");
        return;
    }

    if (k.tur == KomutTuru::izleme_baslat) {
        a3::KayitYaniti hata;
        auto okuyucu = kayitlar.izle(k.izleme_run_id, hata);
        if (!okuyucu) {
            sonuc(d, k, hata.hata_kodu, hata.ileti);
            return;
        }
        std::vector<const kayit::KanalTanimi*> kanallar;
        for (const auto& kanal : kayit::kanallar()) {
            if (kanal.a3_ortak) {
                kanallar.push_back(&kanal);
            }
        }
        okuyucu->suz(kanallar);
        const auto& o = okuyucu->ozet();
        run_id_ = k.izleme_run_id;
        son_ = kayit_sonu(o);
        kademe_ = static_cast<std::uint8_t>(o.kademe);
        guvence_ = static_cast<std::uint8_t>(o.bozuk ? kayit::Guvence::yok : o.guvence);
        onceki_ = d.anlik;
        okuyucu_ = std::move(okuyucu);
        hiz_ = 1.0;
        konum_ = 0;
        oynuyor_ = false;
        kayit_sonu_bildirildi_ = false;
        okuma_hatasi_bildirildi_ = false;
        basa_sar();
        const auto eski = d.durum;
        ++d.rev;
        d.durum = CalistirmaDurumu::izleme;
        d.run_var = false;
        halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::basladi); });
        durum_yaz(d);
        gecis(d, eski, k);
        konum_olayi(d, "basladi", &k);
        if (o.bozuk) {
            uyari(d, "kayit_okunamadi", o.bozulma);
        } else if (!o.kapanmis) {
            uyari(d, "kayit_yarim", "Kayıt kapanmamış, yalnız doğrulanmış önek okunur.");
        }
        sonuc(d, k);
        return;
    }
    if (k.tur == KomutTuru::izleme_oynat && (oynuyor_ || kayit_sonu_bildirildi_)) {
        sonuc(d, k, "gecersiz_durum");
        return;
    }
    if (k.tur == KomutTuru::izleme_duraklat && !oynuyor_) {
        sonuc(d, k, "gecersiz_durum");
        return;
    }
    if (k.tur == KomutTuru::izleme_ara && k.izleme_t_ns > son_) {
        sonuc(d, k, "gecersiz_deger", "konum kayıt sonunu aşıyor");
        return;
    }

    ++d.rev;
    switch (k.tur) {
    case KomutTuru::izleme_oynat:
        oynuyor_ = true;
        saati_kur();
        durum_yaz(d);
        konum_olayi(d, "oynuyor", &k);
        break;
    case KomutTuru::izleme_duraklat:
        oynuyor_ = false;
        durum_yaz(d);
        konum_olayi(d, "duraklatildi", &k);
        break;
    case KomutTuru::izleme_ara:
        kayit_sonu_bildirildi_ = false;
        kayda_git(d, k.izleme_t_ns);
        saati_kur();
        konum_olayi(d, "arandi", &k);
        if (konum_ == son_ || !okuyucu_->okuma_hatasi().empty()) {
            sonu_bildir(d);
        }
        break;
    case KomutTuru::izleme_hiz:
        hiz_ = k.carpan;
        saati_kur();
        durum_yaz(d);
        break;
    case KomutTuru::izleme_bitir:
        oynuyor_ = false;
        siradaki_.reset();
        okuyucu_.reset();
        d.anlik = onceki_;
        d.durum = static_cast<CalistirmaDurumu>(onceki_.durum);
        d.run_var = onceki_.run_var;
        halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::bitti); });
        durum_yaz(d);
        halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::ozet); });
        gecis(d, CalistirmaDurumu::izleme, k);
        konum_olayi(d, "bitti", &k);
        break;
    default:
        break;
    }
    sonuc(d, k);
}

}  // namespace ida::sunucu
