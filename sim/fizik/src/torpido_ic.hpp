// İç yardımcı: torpido hidrodinamiği, hedef kinematiği ve sürekli (swept) AABB çarpışma tespiti.
#pragma once

#include "ida/fizik/torpido.hpp"
#include "vek.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <numbers>
#include <utility>

namespace ida::fizik::ic {

struct LambKatsayilari {
    double k1 = 0.0;  // eksenel
    double k2 = 0.0;  // yanal
};

// Prolate sferoid (yarı eksenler a ≥ b > 0) için Lamb eklenmiş kütle katsayıları (04 §2.8).
inline LambKatsayilari prolate_lamb_k(double a, double b) noexcept
{
    if (!std::isfinite(a) || !std::isfinite(b) || !(a > 0.0) || !(b > 0.0)) {
        return {0.5, 0.5};
    }
    const double oran = std::min(b / a, 1.0);
    const double e2 = 1.0 - oran * oran;
    if (e2 <= 1e-12) {
        return {0.5, 0.5};  // küre sınırı
    }
    if (e2 >= 1.0 - 1e-12) {
        return {0.0, 1.0};  // ince çubuk sınırı (log tekilliğinden koruma)
    }
    const double e = std::sqrt(e2);
    const double ln_terim = 0.5 * std::log((1.0 + e) / (1.0 - e));
    const double alpha0 = (2.0 * (1.0 - e2) / (e2 * e)) * (ln_terim - e);
    const double beta0 = (1.0 / e2) - ((1.0 - e2) / (2.0 * e2 * e)) * std::log((1.0 + e) / (1.0 - e));
    const double k1 = alpha0 / (2.0 - alpha0);
    const double k2 = beta0 / (2.0 - beta0);
    return {k1, k2};
}

// Kuaterniyonu birim boya getirir; dejenere ise birim yönelim döner.
inline Kuaterniyon kuaterniyon_normalle(const Kuaterniyon& q) noexcept
{
    const double n = std::sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    if (!std::isfinite(n) || !(n > 1e-12)) {
        return {1.0, 0.0, 0.0, 0.0};
    }
    return {q[0] / n, q[1] / n, q[2] / n, q[3] / n};
}

inline Kuaterniyon kuaterniyon_carp(const Kuaterniyon& a, const Kuaterniyon& b) noexcept
{
    return {a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
            a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
            a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
            a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]};
}

// Hedefin t_ns anındaki konum ve hızını günceller.
inline void hedef_durumu_hesapla(const HedefTanimi& tanim, std::int64_t t_ns, HedefDurumu& durum) noexcept
{
    const double t_s = static_cast<double>(t_ns) * 1e-9;
    switch (tanim.hareket_turu) {
    case HedefHareketTuru::sabit:
        durum.p_n = tanim.konum_bas;
        durum.v_n = {0.0, 0.0, 0.0};
        break;
    case HedefHareketTuru::sabit_hiz:
        for (std::size_t i = 0; i < 3; ++i) {
            durum.p_n[i] = tanim.konum_bas[i] + t_s * tanim.hiz_ned[i];
            durum.v_n[i] = tanim.hiz_ned[i];
        }
        break;
    case HedefHareketTuru::sinus: {
        if (tanim.periyot_s > 0.0 && std::isfinite(tanim.periyot_s)) {
            const double evre = std::fmod(t_s, tanim.periyot_s);
            const double omega = (2.0 * std::numbers::pi) / tanim.periyot_s;
            const double aci = omega * evre + tanim.faz;
            const double s = std::sin(aci);
            const double c = std::cos(aci);
            for (std::size_t i = 0; i < 3; ++i) {
                durum.p_n[i] = tanim.konum_bas[i] + tanim.genlik_ned[i] * s;
                durum.v_n[i] = tanim.genlik_ned[i] * omega * c;
            }
        } else {
            durum.p_n = tanim.konum_bas;
            durum.v_n = {0.0, 0.0, 0.0};
        }
        break;
    }
    }
}

