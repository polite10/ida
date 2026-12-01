// A3 §4.13 ve A6 §5: kayıt dizini ile dosya erişiminin sahibi.
#pragma once

#include "ida/a3/kayit.hpp"
#include "ida/kayit/okuyucu.hpp"

#include <filesystem>
#include <mutex>
#include <string>

namespace ida::sunucu {

class KayitUclari final : public a3::KayitHizmeti {
public:
    explicit KayitUclari(std::filesystem::path dizin);

    class EtkinKayit {
    public:
        EtkinKayit(KayitUclari& hizmet, std::string_view run_id);
        ~EtkinKayit();
        EtkinKayit(const EtkinKayit&) = delete;
        EtkinKayit& operator=(const EtkinKayit&) = delete;

    private:
        KayitUclari& hizmet_;
    };

    a3::KayitYaniti isle(a3::KayitIslemi islem, std::string_view run_id) override;
    std::unique_ptr<kayit::Okuyucu> izle(std::string_view run_id, a3::KayitYaniti& hata) const;

private:
    void etkin_kayit(std::string_view run_id);
    std::filesystem::path dizin_;
    // Yalnız kayıt açılışı/kapanışı ve HTTP silme. Fizik döngüsünde kullanılmaz.
    std::mutex etkin_m_;
    std::string etkin_run_id_;
};

// Kaydın sonu (ns): kapanmış, sağlam kayıtta kapanıştaki son sim zamanı (`son_sim_t_ns`); değilse okunabilen
// önekteki son günlük zamanı. Kapanmış kayıtta son günlük zamanı kullanılmaz: izlemede yayınlanmayan
// `senaryo/oge_uygulama` iletileri koşunun ötesinde damgalı olabilir (durdurulan koşu).
std::int64_t kayit_sonu(const kayit::DosyaOzeti& o);

}  // namespace ida::sunucu
