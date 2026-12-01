// Doğrusal (Airy) sonlu derinlik dalga alanı ve spektrum üreteci (04 §2.4–§2.5; A5 §3.9, Ek D; A2 §3.4).
//
// Faz kuralı (bağlayıcı; AB-190, U-17, A2 §3.4):
//   θ_i = ω_i · t − k_i · (x cos β_i + y sin β_i) + φ_i
//   ζ(x, y, t) = Σ_i a_i · cos θ_i        (ortalama yüzeye göre, yukarı pozitif; NED z = −ζ)
//
// Koordinatlar: dünya NED (x kuzey, y doğu, z aşağı); dalga formüllerinde z_u = −z_n.
// Bileşenler A5 Ek D Philox4x32-10 ("fizik/dalga") akışından belirlenimci üretilir.
#pragma once

#include "ida/fizik/dunya.hpp"
#include "ida/fizik/parametreler.hpp"
#include "vek.hpp"

#include <cstdint>
#include <span>
#include <string>
#include <vector>

namespace ida::fizik::ic {

class DalgaAlani {
public:
    // Dalga spektrumunu doğrular ve bileşen listesini üretir.
    // `ortam.dalga.spektrum == yok` ise liste boş kalır (düz su) ve boş ileti döner.
    std::string kur(const OrtamParametreleri& ortam, std::uint64_t ana_tohum);

    bool etkin() const noexcept { return !bilesenler_.empty(); }
    const std::vector<DalgaBileseni>& bilesenler() const noexcept { return bilesenler_; }
    std::uint64_t tohum() const noexcept { return tohum_; }
    double genlik_toplami() const noexcept { return genlik_toplami_; }

    // 04 §2.4 nokta modeli ikinci koşulu: her bileşen için F_p,i(−d_ust) ≤ 0,01 ya da k_i · L_maks ≤ 2π/5.
    bool nokta_modeli_uygun(double d_ust, double l_maks) const noexcept;

    // RK4 aşama zamanı ortak olduğunda ω · t terimini noktalardan bağımsız hesapla.
    // Fazın diğer terimleri, yuvarlama sırasını korumak için nokta sorgusunda eklenir.
    // `fazlar` bileşen sayısından kısaysa yalnız sığan kadarı yazılır (taşma yok).
    void zaman_fazlarini_hesapla(double t_s, std::span<double> fazlar) const noexcept;

    // Yerel yüzey yüksekliği ζ(x, y, t), ortalama yüzeye göre yukarı pozitif (m). `zaman_fazlari` bileşen
    // sayısından kısaysa (boş dahil) bütün bileşenlerin ω · t değeri `t_s`'den aynı çarpımla hesaplanır.
    double yuzey_yuksekligi(double x_n, double y_n, double t_s,
                            std::span<const double> zaman_fazlari = {}) const noexcept;

    // Basınç yüksekliği (p − p_atm)/(ρ g) = z_n + Σ_i a_i · F_p,i(−z_n) · cos θ_i (m; 04 §2.4). Zaman fazı
    // için `yuzey_yuksekligi` ile aynı kural: `zaman_fazlari` kısaysa ω · t `t_s`'den hesaplanır.
    double basinc_yuksekligi(const V& p_n, double t_s, std::span<const double> zaman_fazlari) const noexcept;

    // Dalga yörünge hızı v_w (NED, m/s; akıntı hariç).
    V yorunge_hizi(const V& p_n, double t_s) const noexcept;

    // Yerel (Euler) dalga ivmesi ∂_t v_w (NED, m/s²).
    V yerel_ivme(const V& p_n, double t_s) const noexcept;

    // Hız gradyanı ∇v_w (NED, 1/s; J.m[i][j] = ∂v_{w,i} / ∂x_{n,j}).
    M hiz_gradyani(const V& p_n, double t_s) const noexcept;

    // Tek geçişte hız, yerel ivme ve hız gradyanı (sıcak yol; aynı cos/sin/cosh/sinh).
    void kinematik(const V& p_n, double t_s, V& hiz, V& ivme, M& grad) const noexcept;

private:
    struct OnHesap {
        double a = 0.0;
        double omega = 0.0;
        double k = 0.0;
        double kx = 0.0;    // k cos β
        double ky = 0.0;    // k sin β
        double cb = 1.0;    // cos β
        double sb = 0.0;    // sin β
        double phi = 0.0;
        double kh = 0.0;
        double a_w = 0.0;   // a ω
        double a_w2 = 0.0;  // a ω²
        double inv_cosh_kh = 0.0;
        double inv_sinh_kh = 0.0;
        double exp_m2kh = 0.0;
        bool derin = false;  // kh > 10 (04 §2.4 üstel güvenlik biçimi)
    };

    double derinlik_ = 0.0;
    std::uint64_t tohum_ = 0;
    double genlik_toplami_ = 0.0;
    std::vector<DalgaBileseni> bilesenler_;
    std::vector<OnHesap> on_;
};

}  // namespace ida::fizik::ic