// Etkin bir torpidoyu h (s) süresi boyunca hidrodinamik kuvvetler, tahrik itkisi ve kanat
// kararlılığıyla ilerletir. Sonlu olmayan durum oluşursa torpidoyu bozmaz ve false döner.
inline bool torpido_adim_ilerlet(TorpidoDurumu& torp, const Torpido& prm, const SayisalAyarlar& sayisal,
                                 double rho, double g, const V& v_su_n, double h) noexcept
{
    constexpr double kYanalSuruklemeKatsayisi = 1.2;  // çapraz akış + kanat sürükleme katsayısı (C_Dn)
    constexpr double kKanatHizalanmaHizi = 6.0;       // 1/s; kanat doğrultma kazancı

    const double a = prm.boy * 0.5;
    const double b = prm.cap * 0.5;
    const double m_t = prm.kutle;
    const double vol = (4.0 / 3.0) * std::numbers::pi * a * b * b;
    const LambKatsayilari lk = prolate_lamb_k(a, b);
    const double m_ax = m_t + lk.k1 * rho * vol;
    const double m_lat = m_t + lk.k2 * rho * vol;
    if (!std::isfinite(m_ax) || !(m_ax > 0.0) || !std::isfinite(m_lat) || !(m_lat > 0.0) ||
        !std::isfinite(h) || !(h > 0.0)) {
        torp.etkin = false;
        return false;
    }
    const double a_kesit = std::numbers::pi * b * b;
    const double a_yan = std::numbers::pi * a * b + std::max(0.0, prm.kanat_alani_duzlem);
    const double cd = std::max(0.0, prm.surukleme_katsayisi);

    const M R_t = donus(torp.q_nb[0], torp.q_nb[1], torp.q_nb[2], torp.q_nb[3]);
    const V e_x = R_t * V{1.0, 0.0, 0.0};
    const V p_once{torp.p_n[0], torp.p_n[1], torp.p_n[2]};
    const V v_once{torp.v_n[0], torp.v_n[1], torp.v_n[2]};

    // Bağıl akış ve eksenel / yanal bileşenler.
    const V v_r = v_once - v_su_n;
    const double u = nokta(v_r, e_x);
    const V v_perp = v_r - u * e_x;
    const double v_perp_boy = std::sqrt(nokta(v_perp, v_perp));

    // Hidrodinamik sürükleme, tahrik itkisi (gecikme + yumuşak S-eğrisi rampa) ve yerçekimi + yüzerlik.
    double itki = 0.0;
    if (sayisal.torpido_itki_n > 0.0 && torp.yas_s >= sayisal.torpido_motor_gecikme_s) {
        const double motor_yas = torp.yas_s - sayisal.torpido_motor_gecikme_s;
        if (motor_yas < sayisal.torpido_yanma_s) {
            if (sayisal.torpido_itki_rampa_s > 0.0 && motor_yas < sayisal.torpido_itki_rampa_s) {
                const double rampa_u = motor_yas / sayisal.torpido_itki_rampa_s;
                itki = sayisal.torpido_itki_n * (rampa_u * rampa_u * (3.0 - 2.0 * rampa_u));
            } else {
                itki = sayisal.torpido_itki_n;
            }
        }
    }
    const double f_eksenel_skaler = -0.5 * rho * cd * a_kesit * u * std::abs(u) + itki;
    const V f_eksenel = f_eksenel_skaler * e_x;
    const V f_yanal = (-0.5 * rho * kYanalSuruklemeKatsayisi * a_yan * v_perp_boy) * v_perp;
    const V f_agirlik = sayisal.torpido_notr_yuzerlik ? V{0.0, 0.0, 0.0} : V{0.0, 0.0, (m_t - rho * vol) * g};
    const V f_toplam = f_eksenel + f_yanal + f_agirlik;

    const double f_par = nokta(f_toplam, e_x);
    const V f_dik = f_toplam - f_par * e_x;
    const V ivme_n = (f_par / m_ax) * e_x + (1.0 / m_lat) * f_dik;

    const V v_yeni = v_once + h * ivme_n;
    const V p_yeni = p_once + (0.5 * h) * (v_once + v_yeni);

    // Yönelim: bağıl akış yeterince büyükken kanat doğrultması ile yumuşak hizalanma.
    const V v_r_yeni = v_yeni - v_su_n;
    const double v_r_boy = std::sqrt(nokta(v_r_yeni, v_r_yeni));
    Kuaterniyon q_yeni = torp.q_nb;
    V w_b_yeni{};
    if (v_r_boy > 0.2) {
        const V e_v = v_r_yeni / v_r_boy;
        const V eksen = capraz(e_x, e_v);
        const double sin_a = std::sqrt(nokta(eksen, eksen));
        const double cos_a = std::clamp(nokta(e_x, e_v), -1.0, 1.0);
        if (sin_a > 1e-9) {
            const double aci = std::atan2(sin_a, cos_a);
            const double d_aci = std::min(aci, kKanatHizalanmaHizi * h * aci);
            const V u_eks = eksen / sin_a;
            const double s2 = std::sin(0.5 * d_aci);
            const double c2 = std::cos(0.5 * d_aci);
            const Kuaterniyon dq_w{c2, u_eks.x * s2, u_eks.y * s2, u_eks.z * s2};
            q_yeni = kuaterniyon_normalle(kuaterniyon_carp(dq_w, torp.q_nb));
            w_b_yeni = devrik_carp(R_t, (d_aci / h) * u_eks);
        }
    }

    const auto v_sonlu = [](const V& v) noexcept {
        return std::isfinite(v.x) && std::isfinite(v.y) && std::isfinite(v.z);
    };
    const bool q_sonlu = std::isfinite(q_yeni[0]) && std::isfinite(q_yeni[1]) &&
                         std::isfinite(q_yeni[2]) && std::isfinite(q_yeni[3]);
    if (!v_sonlu(p_yeni) || !v_sonlu(v_yeni) || !v_sonlu(w_b_yeni) || !q_sonlu) {
        torp.etkin = false;
        return false;
    }

    torp.p_n = {p_yeni.x, p_yeni.y, p_yeni.z};
    torp.v_n = {v_yeni.x, v_yeni.y, v_yeni.z};
    torp.q_nb = q_yeni;
    torp.w_b = {w_b_yeni.x, w_b_yeni.y, w_b_yeni.z};
    torp.yas_s += h;
    return true;
}

