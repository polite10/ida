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
// A3 halkası dolu kalırsa dünya iş parçacığı en çok bu kadar bekler; tüketici durmuşsa sonsuza dek takılmaz
// (Neon-3 Ö-8). Bekleme yalnız çalıştırma yokken yapılır; canlı döngüde hiç yapılmaz.
constexpr auto kHalkaBeklemeSiniri = 3s;
// Bir `izleme/ara` taramasının bir bekleme turundaki en çok süresi (Neon-3 Ö-8): dünya iş parçacığı bu kadar
// sürede komut kuyruğuna ve kapanış sinyaline döner.
constexpr auto kAramaDilimi = 8ms;

// Arama ve kip geçişinde çerçeve sınırı izleme halkasındaki verilerle aynı sırada kalmalı. Halka dolu olabilir;
// 1 ms aralıkla yeniden denenir. Kapanış istenirse ya da süre dolarsa vazgeçilir (false).
template <typename Yaz>
bool halka_bekle(Yaz yaz)
{
    const auto son = std::chrono::steady_clock::now() + kHalkaBeklemeSiniri;
    while (!kapanis_istendi()) {
        if (yaz()) {
            return true;
        }
        if (std::chrono::steady_clock::now() >= son) {
            return false;
        }
        std::this_thread::sleep_for(1ms);
    }
    return false;
}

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
    (void)halka_bekle([&] { return yayin.olay(t, o); });
}

