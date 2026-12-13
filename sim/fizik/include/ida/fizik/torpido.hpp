// İDA fizik çekirdeği (W7-atis-simulasyon): hedef ve torpido veri yapıları.
//
// Birimler SI (m, m/s, rad/s, s, ns); dünya çerçevesi NED; kuaterniyon (w, x, y, z) Hamilton,
// gövdeden dünyaya.
#pragma once

#include "ida/fizik/parametreler.hpp"

#include <cstdint>
#include <string>

namespace ida::fizik {

enum class HedefHareketTuru : std::uint8_t {
    sabit = 0,
    sabit_hiz = 1,
    sinus = 2,
};

struct HedefTanimi {
    std::uint16_t senaryo_kimlik = 0;
    std::uint32_t a2_kimlik = 0;
    std::string ad;
    std::string varlik;
    Vek3 konum_bas{};
    Kuaterniyon yonelim{1.0, 0.0, 0.0, 0.0};
    HedefHareketTuru hareket_turu = HedefHareketTuru::sabit;
    Vek3 hiz_ned{};
    Vek3 genlik_ned{};
    double periyot_s = 0.0;
    double faz = 0.0;
    Vek3 kutu_min{-0.5, -0.25, -0.25};
    Vek3 kutu_maks{0.5, 0.25, 0.25};
};

struct HedefDurumu {
    std::uint16_t senaryo_kimlik = 0;
    std::uint32_t a2_kimlik = 0;
    std::string ad;
    Vek3 p_n{};
    Kuaterniyon q_nb{1.0, 0.0, 0.0, 0.0};
    Vek3 v_n{};
    bool imha = false;
};

struct TorpidoDurumu {
    std::uint32_t a2_kimlik = 0;
    std::uint32_t a3_kimlik = 0;
    std::uint8_t kaynak_tup = 0;  // 1 veya 2
    bool etkin = false;
    double yas_s = 0.0;
    Vek3 p_n{};
    Kuaterniyon q_nb{1.0, 0.0, 0.0, 0.0};
    Vek3 v_n{};
    Vek3 w_b{};
};

struct IsabetOlayi {
    std::int64_t t_ns = 0;
    std::uint64_t adim_no = 0;
    std::uint32_t torpido_a2_kimlik = 0;
    std::uint32_t hedef_a2_kimlik = 0;
    std::uint16_t hedef_senaryo_kimlik = 0;
    std::string hedef_ad;
    Vek3 nokta_n{};
    Vek3 normal_n{};
    Vek3 bagil_hiz_n{};
};

struct TorpidoOlumOlayi {
    std::int64_t t_ns = 0;
    std::uint64_t adim_no = 0;
    std::uint32_t torpido_a2_kimlik = 0;
    std::uint8_t neden = 0;  // 2 = alan_disi, 3 = sure (A2 OlumNedeni ile uyumlu)
};

}  // namespace ida::fizik