struct KutuKesisimSonucu {
    bool carpti = false;
    double tau = 1.0;   // [0, 1] parça parametresi
    V nokta_n{};        // dünya NED temas noktası
    V normal_n{};       // hedef yüzeyinden dışa doğru birim normal (NED)
};

// Sürekli (swept) parça–OBB kesişimi: torpidonun p_once → p_sonra hareketi ile hedefin
// p_hedef_once → p_hedef_sonra hareketinin bağıl parçasını hedef yerel çerçevesinde
// [kutu_min − r_tol, kutu_maks + r_tol] kutusuna karşı slab yöntemiyle sınar.
inline KutuKesisimSonucu supurmeli_kutu_kesisim(const V& p_once, const V& p_sonra,
                                                const V& p_hedef_once, const V& p_hedef_sonra,
                                                const Kuaterniyon& q_hedef,
                                                const Vek3& kutu_min, const Vek3& kutu_maks,
                                                double r_tol = 0.08) noexcept
{
    KutuKesisimSonucu sonuc{};
    const M R_h = donus(q_hedef[0], q_hedef[1], q_hedef[2], q_hedef[3]);
    const V p0 = devrik_carp(R_h, p_once - p_hedef_once);
    const V p1 = devrik_carp(R_h, p_sonra - p_hedef_sonra);
    const V d = p1 - p0;

    const double p0a[3] = {p0.x, p0.y, p0.z};
    const double da[3] = {d.x, d.y, d.z};
    const double bmin[3] = {kutu_min[0] - r_tol, kutu_min[1] - r_tol, kutu_min[2] - r_tol};
    const double bmax[3] = {kutu_maks[0] + r_tol, kutu_maks[1] + r_tol, kutu_maks[2] + r_tol};

    double t_min = 0.0;
    double t_max = 1.0;
    int giris_eks = -1;
    double giris_isaret = 0.0;

    for (int k = 0; k < 3; ++k) {
        if (std::abs(da[k]) < 1e-12) {
            if (p0a[k] < bmin[k] || p0a[k] > bmax[k]) {
                return sonuc;
            }
        } else {
            const double inv_d = 1.0 / da[k];
            double t1 = (bmin[k] - p0a[k]) * inv_d;
            double t2 = (bmax[k] - p0a[k]) * inv_d;
            double isaret = -1.0;
            if (t1 > t2) {
                std::swap(t1, t2);
                isaret = 1.0;
            }
            if (t1 > t_min) {
                t_min = t1;
                giris_eks = k;
                giris_isaret = isaret;
            }
            if (t2 < t_max) {
                t_max = t2;
            }
            if (t_min > t_max) {
                return sonuc;
            }
        }
    }

    if (t_min < 0.0 || t_min > 1.0) {
        return sonuc;
    }

    const V nokta_yerel = p0 + t_min * d;
    V normal_yerel{};
    if (giris_eks == 0) {
        normal_yerel = {giris_isaret, 0.0, 0.0};
    } else if (giris_eks == 1) {
        normal_yerel = {0.0, giris_isaret, 0.0};
    } else if (giris_eks == 2) {
        normal_yerel = {0.0, 0.0, giris_isaret};
    } else {
        const double d_boy = std::sqrt(nokta(d, d));
        if (d_boy > 1e-12) {
            normal_yerel = (-1.0 / d_boy) * d;
        } else {
            const double n_yer[3] = {nokta_yerel.x, nokta_yerel.y, nokta_yerel.z};
            double en_kisa = 1e30;
            int eks = 0;
            double isaret = -1.0;
            for (int k = 0; k < 3; ++k) {
                const double d_alt = std::abs(n_yer[k] - bmin[k]);
                if (d_alt < en_kisa) {
                    en_kisa = d_alt;
                    eks = k;
                    isaret = -1.0;
                }
                const double d_ust = std::abs(bmax[k] - n_yer[k]);
                if (d_ust < en_kisa) {
                    en_kisa = d_ust;
                    eks = k;
                    isaret = 1.0;
                }
            }
            normal_yerel = eks == 0 ? V{isaret, 0.0, 0.0} : (eks == 1 ? V{0.0, isaret, 0.0} : V{0.0, 0.0, isaret});
        }
    }

    const V p_h_an = p_hedef_once + t_min * (p_hedef_sonra - p_hedef_once);
    const V normal_dunya = R_h * normal_yerel;
    const double n_boy = std::sqrt(nokta(normal_dunya, normal_dunya));

    sonuc.carpti = true;
    sonuc.tau = t_min;
    sonuc.nokta_n = p_h_an + R_h * nokta_yerel;
    sonuc.normal_n = (n_boy > 1e-12) ? (normal_dunya / n_boy) : V{0.0, 0.0, -1.0};
    return sonuc;
}

}  // namespace ida::fizik::ic
