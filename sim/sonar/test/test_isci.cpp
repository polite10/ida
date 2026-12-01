// W5-sonar-isci: Ping360 işçi iş parçacığı (05 §2.4.1, §4). Yazan: Claude Sonnet (kodu Neon yazdı; K20).
//
//  isci_gecikme_bagimsiz  sonucun değeri ve teslim adımı işçinin hızından bağımsız (yapay gecikmeli
//                         işçiyle aynı çıktı; hareketli araç, havada, çok sonar, tanı verisi)
//  isci_bariyer_hil       SIL/bariyerde `t_hazir` sınırında bekleme; HIL 1x'te beklememe, "geç"
//                         sayacı ve düşürme (korunum yasası); geç satır sonradan teslim edilmez
//  isci_yasam_dongusu     kapanış, yeniden kurulum, duraklatma, sıfırlama: asılı kalma yok (zaman sınırlı)
//  isci_ariza_tutarli     arıza enjeksiyonu (arm/disarm), `geri_al`/`bosalt` işçiyle tutarlı
//  (W5-sonar-isci-2: Ping1D'nin de işçide koşması için dört test daha; dosyanın sonunda)
//
// Süre sınırları geniş tutulmuştur (yüklü CI makinesinde yanlış alarm vermemek için); kesin eşitlik
// iddiaları (çıktı bayt eşitliği) süreye bağlı değildir.
#include "test_destek.hpp"

#include <chrono>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <future>
#include <initializer_list>
#include <memory>
#include <set>
#include <string>
#include <thread>
#include <vector>

