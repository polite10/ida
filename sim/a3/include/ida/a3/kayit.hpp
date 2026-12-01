// A3 kayıt uçlarının depolama arayüzü. Çağrılar G/Ç işçisi üzerinde yürür.
#pragma once

#include <cstddef>
#include <cstdint>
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

}  // namespace ida::a3
