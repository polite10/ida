// A3 kayıt uçlarının depolama arayüzü. Çağrılar G/Ç işçisi üzerinde yürür.
#pragma once

#include <chrono>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <memory>
#include <span>
#include <string>
#include <string_view>

namespace ida::a3 {

class KayitIndirme {
public:
    virtual ~KayitIndirme() = default;
    virtual bool oku(std::uint64_t konum, std::span<char> hedef) = 0;
};

enum class KayitIslemi { liste, ust_veri, dosya, sil };

struct KayitYaniti {
    std::string hata_kodu;
    std::string ileti;
    std::string json;
    std::shared_ptr<KayitIndirme> indirme;
    std::uint64_t boyut = 0;
};

class KayitHizmeti {
public:
    virtual ~KayitHizmeti() = default;
    virtual KayitYaniti isle(KayitIslemi islem, std::string_view run_id) = 0;
};

struct KayitKomutu {
    std::uint32_t komut_no;
    std::uint32_t istemci_id;
    std::string_view istek_kimligi;
    std::string_view yontem;
    std::string_view yol;
    std::string_view govde;
    std::chrono::steady_clock::time_point alim;
    std::uint16_t http_durum;
    std::string_view hata_kodu;
};

struct KayitGecersizIstek {
    std::uint32_t komut_no = 0;
    std::uint32_t istemci_id = 0;
    std::string_view yontem;
    std::string_view yol;
    std::chrono::steady_clock::time_point alim{};
    std::uint64_t bildirilen_uzunluk = std::numeric_limits<std::uint64_t>::max();
    std::uint64_t okunan_uzunluk = 0;
    bool sinir_asildi = false;
    std::uint16_t http_durum = 0;
    std::string_view hata_kodu;
    std::span<const std::uint8_t> govde;
};

// `baslat` kaydın açılmasından önce alınır, bu yüzden isteği yeni dünyaya taşır.
struct KayitBaslatIstegi {
    std::string istek_kimligi;
    std::string govde;
    std::chrono::steady_clock::time_point alim;
};

class KomutKaydiHedefi {
public:
    virtual ~KomutKaydiHedefi() = default;
    virtual void yaz(const KayitKomutu& komut, std::string_view run_id, std::int64_t sim_t_ns,
                     std::uint64_t adim) = 0;
    virtual void yaz_gecersiz(const KayitGecersizIstek& istek, std::string_view run_id, std::int64_t sim_t_ns,
                              std::uint64_t adim)
    {
        (void)istek;
        (void)run_id;
        (void)sim_t_ns;
        (void)adim;
    }
};

class TekrarPlani {
public:
    virtual ~TekrarPlani() = default;
};

struct TekrarHazirligi {
    std::shared_ptr<TekrarPlani> plan;
    std::string hata_kodu;
    std::string ileti;
    std::string ayrinti_json;
};

class TekrarHizmeti {
public:
    virtual ~TekrarHizmeti() = default;
    virtual TekrarHazirligi hazirla(std::string_view kaynak_run_id, bool guvencesiz) = 0;
};

}  // namespace ida::a3