// A3 `$defs/sinirli_nesne` dizesi (en çok 64 kod noktası, denetim karaktersiz) ve `olay_uyari.ileti` (JsonYaz
// tamponu 1024 bayt) için: geçerli UTF-8, denetim karakteri atılır, geçersiz bayt '?' olur; kod noktası ve bayt
// sınırında kesilir, kod noktası ortasından bölünmez (Neon-3 Ö-7).
std::string guvenli_metin(std::string_view s, std::size_t azami_kod_noktasi, std::size_t azami_bayt)
{
    std::string c;
    std::size_t kod = 0;
    for (std::size_t i = 0; i < s.size() && kod < azami_kod_noktasi;) {
        const auto b0 = static_cast<unsigned char>(s[i]);
        if (b0 < 0x20u) {
            ++i;
            continue;
        }
        std::size_t n = 1;
        bool gecerli = true;
        if (b0 >= 0x80u) {
            if (b0 >= 0xC2u && b0 <= 0xDFu) {
                n = 2;
            } else if (b0 >= 0xE0u && b0 <= 0xEFu) {
                n = 3;
            } else if (b0 >= 0xF0u && b0 <= 0xF4u) {
                n = 4;
            } else {
                gecerli = false;
            }
            if (gecerli) {
                if (i + n > s.size()) {
                    gecerli = false;
                } else {
                    for (std::size_t k = 1; k < n; ++k) {
                        gecerli = gecerli && (static_cast<unsigned char>(s[i + k]) & 0xC0u) == 0x80u;
                    }
                    const auto b1 = static_cast<unsigned char>(s[i + 1]);
                    if ((b0 == 0xE0u && b1 < 0xA0u) || (b0 == 0xEDu && b1 > 0x9Fu) ||
                        (b0 == 0xF0u && b1 < 0x90u) || (b0 == 0xF4u && b1 > 0x8Fu)) {
                        gecerli = false;
                    }
                }
            }
        }
        if (!gecerli) {
            n = 1;
        }
        if (c.size() + (gecerli ? n : 1u) > azami_bayt) {
            break;
        }
        if (gecerli) {
            c.append(s.substr(i, n));
        } else {
            c.push_back('?');
        }
        i += n;
        ++kod;
    }
    return c;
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

// A6 mesajı A3'e kanaldaki adı ve yük sürümü aynen eşleşiyorsa taşınır. Sürümü uyuşmayan A3-ortak kanal
// (ör. v1 kayıtta `kart/durum`, A3 1.0.4'te v2) atlanır; oturum başına kanal başına bir `uyari` verilir
// (Neon-3 K-4).
const a3::KanalTanimi* IzlemeSurucu::ortak_kanal(Dunya d, const kayit::Ileti& i)
{
    if (i.kanal == nullptr || !i.kanal->a3_ortak || i.veri.size() > a3::kYukAzamiBayt) {
        return nullptr;
    }
    const auto* k = a3::kanal_bul(i.kanal->ad);
    if (k == nullptr) {
        return nullptr;
    }
    if (k->kanal_surumu != i.kanal_surumu) {
        if (std::find(surum_uyarilan_.begin(), surum_uyarilan_.end(), i.kanal) == surum_uyarilan_.end()) {
            surum_uyarilan_.push_back(i.kanal);
            uyari(d, "kayit_kanal_surumu",
                  "Kayıttaki '" + std::string(i.kanal->ad) + "' kanalı sürüm " + std::to_string(i.kanal_surumu) +
                      "; simülatör sürüm " + std::to_string(k->kanal_surumu) + " bekliyor, kanal oynatılmıyor.");
        }
        return nullptr;
    }
    return k;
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
    // İzleme sürerken uygulanamaz (255); izlemeden dönüşte izlemeden önceki oturum kodu geri gelir, böylece
    // dünyanın 100 ms'lik durum yayını araya "uygulanamaz → kapalı" sıçraması koymaz (Neon-3 K-4).
    y.a1_oturum = etkin() ? 255 : onceki_a1_oturum_;
    y.son_komut_no = d.son_komut_no;
    y.durum_rev = d.rev;
    (void)halka_bekle([&] { return d.yayin.yayinla<a3::Kanal::calistirma_durum>(p.sim_t_ns, y); });
    son_durum_yayini_ = Saat::now();
}

void IzlemeSurucu::konum_olayi(Dunya d, std::string_view islem, const a3::Komut* k)
{
    // Bozuk bir kayıt negatif `log_time` taşıyabilir; şema `konum_ns` ve zaman damgası için en az 0 ister.
    const std::int64_t konum = std::max<std::int64_t>(0, konum_);
    a3b::JsonYaz j;
    j.metin("islem", islem).metin("run_id", run_id_);
    if (konum <= kOlayKonumSiniri) {
        j.sayi("konum_ns", konum);
    }
    olay(d.yayin, konum, 20, j.bitir(), k);
}

void IzlemeSurucu::uyari(Dunya d, std::string_view kod, std::string_view ileti)
{
    // `olay_uyari.ileti` ve JsonYaz tamponu (1024 bayt) için kırpılır; aksi halde taşan uyarı `{}` olarak
    // (zorunlu `kod`/`ileti` alanları olmadan) yayınlanırdı (Neon-3 Ö-7).
    const std::string temiz = guvenli_metin(ileti, 200, 400);
    a3b::JsonYaz j;
    j.metin("kod", kod).metin("ileti", temiz);
    olay(d.yayin, std::max<std::int64_t>(0, konum_), 22, j.bitir());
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
            // `$defs/sinirli_nesne`: dize en çok 64 kod noktası. Uzun ileti yüzünden ayrıntının tamamı (güncel
            // `durum_rev` dahil) atılmasın diye kırpılır (Neon-3 Ö-7).
            const std::string neden = guvenli_metin(ileti, 64, 256);
            if (!neden.empty()) {
                j.metin("neden", neden);
            }
        }
    }
    a3::KomutSonucuGirdisi s;
    s.komut_no = k.komut_no;
    s.uygulandi = kod.empty();
    s.t_ns = d.anlik.sim_t_ns;
    s.adim_no = kAdimYok;
    s.hata_kodu = kod;
    s.sonuc_ayrinti_json = j.bitir();
    // Halka doluysa sonuç düşmesin: komut yoksa sonsuza dek "kuyrukta" görünürdü (Neon-3 Ö-7). Bekleme süresi
    // dolarsa (ya da daha eski bir sonuç hâlâ bekliyorsa: sıra korunur) sonuç saklanır ve sonraki bekleme
    // turlarında yeniden denenir (Sol akşam-1201 #8: zaman aşımı dönüşü yok sayılmaz).
    if (bekleyen_sonuclar_.empty() && halka_bekle([&] { return d.yayin.komut_sonucu(s); })) {
        return;
    }
    BekleyenSonuc& b = bekleyen_sonuclar_.emplace_back();
    b.s = s;
    b.hata_kodu = std::string(s.hata_kodu);
    b.ayrinti = std::string(s.sonuc_ayrinti_json);
}

