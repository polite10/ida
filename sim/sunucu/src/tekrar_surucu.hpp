// A6 fizik izi için dünya iş parçacığında kullanılan sabit boylu yükler.
#pragma once

#include "ida/a3/kodlayici.hpp"
#include "ida/a3/komut.hpp"
#include "ida/a3/kayit.hpp"
#include "ida/fizik/dunya.hpp"
#include "ida/kayit/yukler.hpp"
#include "ida/kayit/yazici.hpp"
#include "ida/kopru/kopru.hpp"
#include "ida/sensor/ayarlar.hpp"
#include "kayit_baglanti.hpp"

#include <array>
#include <chrono>
#include <cstdint>
#include <functional>
#include <limits>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace ida::sunucu {

void kayit_baslat_istegini_yaz(const a3::Komut& komut, KayitBaglanti& kayit);

struct FizikDurumYuku {
    FizikDurumYuku(const fizik::DurumAnlik& durum, const fizik::AracParametreleri& arac, std::uint8_t kutle);
    a3::yuk_fizik_durum yuk() const noexcept;

    std::array<a3::yuk_fizik_durum_iticiler, 8> iticiler{};

private:
    std::array<a3::yuk_fizik_durum_govdeler, 1> govdeler_{};
    std::uint64_t adim_ = 0;
    float gerilim_ = 0.0F;
    float akim_ = 0.0F;
    float soc_ = 0.0F;
};

std::uint8_t fizik_kutle_kodu(const fizik::Dunya& dunya) noexcept;

class FizikAdimKaydi {
public:
    void sinir(std::uint64_t adim, const kopru::SinirSonucu& sonuc, const kopru::Kopru& kopru) noexcept;
    std::optional<kayit::yuk_fizik_adim_sonucu> adim_sonu(
        std::uint64_t adim, const fizik::Dunya& dunya, const kopru::Kopru& kopru, std::uint16_t notr) noexcept;

private:
    static constexpr auto kPartiYok = std::numeric_limits<std::uint32_t>::max();
    static constexpr auto kOmurYok = std::numeric_limits<std::int64_t>::min();

    std::array<std::uint16_t, 8> son_pwm_{};
    std::uint32_t parti_ = kPartiYok;
    std::int64_t omur_ = kOmurYok;
    std::uint64_t sure_doldu_ = 0;
    std::uint64_t eszamansiz_ = 0;
    std::uint8_t karar_ = 0;
    bool ilk_ = true;
};

// Üretici yalnız A3 G/Ç iş parçacığında kullanılır. Bağlama ve ayırma koşu
// sınırında olur. Dünya döngüsü bu nesneye erişmez.
class TekrarKomutKaydi final : public a3::KomutKaydiHedefi {
public:
    void bagla(KayitBaglanti* kayit, std::string_view run_id);
    void ayir() noexcept;
    void yaz(const a3::KayitKomutu& komut, std::string_view run_id, std::int64_t sim_t_ns,
             std::uint64_t adim) override;
    void yaz_gecersiz(const a3::KayitGecersizIstek& istek, std::string_view run_id, std::int64_t sim_t_ns,
                      std::uint64_t adim) override;

private:
    std::mutex m_;
    KayitBaglanti* kayit_ = nullptr;
    kayit::Uretici* uretici_ = nullptr;
    std::string run_id_;
    std::chrono::steady_clock::time_point kayit_baslangici_;
};

class KayitUclari;
class ArizaDagitici;

// Hazırlık G/Ç işçisinde yapılır. Kabul edilen adayın vektörleri dünya döngüsünde yalnız okunur.
class TekrarSurucu final : public a3::TekrarPlani {
public:
    struct SinirKarari {
        bool devam = false;
        bool duraklatildi = false;
        double hiz = 0.0;
    };
    using SinirKancasi = std::function<SinirKarari(std::uint64_t adim, bool yeni_sinir)>;

    fizik::Dunya dunya;
    fizik::AracParametreleri arac;
    sensor::SensorKumesiAyari sensor_ayari;
    std::optional<senaryo::Deger> senaryo_agaci;
    KayitGirdisi kayit_girdisi;
    std::string kaynak_run_id;
    std::string nedenler;
    std::uint64_t tohum = 0;
    std::uint64_t son_adim = 0;

    // Girdi b adımı için, karşılaştırma ise b sınırındaki durum için yapılır.
    bool kos(fizik::Dunya& hedef, KayitBaglanti* kayit, const ArizaDagitici* ariza, const SinirKancasi& sinir);
    bool ilerlet(fizik::Dunya& hedef, KayitBaglanti* kayit, const ArizaDagitici* ariza = nullptr) noexcept;
    bool karsilastir(const a3::yuk_fizik_durum& durum) noexcept;
    bool mudahale(std::uint64_t adim) noexcept;
    std::optional<std::uint64_t> mudahale_adimi() const noexcept { return mudahale_adimi_; }
    std::optional<std::uint64_t> ilk_fark() const noexcept { return ilk_fark_; }
    std::size_t karsilastirilan() const noexcept { return iz_konum_; }

private:
    friend class TekrarHazirlayici;

    struct ArizaGirdisi {
        std::uint64_t adim = 0;
        std::array<double, 8> carpan{1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0};
        std::array<bool, 8> esc_kayip{};
        double direnc = 1.0;
        bool bara = true;
    };
    struct DurumOrnegi {
        std::uint64_t adim;
        std::size_t boyut;
        std::array<std::uint8_t, 256> bayt;
    };

    std::vector<kayit::yuk_fizik_adim_sonucu> komutlar_;
    std::vector<ArizaGirdisi> arizalar_;
    std::vector<DurumOrnegi> iz_;
    ArizaGirdisi kaynak_ariza_;
    ArizaGirdisi uygulanan_ariza_;
    std::size_t komut_konum_ = 0;
    std::size_t ariza_konum_ = 0;
    std::size_t iz_konum_ = 0;
    std::optional<std::uint64_t> ilk_fark_;
    std::optional<std::uint64_t> mudahale_adimi_;
};

class TekrarHazirlayici final : public a3::TekrarHizmeti {
public:
    explicit TekrarHazirlayici(const KayitUclari& kayitlar) : kayitlar_(kayitlar) {}
    a3::TekrarHazirligi hazirla(std::string_view kaynak_run_id, bool guvencesiz) override;

private:
    const KayitUclari& kayitlar_;
};

}  // namespace ida::sunucu
