// Sim zamanıyla çalışan datagram modeli (A5 §3.10–3.11, Ek D.4–D.5). Yükler sunucudan
// gelir; model çerçevenin içeriğini bilmez ve karta yazmaz.
#pragma once

#include "ida/sensor/rastgele.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <optional>
#include <span>
#include <string>
#include <utility>
#include <vector>

namespace ida::senaryo { class Deger; }

namespace ida::sunucu {

struct PlanOlayi;

enum class KayipModeli : std::uint8_t { yok, bernoulli, gilbert_elliott };
enum class BaglantiYon : std::uint8_t { yukari, asagi };
// A6 §3.3 `yer_istasyonu/emulator.karar`.
enum class BaglantiKarari : std::uint8_t {
    teslim = 0, kayip = 1, kuyruk_dolu = 2, kopuk = 3, model_tutulamadi = 4, bayat_yetki = 5
};

// `baglanti.profiller.<ad>.{yukari,asagi}` (A5 §3.11).
struct YonAyari {
    std::int64_t gecikme_taban_ns = 0;
    std::int64_t titresim_ns = 0;
    double bant_genisligi = 0.0;        // bit/s; 0: sınırsız
    std::uint64_t kuyruk_siniri = 0;    // bayt; 0: sınırsız
    std::uint32_t hava_paketi = 0;      // bayt; 0: çerçeve başına datagram
    KayipModeli kayip = KayipModeli::yok;
    double kayip_p = 0.0;
    double bayt_bozma_orani = 0.0;
    double ge_lambda_gb = 0.0, ge_lambda_bg = 0.0, ge_k = 1.0, ge_h = 1.0;
};

struct BaglantiProfili {
    std::string profil;
    YonAyari yukari, asagi;
};

struct BaglantiOlayi {
    std::string kimlik;
    std::optional<std::int64_t> zaman_ns;
    std::function<bool(double, std::optional<std::uint16_t>)> kosul;
    std::optional<std::size_t> profil;  // yoksa kesinti
    std::int64_t sure_ns = 0;
    std::uint8_t yonler = 0;           // bit 0: yukarı, bit 1: aşağı
};

struct BaglantiAyari {
    std::vector<BaglantiProfili> profiller;  // boş: L0; ilk öğe: başlangıç profili
    std::vector<BaglantiOlayi> olaylar;
    bool gorev_ogesi_izle = false;
    bool etkin() const { return !profiller.empty(); }
};

bool baglanti_plani_kur(const senaryo::Deger& kok, BaglantiAyari& a, std::string& hata);
bool baglanti_olayi_ekle(const senaryo::Deger& kok, const senaryo::Deger& olay, const PlanOlayi& tetik,
                        BaglantiAyari& a, std::string& hata);

class BaglantiYonu {
public:
    // `yon`: "yukari" | "asagi" (A5-K84 alt sistem adı `baglanti/<profil>/<yon>/{cerceve,gecis}`).
    BaglantiYonu(const YonAyari& a, std::uint64_t ana_tohum, const std::string& profil, const char* yon);
    // Bant genişliği sınırlıyken hatta aynı anda tutulabilen en çok çerçeve (bellek sınırı; kurulumda
    // ayrılır, dünya döngüsünde ayırma yok). Aşılırsa çerçeve kuyruk taşması sayılır.
    static constexpr std::size_t kAzamiHatta = 1024;

    using Sonuc = BaglantiKarari;
    struct Karar {
        Sonuc sonuc = Sonuc::kuyruk_dolu;
        std::int64_t teslim_ns = 0;     // yalnız `teslim`
    };
    struct PaketUyesi {
        std::uint32_t bayt;
        Karar karar{};
    };
    // `t_ns` sim anında hattan çıkan çerçeveler. Ardışık çağrılarda `t_ns` azalmaz.
    Karar gonder(std::int64_t t_ns, std::uint32_t bayt);
    void gonder(std::int64_t t_ns, std::span<PaketUyesi> cerceveler);
    bool paketli() const { return a_.hava_paketi != 0; }
    void cerceve_atla(std::size_t adet) { n_ += adet; }   // gönderim sırasında kesinti
    // `t_ns` anında hatta bekleyen (serileştirmesi bitmemiş) bayt.
    std::uint32_t kuyruk_bayt(std::int64_t t_ns) const;

private:
    Karar datagram_gonder(std::int64_t t_ns, std::uint32_t bayt, std::uint64_t n);
    bool ge_iyi(std::int64_t t_ns);
    std::int64_t kalis_suresi(std::uint64_t i) const;

