#include "baglanti_emulatoru.hpp"

#include <algorithm>
#include <cmath>
#include <limits>

namespace ida::sunucu {
namespace {

constexpr std::int64_t kSonsuz = std::numeric_limits<std::int64_t>::max();

std::int64_t doygun_topla(std::int64_t a, std::int64_t b)   // a, b >= 0
{
    return a > kSonsuz - b ? kSonsuz : a + b;
}

// Negatif olmayan binary64 ns değerini yukarı yuvarlar; i64'e sığmayan doyar.
std::int64_t ns_tavan(double d)
{
    const double c = std::ceil(d);
    return c >= 9.0e18 ? kSonsuz : static_cast<std::int64_t>(c);
}

std::string akis_adi(const std::string& profil, const char* yon, const char* dizi)
{
    return "baglanti/" + profil + "/" + yon + "/" + dizi;
}

}  // namespace

BaglantiYonu::BaglantiYonu(const YonAyari& a, std::uint64_t ana_tohum, const std::string& profil, const char* yon)
    : a_(a), cerceve_(ana_tohum, akis_adi(profil, yon, "cerceve")), gecis_(ana_tohum, akis_adi(profil, yon, "gecis"))
{
    hatta_.reserve(kAzamiHatta);
}

// D.5: d_i = max(1, ⌈−log(u(w0)) · m_i⌉) ns; m_i = 1e9 / λ.
std::int64_t BaglantiYonu::kalis_suresi(std::uint64_t i) const
{
    const double m = 1e9 / ((i % 2u) == 0u ? a_.ge_lambda_gb : a_.ge_lambda_bg);
    return std::max<std::int64_t>(1, ns_tavan(gecis_.ustel(i, 0u) * m));
}

bool BaglantiYonu::ge_iyi(std::int64_t t_ns)
{
    if (!ge_basladi_) {
        ge_basladi_ = true;
        kalis_ = 0;
        kalis_bitis_ = kalis_suresi(0);
    }
    while (t_ns >= kalis_bitis_ && kalis_bitis_ != kSonsuz) {
        ++kalis_;
        kalis_bitis_ = doygun_topla(kalis_bitis_, kalis_suresi(kalis_));
    }
    return (kalis_ % 2u) == 0u;
}

BaglantiYonu::Karar BaglantiYonu::gonder(std::int64_t t_ns, std::uint32_t bayt)
{
    const std::uint64_t n = n_++;
    std::size_t biten = 0;
    while (biten < hatta_.size() && hatta_[biten].first <= t_ns) {
        ++biten;
    }
    hatta_.erase(hatta_.begin(), hatta_.begin() + static_cast<std::ptrdiff_t>(biten));
    // Kuyruk sınırı (sondan düşürme): yeni çerçeve sığmıyorsa hiç hatta girmez.
    if ((a_.kuyruk_siniri != 0u && std::uint64_t{kuyruk_bayt(t_ns)} + bayt > a_.kuyruk_siniri) ||
        hatta_.size() >= kAzamiHatta) {
        ++dusen_;
        return Karar{Sonuc::kuyruk_dolu, 0};
    }
    // Serileştirme: bayt × 8 / hız. Havada kaybolacak çerçeve de hattı meşgul eder.
    std::int64_t bitis = t_ns;
    if (a_.bant_genisligi > 0.0) {
        const std::int64_t bas = std::max(t_ns, hat_bos_ns_);
        bitis = doygun_topla(bas, ns_tavan(static_cast<double>(bayt) * 8.0 * 1e9 / a_.bant_genisligi));
        hat_bos_ns_ = bitis;
        hatta_.emplace_back(bitis, bayt);
    }
    // D.4: w0 kayıp, w1 titreşim.
    const auto w = cerceve_.sozcukler(n, 0u);
    bool gecti = true;
    if (a_.kayip == KayipModeli::bernoulli) {
        gecti = !(sensor::duzgun_donusum(w[0]) < a_.kayip_p);
    } else if (a_.kayip == KayipModeli::gilbert_elliott) {
        const bool iyi = ge_iyi(t_ns);   // durum gönderim anındaki kalıştan
        gecti = sensor::duzgun_donusum(w[0]) < (iyi ? a_.ge_k : a_.ge_h);
    }
    if (!gecti) {
        ++dusen_;
        return Karar{Sonuc::kayip, 0};
    }
    std::int64_t gecikme = a_.gecikme_taban_ns;
    if (a_.titresim_ns > 0) {
        const double aralik = 2.0 * static_cast<double>(a_.titresim_ns) + 1.0;
        gecikme += static_cast<std::int64_t>(std::floor(sensor::duzgun_donusum(w[1]) * aralik)) - a_.titresim_ns;
    }
    return Karar{Sonuc::teslim, doygun_topla(bitis, std::max<std::int64_t>(0, gecikme))};
}

std::uint32_t BaglantiYonu::kuyruk_bayt(std::int64_t t_ns) const
{
    std::uint64_t toplam = 0;
    for (const auto& [bitis, bayt] : hatta_) {
        if (bitis > t_ns) {
            toplam += bayt;
        }
    }
    return static_cast<std::uint32_t>(std::min<std::uint64_t>(toplam, std::numeric_limits<std::uint32_t>::max()));
}

}  // namespace ida::sunucu
