// Bağlantı emülatörünün yön modeli (W5-hil-emulator; 06 §2.11; A5 §3.11, K74, Ek D.4, D.5):
// datagram taşıma; sabit gecikme + titreşim, bant genişliği ve kuyruk sınırı, Bernoulli ya da zamana
// bağlı Gilbert–Elliott kaybı. Sim zamanıyla sürülür, duvar saati okumaz; aynı ayar, tohum ve
// gönderim dizisi aynı kararları verir. Çerçevenin içeriğini bilmez: yalnız anı ve boyu.
#pragma once

#include "ida/sensor/rastgele.hpp"

#include <cstddef>
#include <cstdint>
#include <string>
#include <utility>
#include <vector>

namespace ida::sunucu {

enum class KayipModeli : std::uint8_t { yok, bernoulli, gilbert_elliott };

// `baglanti.profiller.<ad>.{yukari,asagi}` (A5 §3.11).
struct YonAyari {
    std::int64_t gecikme_taban_ns = 0;
    std::int64_t titresim_ns = 0;
    double bant_genisligi = 0.0;        // bit/s; 0: sınırsız
    std::uint64_t kuyruk_siniri = 0;    // bayt; 0: sınırsız
    KayipModeli kayip = KayipModeli::yok;
    double kayip_p = 0.0;
    double ge_lambda_gb = 0.0, ge_lambda_bg = 0.0, ge_k = 1.0, ge_h = 1.0;
};

struct BaglantiAyari {
    bool etkin = false;                 // false: L0 → emülatör kurulmaz, yol bugünküyle aynı
    std::string profil;
    YonAyari yukari, asagi;
};

class BaglantiYonu {
public:
    // `yon`: "yukari" | "asagi" (A5-K84 alt sistem adı `baglanti/<profil>/<yon>/{cerceve,gecis}`).
    BaglantiYonu(const YonAyari& a, std::uint64_t ana_tohum, const std::string& profil, const char* yon);
    // Bant genişliği sınırlıyken hatta aynı anda tutulabilen en çok çerçeve (bellek sınırı; kurulumda
    // ayrılır, dünya döngüsünde ayırma yok). Aşılırsa çerçeve kuyruk taşması sayılır.
    static constexpr std::size_t kAzamiHatta = 1024;

    enum class Sonuc : std::uint8_t { teslim, kayip, kuyruk_dolu };
    struct Karar {
        Sonuc sonuc = Sonuc::kuyruk_dolu;
        std::int64_t teslim_ns = 0;     // yalnız `teslim`
    };
    // `t_ns` sim anında gönderilen `bayt` boylu çerçeve. Ardışık çağrılarda `t_ns` azalmaz.
    Karar gonder(std::int64_t t_ns, std::uint32_t bayt);
    // `t_ns` anında hatta bekleyen (serileştirmesi bitmemiş) bayt.
    std::uint32_t kuyruk_bayt(std::int64_t t_ns) const;
    std::uint64_t dusen() const { return dusen_; }   // kayıp + kuyruk taşması

private:
    bool ge_iyi(std::int64_t t_ns);
    std::int64_t kalis_suresi(std::uint64_t i) const;

    YonAyari a_;
    sensor::Akis cerceve_, gecis_;
    std::uint64_t n_ = 0;                // çerçeve sırası: gönderim sırası, düşenler dahil (D.4)
    std::uint64_t dusen_ = 0;
    // GE (D.5): kalış i = [T_i, T_{i+1}); 0. kalış "iyi", tek sıralılar "kötü". Süreç t = 0'dan başlar.
    bool ge_basladi_ = false;
    std::uint64_t kalis_ = 0;
    std::int64_t kalis_bitis_ = 0;
    std::int64_t hat_bos_ns_ = 0;        // hattın serileştirmeyi bitirdiği an
    std::vector<std::pair<std::int64_t, std::uint32_t>> hatta_;  // (serileştirme bitişi, bayt); bitiş artan
};

}  // namespace ida::sunucu
