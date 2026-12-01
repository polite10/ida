// A3 §4.13 ve A6 §5: kayıt dizini ile dosya erişiminin sahibi.
#pragma once

#include "ida/a3/kayit.hpp"
#include "ida/kayit/okuyucu.hpp"

#include <cstdint>
#include <filesystem>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

namespace ida::sunucu {

class KayitUclari final : public a3::KayitHizmeti {
public:
    explicit KayitUclari(std::filesystem::path dizin);

    // Sahiplik kararı (Sol akşam-1201 #7): silme, izleme ve etkin kayıt açma AYNI kilit altında tek kararla
    // sonuçlanır ve hiçbiri ötekini BEKLEMEZ. Kimliğin silinmesi sürüyorsa (`siliniyor_`) etkin kayıt ve izleme
    // sahipliği alınamaz (`alindi()` false; çağıran hemen hata verir); kimlik etkin ya da izleniyorsa silme
    // reddedilir. Dünya iş parçacığı hiçbir yolda silmenin bitmesini beklemez (koşul değişkeni yoktur).
    class EtkinKayit {
    public:
        EtkinKayit(KayitUclari& hizmet, std::string_view run_id);
        ~EtkinKayit();
        EtkinKayit(const EtkinKayit&) = delete;
        EtkinKayit& operator=(const EtkinKayit&) = delete;
        bool alindi() const noexcept { return alindi_; }

    private:
        KayitUclari& hizmet_;
        std::string run_id_;
        bool alindi_ = false;
    };

    // İzleme sürerken oynatılan kayıt (A3-K112): dosyası silinemez (409 `gecersiz_durum`; W5 Neon-3 Ö-6).
    // İzleme açılırken, kayıt açılmadan önce kurulur; izleme bitince ya da sürücü yıkılınca bırakılır.
    class IzlenenKayit {
    public:
        IzlenenKayit(KayitUclari& hizmet, std::string_view run_id);
        ~IzlenenKayit();
        IzlenenKayit(const IzlenenKayit&) = delete;
        IzlenenKayit& operator=(const IzlenenKayit&) = delete;
        bool alindi() const noexcept { return alindi_; }

    private:
        KayitUclari& hizmet_;
        std::string run_id_;
        bool alindi_ = false;
    };

    a3::KayitYaniti isle(a3::KayitIslemi islem, std::string_view run_id) override;
    std::unique_ptr<kayit::Okuyucu> izle(std::string_view run_id, a3::KayitYaniti& hata) const;

private:
    enum class Sahip { etkin, izlenen };
    bool sahiplik_al(Sahip sahip, std::string_view run_id);
    void sahiplik_birak(Sahip sahip, std::string_view run_id) noexcept;
    void silme_isaretini_kaldir(std::string_view run_id) noexcept;
    std::filesystem::path dizin_;
    // Yalnız kayıt açılışı/kapanışı, izleme açılışı/kapanışı ve HTTP silmenin karar anı. Kilit hiçbir disk
    // işlemi boyunca tutulmaz (silme kilit dışında yürür; `siliniyor_` işaretiyle korunur). Fizik döngüsünde
    // kullanılmaz. Kilit üzerinde bekleme (koşul değişkeni) yoktur: çakışma hemen sonuçlanır.
    std::mutex etkin_m_;
    std::string etkin_run_id_;
    std::string izlenen_run_id_;
    std::vector<std::string> siliniyor_;   // dosya sistemi silmesi sürenler (kilit dışında)

    // N3: `GET /kayitlar` listesindeki dosya başına özet. Anahtar `run_id`; boyut, değişiklik zamanı ve dosya
    // kimliği değişmediyse A6 taraması (CRC dahil) yinelenmez. Yakın zamanda değişmiş (hâlâ yazılıyor olabilir)
    // dosya önbelleğe alınmaz.
    struct ListeGirdisi {
        std::uint64_t boyut = 0;
        std::int64_t degisim_ns = 0;
        std::uint64_t kimlik = 0;
        std::string ozet;   // tek kayıt öğesinin sıkı JSON metni
    };
    std::mutex onbellek_m_;
    std::map<std::string, ListeGirdisi, std::less<>> onbellek_;
};

// Kaydın sonu (ns): kapanmış, sağlam kayıtta kapanıştaki son sim zamanı (`son_sim_t_ns`); değilse okunabilen
// önekteki son günlük zamanı. Kapanmış kayıtta son günlük zamanı kullanılmaz: izlemede yayınlanmayan
// `senaryo/oge_uygulama` iletileri koşunun ötesinde damgalı olabilir (durdurulan koşu).
std::int64_t kayit_sonu(const kayit::DosyaOzeti& o);

}  // namespace ida::sunucu
