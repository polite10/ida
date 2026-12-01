// ariza_dagitici.hpp — A3 arıza kataloğu, doğrulama ve dünya iş parçacığı dağıtıcısı
// (W5-ariza-enjeksiyon; A3 §3.6, A3-K81…K88; A5 §3.10).
//
// İş parçacıkları ve bellek (W4-K27 (5)):
//   - A3 G/Ç iş parçacığı: `katalog_json`, `etkin_json`, `hazirla`, `kaldirma_durumu`, `aday_birak`,
//     `red_olayi_bildir`. JSON çözümleme, A5 doğrulaması ve emniyet/sınıf süzgeci yalnız burada.
//   - Dünya iş parçacığı: `senaryo_sensor_ekle`, `senaryo_fizik_ekle`, `elle_ekle`, `kaldir`,
//     `bitisleri_isle`, `fizik_girdileri`, `etkin_yayinla`, `red_olaylarini_al`, `aday_birak`.
//     Kilit almaz ve kendi depolarında bellek ayırmaz (etkin arıza ≤ 256, sabit boyutlu havuzlar).
//
// Emniyet sınırı (bağlayıcı):
//   - Sanal emniyet girdisi (acil_durdurma, fiş, pim), silahlandırma, atış izni ve fırlatıcı
//     (`firlatici_geri_okuma` dahil) hedefi elle arıza enjeksiyonunda kabul edilmez (422 + olay)
//     ve katalogda listelenmez.
//   - `baglanti`, `protokol`, `sistem` sınıfları 422 ile reddedilir ve katalogda listelenmez.
#pragma once

#include "ida/a3/ariza.hpp"
#include "ida/a3/kaynak.hpp"
#include "ida/fizik/parametreler.hpp"
#include "ida/senaryo/deger.hpp"
#include "ida/sensor/ariza.hpp"
#include "ida/sensor/ayarlar.hpp"
#include "ida/sensor/sensor_kumesi.hpp"
#include "ida/sonar/ayarlar.hpp"
#include "ida/sonar/sonar_kumesi.hpp"

#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace ida::sunucu {

// Dünya iş parçacığının yayınlayacağı / A6'ya yazacağı `ariza_degisti` olayı (sabit POD).
struct ArizaOlayi {
    std::array<char, 36> fault_id{};
    std::uint8_t fault_id_n = 0;
    const char* islem = "";          // "uygulandi" | "kaldirildi" | "bitti" | "reddedildi"
    const char* kaynak = "";         // "senaryo" | "elle"
    bool adim_var = false;
    bool komut_tamamla = false;       // ertelenmiş komutun nihai sonucu
    const char* hata_kodu = nullptr;
    bool kaldirma = false;
    std::uint64_t uygulama_adimi = 0;
    std::array<char, 260> neden{};
    std::uint16_t neden_n = 0;
    std::uint32_t komut_no = 0;
    std::uint32_t istemci_id = 0;
    std::array<char, 40> run_id{};   // yalnız G/Ç ret kaydında
    std::uint8_t run_id_n = 0;
    std::int64_t sim_t_ns = 0;
    std::uint64_t adim_no = 0;
    std::uint8_t onem = 0;           // 0 bilgi, 1 uyari
    std::uint8_t olay_kaynak = 0;    // 0 sim, 1 a3, 3 senaryo

    std::string_view fault_id_sv() const noexcept { return std::string_view(fault_id.data(), fault_id_n); }
    std::string_view neden_sv() const noexcept { return std::string_view(neden.data(), neden_n); }
};

struct ArizaOlayAlicisi {
    void (*fn)(void*, const ArizaOlayi&) = nullptr;
    void* baglam = nullptr;

    void bildir(const ArizaOlayi& o) const noexcept
    {
        if (fn != nullptr) {
            fn(baglam, o);
        }
    }
};

bool ariza_hedef_adi_yasak(std::string_view hedef);

enum class FizikArizaTuru : std::uint8_t {
    itki_carpani = 1,
    esc_sinyal_kaybi = 2,
    ic_direnc_artisi = 3,
    bara_kopmasi = 4,
};

class ArizaDagitici final : public a3::ArizaHizmeti {
public:
    static constexpr std::size_t kAzamiEtkin = 256;
    static constexpr std::size_t kAzamiBekleyen = 64;
    static constexpr std::size_t kAdayHavuzu = 64;
    static constexpr std::size_t kRedKuyrugu = 32;
    static constexpr std::uint64_t kBitisYok = std::numeric_limits<std::uint64_t>::max();
    static constexpr std::int64_t kSonsuzNs = std::numeric_limits<std::int64_t>::max();

    ArizaDagitici();
    ~ArizaDagitici() override = default;
    ArizaDagitici(const ArizaDagitici&) = delete;
    ArizaDagitici& operator=(const ArizaDagitici&) = delete;

    // ---- Dünya kurulumu ve kapanışı (döngü dışı) ----
    void dunya_kur(const sensor::SensorKumesiAyari& sa, const sonar::SonarKumesiAyari* sonar_ayar,
                   const fizik::AracParametreleri& arac, std::optional<senaryo::Deger> a5_agaci);
    void dunya_temizle();