// Saklanan nihai sonuçlar: beklemesiz, sırayla; halka hâlâ doluysa sonraki turda sürer.
void IzlemeSurucu::bekleyen_sonuclari_dene(Dunya d)
{
    while (!bekleyen_sonuclar_.empty()) {
        BekleyenSonuc& b = bekleyen_sonuclar_.front();
        b.s.hata_kodu = b.hata_kodu;
        b.s.sonuc_ayrinti_json = b.ayrinti;
        if (!d.yayin.komut_sonucu(b.s)) {
            return;
        }
        bekleyen_sonuclar_.pop_front();
    }
}

void IzlemeSurucu::saati_kur()
{
    bas_konum_ = konum_;
    bas_zaman_ = Saat::now();
}

// `izleme/ara`: kayıt başa sarılır ve hedefe kadar okunur. Tarama dünyanın bekleme turlarına dilimlenir
// (`arama_ilerlet`): büyük kayıtta dünya iş parçacığı tek seferde saniyelerce bloklanmaz, komut kuyruğuna ve
// kapanış sinyaline her dilimden sonra döner (Neon-3 Ö-8). Komutun sonucu tarama bitince verilir.
void IzlemeSurucu::arama_basla(Dunya d, const a3::Komut& k)
{
    kayit_sonu_bildirildi_ = false;
    basa_sar();
    arama_.emplace();
    arama_->komut = k;
    arama_->hedef = k.izleme_t_ns;
    // `durum_rev` kabulde arttı; anlık görüntü hemen yenilenir: istemci tarama sürerken de güncel revizyonla
    // komut (ör. `bitir`) gönderebilir. Konum tarama bitene dek önceki konumdur.
    durum_yaz(d);
}

void IzlemeSurucu::arama_ilerlet(Dunya d)
{
    Arama& a = *arama_;
    const auto bitis = Saat::now() + kAramaDilimi;
    std::size_t n = 0;
    while (siradaki_ && siradaki_->log_time <= a.hedef && !kapanis_istendi()) {
        const auto& i = *siradaki_;
        a.okunan_konum = i.log_time;
        const auto* k = ortak_kanal(d, i);
        if (k && k->sinif == a3::Sinif::durum) {
            if (k->indeks == a3::KanalYuku<a3::Kanal::calistirma_durum>::indeks) {
                kayit_durumu_oku(i);
            } else if (const auto an = anahtar(*k, i)) {
                auto& kare = a.ozet[{k->indeks, *an}];
                kare.t = i.log_time;
                kare.sira = i.sequence;
                kare.yuk.assign(i.veri.begin(), i.veri.end());
            }
        }
        sonraki();
        if ((++n & 63u) == 0u && Saat::now() >= bitis) {
            return;   // sonraki bekleme turunda sürer
        }
    }
    arama_bitir(d);
}

void IzlemeSurucu::arama_bitir(Dunya d)
{
    Arama a = std::move(*arama_);
    arama_.reset();
    konum_ = a.hedef;
    if (!okuyucu_->okuma_hatasi().empty()) {
        konum_ = a.okunan_konum;
        son_ = a.okunan_konum;
        // Oturum başına bir kez (`sonu_bildir` ile aynı kural): her aramada yinelenmez (Neon-3 K-3).
        if (!okuma_hatasi_bildirildi_) {
            uyari(d, "kayit_okunamadi", okuyucu_->okuma_hatasi());
            okuma_hatasi_bildirildi_ = true;
        }
    }
    (void)halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::arandi); });
    for (const auto& [ka, kare] : a.ozet) {
        (void)halka_bekle([&] { return d.yayin.izleme_kare(ka.first, ka.second, kare.t, kare.sira, kare.yuk); });
    }
    durum_yaz(d);
    (void)halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::ozet); });
    saati_kur();
    konum_olayi(d, "arandi", &a.komut);
    if (konum_ == son_ || !okuyucu_->okuma_hatasi().empty()) {
        sonu_bildir(d);
    }
    sonuc(d, a.komut);
}