    YonAyari a_;
    sensor::Akis cerceve_, gecis_;
    std::uint64_t n_ = 0;                // çerçeve sırası: gönderim sırası, düşenler dahil (D.4)
    // GE (D.5): kalış i = [T_i, T_{i+1}); 0. kalış "iyi", tek sıralılar "kötü". Süreç t = 0'dan başlar.
    bool ge_basladi_ = false;
    std::uint64_t kalis_ = 0;
    std::int64_t kalis_bitis_ = 0;
    std::int64_t hat_bos_ns_ = 0;        // hattın serileştirmeyi bitirdiği an
    std::vector<std::pair<std::int64_t, std::uint32_t>> hatta_;  // (serileştirme bitişi, bayt); bitiş artan
};

class BaglantiModeli {
public:
    struct OlayDurumu {
        std::optional<std::int64_t> tetik_ns;
        std::optional<std::int64_t> uygulama_ns;
    };
    BaglantiModeli(const BaglantiAyari& a, std::uint64_t ana_tohum);
    void kosul_degerlendir(std::int64_t sonraki_ns, double derinlik, std::optional<std::uint16_t> gorev);
    std::span<const std::size_t> sinir(std::int64_t t_ns);
    std::span<const std::size_t> profil_celiskisi() const { return profil_celiskisi_; }
    std::uint64_t profil_celiski_adet() const { return profil_celiski_adet_; }
    const std::vector<OlayDurumu>& olay_durumlari() const { return olay_durumlari_; }
    bool kesik(BaglantiYon yon, std::int64_t t_ns) const;
    std::size_t profil() const { return profil_; }
    BaglantiYonu& yon_modeli(BaglantiYon yon, std::size_t profil);
    std::uint32_t kuyruk_bayt(BaglantiYon yon, std::int64_t t_ns) const;

private:
    const BaglantiAyari& ayar_;
    std::vector<std::array<BaglantiYonu, 2>> profiller_;
    std::vector<OlayDurumu> olay_durumlari_;
    std::vector<std::size_t> baslayanlar_;
    std::vector<std::size_t> profil_celiskisi_;
    std::uint64_t profil_celiski_adet_ = 0;
    std::array<std::int64_t, 2> kesinti_bitis_ns_{};
    std::size_t profil_ = 0;
};

// A3 kabulü ile sınır sonrasındaki model hesabı arasında ve paket kapanana kadar
// aynı girdi saklanır. Çağıran, hazır teslimler dahil sığayı `ekle`den önce denetler.
template <typename Yuk>
class BaglantiGirisKuyrugu {
public:
    struct Girdi {
        std::int64_t t_ns;
        std::uint32_t bayt;
        Yuk yuk;
        std::size_t profil = 0;
    };

    explicit BaglantiGirisKuyrugu(std::size_t azami)
    {
        yeni_.reserve(azami);
        paket_.reserve(azami);
        uyeler_.reserve(azami);
    }

    std::size_t size() const { return yeni_.size() + paket_.size(); }
    void ekle(std::int64_t t_ns, std::uint32_t bayt, const Yuk& yuk) { yeni_.push_back({t_ns, bayt, yuk}); }

    template <typename F>
    void kabul_et(BaglantiModeli& model, BaglantiYon yon, F&& karar)
    {
        const std::size_t profil = model.profil();
        BaglantiYonu& hat = model.yon_modeli(yon, profil);
        for (Girdi& g : yeni_) {
            if (model.kesik(yon, g.t_ns)) {
                hat.cerceve_atla(1u);
                karar(g, BaglantiYonu::Karar{BaglantiYonu::Sonuc::kopuk, 0});
            } else if (hat.paketli() || !paket_.empty()) {
                // Yeni profil, önceki profilin kapanmamış paketini geçemez.
                g.profil = profil;
                paket_.push_back(g);
            } else {
                karar(g, hat.gonder(g.t_ns, g.bayt));
            }
        }
        yeni_.clear();
    }

    template <typename F>
    void paketleri_kapat(std::int64_t t_ns, BaglantiModeli& model, BaglantiYon yon, F&& karar)
    {
        std::size_t i = 0;
        while (i < paket_.size() && paket_[i].t_ns < t_ns) {
            const Girdi& ilk = paket_[i];
            uyeler_.clear();
            std::size_t son = i;
            do {
                uyeler_.push_back({paket_[son].bayt});
                ++son;
            } while (son < paket_.size() && paket_[son].t_ns == ilk.t_ns && paket_[son].profil == ilk.profil);
            BaglantiYonu& hat = model.yon_modeli(yon, ilk.profil);
            if (model.kesik(yon, t_ns)) {
                hat.cerceve_atla(uyeler_.size());
                for (auto& u : uyeler_) {
                    u.karar.sonuc = BaglantiYonu::Sonuc::kopuk;
                }
            } else {
                hat.gonder(t_ns, uyeler_);
            }
            for (std::size_t j = 0; j < uyeler_.size(); ++j) {
                karar(paket_[i + j], uyeler_[j].karar);
            }
            i = son;
        }
        paket_.erase(paket_.begin(), paket_.begin() + static_cast<std::ptrdiff_t>(i));
    }

    // true: bu yük türünün bu oturuma ait bir girdisi zaten bekliyor.
    template <typename F>
    bool bekleyeni_bul(F&& bul)
    {
        for (auto* girdi : {&paket_, &yeni_}) {
            if (bul(*girdi)) {
                return true;
            }
        }
        return false;
    }

    template <typename F>
    void temizle(F&& iptal_olayi)
    {
        for (auto* girdi : {&paket_, &yeni_}) {
            for (const auto& g : *girdi) {
                iptal_olayi(g);
            }
            girdi->clear();
        }
    }

private:
    std::vector<Girdi> yeni_, paket_;
    std::vector<BaglantiYonu::PaketUyesi> uyeler_;
};

}  // namespace ida::sunucu