    // ---- a3::ArizaHizmeti (A3 G/Ç iş parçacığı) ----
    std::string katalog_json() override;
    std::string etkin_json() override;
    a3::ArizaHazirlik hazirla(std::string_view tanim_json, std::int64_t sim_t_ns, std::string_view run_id) override;
    void aday_kabul_et() override { ++sonraki_elle_no_; }
    void aday_birak(std::uint64_t aday_id) override;
    a3::ArizaKaldirma kaldirma_durumu(std::string_view fault_id) override;
    void red_olayi_bildir(std::string_view fault_id, std::string_view neden, std::uint32_t komut_no,
                          std::uint32_t istemci_id, std::int64_t sim_t_ns, std::uint64_t adim_no,
                          std::string_view run_id) override;

    // ---- Dünya iş parçacığı (kilit yok, kendi depolarında bellek ayırmaz) ----

    // Senaryonun zaman çizelgesinden başlayan sensör/sonar arızasını etkin tabloya yazar ve olay bildirir.
    void senaryo_sensor_ekle(std::string_view fault_id, std::string_view hedef, std::string_view tur,
                             sensor::ArizaTutamaci tutamac, bool sonar_mi, bool kaldirilabilir,
                             std::uint64_t b, std::int64_t sure_ns,
                             ArizaOlayAlicisi olay);

    // Senaryonun zaman çizelgesinden başlayan aktüatör/güç arızasını etkin tabloya yazar ve olay bildirir.
    void senaryo_fizik_ekle(std::string_view fault_id, std::string_view hedef, FizikArizaTuru alt_tur,
                            std::uint64_t b, std::int64_t sure_ns,
                            ArizaOlayAlicisi olay);

    // A3 elle arıza ekleme komutunu sınır b'de uygular (hemen ya da sim_zamani).
    // `hata_kodu` başarısızsa A3 hata kodu (durağan ASCII) olur.
    bool elle_ekle(std::uint64_t aday_id, std::uint64_t b, std::uint32_t komut_no, std::uint32_t istemci_id,
                   sensor::SensorKumesi& kume, sonar::SonarKumesi* sonar, ArizaOlayAlicisi olay,
                   const char*& hata_kodu, bool& bekliyor);

    // A3 arıza kaldırma komutunu sınır b'de uygular (hem senaryo hem elle arızalar; A3-K87).
    bool kaldir(std::string_view fault_id, std::uint64_t b, std::uint32_t komut_no, std::uint32_t istemci_id,
                sensor::SensorKumesi& kume, sonar::SonarKumesi* sonar, ArizaOlayAlicisi olay,
                const char*& hata_kodu, bool& bekliyor);

    // İlerleyen sınırda bitişler başlangıçlardan önce yazılır. Sonar başlangıçları
    // sonar örneği hesaplanmadan, diğerleri olağan dünya sınırında işlenir.
    void bitisleri_isle(std::uint64_t b, ArizaOlayAlicisi olay);
    void bekleyenleri_baslat(std::uint64_t b, bool sonar_mi, sensor::SensorKumesi& kume,
                             sonar::SonarKumesi* sonar, ArizaOlayAlicisi olay);
    void bekleyenleri_reddet(std::uint64_t b, ArizaOlayAlicisi olay);

    // Önceden hesaplanan senaryo girdilerine etkin elle aktüatör ve güç arızalarını ekler.
    void fizik_girdileri(std::array<double, 8>& itki_carpani, std::array<bool, 8>& esc_kayip,
                         double& direnc_carpani, bool& bara_bagli) const noexcept;

    // Etkin liste değiştiyse ya da `zorunlu` ise (2 Hz) kilitsiz anlık görüntüyü günceller ve
    // `yuk` yapısını doldurup true döner (çağıran hemen yayınlamalıdır).
    bool etkin_yayinla(bool zorunlu, a3::yuk_ariza_etkin& yuk) noexcept;

    // A3 G/Ç'nin reddettiği senkron arıza olaylarını A6 kaydı için çekip `olay`a bildirir (WebSocket'e
    // zaten A3 G/Ç tarafından yayınlandığı için yalnız kayıt tarafı çağırır).
    void red_olaylarini_al(ArizaOlayAlicisi olay) noexcept;

private:
    struct SensorBilgisi {
        std::string ad;
        sensor::SensorTuru tur = sensor::SensorTuru::imu;
        bool etkin = false;
        bool sonar_mi = false;
        bool yasak_emniyet = false;  // firlatici_geri_okuma
    };

    struct ArizaTanimiPod {
        std::array<char, 36> fault_id{};
        std::uint8_t fault_id_n = 0;
        std::array<char, 68> hedef{};
        std::uint8_t hedef_n = 0;
        std::array<char, 36> tur{};
        std::uint8_t tur_n = 0;
        std::uint8_t sinif = 0;        // 0 sensor, 1 aktuator, 2 guc
        std::uint8_t alt_tur = 0;      // 0 sensor, 1..4 FizikArizaTuru
        bool sonar_mi = false;
        std::int64_t zaman_ns = 0;     // sim_zamani
        std::int64_t sure_ns = 0;      // 0: süresiz
        // Sensör arızası alanları
        sensor::ArizaTuru sensor_tur = sensor::ArizaTuru::ofset;
        sensor::ArizaSiddeti siddet{};
        std::uint32_t kanal_maskesi = 0xFFFFFFFFu;
        bool sira_boz = false;
        sensor::ZamanDeseni zaman_deseni{};
        // Aktüatör / güç alanları
        std::uint8_t pwm_maske = 0;
        double carpan = 1.0;
    };