namespace ida::sonar::test {

namespace {

using Saat = std::chrono::steady_clock;
using sensor::ArizaTuru;
using sensor::ZamanDeseniTuru;

double ms_olarak(Saat::time_point bas)
{
    return std::chrono::duration<double, std::milli>(Saat::now() - bas).count();
}

struct Teslim {
    SonarOlcumu o;
    std::uint64_t adim = 0;   // kaydın boşaltıldığı adım sınırı
};

struct Cikti {
    std::vector<Teslim> teslim;
    SonarSayaclari say;
    std::vector<double> adim_ms;   // her `adim` çağrısının duvar süresi (ms)
    double toplam_ms = 0.0;        // bütün adım çağrılarının toplamı
};

using OnAdim = std::function<void(std::uint64_t, SonarKumesi&)>;

struct KosuSecenek {
    bool geri_al = false;          // sunucunun düzeni: geri_al + sınırlı bosalt (sabit kapasite)
    bool adim_hizla = false;       // her adımı 1,25 ms'lik duvar saatine bağla (HIL 1x benzeri)
    OnAdim once;
    SonarKumesi* kume = nullptr;   // verilirse bu küme (kurulu) kullanılır
};

bool ayni_baslik(const OlcumBasligi& a, const OlcumBasligi& b)
{
    return a.sensor_id == b.sensor_id && a.tur == b.tur && a.inst == b.inst && a.seq == b.seq &&
           a.t_meas_ns == b.t_meas_ns && a.window_ns == b.window_ns && a.t_tx_ns == b.t_tx_ns &&
           a.t_hazir_ns == b.t_hazir_ns && a.t_teslim_ns == b.t_teslim_ns && a.flags == b.flags &&
           a.ariza_maskesi == b.ariza_maskesi && a.model_surumu == b.model_surumu;
}

bool ayni_tani(const ProfilTanisi& a, const ProfilTanisi& b)
{
    return a.ham == b.ham && a.yogunluk == b.yogunluk && a.isin == b.isin && a.isabet == b.isabet;
}

bool ayni_olcum(const SonarOlcumu& a, const SonarOlcumu& b)
{
    if (!ayni_baslik(a.hdr, b.hdr) || a.yuk.index() != b.yuk.index()) return false;
    if (const auto* p = std::get_if<Ping360Olcumu>(&a.yuk)) {
        const auto& q = std::get<Ping360Olcumu>(b.yuk);
        return p->data == q.data && p->angle_grad == q.angle_grad && p->n_samples == q.n_samples &&
               p->sample_period == q.sample_period && p->tx_duration_us == q.tx_duration_us &&
               p->tx_freq_khz == q.tx_freq_khz && p->gain == q.gain && p->ses_hizi_mps == q.ses_hizi_mps &&
               ayni_tani(p->tani, q.tani);
    }
    const auto& p = std::get<Ping1dOlcumu>(a.yuk);
    const auto& q = std::get<Ping1dOlcumu>(b.yuk);
    return p.distance == q.distance && p.scan_start == q.scan_start && p.scan_length == q.scan_length &&
           p.ping_number == q.ping_number && p.tx_offset_ns == q.tx_offset_ns && p.confidence == q.confidence &&
           p.profil == q.profil && ayni_tani(p.tani, q.tani);
}

bool ayni_cikti(const Cikti& a, const Cikti& b)
{
    if (a.teslim.size() != b.teslim.size()) return false;
    for (std::size_t i = 0; i < a.teslim.size(); ++i) {
        if (a.teslim[i].adim != b.teslim[i].adim || !ayni_olcum(a.teslim[i].o, b.teslim[i].o)) return false;
    }
    return true;
}

bool ayni_sayac(const SonarSayaclari& a, const SonarSayaclari& b)
{
    return a.uretilen == b.uretilen && a.kayip == b.kayip && a.kuyruk_tasma == b.kuyruk_tasma &&
           a.donma_onceki_cikti_yok == b.donma_onceki_cikti_yok && a.ping == b.ping && a.isin == b.isin &&
           a.havada == b.havada && a.tampon_yetersiz == b.tampon_yetersiz;
}

// Adım sınırı başına: (isteğe bağlı kullanıcı kancası) → adim → boşaltma (t_teslim ≤ t).
Cikti kos(const SonarKumesiAyari& a, const Yorunge& y, std::uint64_t adim_sayisi, KosuSecenek sec = {})
{
    Cikti c;
    SonarKumesi yerel;
    SonarKumesi& kume = sec.kume != nullptr ? *sec.kume : yerel;
    if (sec.kume == nullptr) {
        const KurulumSonucu r = kume.kur(a, havuz_sahnesi());
        if (!r.tamam) {
            std::printf("  kurulum başarısız: %s\n", r.hata.c_str());
            std::abort();
        }
    }
    std::vector<SonarOlcumu> v;
    v.reserve(kume.teslim_kapasitesi());
    const auto bas = Saat::now();
    for (std::uint64_t n = 0; n < adim_sayisi; ++n) {
        if (sec.adim_hizla) {
            std::this_thread::sleep_until(bas + std::chrono::nanoseconds(static_cast<std::int64_t>(n) * kAdim));
        }
        if (sec.once) sec.once(n, kume);
        const auto t0 = Saat::now();
        const AdimSonucu s = kume.adim(y(n), n);
        const double ms = ms_olarak(t0);
        c.adim_ms.push_back(ms);
        c.toplam_ms += ms;
        if (s != AdimSonucu::tamam) {
            std::printf("  adım %llu başarısız\n", static_cast<unsigned long long>(n));
            std::abort();
        }
        const std::int64_t t = static_cast<std::int64_t>(n) * kAdim;
        if (sec.geri_al) {
            kume.geri_al(v);
            kume.bosalt(t, v, kume.teslim_kapasitesi());
        } else {
            v.clear();
            kume.bosalt(t, v);
        }
        for (const SonarOlcumu& o : v) c.teslim.push_back(Teslim{o, n});   // kopya (geri_al tamponu alır)
    }
    c.say = kume.sayaclar();
    return c;
}

SonarAyari ping360_inst(const Ping360Yapilandirmasi& y, const char* ad, std::uint16_t kimlik, std::uint8_t inst)
{
    SonarAyari a = ping360(y, ad, kimlik);
    a.inst = inst;
    return a;
}

// Bir Ping1D + iki Ping360 (farklı yapılandırma ve montaj): her biri kendi akışlarıyla.
SonarKumesiAyari karisik(int gecikme_us, bool bekle, std::uint64_t tohum = 5)
{
    Ping1dYapilandirmasi w;
    SonarAyari a = ping360_inst(p360_yap(311), "p360a", 7, 0);
    std::get<Ping360Ayar>(a.ayar).gurultu_tabani = 1e-12;
    std::get<Ping360Ayar>(a.ayar).yakin_alan_genligi = 1e-9;
    SonarAyari b = ping360_inst(p360_yap(500, 600, 100, 300, 2), "p360b", 8, 1);
    b.montaj.yonelim = euler_q(0.0, 0.1, 0.5);
    auto k = kume_ayari({ping1d(w), a, b}, tohum);
    k.sade_isin_sayisi = 300;
    k.isci_yapay_gecikme_us = gecikme_us;
    k.isci_bekle = bekle;
    return k;
}

// Hareketli araç: poz her adımda değişir (iş paketi t_tx pozunu dondurmalıdır; işçi gecikse de
// sonuç `t_tx` pozunun sonucudur).
Yorunge hareketli(double z = 1.2)
{
    return [z](std::uint64_t n) {
        const double s = static_cast<double>(n);
        return durum(n, {5.0 + 0.004 * s, 1.0 - 0.002 * s, z}, euler_q(0.02, -0.01, 0.3 + 0.001 * s));
    };
}

// İlk Ping360 kaydı (sensor_id 7).
const Teslim* ilk_p360(const Cikti& c, std::uint16_t kimlik = 7)
{
    for (const Teslim& t : c.teslim) {
        if (t.o.hdr.sensor_id == kimlik) return &t;
    }
    return nullptr;
}

// Zaman sınırlı çalıştırma: asılı kalırsa (join/bekleme kilidi) süreci sonlandırır ve bildirir.
void sinirli(const char* ad, int saniye, const std::function<void()>& is)
{
    auto p = std::make_shared<std::promise<void>>();
    std::future<void> f = p->get_future();
    std::thread t([p, is]() {
        is();
        p->set_value();
    });
    if (f.wait_for(std::chrono::seconds(saniye)) != std::future_status::ready) {
        std::printf("  KALDI %s:%d: %s: %d sn içinde bitmedi (işçi asılı kaldı)\n", __FILE__, __LINE__, ad, saniye);
        std::fflush(stdout);
        std::_Exit(3);   // asılı iş parçacığına join yapılamaz
    }
    t.join();
}

}  // namespace

// (a) Sonucun değeri ve teslim adımı işçinin hızından bağımsızdır.
int test_isci_gecikme_bagimsiz()
{
    Denetci d;
    constexpr std::uint64_t kAdimSayisi = 360;
    // Referans: işçi gecikmesiz. Deney: her iş 3 ms ve 11 ms geç (11 ms > t_hazir penceresi: dünya
    // her seferinde işçiyi bekler, çıktı yine aynı olmalıdır).
    for (const bool hareket : {false, true}) {
        const Yorunge y = hareket ? hareketli() : durgun({5.0, 1.0, 1.2}, euler_q(0.02, -0.01, 0.3));
        const Cikti ref = kos(karisik(0, true), y, kAdimSayisi);
        DOGRULA(d, ref.teslim.size() > 60, "referans yeterli kayıt üretti");
        // (geri_al'sız düzende havuz tükenir: tampon_yetersiz beklenir ve işçi hızından bağımsız sayılır)
        DOGRULA(d, ref.say.kuyruk_tasma == 0, "referans: kuyruk taşmadı");
        for (const int gecikme : {3000, 11000}) {
            const Cikti c = kos(karisik(gecikme, true), y, kAdimSayisi);
            DOGRULA(d, ayni_cikti(ref, c), std::string("işçi ") + std::to_string(gecikme) +
                                               " µs geç: kayıtlar ve teslim adımları referansla aynı");
            DOGRULA(d, ayni_sayac(ref.say, c.say), "sayaçlar (ping, ışın, havada, kayıp, …) aynı");
            DOGRULA(d, c.say.sonar_gec == 0 && c.say.isci_kuyruk_dolu == 0, "bariyer kipinde geç/dolu sayacı 0");
            DOGRULA(d, c.say.isci_ping == ref.say.isci_ping && c.say.isci_ping > 20, "işçi aynı sayıda ping tamamladı");
            DOGRULA(d, c.say.isci_en_uzun_ns >= static_cast<std::int64_t>(gecikme) * 1000,
                    "işçi süresi ölçümü yapay gecikmeyi içerir");
        }
    }
    // Havada: ışın izlenmez (havada sayacı dünyada ping anında sayılır); sonuç yine gecikmeden bağımsız.
    {
        const Yorunge hava = durgun({5.0, 1.0, -0.5});
        const Cikti ref = kos(karisik(0, true), hava, 240);
        const Cikti c = kos(karisik(4000, true), hava, 240);
        DOGRULA(d, ayni_cikti(ref, c), "havada: gecikmeli işçiyle aynı çıktı");
        DOGRULA(d, ayni_sayac(ref.say, c.say), "havada: sayaçlar aynı");
        DOGRULA(d, ref.say.havada == ref.say.ping && ref.say.isin == 0, "havada: bütün pingler havada, ışın yok");
    }
    // Sayaçlar ping anında sayılır: koşunun son adımında toplanmamış ping de dahildir (işçisiz eski
    // akışla aynı kapanış satırı). Tek Ping360, 11 ms'lik pencerenin ortasında bitir.
    {
        auto a = kume_ayari({ping360(p360_yap(311))}, 3);
        a.sade_isin_sayisi = 300;
        a.isci_yapay_gecikme_us = 2000;
        const Cikti c = kos(a, durgun({5.0, 1.0, 1.2}), 5);   // ilk ping adım 0'da; adım 8'de teslim olurdu
        DOGRULA(d, c.say.ping == 1 && c.say.isin > 0 && c.say.uretilen == 0 && c.teslim.empty(),
                "bekleyen ping: ping ve ışın sayıldı, teslim yok");
    }
    return d.hata;
}

// (b) SIL/bariyer: t_hazir sınırında bekleme. HIL 1x: beklememe, geç sayacı, düşürme.
int test_isci_bariyer_hil()
{
    Denetci d;
    const Yorunge y = durgun({5.0, 1.0, 1.2}, euler_q(0.02, -0.01, 0.3));
    auto tek = [](int gecikme_us, bool bekle) {
        auto a = kume_ayari({ping360(p360_yap(311))}, 9);
        a.sade_isin_sayisi = 300;
        a.isci_yapay_gecikme_us = gecikme_us;
        a.isci_bekle = bekle;
        return a;
    };
    // --- Bariyer: işçi 80 ms; ilk kaydın t_hazir sınırındaki adım ≈ 80 ms bekler, öncekiler beklemez.
    {
        constexpr int kGecikmeUs = 80'000;
        const Cikti c = kos(tek(kGecikmeUs, true), y, 30);
        const Teslim* t = ilk_p360(c);
        DOGRULA(d, t != nullptr, "bariyer: ilk kayıt teslim edildi");
        if (t != nullptr) {
            const std::uint64_t nh = static_cast<std::uint64_t>(t->o.hdr.t_hazir_ns / kAdim);
            DOGRULA(d, nh >= 2 && nh < 30, "bariyer: t_hazir adımı makul");
            DOGRULA(d, t->adim == nh, "bariyer: kayıt t_hazir sınırında teslim edildi (işçiden bağımsız)");
            DOGRULA(d, t->o.hdr.t_teslim_ns >= t->o.hdr.t_hazir_ns, "bariyer: t_teslim ≥ t_hazir");
            const double bekleme = c.adim_ms[static_cast<std::size_t>(nh)];
            DOGRULA(d, bekleme >= 0.5 * kGecikmeUs / 1000.0,
                    "bariyer: dünya t_hazir sınırında işçiyi bekledi (adım " + std::to_string(bekleme) + " ms)");
            for (std::uint64_t n = 0; n < nh; ++n) {
                DOGRULA(d, c.adim_ms[static_cast<std::size_t>(n)] < 0.5 * kGecikmeUs / 1000.0,
                        "bariyer: t_hazir öncesi adımlar işçiyi beklemez");
            }
        }
        DOGRULA(d, c.say.sonar_gec == 0 && c.say.isci_kuyruk_dolu == 0, "bariyer: hiçbir satır geç sayılmadı");
    }
    // --- HIL 1x, kesin geç: işçi 300 ms, dünya 120 adımı (150 ms model) beklemeden koşar.
    {
        const Cikti ref = kos(tek(0, true), y, 120);   // aynı akış: işçi hızlı ve beklemeli
        const Cikti c = kos(tek(300'000, false), y, 120);
        double en_uzun = 0.0;
        for (const double ms : c.adim_ms) en_uzun = std::max(en_uzun, ms);
        DOGRULA(d, en_uzun < 100.0, "HIL 1x: hiçbir adım işçiyi beklemedi (en uzun " + std::to_string(en_uzun) + " ms)");
        DOGRULA(d, c.toplam_ms < 250.0, "HIL 1x: 120 adım bir işçi işinden (300 ms) kısa sürede bitti (" +
                                            std::to_string(c.toplam_ms) + " ms)");
        DOGRULA(d, c.say.sonar_gec >= 1, "HIL 1x: sonar_gec sayacı arttı");
        DOGRULA(d, c.say.isci_kuyruk_dolu >= 1, "HIL 1x: sonar başına 4 bekleyen iş sınırı doldu, sayıldı");
        DOGRULA(d, c.teslim.empty(), "HIL 1x: geç satır sonradan teslim edilmez (düşürülür)");
        // Korunum: her ping teslim edildi, geç düşürüldü, kuyruk dolu düşürüldü ya da bekliyor (≤ 1).
        const std::uint64_t hesap = c.teslim.size() + c.say.sonar_gec + c.say.isci_kuyruk_dolu;
        DOGRULA(d, c.say.ping >= hesap && c.say.ping - hesap <= 1u,
                "HIL 1x: ping = teslim + geç + dolu + (≤1 bekleyen) (ping " + std::to_string(c.say.ping) + ", hesap " +
                    std::to_string(hesap) + ")");
        // Ping temposu işçi hızından bağımsız: atılan ping sayısı ve ışın sayacı referansla aynı.
        DOGRULA(d, c.say.ping == ref.say.ping, "HIL 1x: ping temposu (atılan ping sayısı) işçi hızından bağımsız");
    }
    // --- HIL 1x, gerçek zamana bağlı dünya: işçi 2 ms, pencere ≈ 10 ms. Teslim edilenler bariyer
    // referansıyla bayt bayt aynıdır (başlık dahil: t_hazir, t_teslim); yük korunum yasası geçerli.
    {
        const Cikti ref = kos(tek(0, true), y, 400);
        KosuSecenek s;
        s.adim_hizla = true;
        const Cikti c = kos(tek(2000, false), y, 400, s);
        std::size_t eslesen = 0;
        for (const Teslim& t : c.teslim) {
            const Teslim* r = nullptr;
            for (const Teslim& x : ref.teslim) {
                if (x.o.hdr.seq == t.o.hdr.seq) r = &x;
            }
            DOGRULA(d, r != nullptr && r->adim == t.adim && ayni_olcum(r->o, t.o),
                    "HIL 1x: zamanında teslim edilen satır bariyer referansıyla aynı (seq " +
                        std::to_string(t.o.hdr.seq) + ")");
            if (r != nullptr) ++eslesen;
        }
        double en_uzun = 0.0;
        for (const double ms : c.adim_ms) en_uzun = std::max(en_uzun, ms);
        DOGRULA(d, en_uzun < 100.0, "HIL 1x (gerçek zaman): hiçbir adım işçiyi beklemedi");
        const std::uint64_t hesap = c.teslim.size() + c.say.sonar_gec + c.say.isci_kuyruk_dolu;
        DOGRULA(d, c.say.ping >= hesap && c.say.ping - hesap <= 1u, "HIL 1x (gerçek zaman): korunum yasası");
        DOGRULA(d, c.teslim.size() + c.say.sonar_gec >= 1, "HIL 1x (gerçek zaman): satır üretildi");
        std::printf("  HIL 1x gerçek zaman: ping %llu, teslim %zu, geç %llu, dolu %llu, eşleşen %zu\n",
                    static_cast<unsigned long long>(c.say.ping), c.teslim.size(),
                    static_cast<unsigned long long>(c.say.sonar_gec),
                    static_cast<unsigned long long>(c.say.isci_kuyruk_dolu), eslesen);
    }
    return d.hata;
}

// (c) Kapanış, yeniden kurulum, duraklatma ve sıfırlamada işçi temiz durur; asılı kalma yok.
int test_isci_yasam_dongusu()
{
    Denetci d;
    const Yorunge y = hareketli();

    // C1: iş sürerken yıkım. Üç Ping360 aynı adımda ping atar; işçi her işte 100 ms uyur; küme hemen
    // yıkılır. Yıkıcı en çok bir işi (100 ms) bitirip döner; kuyruktaki işler atılır.
    sinirli("C1 iş sürerken yıkım", 20, [&]() {
        auto a = kume_ayari({ping360_inst(p360_yap(311), "a", 7, 0), ping360_inst(p360_yap(311), "b", 8, 1),
                             ping360_inst(p360_yap(311), "c", 9, 2)},
                            1);
        a.sade_isin_sayisi = 300;
        a.isci_yapay_gecikme_us = 100'000;
        const auto bas = Saat::now();
        {
            SonarKumesi k;
            if (!k.kur(a, havuz_sahnesi()).tamam) std::abort();
            if (k.adim(y(0), 0) != AdimSonucu::tamam) std::abort();
            if (k.adim(y(1), 1) != AdimSonucu::tamam) std::abort();
        }
        const double ms = ms_olarak(bas);
        DOGRULA(d, ms < 3000.0, "C1: yıkım üç işi beklemeden döndü (" + std::to_string(ms) + " ms)");
    });

    // C2: yeniden kurulum. Aynı nesnede `kur` iki kez; ikincisi iş sürerken. İkinci koşu taze bir
    // nesnedeki koşuyla aynı olmalıdır (sıfırlama: eski işçi tamamen durdu, durum sızmadı).
    sinirli("C2 yeniden kurulum", 30, [&]() {
        const SonarKumesiAyari a = karisik(5000, true);
        const Cikti taze = kos(a, y, 200);
        SonarKumesi k;
        if (!k.kur(a, havuz_sahnesi()).tamam) std::abort();
        for (std::uint64_t n = 0; n < 5; ++n) {
            if (k.adim(y(n), n) != AdimSonucu::tamam) std::abort();   // işler uçuşta
        }
        if (!k.kur(a, havuz_sahnesi()).tamam) std::abort();   // yeniden kur: eski işçi join edilir
        KosuSecenek s;
        s.kume = &k;
        const Cikti yeni = kos(a, y, 200, s);
        DOGRULA(d, ayni_cikti(taze, yeni), "C2: yeniden kurulan küme taze kümeyle aynı çıktıyı verir");
        DOGRULA(d, ayni_sayac(taze.say, yeni.say), "C2: sayaçlar aynı");
    });

    // C3: başarısız kurulum sonrası: küme kurulmadı, adım reddedilir, sonraki başarılı kurulum çalışır.
    sinirli("C3 başarısız kurulum", 20, [&]() {
        SonarKumesi k;
        auto kotu = karisik(1000, true);
        kotu.sade_isin_sayisi = 0;   // geçersiz
        DOGRULA(d, !k.kur(kotu, havuz_sahnesi()).tamam && !k.kuruldu(), "C3: geçersiz ayar reddedildi");
        DOGRULA(d, k.adim(y(0), 0) == AdimSonucu::kurulmadi, "C3: kurulmamış küme adımı reddeder");
        const SonarKumesiAyari a = karisik(0, true);
        DOGRULA(d, k.kur(a, havuz_sahnesi()).tamam && k.kuruldu(), "C3: sonraki geçerli kurulum çalışır");
        KosuSecenek s;
        s.kume = &k;
        const Cikti c = kos(a, y, 120, s);
        const Cikti taze = kos(a, y, 120);
        DOGRULA(d, ayni_cikti(c, taze), "C3: reddedilen kurulumdan sonra çıktı taze kümeyle aynı");
    });

    // C4: duraklatma. Dünya adımlamayı iş sürerken ve t_hazir sınırından hemen önce keser (30 ms);
    // işçi işi bitirip bekler; sonuç kesintisiz koşuyla aynıdır.
    sinirli("C4 duraklatma", 30, [&]() {
        const SonarKumesiAyari a = karisik(6000, true);
        const Cikti kesintisiz = kos(a, y, 240);
        KosuSecenek s;
        s.once = [](std::uint64_t n, SonarKumesi&) {
            if (n == 2 || n == 7 || n == 8 || n == 100 || n == 101) {
                std::this_thread::sleep_for(std::chrono::milliseconds(30));
            }
        };
        const Cikti duraklamali = kos(a, y, 240, s);
        DOGRULA(d, ayni_cikti(kesintisiz, duraklamali), "C4: duraklatma çıktıyı değiştirmez");
        DOGRULA(d, ayni_sayac(kesintisiz.say, duraklamali.say), "C4: sayaçlar aynı");
    });

    // C5: çok sayıda kur/adımla/yık turu (nadir yarış ve asılı kalma yakalamak için).
    sinirli("C5 kur-yık turları", 60, [&]() {
        for (int tur = 0; tur < 40; ++tur) {
            auto a = karisik(tur % 3 == 0 ? 500 : 0, true, static_cast<std::uint64_t>(tur));
            SonarKumesi k;
            if (!k.kur(a, havuz_sahnesi()).tamam) std::abort();
            const std::uint64_t adim = static_cast<std::uint64_t>(5 + tur % 17);
            for (std::uint64_t n = 0; n < adim; ++n) {
                if (k.adim(y(n), n) != AdimSonucu::tamam) std::abort();
            }
        }
    });

    // C6: Ping360 yok ya da devre dışı: işçi başlamaz; küme normal çalışır.
    sinirli("C6 işçisiz küme", 20, [&]() {
        Ping1dYapilandirmasi w;
        auto a = kume_ayari({ping1d(w)}, 2);
        a.sade_isin_sayisi = 300;
        const Cikti c1 = kos(a, y, 200);
        DOGRULA(d, !c1.teslim.empty() && c1.say.isci_ping == 0, "C6: yalnız Ping1D: kayıt var, işçi işi yok");
        SonarAyari kapali = ping360_inst(p360_yap(311), "kapali", 7, 0);
        kapali.etkin = false;
        auto b = kume_ayari({ping1d(w), kapali}, 2);
        b.sade_isin_sayisi = 300;
        const Cikti c2 = kos(b, y, 200);
        DOGRULA(d, ayni_cikti(c1, c2) && c2.say.isci_ping == 0, "C6: devre dışı Ping360 işçi başlatmaz");
    });
    return d.hata;
}

// (d) Arıza enjeksiyonu ve geri_al/bosalt işçiyle tutarlı.
int test_isci_ariza_tutarli()
{
    Denetci d;
    const Yorunge y = hareketli();
    constexpr std::uint64_t kAdimSayisi = 480;
    constexpr std::int64_t kBas = 100'000'000;
    constexpr std::int64_t kSure = 150'000'000;

    auto ariza = [](const char* kimlik, ArizaTuru tur, std::int64_t bas, std::int64_t sure) {
        SensorArizasi f;
        f.kimlik = kimlik;
        f.hedef = "p360a";
        f.tur = tur;
        f.zaman_ns = bas;
        f.sure_ns = sure;
        return f;
    };
    struct Durum {
        const char* ad;
        SensorArizasi f;
    };
    std::vector<Durum> durumlar;
    durumlar.push_back({"kayıp", ariza("k", ArizaTuru::kayip, kBas, kSure)});
    durumlar.push_back({"donma", ariza("d", ArizaTuru::donma, kBas, kSure)});
    durumlar.push_back({"donma_zaman_damgası", ariza("dz", ArizaTuru::donma_zaman_damgasi, kBas, kSure)});
    durumlar.push_back({"yanlış_geçerlilik", ariza("g", ArizaTuru::yanlis_gecerlilik, kBas, kSure)});
    durumlar.push_back({"kendini_bildiren", ariza("b", ArizaTuru::kendini_bildiren, kBas, kSure)});
    {
        SensorArizasi f = ariza("gt", ArizaTuru::gec_teslim, kBas, kSure);
        f.siddet.gecikme_ns = 20'000'000;
        f.siddet.titresim_ns = 3'000'000;
        f.sira_boz = true;
        durumlar.push_back({"geç_teslim", f});
    }
    {
        SensorArizasi f = ariza("bk", ArizaTuru::kayip, kBas, 0);
        f.zaman_deseni.tur = ZamanDeseniTuru::bernoulli;
        f.zaman_deseni.p = 0.4;
        durumlar.push_back({"bernoulli_kayıp", f});
    }
    {
        SensorArizasi f = ariza("ge", ArizaTuru::kayip, kBas, 0);
        f.zaman_deseni.tur = ZamanDeseniTuru::gilbert_elliott;
        f.zaman_deseni.t_iyi_ns = 30'000'000;
        f.zaman_deseni.t_kotu_ns = 20'000'000;
        durumlar.push_back({"gilbert_elliott_kayıp", f});
    }

    for (const Durum& u : durumlar) {
        OnAdim kur_ariza = [&u](std::uint64_t n, SonarKumesi& k) {
            if (n == 0) {
                const ArmSonucu r = k.arm(u.f);
                if (!r.tamam) {
                    std::printf("  arm reddi (%s): %s\n", u.ad, r.hata.c_str());
                    std::abort();
                }
            }
        };
        KosuSecenek s0;
        s0.once = kur_ariza;
        const Cikti ref = kos(karisik(0, true), y, kAdimSayisi, s0);
        KosuSecenek s1;
        s1.once = kur_ariza;
        const Cikti c = kos(karisik(2500, true), y, kAdimSayisi, s1);
        DOGRULA(d, ayni_cikti(ref, c), std::string("arıza ") + u.ad + ": gecikmeli işçiyle aynı çıktı");
        DOGRULA(d, ayni_sayac(ref.say, c.say), std::string("arıza ") + u.ad + ": sayaçlar aynı");
        bool maskeli = false;
        for (const Teslim& t : c.teslim) {
            if (t.o.hdr.sensor_id == 7 && t.o.hdr.ariza_maskesi != 0) maskeli = true;
        }
        DOGRULA(d, maskeli || u.f.tur == ArizaTuru::kayip, std::string("arıza ") + u.ad + ": etkisi gözlendi");
    }

    // İş uçuştayken arm ve disarm: arıza başlangıcı `arm` çağrısının ilk sınırıdır, işçinin hızı
    // bunu kaydıramaz; disarm sonrası kayıtlar temel davranışa döner.
    {
        const SensorArizasi f = ariza("arm_ortada", ArizaTuru::kayip, 0, 0);
        ArizaTutamaci tut = 0;
        OnAdim once = [&f, &tut](std::uint64_t n, SonarKumesi& k) {
            if (n == 203) {   // bir ping uçuşta (t_hazir'ına kadar işçide)
                const ArmSonucu r = k.arm(f);
                if (!r.tamam) std::abort();
                tut = r.tutamac;
            }
            if (n == 330) {
                if (!k.disarm(tut)) std::abort();
            }
        };
        KosuSecenek s0, s1;
        s0.once = once;
        s1.once = once;
        const Cikti ref = kos(karisik(0, true), y, kAdimSayisi, s0);
        const Cikti c = kos(karisik(4000, true), y, kAdimSayisi, s1);
        DOGRULA(d, ayni_cikti(ref, c) && ayni_sayac(ref.say, c.say), "arm/disarm uçuştaki işle: çıktı işçi hızından bağımsız");
        DOGRULA(d, c.say.kayip > 0, "arm/disarm: kayıp arızası kayıt düşürdü");
    }

    // geri_al + sınırlı bosalt (sunucunun düzeni): tampon havuzu işçiyle tutarlı. Havuz boşalmaz
    // (tampon_yetersiz == 0: dünya iş parçacığında ayırma yok), kuyruk taşmaz, çıktı aynı.
    {
        KosuSecenek g0, g1;
        g0.geri_al = true;
        g1.geri_al = true;
        const Cikti ref = kos(karisik(0, true), y, 600, g0);
        const Cikti c = kos(karisik(2500, true), y, 600, g1);
        const Cikti duz = kos(karisik(0, true), y, 600);   // geri_al'sız düzen: aynı içerik
        DOGRULA(d, ayni_cikti(ref, c) && ayni_sayac(ref.say, c.say), "geri_al/bosalt: işçi hızından bağımsız");
        DOGRULA(d, ayni_cikti(ref, duz), "geri_al/bosalt: tampon geri dönüşü içeriği bozmaz");
        DOGRULA(d, c.say.tampon_yetersiz == 0 && c.say.kuyruk_tasma == 0,
                "geri_al/bosalt: havuz boşalmadı, kuyruk taşmadı (tampon_yetersiz " +
                    std::to_string(c.say.tampon_yetersiz) + ")");
        DOGRULA(d, c.teslim.size() > 100, "geri_al/bosalt: yeterli kayıt");
    }

    // HIL 1x + arıza: geç düşürme ile arıza zinciri bir arada; dünya asılmaz, korunum yasası geçerli
    // (kayıp arızası da kalemdir) ve tamponlar havuza döner.
    {
        const SensorArizasi f = ariza("hil_kayip", ArizaTuru::kayip, kBas, kSure);
        KosuSecenek s;
        s.geri_al = true;
        s.once = [&f](std::uint64_t n, SonarKumesi& k) {
            if (n == 0 && !k.arm(f).tamam) std::abort();
        };
        const Cikti c = kos(karisik(80'000, false), y, 300, s);
        double en_uzun = 0.0;
        for (const double ms : c.adim_ms) en_uzun = std::max(en_uzun, ms);
        DOGRULA(d, en_uzun < 100.0, "HIL 1x + arıza: dünya işçiyi beklemedi");
        DOGRULA(d, c.say.sonar_gec >= 1, "HIL 1x + arıza: geç sayacı arttı");
        DOGRULA(d, c.say.tampon_yetersiz == 0, "HIL 1x + arıza: havuz boşalmadı");
    }
    return d.hata;
}

// ====================================================================================
// W5-sonar-isci-2: Ping1D de ortak işçide. Yazan: Claude Sonnet (kodu Sol yazdı; K20).
//
//  isci_p1d_gecikme_bagimsiz  Ping1D + Ping360 birlikte: işçi hızından bağımsız çıktı ve sayaç; Ping1D'nin
//                             çıktısı Ping360 işlerinden bağımsız; otomatik menzil ve havada kolu etkin
//  isci_p1d_bariyer_hil       bariyer: Ping1D `t_hazir` sınırında beklenir; iki tür aynı sınırdaysa ikisi de
//                             beklenir; HIL 1x: beklenmez, "geç" ve "dolu" sayaçları; otomatik menzil geç
//                             satırda pencereyi değiştirmez; gerçek zamanda teslim edilenler referansla aynı
//  isci_havuz_siniri          tampon havuzu: kurala uyan kullanıcıda hiç tükenmez; kural dışı kullanıcıda
//                             SIL'de kayıt düşmez (belirlenimcilik), HIL 1x'te düşer ve sayılır
//  isci_p1d_yasam_ariza       Ping1D ile yıkım, yeniden kurulum, duraklatma, kur/yık turları, arıza
//                             türleri, arm/disarm, HIL 1x + arıza
// ====================================================================================
namespace {

// İki Ping1D (biri otomatik menzil, biri sabit pencere; farklı ping aralığı) ve isteğe bağlı iki Ping360.
SonarKumesiAyari p1d_kume(int gecikme_us, bool bekle, bool p360_ekle, std::uint64_t tohum = 11)
{
    Ping1dYapilandirmasi oto;   // otomatik menzil; ilk pencere 0–5 m
    Ping1dYapilandirmasi sabit;
    sabit.scan_start = 0.5;
    sabit.scan_length = 4.0;
    sabit.otomatik = false;
    SonarAyari a = ping1d(oto, "p1da", 6);
    a.inst = 0;
    std::get<Ping1dAyar>(a.ayar).ping_araligi_ns = 20'000'000;
    SonarAyari b = ping1d(sabit, "p1db", 5);
    b.inst = 1;
    b.montaj.yonelim = euler_q(0.0, 0.1, 0.0);
    std::get<Ping1dAyar>(b.ayar).ping_araligi_ns = 30'000'000;
    std::vector<SonarAyari> s{a, b};
    if (p360_ekle) {
        s.push_back(ping360_inst(p360_yap(311), "p360a", 7, 0));
        s.push_back(ping360_inst(p360_yap(500, 600, 100, 300, 2), "p360b", 8, 1));
    }
    auto k = kume_ayari(std::move(s), tohum);
    k.sade_isin_sayisi = 300;
    k.isci_yapay_gecikme_us = gecikme_us;
    k.isci_bekle = bekle;
    return k;
}

// Tek Ping1D (otomatik ya da sabit pencere); `ping_araligi_ns` küçüktür: ping tempoyu pencere belirler.
SonarKumesiAyari tek_p1d(int gecikme_us, bool bekle, bool otomatik, std::int64_t aralik_ns = 1'000'000)
{
    Ping1dYapilandirmasi w;
    w.otomatik = otomatik;
    SonarAyari a = ping1d(w);
    std::get<Ping1dAyar>(a.ayar).ping_araligi_ns = aralik_ns;
    auto k = kume_ayari({a}, 21);
    k.sade_isin_sayisi = 300;
    k.isci_yapay_gecikme_us = gecikme_us;
    k.isci_bekle = bekle;
    return k;
}

// Taban yaklaşır (otomatik pencere küçülür), sonra araç sudan çıkar (eko yok: pencere büyür), sonra yine suda.
Yorunge dal_cik()
{
    return [](std::uint64_t n) {
        const double s = static_cast<double>(n);
        double z = 0.0;
        if (n < 160) {
            z = 0.6 + 0.012 * s;
        } else if (n < 240) {
            z = -0.5;
        } else {
            z = 1.0 + 0.004 * (s - 240.0);
        }
        return durum(n, {5.0 + 0.003 * s, 1.0, z}, euler_q(0.02, -0.01, 0.3));
    };
}

// Seçilen sensör kimliklerinin kayıtları (sırayla).
std::vector<const Teslim*> kimlikli(const Cikti& c, std::initializer_list<std::uint16_t> kimlikler)
{
    std::vector<const Teslim*> v;
    for (const Teslim& t : c.teslim) {
        for (const std::uint16_t k : kimlikler) {
            if (t.o.hdr.sensor_id == k) v.push_back(&t);
        }
    }
    return v;
}

bool ayni_alt(const Cikti& a, const Cikti& b, std::initializer_list<std::uint16_t> kimlikler)
{
    const auto x = kimlikli(a, kimlikler);
    const auto y = kimlikli(b, kimlikler);
    if (x.size() != y.size()) return false;
    for (std::size_t i = 0; i < x.size(); ++i) {
        if (x[i]->adim != y[i]->adim || !ayni_olcum(x[i]->o, y[i]->o)) return false;
    }
    return true;
}

double en_uzun_adim(const Cikti& c)
{
    double e = 0.0;
    for (const double ms : c.adim_ms) e = std::max(e, ms);
    return e;
}

// En çok sonar (4 Ping1D + 4 Ping360), çok kayıt üreten kısa pencereler.
SonarKumesiAyari en_kotu_kume(bool bekle, bool tani)
{
    std::vector<SonarAyari> s;
    for (std::uint8_t i = 0; i < 4; ++i) {
        Ping1dYapilandirmasi w;
        w.scan_length = 0.6;
        w.otomatik = false;
        SonarAyari a = ping1d(w, "q1d" + std::to_string(i), static_cast<std::uint16_t>(20 + i));
        a.inst = i;
        std::get<Ping1dAyar>(a.ayar).ping_araligi_ns = 1'000'000;
        s.push_back(a);
        s.push_back(ping360_inst(p360_yap(100, 200), ("q360" + std::to_string(i)).c_str(), static_cast<std::uint16_t>(30 + i), i));
    }
    auto k = kume_ayari(std::move(s), 31);
    k.sade_isin_sayisi = 100;
    k.tani = tani;
    k.isci_bekle = bekle;
    return k;
}

}  // namespace

// (e) Ping1D: sonucun değeri, teslim adımı ve sayaçlar işçinin hızından bağımsızdır (Ping360 ile birlikte).
int test_isci_p1d_gecikme_bagimsiz()
{
    Denetci d;
    constexpr std::uint64_t kN = 480;
    const Yorunge y = dal_cik();
    const Cikti ref = kos(p1d_kume(0, true, true), y, kN);
    DOGRULA(d, ref.teslim.size() > 60, "referans yeterli kayıt üretti");
    // Duyarlılık: otomatik menzil gerçekten değişti (en az 4 farklı pencere), eko bulundu, havada kolu işledi.
    {
        std::set<float> pencereler;
        std::size_t ekolu = 0;
        for (const Teslim* t : kimlikli(ref, {6})) {
            pencereler.insert(p1d(t->o).scan_length);
            if (p1d(t->o).distance > 0.0f) ++ekolu;
        }
        DOGRULA(d, pencereler.size() >= 4, "referans: otomatik pencere değişti (" + std::to_string(pencereler.size()) + " farklı)");
        std::printf("  Ping1D referans: %zu kayıt, %zu farklı pencere, %zu ekolu; ping %llu, havada %llu\n", ref.teslim.size(),
                    pencereler.size(), ekolu, static_cast<unsigned long long>(ref.say.ping),
                    static_cast<unsigned long long>(ref.say.havada));
        DOGRULA(d, ekolu >= 5, "referans: eko bulundu");
        DOGRULA(d, ref.say.havada > 0 && ref.say.isin > 0, "referans: havada ve suda pingler var");
        DOGRULA(d, ref.say.sonar_gec == 0 && ref.say.isci_kuyruk_dolu == 0 && ref.say.tampon_yetersiz == 0,
                "referans: geç/dolu/tampon sayaçları 0");
    }
    const Cikti yalniz = kos(p1d_kume(0, true, false), y, kN);   // Ping360 işi yok (yalnız iki Ping1D)
    for (const int gecikme : {500, 3000, 11000}) {
        const Cikti c = kos(p1d_kume(gecikme, true, true), y, kN);
        DOGRULA(d, ayni_cikti(ref, c), std::string("işçi ") + std::to_string(gecikme) +
                                           " µs geç: kayıtlar ve teslim adımları referansla aynı");
        DOGRULA(d, ayni_sayac(ref.say, c.say), "sayaçlar (ping, ışın, havada, kayıp, …) aynı");
        DOGRULA(d, c.say.sonar_gec == 0 && c.say.isci_kuyruk_dolu == 0, "bariyer kipinde geç/dolu sayacı 0");
        DOGRULA(d, c.say.bariyer_bekleme > 0 && c.say.bariyer_bekleme_ns > 0,
                "bariyer: dünya işçiyi bekledi ve süre ölçüldü");
        // Ping1D'nin çıktısı Ping360 işlerinden ve onların işçi sırasından bağımsız: yalnız Ping1D'li
        // (Ping360'sız, gecikmesiz) kümeyle aynı.
        DOGRULA(d, ayni_alt(yalniz, c, {5, 6}), "Ping1D çıktısı Ping360 işlerinden bağımsız (gecikme " + std::to_string(gecikme) + ")");
    }
    // Sayaçlar ping anında sayılır: koşunun sonunda toplanmamış Ping1D pingi de dahildir. 5 m pencere
    // 6,7 ms; adım 2'de bırakılan ping henüz teslim edilmemiştir.
    {
        auto a = tek_p1d(3000, true, true, 50'000'000);
        const Cikti c = kos(a, durgun({5.0, 1.0, 1.2}), 3);
        DOGRULA(d, c.say.ping == 1 && c.say.isin > 0 && c.say.havada == 0 && c.say.uretilen == 0 && c.teslim.empty(),
                "bekleyen Ping1D: ping ve ışın sayıldı, teslim yok");
        const Cikti h = kos(a, durgun({5.0, 1.0, -0.5}), 3);
        DOGRULA(d, h.say.ping == 1 && h.say.isin == 0 && h.say.havada == 1 && h.teslim.empty(),
                "bekleyen havadaki Ping1D: havada sayıldı, ışın yok");
    }
    return d.hata;
}

// (f) Bariyer ve HIL 1x: Ping1D, otomatik menzil, iki türün aynı sınırda bitmesi.
int test_isci_p1d_bariyer_hil()
{
    Denetci d;
    const Yorunge y = durgun({5.0, 1.0, 1.2}, euler_q(0.02, -0.01, 0.3));
    // --- Bariyer, tek Ping1D: işçi 80 ms; kayıt t_hazir sınırında teslim edilir ve dünya orada bekler.
    {
        constexpr int kGecikmeUs = 80'000;
        const Cikti c = kos(tek_p1d(kGecikmeUs, true, true, 50'000'000), y, 30);
        const auto k = kimlikli(c, {6});
        DOGRULA(d, !k.empty(), "bariyer: Ping1D kaydı teslim edildi");
        if (!k.empty()) {
            const Teslim* t = k.front();
            const std::uint64_t nh = static_cast<std::uint64_t>(t->o.hdr.t_hazir_ns / kAdim);
            DOGRULA(d, nh >= 2 && nh < 30, "bariyer: t_hazir adımı makul");
            DOGRULA(d, t->adim == nh, "bariyer: kayıt t_hazir sınırında teslim edildi (işçiden bağımsız)");
            DOGRULA(d, c.adim_ms[static_cast<std::size_t>(nh)] >= 0.5 * kGecikmeUs / 1000.0,
                    "bariyer: dünya t_hazir sınırında Ping1D işçisini bekledi");
            for (std::uint64_t n = 0; n < nh; ++n) {
                DOGRULA(d, c.adim_ms[static_cast<std::size_t>(n)] < 0.5 * kGecikmeUs / 1000.0,
                        "bariyer: t_hazir öncesi adımlar işçiyi beklemez");
            }
        }
        DOGRULA(d, c.say.bariyer_bekleme == 1 && static_cast<double>(c.say.bariyer_bekleme_ns) >= 0.5 * kGecikmeUs * 1000.0,
                "bariyer: bekleme sayacı ve süresi ölçüldü");
        DOGRULA(d, c.say.sonar_gec == 0 && c.say.isci_kuyruk_dolu == 0, "bariyer: geç/dolu sayacı 0");
    }
    // --- Bariyer, iki tür aynı sınırda: Ping1D (7 m: 9,33 ms) ve Ping360 (311: 9,33 ms) ikisi de adım 8'de
    // (10 ms) toplanır; tek işçi ikisini sırayla koşturur (2 × 40 ms), dünya ikisini de bekler.
    {
        constexpr int kGecikmeUs = 40'000;
        Ping1dYapilandirmasi w;
        w.scan_length = 7.0;
        w.otomatik = false;
        auto a = kume_ayari({ping1d(w), ping360(p360_yap(311), "p360", 7)}, 5);
        a.sade_isin_sayisi = 300;
        a.isci_yapay_gecikme_us = kGecikmeUs;
        const Cikti c = kos(a, y, 30);
        const auto k1 = kimlikli(c, {6});
        const auto k2 = kimlikli(c, {7});
        DOGRULA(d, !k1.empty() && !k2.empty(), "iki tür: ikisi de teslim edildi");
        if (!k1.empty() && !k2.empty()) {
            const std::uint64_t n1 = static_cast<std::uint64_t>(k1.front()->o.hdr.t_hazir_ns / kAdim);
            const std::uint64_t n2 = static_cast<std::uint64_t>(k2.front()->o.hdr.t_hazir_ns / kAdim);
            DOGRULA(d, n1 == n2 && n1 >= 2 && n1 < 30, "iki tür: t_hazir sınırları aynı (" + std::to_string(n1) + ", " + std::to_string(n2) + ")");
            DOGRULA(d, k1.front()->adim == n1 && k2.front()->adim == n2, "iki tür: ikisi de t_hazir sınırında teslim edildi");
            DOGRULA(d, c.adim_ms[static_cast<std::size_t>(n1)] >= 1.5 * kGecikmeUs / 1000.0,
                    "iki tür: dünya aynı sınırda iki işi de bekledi (adım " + std::to_string(c.adim_ms[static_cast<std::size_t>(n1)]) + " ms)");
            for (std::uint64_t n = 0; n < n1; ++n) {
                DOGRULA(d, c.adim_ms[static_cast<std::size_t>(n)] < 0.5 * kGecikmeUs / 1000.0,
                        "iki tür: t_hazir öncesi adımlar beklemez");
            }
        }
    }
    // --- HIL 1x, kesin geç (tek Ping1D, 300 ms işçi): dünya beklemez, geç ve dolu sayılır, satır düşer.
    {
        const Cikti c = kos(tek_p1d(300'000, false, false, 50'000'000), y, 600);
        DOGRULA(d, en_uzun_adim(c) < 100.0, "HIL 1x Ping1D: hiçbir adım işçiyi beklemedi (en uzun " + std::to_string(en_uzun_adim(c)) + " ms)");
        DOGRULA(d, c.toplam_ms < 250.0, "HIL 1x Ping1D: 600 adım bir işçi işinden kısa sürede bitti (" + std::to_string(c.toplam_ms) + " ms)");
        DOGRULA(d, c.say.sonar_gec >= 1, "HIL 1x Ping1D: sonar_gec sayacı arttı");
        DOGRULA(d, c.say.isci_kuyruk_dolu >= 1, "HIL 1x Ping1D: 4 bekleyen iş sınırı doldu, sayıldı");
        DOGRULA(d, c.teslim.empty(), "HIL 1x Ping1D: geç satır sonradan teslim edilmez");
        const std::uint64_t hesap = c.teslim.size() + c.say.sonar_gec + c.say.isci_kuyruk_dolu;
        DOGRULA(d, c.say.ping >= hesap && c.say.ping - hesap <= 1u,
                "HIL 1x Ping1D: ping = teslim + geç + dolu + (≤1 bekleyen) (ping " + std::to_string(c.say.ping) + ", hesap " +
                    std::to_string(hesap) + ")");
        DOGRULA(d, c.say.bariyer_bekleme == 0, "HIL 1x: bariyer bekleme sayacı 0");
    }
    // --- HIL 1x, iki tür birlikte, işçi 80 ms: Ping1D'nin ardındaki Ping360 işi de dünyayı bekletmez.
    {
        const Cikti c = kos(p1d_kume(80'000, false, true), dal_cik(), 360);
        DOGRULA(d, en_uzun_adim(c) < 100.0, "HIL 1x Ping1D + Ping360: hiçbir adım işçiyi beklemedi");
        DOGRULA(d, c.say.sonar_gec >= 1, "HIL 1x Ping1D + Ping360: geç sayacı arttı");
    }
    // --- Otomatik menzil, geç satırda: geç ya da düşürülen satır pencereyi değiştirmez. Ping aralığı 1 ms
    // olduğundan ping tempoyu pencere (dinleme süresi) belirler; toplam ping sayısı pencerenin izidir.
    //   A: bariyer, otomatik (pencere tabana göre küçülür)   B: bariyer, sabit 5 m
    //   C: HIL 1x, otomatik, bütün satırlar geç (pencere 5 m'de kalmalı) → B ile aynı tempo
    {
        const Yorunge taban = durgun({5.0, 1.0, 1.2});
        constexpr std::uint64_t kN = 600;
        const Cikti a = kos(tek_p1d(0, true, true), taban, kN);
        const Cikti b = kos(tek_p1d(0, true, false), taban, kN);
        const Cikti c = kos(tek_p1d(300'000, false, true), taban, kN);
        DOGRULA(d, a.say.ping > b.say.ping + 20, "oto menzil: pencere küçüldü, ping daha sık (A " + std::to_string(a.say.ping) +
                                                      ", B " + std::to_string(b.say.ping) + ")");
        DOGRULA(d, c.say.ping == b.say.ping,
                "oto menzil: geç satırlarda pencere değişmedi (C " + std::to_string(c.say.ping) + ", B " + std::to_string(b.say.ping) + ")");
        DOGRULA(d, c.say.sonar_gec >= 1, "oto menzil: geç satır oluştu");
        // Teslim edilen son pencere: A'da küçük (≈ 1,5 · 1,8 m), B'de 5 m.
        const auto ka = kimlikli(a, {6});
        const auto kb = kimlikli(b, {6});
        DOGRULA(d, !ka.empty() && !kb.empty() && p1d(ka.back()->o).scan_length < 3.5f && p1d(kb.back()->o).scan_length == 5.0f,
                "oto menzil: bariyerde pencere tabana göre ayarlandı, sabit pencere 5 m");
        std::printf("  oto menzil: ping A %llu, B %llu, C %llu; geç(C) %llu, dolu(C) %llu\n", static_cast<unsigned long long>(a.say.ping),
                    static_cast<unsigned long long>(b.say.ping), static_cast<unsigned long long>(c.say.ping),
                    static_cast<unsigned long long>(c.say.sonar_gec), static_cast<unsigned long long>(c.say.isci_kuyruk_dolu));
    }
    // --- HIL 1x, gerçek zamana bağlı dünya (sabit pencere; işçi 1 ms): teslim edilenler bariyer referansıyla
    // bayt bayt aynıdır; korunum yasası geçerlidir.
    {
        const Cikti ref = kos(tek_p1d(0, true, false, 20'000'000), y, 400);
        KosuSecenek s;
        s.adim_hizla = true;
        const Cikti c = kos(tek_p1d(1000, false, false, 20'000'000), y, 400, s);
        for (const Teslim& t : c.teslim) {
            const Teslim* r = nullptr;
            for (const Teslim& x : ref.teslim) {
                if (x.o.hdr.seq == t.o.hdr.seq) r = &x;
            }
            DOGRULA(d, r != nullptr && r->adim == t.adim && ayni_olcum(r->o, t.o),
                    "HIL 1x (gerçek zaman): zamanında teslim edilen Ping1D satırı referansla aynı (seq " + std::to_string(t.o.hdr.seq) + ")");
        }
        const std::uint64_t hesap = c.teslim.size() + c.say.sonar_gec + c.say.isci_kuyruk_dolu;
        DOGRULA(d, c.say.ping >= hesap && c.say.ping - hesap <= 1u, "HIL 1x (gerçek zaman): korunum yasası");
        DOGRULA(d, c.teslim.size() + c.say.sonar_gec >= 1, "HIL 1x (gerçek zaman): satır üretildi");
        DOGRULA(d, c.say.ping == ref.say.ping, "HIL 1x (gerçek zaman): ping temposu bariyerle aynı");
    }
    return d.hata;
}

// (g) Tampon havuzu sınırı (W4-K27 (5)).
int test_isci_havuz_siniri()
{
    Denetci d;
    const Yorunge y = dal_cik();
    constexpr std::uint64_t kN = 300;
    // Yük tamponu havuzu KÜME GENELİNDE ortaktır (sonar başına ayrı havuz yok): `kur` n_sonar × kSonarBasinaTampon
    // tampon ayırır; `sim/sonar/src/sonar_kumesi.cpp`teki kSonarBasinaTampon = 2 * kKuyrukSiniri + 2 = 34.
    // O sabit anonim ad alanında olduğundan testten görünmez; buradaki ayna, SIL alt durumunda ÖLÇÜLEN havuz boyuyla
    // çapraz denetlenir (üretimdeki değer değişirse test bunu söyler; sayı elle başka yere kopyalanmaz).
    constexpr std::uint64_t kSonarBasinaTamponAyna = 34;
    const std::uint64_t n_sonar = static_cast<std::uint64_t>(en_kotu_kume(true, true).sonarlar.size());
    std::uint64_t havuz_boyu = 0;   // SIL alt durumunda ölçülür
    // Kurala uyan kullanıcı (`geri_al` + sınırlı `bosalt`): havuz hiç tükenmez, kuyruk taşmaz.
    KosuSecenek uy;
    uy.geri_al = true;
    const Cikti ref = kos(en_kotu_kume(true, true), y, kN, uy);
    DOGRULA(d, ref.teslim.size() > 800, "uyan: çok kayıt (" + std::to_string(ref.teslim.size()) + ")");
    DOGRULA(d, ref.say.tampon_yetersiz == 0 && ref.say.kuyruk_tasma == 0,
            "uyan: havuz tükenmedi (" + std::to_string(ref.say.tampon_yetersiz) + "), kuyruk taşmadı");
    // Hiç boşaltmayan kullanıcı: sonar başına kuyruk (16) dolar ve taşar; havuz (sonar başına 34) yine tükenmez.
    {
        SonarKumesi k;
        if (!k.kur(en_kotu_kume(true, true), havuz_sahnesi()).tamam) std::abort();
        for (std::uint64_t n = 0; n < kN; ++n) {
            if (k.adim(y(n), n) != AdimSonucu::tamam) std::abort();
        }
        const SonarSayaclari s = k.sayaclar();
        DOGRULA(d, s.kuyruk_tasma > 0, "boşaltmayan: kuyruk taştı");
        DOGRULA(d, s.tampon_yetersiz == 0, "boşaltmayan: kuyruk dolu iken de havuz tükenmedi (" + std::to_string(s.tampon_yetersiz) + ")");
        DOGRULA(d, k.bekleyen() <= 8u * 16u, "boşaltmayan: kuyruk sınırı korundu");
    }
    // Kural dışı kullanıcı: sınırlı `bosalt` ama `geri_al` yok (tamponlar havuza dönmez, havuz n_sonar × 34
    // kayıttan sonra tükenir). SIL'de kayıt DÜŞMEZ: bütün kayıtlar uyan kullanıcıyla aynıdır; tampon ayrılır, sayılır.
    {
        Cikti c;
        {
            SonarKumesi k;
            if (!k.kur(en_kotu_kume(true, true), havuz_sahnesi()).tamam) std::abort();
            std::vector<SonarOlcumu> v;
            v.reserve(k.teslim_kapasitesi());
            for (std::uint64_t n = 0; n < kN; ++n) {
                if (k.adim(y(n), n) != AdimSonucu::tamam) std::abort();
                v.clear();   // geri_al YOK
                k.bosalt(static_cast<std::int64_t>(n) * kAdim, v, k.teslim_kapasitesi());
                for (const SonarOlcumu& o : v) c.teslim.push_back(Teslim{o, n});
            }
            c.say = k.sayaclar();
        }
        DOGRULA(d, c.say.tampon_yetersiz > 0, "kural dışı SIL: havuz tükendi, sayıldı (" + std::to_string(c.say.tampon_yetersiz) + ")");
        std::printf("  kural dışı SIL: %zu kayıt (uyan: %zu), havuz aşımı %llu\n", c.teslim.size(), ref.teslim.size(),
                    static_cast<unsigned long long>(c.say.tampon_yetersiz));
        DOGRULA(d, ayni_cikti(ref, c), "kural dışı SIL: havuz tükense de hiçbir kayıt düşmedi, çıktı uyan kullanıcıyla aynı");
        DOGRULA(d, c.say.uretilen == ref.say.uretilen && c.say.ping == ref.say.ping, "kural dışı SIL: üretilen ve ping sayıları aynı");
        // Havuz boyunun ölçümü: SIL'de her kayıt ya havuzdan bir tampon alır ya da `tampon_yetersiz` sayılır, hiçbir
        // tampon geri verilmez; yani boy = teslim − aşım (zamana bağlı değildir, belirlenimci).
        if (c.say.tampon_yetersiz <= c.teslim.size()) {
            havuz_boyu = static_cast<std::uint64_t>(c.teslim.size()) - c.say.tampon_yetersiz;
        }
        DOGRULA(d, havuz_boyu == n_sonar * kSonarBasinaTamponAyna,
                "kural dışı SIL: ölçülen havuz boyu = sonar sayısı × sonar başına tampon (ölçülen " + std::to_string(havuz_boyu) +
                    ", beklenen " + std::to_string(n_sonar * kSonarBasinaTamponAyna) + "; üretimdeki kSonarBasinaTampon değişti mi?)");
    }
    // Kural dışı kullanıcı, HIL 1x (gerçek zaman): dünya iş parçacığında ayırma olmasın diye havuz boşalınca kayıt
    // düşürülür ve sayılır; korunum: ping = teslim + geç + dolu + havuz + (≤ sonar sayısı bekleyen).
    // Havuzun gerçekten tükenmesi işçinin gerçek zamana yetişmesine bağlıdır (yavaş makinede, ör. MSVC Debug CI,
    // kayıtlar `sonar_gec` ve `isci_kuyruk_dolu` yollarından düşer ve havuz hiç tükenmez), bu yüzden denetimler ikiye ayrılır:
    //  - Hız bağımsız (her koşulda): korunum yasası ve "teslim edilen kayıt sayısı havuz boyunu AŞMAZ". Havuz
    //    kümede ortaktır; `geri_al` yokken havuzdan başka kaynaktan kayıt çıkıyorsa (dünya iş parçacığında ayırma)
    //    teslim havuz boyunu aşar. Sonar başına sayım yanlış ölçüttür: havuz sonara değil kümeye aittir.
    //  - Zorunlu (yalnız koşul doğduğunda): "tampon_yetersiz > 0". Koşul, sayaçlardan kesin türetilir: geç ve
    //    dolu düşenler havuz denetimine hiç ulaşmaz; geri kalan pinglerden en çok n_sonar tanesi hâlâ bekleyebilir.
    //    Havuz boyundan ve bekleyen payından fazlası havuz denetimine ulaştıysa, teslim boyu aşamayacağına göre
    //    fazlası `tampon_yetersiz` olarak sayılmış OLMALIDIR. Koşul doğmadıysa (işçi yetişemedi) denetim atlanır
    //    ve nedeni yazılır.
    {
        Cikti c;
        {
            SonarKumesi k;
            if (!k.kur(en_kotu_kume(false, true), havuz_sahnesi()).tamam) std::abort();
            std::vector<SonarOlcumu> v;
            v.reserve(k.teslim_kapasitesi());
            const auto bas = Saat::now();
            for (std::uint64_t n = 0; n < kN; ++n) {
                std::this_thread::sleep_until(bas + std::chrono::nanoseconds(static_cast<std::int64_t>(n) * kAdim));
                if (k.adim(y(n), n) != AdimSonucu::tamam) std::abort();
                v.clear();
                k.bosalt(static_cast<std::int64_t>(n) * kAdim, v, k.teslim_kapasitesi());
                for (const SonarOlcumu& o : v) c.teslim.push_back(Teslim{o, n});
            }
            c.say = k.sayaclar();
        }
        const std::uint64_t hesap = c.teslim.size() + c.say.sonar_gec + c.say.isci_kuyruk_dolu + c.say.tampon_yetersiz +
                                    c.say.kayip + c.say.kuyruk_tasma;
        std::printf("  kural dışı HIL 1x: ping %llu, teslim %zu, geç %llu, dolu %llu, havuz düşen %llu\n",
                    static_cast<unsigned long long>(c.say.ping), c.teslim.size(), static_cast<unsigned long long>(c.say.sonar_gec),
                    static_cast<unsigned long long>(c.say.isci_kuyruk_dolu), static_cast<unsigned long long>(c.say.tampon_yetersiz));
        DOGRULA(d, c.say.ping >= hesap && c.say.ping - hesap <= 8u,
                "kural dışı HIL 1x: ping = teslim + geç + dolu + havuz + kayıp + taşma + (≤ 8 bekleyen) (ping " +
                    std::to_string(c.say.ping) + ", hesap " + std::to_string(hesap) + ")");
        // Hız bağımsız: havuz dışından ayırma yok.
        const std::uint64_t teslim_say = static_cast<std::uint64_t>(c.teslim.size());
        DOGRULA(d, teslim_say <= havuz_boyu,
                "kural dışı HIL 1x: teslim edilen kayıt havuz boyunu aşmadı, dünya iş parçacığında ayırma yok (teslim " +
                    std::to_string(teslim_say) + ", havuz " + std::to_string(havuz_boyu) + ")");
        // Zorunlu yalnız koşul doğduğunda: işçi havuzu tüketecek kadar kayıt yetiştirdi mi?
        const std::uint64_t erken_dusen = c.say.sonar_gec + c.say.isci_kuyruk_dolu;
        const std::uint64_t ulasan = c.say.ping > erken_dusen ? c.say.ping - erken_dusen : 0;
        if (ulasan > havuz_boyu + n_sonar) {
            DOGRULA(d, c.say.tampon_yetersiz > 0,
                    "kural dışı HIL 1x: havuz tükendi, kayıt düşürüldü ve sayıldı (havuz denetimine ulaşan ping " +
                        std::to_string(ulasan) + " > havuz " + std::to_string(havuz_boyu) + " + bekleyen payı " +
                        std::to_string(n_sonar) + "; tampon_yetersiz " + std::to_string(c.say.tampon_yetersiz) + ")");
        } else {
            std::printf("  kural dışı HIL 1x: işçi gerçek zamana yetişemedi, havuz tükenmedi (havuz denetimine ulaşan ping %llu <= havuz %llu + pay %llu); "
                        "'tampon_yetersiz > 0' denetimi atlandı\n",
                        static_cast<unsigned long long>(ulasan), static_cast<unsigned long long>(havuz_boyu),
                        static_cast<unsigned long long>(n_sonar));
        }
    }
    return d.hata;
}

// (h) Ping1D ile yaşam döngüsü ve arıza.
int test_isci_p1d_yasam_ariza()
{
    Denetci d;
    const Yorunge y = dal_cik();

    // Y1: iş sürerken yıkım: dört Ping1D aynı adımda ping atar, işçi her işte 100 ms uyur.
    sinirli("Y1 Ping1D iş sürerken yıkım", 20, [&]() {
        std::vector<SonarAyari> s;
        for (std::uint8_t i = 0; i < 4; ++i) {
            SonarAyari a = ping1d({}, "y" + std::to_string(i), static_cast<std::uint16_t>(10 + i));
            a.inst = i;
            s.push_back(a);
        }
        auto a = kume_ayari(std::move(s), 1);
        a.sade_isin_sayisi = 300;
        a.isci_yapay_gecikme_us = 100'000;
        const auto bas = Saat::now();
        {
            SonarKumesi k;
            if (!k.kur(a, havuz_sahnesi()).tamam) std::abort();
            if (k.adim(y(0), 0) != AdimSonucu::tamam) std::abort();
            if (k.adim(y(1), 1) != AdimSonucu::tamam) std::abort();
        }
        const double ms = ms_olarak(bas);
        DOGRULA(d, ms < 3000.0, "Y1: yıkım dört işi beklemeden döndü (" + std::to_string(ms) + " ms)");
    });

    // Y2: yeniden kurulum iş sürerken: taze kümeyle aynı çıktı.
    sinirli("Y2 yeniden kurulum", 30, [&]() {
        const SonarKumesiAyari a = p1d_kume(5000, true, true);
        const Cikti taze = kos(a, y, 200);
        SonarKumesi k;
        if (!k.kur(a, havuz_sahnesi()).tamam) std::abort();
        for (std::uint64_t n = 0; n < 5; ++n) {
            if (k.adim(y(n), n) != AdimSonucu::tamam) std::abort();
        }
        if (!k.kur(a, havuz_sahnesi()).tamam) std::abort();
        KosuSecenek s;
        s.kume = &k;
        const Cikti yeni = kos(a, y, 200, s);
        DOGRULA(d, ayni_cikti(taze, yeni) && ayni_sayac(taze.say, yeni.say), "Y2: yeniden kurulan küme taze kümeyle aynı çıktıyı verir");
    });

    // Y3: duraklatma: dünya t_hazir sınırlarından hemen önce keser (30 ms); çıktı kesintisiz koşuyla aynı.
    sinirli("Y3 duraklatma", 30, [&]() {
        const SonarKumesiAyari a = p1d_kume(6000, true, true);
        const Cikti kesintisiz = kos(a, y, 240);
        KosuSecenek s;
        s.once = [](std::uint64_t n, SonarKumesi&) {
            if (n == 2 || n == 5 || n == 6 || n == 7 || n == 100 || n == 101) {
                std::this_thread::sleep_for(std::chrono::milliseconds(30));
            }
        };
        const Cikti duraklamali = kos(a, y, 240, s);
        DOGRULA(d, ayni_cikti(kesintisiz, duraklamali) && ayni_sayac(kesintisiz.say, duraklamali.say), "Y3: duraklatma çıktıyı değiştirmez");
    });

    // Y4: çok sayıda kur/adımla/yık turu.
    sinirli("Y4 kur-yık turları", 60, [&]() {
        for (int tur = 0; tur < 40; ++tur) {
            auto a = p1d_kume(tur % 3 == 0 ? 500 : 0, true, tur % 2 == 0, static_cast<std::uint64_t>(tur));
            SonarKumesi k;
            if (!k.kur(a, havuz_sahnesi()).tamam) std::abort();
            const std::uint64_t adim = static_cast<std::uint64_t>(5 + tur % 17);
            for (std::uint64_t n = 0; n < adim; ++n) {
                if (k.adim(y(n), n) != AdimSonucu::tamam) std::abort();
            }
        }
    });

    // Y5: arıza türleri Ping1D'de: işçi gecikmeli ve gecikmesiz aynı çıktı.
    constexpr std::uint64_t kN = 480;
    constexpr std::int64_t kBas = 100'000'000;
    constexpr std::int64_t kSure = 150'000'000;
    auto ariza = [](const char* kimlik, ArizaTuru tur, std::int64_t bas, std::int64_t sure) {
        SensorArizasi f;
        f.kimlik = kimlik;
        f.hedef = "p1da";
        f.tur = tur;
        f.zaman_ns = bas;
        f.sure_ns = sure;
        return f;
    };
    struct Durum {
        const char* ad;
        SensorArizasi f;
    };
    std::vector<Durum> durumlar;
    durumlar.push_back({"kayıp", ariza("k", ArizaTuru::kayip, kBas, kSure)});
    durumlar.push_back({"donma", ariza("d", ArizaTuru::donma, kBas, kSure)});
    durumlar.push_back({"donma_zaman_damgası", ariza("dz", ArizaTuru::donma_zaman_damgasi, kBas, kSure)});
    durumlar.push_back({"yanlış_geçerlilik", ariza("g", ArizaTuru::yanlis_gecerlilik, kBas, kSure)});
    durumlar.push_back({"kendini_bildiren", ariza("b", ArizaTuru::kendini_bildiren, kBas, kSure)});
    {
        SensorArizasi f = ariza("gt", ArizaTuru::gec_teslim, kBas, kSure);
        f.siddet.gecikme_ns = 20'000'000;
        f.siddet.titresim_ns = 3'000'000;
        f.sira_boz = true;
        durumlar.push_back({"geç_teslim", f});
    }
    {
        SensorArizasi f = ariza("bk", ArizaTuru::kayip, kBas, 0);
        f.zaman_deseni.tur = ZamanDeseniTuru::bernoulli;
        f.zaman_deseni.p = 0.4;
        durumlar.push_back({"bernoulli_kayıp", f});
    }
    {
        SensorArizasi f = ariza("ge", ArizaTuru::kayip, kBas, 0);
        f.zaman_deseni.tur = ZamanDeseniTuru::gilbert_elliott;
        f.zaman_deseni.t_iyi_ns = 30'000'000;
        f.zaman_deseni.t_kotu_ns = 20'000'000;
        durumlar.push_back({"gilbert_elliott_kayıp", f});
    }
    for (const Durum& u : durumlar) {
        OnAdim kur_ariza = [&u](std::uint64_t n, SonarKumesi& k) {
            if (n == 0) {
                const ArmSonucu r = k.arm(u.f);
                if (!r.tamam) {
                    std::printf("  arm reddi (%s): %s\n", u.ad, r.hata.c_str());
                    std::abort();
                }
            }
        };
        KosuSecenek s0, s1;
        s0.once = kur_ariza;
        s1.once = kur_ariza;
        const Cikti ref = kos(p1d_kume(0, true, true), y, kN, s0);
        const Cikti c = kos(p1d_kume(2500, true, true), y, kN, s1);
        DOGRULA(d, ayni_cikti(ref, c), std::string("arıza ") + u.ad + " (Ping1D): gecikmeli işçiyle aynı çıktı");
        DOGRULA(d, ayni_sayac(ref.say, c.say), std::string("arıza ") + u.ad + " (Ping1D): sayaçlar aynı");
        bool maskeli = false;
        for (const Teslim* t : kimlikli(c, {6})) {
            if (t->o.hdr.ariza_maskesi != 0) maskeli = true;
        }
        DOGRULA(d, maskeli || u.f.tur == ArizaTuru::kayip, std::string("arıza ") + u.ad + " (Ping1D): etkisi gözlendi");
    }

    // Y6: iş uçuştayken arm ve disarm (Ping1D hedefi).
    {
        const SensorArizasi f = ariza("arm_ortada", ArizaTuru::kayip, 0, 0);
        ArizaTutamaci tut = 0;
        OnAdim once = [&f, &tut](std::uint64_t n, SonarKumesi& k) {
            if (n == 203) {   // bir Ping1D pingi uçuşta (t_hazir'ına kadar işçide)
                const ArmSonucu r = k.arm(f);
                if (!r.tamam) std::abort();
                tut = r.tutamac;
            }
            if (n == 330) {
                if (!k.disarm(tut)) std::abort();
            }
        };
        KosuSecenek s0, s1;
        s0.once = once;
        s1.once = once;
        const Cikti ref = kos(p1d_kume(0, true, true), y, kN, s0);
        const Cikti c = kos(p1d_kume(4000, true, true), y, kN, s1);
        DOGRULA(d, ayni_cikti(ref, c) && ayni_sayac(ref.say, c.say), "arm/disarm uçuştaki Ping1D işiyle: çıktı işçi hızından bağımsız");
        DOGRULA(d, c.say.kayip > 0, "arm/disarm: Ping1D kayıp arızası kayıt düşürdü");
    }

    // Y7: HIL 1x + Ping1D arızası: dünya beklemez, geç sayacı artar, havuz tükenmez.
    {
        const SensorArizasi f = ariza("hil_kayip", ArizaTuru::kayip, kBas, kSure);
        KosuSecenek s;
        s.geri_al = true;
        s.once = [&f](std::uint64_t n, SonarKumesi& k) {
            if (n == 0 && !k.arm(f).tamam) std::abort();
        };
        const Cikti c = kos(p1d_kume(80'000, false, true), y, 300, s);
        DOGRULA(d, en_uzun_adim(c) < 100.0, "HIL 1x + Ping1D arızası: dünya işçiyi beklemedi");
        DOGRULA(d, c.say.sonar_gec >= 1, "HIL 1x + Ping1D arızası: geç sayacı arttı");
        DOGRULA(d, c.say.tampon_yetersiz == 0, "HIL 1x + Ping1D arızası: havuz boşalmadı");
    }
    return d.hata;
}

}  // namespace ida::sonar::test
