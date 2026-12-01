// Doğrusal (Airy) sonlu derinlik dalga alanı ve spektrum üreteci (dalga.hpp).
#include "dalga.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <numbers>
#include <string_view>

namespace ida::fizik::ic {

namespace {

constexpr double kPi = std::numbers::pi;
constexpr double kIkiPi = 2.0 * kPi;

// ---- A5 Ek D: SHA-256 + Philox4x32-10 ("fizik/dalga"; A5-K83, K84, K110, K111) ----
// ida_fizik dış bağımlılık almaz (yalnız Eigen); Ek D üreteci burada kendi içinde tanımlıdır.
constexpr std::array<std::uint32_t, 64> kShaK = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u};

constexpr std::uint32_t rotr(std::uint32_t x, unsigned n) noexcept { return (x >> n) | (x << (32u - n)); }

std::uint32_t le32(const std::uint8_t* b) noexcept
{
    return static_cast<std::uint32_t>(b[0]) | (static_cast<std::uint32_t>(b[1]) << 8u) |
           (static_cast<std::uint32_t>(b[2]) << 16u) | (static_cast<std::uint32_t>(b[3]) << 24u);
}

std::array<std::uint8_t, 32> sha256_hesapla(const std::uint8_t* veri, std::size_t boy)
{
    std::array<std::uint32_t, 8> h = {0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
                                      0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u};
    std::vector<std::uint8_t> m(veri, veri + boy);
    const std::uint64_t bit_boyu = static_cast<std::uint64_t>(boy) * 8u;
    m.push_back(0x80u);
    while ((m.size() % 64u) != 56u) {
        m.push_back(0u);
    }
    for (int i = 7; i >= 0; --i) {
        m.push_back(static_cast<std::uint8_t>((bit_boyu >> (8 * i)) & 0xFFu));
    }
    for (std::size_t blok = 0; blok < m.size(); blok += 64u) {
        std::array<std::uint32_t, 64> w{};
        for (std::size_t i = 0; i < 16u; ++i) {
            const std::uint8_t* b = &m[blok + 4u * i];
            w[i] = (static_cast<std::uint32_t>(b[0]) << 24u) | (static_cast<std::uint32_t>(b[1]) << 16u) |
                   (static_cast<std::uint32_t>(b[2]) << 8u) | static_cast<std::uint32_t>(b[3]);
        }
        for (std::size_t i = 16u; i < 64u; ++i) {
            const std::uint32_t s0 = rotr(w[i - 15u], 7u) ^ rotr(w[i - 15u], 18u) ^ (w[i - 15u] >> 3u);
            const std::uint32_t s1 = rotr(w[i - 2u], 17u) ^ rotr(w[i - 2u], 19u) ^ (w[i - 2u] >> 10u);
            w[i] = w[i - 16u] + s0 + w[i - 7u] + s1;
        }
        std::uint32_t a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
        for (std::size_t i = 0; i < 64u; ++i) {
            const std::uint32_t S1 = rotr(e, 6u) ^ rotr(e, 11u) ^ rotr(e, 25u);
            const std::uint32_t ch = (e & f) ^ (~e & g);
            const std::uint32_t t1 = hh + S1 + ch + kShaK[i] + w[i];
            const std::uint32_t S0 = rotr(a, 2u) ^ rotr(a, 13u) ^ rotr(a, 22u);
            const std::uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
            const std::uint32_t t2 = S0 + maj;
            hh = g;
            g = f;
            f = e;
            e = d + t1;
            d = c;
            c = b;
            b = a;
            a = t1 + t2;
        }
        h[0] += a;
        h[1] += b;
        h[2] += c;
        h[3] += d;
        h[4] += e;
        h[5] += f;
        h[6] += g;
        h[7] += hh;
    }
    std::array<std::uint8_t, 32> ozet{};
    for (std::size_t i = 0; i < 8u; ++i) {
        ozet[4u * i] = static_cast<std::uint8_t>(h[i] >> 24u);
        ozet[4u * i + 1u] = static_cast<std::uint8_t>((h[i] >> 16u) & 0xFFu);
        ozet[4u * i + 2u] = static_cast<std::uint8_t>((h[i] >> 8u) & 0xFFu);
        ozet[4u * i + 3u] = static_cast<std::uint8_t>(h[i] & 0xFFu);
    }
    return ozet;
}

std::array<std::uint32_t, 2> dalga_anahtari(std::uint64_t ana_tohum)
{
    std::vector<std::uint8_t> girdi;
    constexpr std::string_view kOn = "IDA-A5-RNG-1";
    constexpr std::string_view kAd = "fizik/dalga";
    girdi.reserve(kOn.size() + 1u + 8u + kAd.size() + 1u);
    for (const char c : kOn) {
        girdi.push_back(static_cast<std::uint8_t>(c));
    }
    girdi.push_back(0u);
    for (int i = 0; i < 8; ++i) {
        girdi.push_back(static_cast<std::uint8_t>((ana_tohum >> (8 * i)) & 0xFFu));
    }
    for (const char c : kAd) {
        girdi.push_back(static_cast<std::uint8_t>(c));
    }
    girdi.push_back(0u);
    const std::array<std::uint8_t, 32> k = sha256_hesapla(girdi.data(), girdi.size());
    return {le32(&k[0]), le32(&k[4])};
}

std::array<std::uint32_t, 4> philox(std::uint64_t n, std::uint32_t c2, const std::array<std::uint32_t, 2>& anahtar) noexcept
{
    constexpr std::uint64_t kM0 = 0xD2511F53u;
    constexpr std::uint64_t kM1 = 0xCD9E8D57u;
    constexpr std::uint32_t kW0 = 0x9E3779B9u;
    constexpr std::uint32_t kW1 = 0xBB67AE85u;
    std::array<std::uint32_t, 4> c = {static_cast<std::uint32_t>(n & 0xFFFFFFFFu),
                                      static_cast<std::uint32_t>(n >> 32u), c2, 0u};
    std::uint32_t k0 = anahtar[0];
    std::uint32_t k1 = anahtar[1];
    for (int tur = 0; tur < 10; ++tur) {
        const std::uint64_t p0 = kM0 * c[0];
        const std::uint64_t p1 = kM1 * c[2];
        const std::uint32_t hi0 = static_cast<std::uint32_t>(p0 >> 32u);
        const std::uint32_t lo0 = static_cast<std::uint32_t>(p0 & 0xFFFFFFFFu);
        const std::uint32_t hi1 = static_cast<std::uint32_t>(p1 >> 32u);
        const std::uint32_t lo1 = static_cast<std::uint32_t>(p1 & 0xFFFFFFFFu);
        c = {hi1 ^ c[1] ^ k0, lo1, hi0 ^ c[3] ^ k1, lo0};
        k0 += kW0;
        k1 += kW1;
    }
    return c;
}

double duzgun(std::uint32_t x) noexcept { return (static_cast<double>(x) + 0.5) * 2.3283064365386962890625e-10; }

// Sonlu derinlik dispersiyon denklemi: ω² = g k tanh(k h) (04 §2.4).
// Sabit 16 Newton–Raphson yinelemesi (belirlenimci).
double dispersiyon_coz(double omega, double g, double h) noexcept
{
    const double w2 = omega * omega;
    const double k0 = w2 / g;
    const double k0h = k0 * h;
    // Fenton–McKee (1990) başlangıç tahmini; bütün derinlik rejimlerinde ≈ %1,5 içinde.
    const double th0 = std::tanh(std::pow(k0h, 0.75));
    double k = th0 > 0.0 ? k0 / std::pow(th0, 2.0 / 3.0) : k0;
    for (int iter = 0; iter < 16; ++iter) {
        const double kh = k * h;
        const double th = kh > 20.0 ? 1.0 : std::tanh(kh);
        const double ch = kh > 20.0 ? 1.0e10 : std::cosh(kh);
        const double sech2 = kh > 20.0 ? 0.0 : 1.0 / (ch * ch);
        const double fk = g * k * th - w2;
        const double dfk = g * (th + kh * sech2);
        if (dfk > 0.0) {
            k -= fk / dfk;
        }
        if (!(k > 0.0)) {
            k = k0;
        }
    }
    return k;
}

// Pierson–Moskowitz ve DNV düzeltmeli JONSWAP enerji yoğunluğu S(ω) (m²·s/rad; 04 §2.5, D04 #6).
double spektrum_degeri(DalgaSpektrumu tur, double omega, double hs, double wp, double gamma) noexcept
{
    const double r = wp / omega;
    const double r4 = r * r * r * r;
    const double pm = (5.0 / 16.0) * hs * hs * r4 / omega * std::exp(-1.25 * r4);
    if (tur == DalgaSpektrumu::pierson_moskowitz) {
        return pm;
    }
    const double a_gamma = 1.0 - 0.287 * std::log(gamma);
    const double sigma = omega <= wp ? 0.07 : 0.09;
    const double d = (omega - wp) / (sigma * wp);
    return a_gamma * pm * std::pow(gamma, std::exp(-0.5 * d * d));
}

// cos^(2s)(δβ / 2) dağılımından [−π, π] içinde ters CDF örneklemesi (A5 §3.9).
double yayilim_ornekle(double u, double s)
{
    constexpr int kAdim = 256;
    std::array<double, kAdim + 1> cdf{};
    cdf[0] = 0.0;
    const double dth = kIkiPi / static_cast<double>(kAdim);
    auto f = [s](double th) {
        const double c = std::max(0.0, std::cos(0.5 * th));
        return std::pow(c, 2.0 * s);
    };
    double onceki = f(-kPi);
    for (int i = 1; i <= kAdim; ++i) {
        const double th = -kPi + static_cast<double>(i) * dth;
        const double simdi = f(th);
        cdf[static_cast<std::size_t>(i)] = cdf[static_cast<std::size_t>(i - 1)] + 0.5 * (onceki + simdi) * dth;
        onceki = simdi;
    }
    const double top = cdf[kAdim];
    if (!(top > 0.0)) {
        return 0.0;
    }
    const double hedef = std::clamp(u, 0.0, 1.0) * top;
    int lo = 0;
    int hi = kAdim;
    while (lo + 1 < hi) {
        const int mid = (lo + hi) / 2;
        if (cdf[static_cast<std::size_t>(mid)] <= hedef) {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    const double c0 = cdf[static_cast<std::size_t>(lo)];
    const double c1 = cdf[static_cast<std::size_t>(hi)];
    const double frac = (c1 > c0) ? (hedef - c0) / (c1 - c0) : 0.0;
    return -kPi + (static_cast<double>(lo) + frac) * dth;
}

}  // namespace

std::string DalgaAlani::kur(const OrtamParametreleri& ortam, std::uint64_t ana_tohum)
{
    bilesenler_.clear();
    on_.clear();
    genlik_toplami_ = 0.0;
    tohum_ = ana_tohum;
    derinlik_ = ortam.derinlik;

    const Dalga& d = ortam.dalga;
    if (d.spektrum == DalgaSpektrumu::yok) {
        return {};
    }
    if (!std::isfinite(ortam.derinlik) || !(ortam.derinlik > 0.0)) {
        return "A5 §3.9: dalga varken ortam.derinlik pozitif ve sonlu olmalı";
    }
    if (!std::isfinite(d.hs) || !(d.hs > 0.0) || d.tepe_periyodu_ns <= 0) {
        return "A5-K37: ortam.dalga.hs ve tepe_periyodu_ns pozitif olmalı";
    }
    if (!std::isfinite(d.yon)) {
        return "A5 §3.9: ortam.dalga.yon sonlu olmalı";
    }
    if (d.bilesen_sayisi < 1 || d.bilesen_sayisi > 256) {
        return "A5-K116: ortam.dalga.bilesen_sayisi 1–256 olmalı";
    }
    if (d.spektrum == DalgaSpektrumu::jonswap && (!std::isfinite(d.gamma) || !(d.gamma >= 1.0))) {
        return "A5 §3.9: ortam.dalga.gamma ≥ 1 olmalı";
    }
    if (d.yayilim == DalgaYayilimi::cos2s && (!std::isfinite(d.yayilim_s) || !(d.yayilim_s > 0.0))) {
        return "A5 §3.9: ortam.dalga.yayilim_s pozitif olmalı";
    }

    const int N = d.bilesen_sayisi;
    const double tp = static_cast<double>(d.tepe_periyodu_ns) * 1e-9;
    const double wp = kIkiPi / tp;
    const double w_min = 0.5 * wp;
    const double w_max = 3.0 * wp;
    const double dw = (N > 1) ? (w_max - w_min) / static_cast<double>(N) : 0.0;

    const std::array<std::uint32_t, 2> anahtar = dalga_anahtari(ana_tohum);
    bilesenler_.resize(static_cast<std::size_t>(N));
    on_.resize(static_cast<std::size_t>(N));
    std::vector<double> enerjiler(static_cast<std::size_t>(N), 0.0);
    double m0_ham = 0.0;

    for (int i = 0; i < N; ++i) {
        const auto u = static_cast<std::size_t>(i);
        const std::array<std::uint32_t, 4> w = philox(static_cast<std::uint64_t>(i), 0u, anahtar);
        const double u_frek = duzgun(w[0]);
        const double u_faz = duzgun(w[1]);
        const double u_yon = duzgun(w[2]);

        const double omega = (N == 1) ? wp : (w_min + (static_cast<double>(i) + u_frek) * dw);
        const double k = dispersiyon_coz(omega, ortam.yercekimi, ortam.derinlik);
        const double beta = d.yon + (d.yayilim == DalgaYayilimi::cos2s && N > 1 ? yayilim_ornekle(u_yon, d.yayilim_s) : 0.0);
        const double phi = kIkiPi * u_faz;

        const double e_i = (N == 1) ? (d.hs * d.hs / 16.0)
                                    : (spektrum_degeri(d.spektrum, omega, d.hs, wp, d.gamma) * dw);
        enerjiler[u] = std::max(0.0, e_i);
        m0_ham += enerjiler[u];

        DalgaBileseni& b = bilesenler_[u];
        b.omega = omega;
        b.k = k;
        b.beta = beta;
        b.phi = phi;
    }

    const double m0_hedef = (d.hs * d.hs) / 16.0;
    const double olcek = m0_ham > 0.0 ? (m0_hedef / m0_ham) : 0.0;
    genlik_toplami_ = 0.0;
    for (int i = 0; i < N; ++i) {
        const auto u = static_cast<std::size_t>(i);
        DalgaBileseni& b = bilesenler_[u];
        b.a = std::sqrt(2.0 * enerjiler[u] * olcek);
        genlik_toplami_ += std::abs(b.a);

        OnHesap& o = on_[u];
        o.a = b.a;
        o.omega = b.omega;
        o.k = b.k;
        o.cb = std::cos(b.beta);
        o.sb = std::sin(b.beta);
        o.kx = b.k * o.cb;
        o.ky = b.k * o.sb;
        o.phi = b.phi;
        o.kh = b.k * ortam.derinlik;
        o.a_w = b.a * b.omega;
        o.a_w2 = o.a_w * b.omega;
        o.derin = o.kh > 10.0;
        if (o.derin) {
            o.exp_m2kh = std::exp(-2.0 * o.kh);
            o.inv_cosh_kh = 1.0 / (1.0 + o.exp_m2kh);
            o.inv_sinh_kh = 1.0 / (1.0 - o.exp_m2kh);
        } else {
            o.inv_cosh_kh = 1.0 / std::cosh(o.kh);
            o.inv_sinh_kh = 1.0 / std::sinh(o.kh);
        }
    }
    return {};
}

bool DalgaAlani::nokta_modeli_uygun(double d_ust, double l_maks) const noexcept
{
    constexpr double kEps = 0.01;
    constexpr double kUzunDalga = kIkiPi / 5.0;
    const double z_u = std::max(-derinlik_, -d_ust);
    for (const OnHesap& o : on_) {
        if (o.k * l_maks <= kUzunDalga) {
            continue;
        }
        double fp = 0.0;
        if (o.derin) {
            const double kz = std::min(o.k * z_u, 10.0);
            fp = (std::exp(kz) + std::exp(-kz - 2.0 * o.kh)) * o.inv_cosh_kh;
        } else {
            fp = std::cosh(o.k * (z_u + derinlik_)) * o.inv_cosh_kh;
        }
        if (fp > kEps) {
            return false;
        }
    }
    return true;
}

void DalgaAlani::zaman_fazlarini_hesapla(double t_s, std::span<double> fazlar) const noexcept
{
    const std::size_t n = std::min(on_.size(), fazlar.size());
    for (std::size_t i = 0; i < n; ++i) {
        fazlar[i] = on_[i].omega * t_s;
    }
}

double DalgaAlani::yuzey_yuksekligi(double x_n, double y_n, double t_s,
                                  std::span<const double> zaman_fazlari) const noexcept
{
    // Yeterli uzunlukta önceden hesaplanmış faz yoksa (boş ya da kısa) hepsi `t_s`'den hesaplanır. Koşul döngüden
    // bağımsızdır: sıcak yolda bileşen başına ek denetim yok.
    const bool onceden = zaman_fazlari.size() >= on_.size();
    double zeta = 0.0;
    for (std::size_t i = 0; i < on_.size(); ++i) {
        const OnHesap& o = on_[i];
        const double wt = onceden ? zaman_fazlari[i] : o.omega * t_s;
        const double th = wt - (o.kx * x_n + o.ky * y_n) + o.phi;
        zeta += o.a * std::cos(th);
    }
    return zeta;
}

double DalgaAlani::basinc_yuksekligi(const V& p_n, double t_s, std::span<const double> zaman_fazlari) const noexcept
{
    const double z_u = std::max(-derinlik_, -p_n.z);
    const bool onceden = zaman_fazlari.size() >= on_.size();   // yuzey_yuksekligi ile aynı kural
    double dyn = 0.0;
    for (std::size_t i = 0; i < on_.size(); ++i) {
        const OnHesap& o = on_[i];
        const double wt = onceden ? zaman_fazlari[i] : o.omega * t_s;
        const double th = wt - (o.kx * p_n.x + o.ky * p_n.y) + o.phi;
        double fp = 0.0;
        if (o.derin) {
            const double kz = std::min(o.k * z_u, 10.0);
            fp = (std::exp(kz) + std::exp(-kz - 2.0 * o.kh)) * o.inv_cosh_kh;
        } else {
            const double arg = std::min(o.k * (z_u + derinlik_), 20.0);
            fp = std::cosh(arg) * o.inv_cosh_kh;
        }
        dyn += o.a * fp * std::cos(th);
    }
    return p_n.z + dyn;
}

void DalgaAlani::kinematik(const V& p_n, double t_s, V& hiz, V& ivme, M& grad) const noexcept
{
    hiz = V{};
    ivme = V{};
    grad = M{};
    if (on_.empty()) {
        return;
    }
    const double z_u = std::max(-derinlik_, -p_n.z);
    for (const OnHesap& o : on_) {
        const double th = o.omega * t_s - (o.kx * p_n.x + o.ky * p_n.y) + o.phi;
        const double ct = std::cos(th);
        const double st = std::sin(th);
        double ch = 0.0;
        double sh = 0.0;
        if (o.derin) {
            const double kz = std::min(o.k * z_u, 10.0);
            const double ep = std::exp(kz);
            const double em = std::exp(-kz - 2.0 * o.kh);
            ch = (ep + em) * o.inv_sinh_kh;
            sh = (ep - em) * o.inv_sinh_kh;
        } else {
            const double arg = std::min(o.k * (z_u + derinlik_), 20.0);
            ch = std::cosh(arg) * o.inv_sinh_kh;
            sh = std::sinh(arg) * o.inv_sinh_kh;
        }
        // Hız (NED; 04 §2.4): u_h = a ω ch cos θ, w_n = −w_up = a ω sh sin θ.
        const double uh = o.a_w * ch * ct;
        const double wn = o.a_w * sh * st;
        hiz.x += uh * o.cb;
        hiz.y += uh * o.sb;
        hiz.z += wn;

        // Yerel ivme ∂_t v_w (NED): ∂_t u_h = −a ω² ch sin θ, ∂_t w_n = a ω² sh cos θ.
        const double duh_dt = -o.a_w2 * ch * st;
        const double dwn_dt = o.a_w2 * sh * ct;
        ivme.x += duh_dt * o.cb;
        ivme.y += duh_dt * o.sb;
        ivme.z += dwn_dt;

        // Hız gradyanı ∇v_w (NED, analitik türevler; ∇·v_w = 0, ∇×v_w = 0).
        const double duh_dx = o.a_w * o.kx * ch * st;
        const double duh_dy = o.a_w * o.ky * ch * st;
        const double duh_dz = -o.a_w * o.k * sh * ct;
        grad.m[0][0] += duh_dx * o.cb;
        grad.m[0][1] += duh_dy * o.cb;
        grad.m[0][2] += duh_dz * o.cb;
        grad.m[1][0] += duh_dx * o.sb;
        grad.m[1][1] += duh_dy * o.sb;
        grad.m[1][2] += duh_dz * o.sb;
        grad.m[2][0] += -o.a_w * o.kx * sh * ct;
        grad.m[2][1] += -o.a_w * o.ky * sh * ct;
        grad.m[2][2] += -o.a_w * o.k * ch * st;
    }
}

V DalgaAlani::yorunge_hizi(const V& p_n, double t_s) const noexcept
{
    V hiz{}, ivme{};
    M grad{};
    kinematik(p_n, t_s, hiz, ivme, grad);
    return hiz;
}

V DalgaAlani::yerel_ivme(const V& p_n, double t_s) const noexcept
{
    V hiz{}, ivme{};
    M grad{};
    kinematik(p_n, t_s, hiz, ivme, grad);
    return ivme;
}

M DalgaAlani::hiz_gradyani(const V& p_n, double t_s) const noexcept
{
    V hiz{}, ivme{};
    M grad{};
    kinematik(p_n, t_s, hiz, ivme, grad);
    return grad;
}

}  // namespace ida::fizik::ic