    struct AdayYuvasi {
        std::atomic<std::uint64_t> aday_id{0};  // 0 boş, diğer değer pod yayında
        ArizaTanimiPod pod{};
    };

    struct EtkinKayit {
        std::array<char, 36> fault_id{};
        std::uint8_t fault_id_n = 0;
        std::array<char, 68> hedef{};
        std::uint8_t hedef_n = 0;
        std::array<char, 36> tur{};
        std::uint8_t tur_n = 0;
        std::uint8_t sinif = 0;
        bool kaldirilabilir = true;
        std::uint8_t kaynak = 0;       // 0 senaryo, 1 elle
        std::uint8_t alt_tur = 0;      // 0 sensor, 1..4 FizikArizaTuru
        bool sonar_mi = false;
        sensor::ArizaTutamaci tutamac = 0;
        std::uint64_t baslangic_adimi = 0;
        std::int64_t bitis_ns = kSonsuzNs;
        std::uint64_t bitis_adimi = kBitisYok;
        std::uint8_t pwm_maske = 0;
        double carpan = 1.0;
        std::uint32_t kaldirma_no = 0;
        std::uint32_t kaldirma_istemci = 0;
    };

    struct BekleyenKayit {
        ArizaTanimiPod pod{};
        std::uint32_t komut_no = 0;
        std::uint32_t istemci_id = 0;
    };

    struct EtkinAnlikOge {
        std::array<char, 36> fault_id{};
        std::uint8_t fault_id_n = 0;
        std::array<char, 68> hedef{};
        std::uint8_t hedef_n = 0;
        std::array<char, 36> tur{};
        std::uint8_t tur_n = 0;
        std::uint8_t sinif = 0;
        bool kaldirilabilir = true;
        std::uint8_t kaynak = 0;
        std::uint64_t baslangic_adimi = 0;
        std::uint64_t bitis_adimi = kBitisYok;
    };

    struct EtkinTabloPod {
        std::uint16_t adet = 0;
        std::array<EtkinAnlikOge, kAzamiEtkin> ogeler{};
    };

    bool etkin_baslat_(const ArizaTanimiPod& pod, std::uint64_t b, std::uint32_t komut_no, std::uint32_t istemci_id,
                       sensor::SensorKumesi& kume, sonar::SonarKumesi* sonar, ArizaOlayAlicisi olay,
                       const char*& hata_kodu, bool komut_tamamla = false);
    void anlik_yaz_() noexcept;
    void anlik_oku_(EtkinTabloPod& cikti);

    // Kurulum ve katalog (dunya_kur yazar, A3 G/Ç okur; dünya döngüsünde dokunulmaz).
    mutable std::mutex kurulum_m_;
    std::string katalog_json_;
    std::shared_ptr<const senaryo::Deger> a5_agaci_;
    std::vector<SensorBilgisi> sensorler_;
    std::array<int, 8> itici_kanallari_{0, 1, 2, 3, 4, 5, 6, 7};
    bool dunya_hazir_ = false;

    // Sayaçlar yalnız A3 G/Ç iş parçacığına aittir.
    std::string aday_run_id_;
    std::uint64_t sonraki_aday_id_ = 1;
    std::uint64_t sonraki_elle_no_ = 1;
    std::array<AdayYuvasi, kAdayHavuzu> adaylar_{};

    // Dünya iş parçacığının sabit boyutlu tabloları (kilit yok, bellek ayırma yok).
    std::array<EtkinKayit, kAzamiEtkin> etkin_{};
    std::size_t etkin_n_ = 0;
    std::array<BekleyenKayit, kAzamiBekleyen> bekleyen_{};
    std::size_t bekleyen_n_ = 0;
    bool degisti_ = true;
    sensor::SensorArizasi gecici_sensor_{};
    std::array<a3::yuk_ariza_etkin_arizalar, kAzamiEtkin> yayin_tampon_{};

    // Etkin tablo kilitsiz üçlü tamponu (dünya yazar, G/Ç okur).
    std::array<EtkinTabloPod, 3> tampon_{};
    std::atomic<unsigned> orta_{1u};
    unsigned arka_ = 0;
    std::mutex okuyucu_m_;
    unsigned on_ = 2;

    // A3 G/Ç → dünya tek üretici / tek tüketici red olayı halkası (A6 kaydı için).
    std::array<ArizaOlayi, kRedKuyrugu + 1u> red_kuyruk_{};
    std::atomic<std::size_t> red_bas_{0};
    std::atomic<std::size_t> red_son_{0};
    std::mutex red_m_;
};

}  // namespace ida::sunucu