// Sürmekte olan arama bırakılır (`izleme/bitir` ya da daha yeni bir `izleme/ara`): komutu `gecersiz_durum` ile
// sonuçlanır, `neden` nedeni söyler.
void IzlemeSurucu::arama_iptal(Dunya d, std::string_view neden)
{
    if (!arama_) {
        return;
    }
    const a3::Komut k = std::move(arama_->komut);
    arama_.reset();
    sonuc(d, k, "gecersiz_durum", neden);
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
    bekleyen_sonuclari_dene(d);
    if (arama_) {
        arama_ilerlet(d);
        return;
    }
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
        if (const auto* k = ortak_kanal(d, i)) {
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

void IzlemeSurucu::komut(const a3::Komut& k, KayitUclari& kayitlar, Dunya d, bool uygulanabilir)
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
        // Kayıt, açılmadan önce silmeye karşı korunur: açma ile silme yarışmasın (Neon-3 Ö-6).
        // Sahiplik silmeyle aynı kilit altında, beklemeden verilir; kaydın silinmesi sürüyorsa izleme hemen
        // reddedilir (Sol akşam-1201 #7: silinmekte olan dosya açılmaz).
        auto koruma = std::make_unique<KayitUclari::IzlenenKayit>(kayitlar, k.izleme_run_id);
        if (!koruma->alindi()) {
            sonuc(d, k, "gecersiz_durum", "kaydın silinmesi sürüyor");
            return;
        }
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
        onceki_a1_oturum_ = d.a1_oturum;
        okuyucu_ = std::move(okuyucu);
        izlenen_ = std::move(koruma);
        surum_uyarilan_.clear();
        arama_.reset();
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
        (void)halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::basladi); });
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
    // Süren arama dünyanın bekleme turlarında ilerler (`ilerlet` arama bitene dek oynatmaz). Yeni `ara` (ör.
    // kaydırıcıyı sürükleme) ve `bitir` eskisini bırakır; `oynat`, `duraklat`, `hiz` yalnız bayrak/saat
    // değiştirir ve arama bitince son durum aynı kalır, bu yüzden aramayı beklemeden uygulanır.
    if (arama_ && k.tur == KomutTuru::izleme_bitir) {
        arama_iptal(d, "arama iptal edildi");
    } else if (arama_ && k.tur == KomutTuru::izleme_ara) {
        arama_iptal(d, "arama yenisiyle değiştirildi");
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
        // Sonuç ve `arandi` olayı tarama bitince `arama_bitir`de verilir; `durum_rev` kabulde arttı.
        arama_basla(d, k);
        return;
    case KomutTuru::izleme_hiz:
        hiz_ = k.carpan;
        saati_kur();
        durum_yaz(d);
        break;
    case KomutTuru::izleme_bitir:
        oynuyor_ = false;
        siradaki_.reset();
        okuyucu_.reset();
        izlenen_.reset();   // kaydın silme koruması kalkar (Ö-6)
        surum_uyarilan_.clear();
        d.anlik = onceki_;
        d.durum = static_cast<CalistirmaDurumu>(onceki_.durum);
        d.run_var = onceki_.run_var;
        (void)halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::bitti); });
        durum_yaz(d);
        (void)halka_bekle([&] { return d.yayin.izleme_isareti(a3::IzlemeIsareti::ozet); });
        gecis(d, CalistirmaDurumu::izleme, k);
        konum_olayi(d, "bitti", &k);
        break;
    default:
        break;
    }
    sonuc(d, k);
}

}  // namespace ida::sunucu
