// W5-sonar-isci: Ping360 işçi iş parçacığı (05 §2.4.1, §4). Yazan: Claude Sonnet (kodu Neon yazdı; K20).
//
//  isci_gecikme_bagimsiz  sonucun değeri ve teslim adımı işçinin hızından bağımsız (yapay gecikmeli
//                         işçiyle aynı çıktı; hareketli araç, havada, çok sonar, tanı verisi)
//  isci_bariyer_hil       SIL/bariyerde `t_hazir` sınırında bekleme; HIL 1x'te beklememe, "geç"
//                         sayacı ve düşürme (korunum yasası); geç satır sonradan teslim edilmez
//  isci_yasam_dongusu     kapanış, yeniden kurulum, duraklatma, sıfırlama: asılı kalma yok (zaman sınırlı)
//  isci_ariza_tutarli     arıza enjeksiyonu (arm/disarm), `geri_al`/`bosalt` işçiyle tutarlı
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
#include <memory>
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

}  // namespace ida::sonar::test
