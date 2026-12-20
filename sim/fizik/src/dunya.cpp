// Dunya: tek araçlı 6-SD fizik (04 §2.3, §2.4 dalgasız, §2.7.1–§2.7.3, §2.10).
//
// Hareket denklemi (gövde çerçevesi, O_b'ye göre; 04 §2.3):
//   (M_RB + M_A) ν̇ = τ_itici + τ_hidrostatik + τ_W − C_RB(ν) ν − C_A(ν_r) ν_r − D(ν_r, s) ν_r
//                    + M_A ν̇_w,     ν_r = ν − ν_w,   ν_w = [Rᵀ v_akıntı ; 0]
//   D(ν_r, s) = s (D_L + D_NL(ν_r)) + w_y D_yüzey
// Kinematik: ṗ_n = R(q) ν₁:₃, q̇ = ½ q ⊗ [0, ω]. Sayısal çözüm klasik RK4; aktüatör komutu ve
// bara gerilimi adım boyunca sabit (04 §2.10); adım sonunda kuaterniyon normalleştirilir.
//
// Kurulumdaki doğrusal cebir Eigen ile, adım içi sıcak yol düz tiplerle (vek.hpp) yazılır.
#include "ida/fizik/dunya.hpp"

#include "dalga.hpp"
#include "hidrostatik.hpp"
#include "itici.hpp"
#include "matematik.hpp"
#include "torpido_ic.hpp"
#include "vek.hpp"

#include <Eigen/Cholesky>
#include <Eigen/Eigenvalues>
#include <Eigen/LU>

#include <algorithm>
#include <bit>
#include <cmath>
#include <limits>
#include <numbers>
#include <span>
#include <utility>
#include <vector>

namespace ida::fizik {

using ic::V;

namespace {

// Durum vektörü yerleşimi.
constexpr int kP = 0;        // p_n (3)
constexpr int kQ = 3;        // q_nb (4)
constexpr int kNu = 7;       // ν (6)
constexpr int kN = 13;
using X = std::array<double, kN>;   // gövde durumu (RK4 ile ilerler)
// İtici filtre durumları: itici başına kAzamiFiltreDerecesi; RK4'ün dışında, adım başına tam
// ayrıklaştırmayla (matris üsteli) ilerler.
using XF = std::array<double, kIticiSayisi * ic::kAzamiFiltreDerecesi>;
using Y = std::array<double, kIticiSayisi>;   // filtre çıkışları (havalanmadan önce), itici sırası

// Komşu üçgenler aynı kenar orta noktasında aynı basıncı ister. Her poz için
// yalnız bitleri eşit dünya koordinatlarını paylaş; kırpma yuvarlamalarına dokunma.
class DalgaBasincTamponu {
public:
    // Tamponu tümüyle sıfırlar: önceki kuruluma ait girdi ve poz sayacı kalmaz (Neon-3 Ö-10).
    void kur()
    {
        girdiler_.assign(kBoyut, Girdi{});
        poz_ = 0;
    }

    // Her poz için `yukseklik` çağrılarından önce bir kez çağrılır. Tampon kurulmadıysa burada kurulur: `yukseklik`
    // boş diziye erişemez (Neon-3 K-5) ve sıcak yolda çağrı başına ek denetim gerekmez.
    void yeni_poz()
    {
        if (girdiler_.empty()) {
            kur();
        }
        if (++poz_ == 0) {
            std::fill(girdiler_.begin(), girdiler_.end(), Girdi{});
            ++poz_;
        }
    }

    // `yeni_poz()`dan sonra çağrılır (tampon dolu).
    double yukseklik(const V& p, double t_s, const ic::DalgaAlani& dalga, std::span<const double> fazlar) noexcept
    {
        const Anahtar k{std::bit_cast<std::uint64_t>(p.x),
                        std::bit_cast<std::uint64_t>(p.y),
                        std::bit_cast<std::uint64_t>(p.z)};
        std::uint64_t h = k[0] ^ std::rotl(k[1], 21) ^ std::rotl(k[2], 42);
        h = (h ^ (h >> 32)) * 0x9e3779b97f4a7c15ULL;
        Girdi& g = girdiler_[static_cast<std::size_t>(h >> (64 - kDizinBitleri))];
        if (g.poz != poz_ || g.anahtar != k) {
            g = {k, dalga.basinc_yuksekligi(p, t_s, fazlar), poz_};
        }
        return g.deger;
    }

private:
    static constexpr int kDizinBitleri = 12;
    static constexpr std::size_t kBoyut = std::size_t{1} << kDizinBitleri;
    using Anahtar = std::array<std::uint64_t, 3>;
    struct Girdi {
        Anahtar anahtar{};
        double deger{};
        std::uint32_t poz{};
    };
    std::uint32_t poz_ = 0;
    std::vector<Girdi> girdiler_;
};

// Yer tutucu yüzerlik ağı (04 §2.6, mimari varsayımı): tek kapalı kutu, taban 0,40 m (boy, x)
// × 0,48 m (genişlik, y), yüksekliği hacimden, merkezi r_b'de. Gerçek BUOY_* ağları A7 ile gelir.
constexpr double kKutuBoy = 0.40;
constexpr double kKutuGenislik = 0.48;
constexpr int kSferoidBoylam = 32;
constexpr int kSferoidEnlem = 16;

std::string hata(const char* kural, const std::string& ileti)
{
    return std::string(kural) + ": " + ileti;
}

bool birim_mi(const Vek3& v)
{
    return std::abs(std::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) - 1.0) <= 1e-6;
}

bool birim_mi(const Kuaterniyon& q)
{
    return std::abs(std::sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) - 1.0) <= 1e-6;
}

bool sonlu(double deger) { return std::isfinite(deger); }

template <std::size_t N>
bool hepsi_sonlu(const std::array<double, N>& a)
{
    return std::all_of(a.begin(), a.end(), sonlu);
}

V vv(const Vek3& a) { return {a[0], a[1], a[2]}; }
V birim(const Vek3& a)
{
    const double n = std::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    return {a[0] / n, a[1] / n, a[2] / n};
}
Vek3 dz(const V& a) { return {a.x, a.y, a.z}; }
V parca(const X& x, int i) { return {x[static_cast<std::size_t>(i)], x[static_cast<std::size_t>(i + 1)], x[static_cast<std::size_t>(i + 2)]}; }
void yaz(X& x, int i, const V& v)
{
    x[static_cast<std::size_t>(i)] = v.x;
    x[static_cast<std::size_t>(i + 1)] = v.y;
    x[static_cast<std::size_t>(i + 2)] = v.z;
}
ic::M donus(const X& x)
{
    return ic::donus(x[kQ], x[kQ + 1], x[kQ + 2], x[kQ + 3]);
}

bool anlik_sonlu(const DurumAnlik& a)
{
    return hepsi_sonlu(a.konum_n) && hepsi_sonlu(a.yonelim) && hepsi_sonlu(a.dogrusal_hiz_b) &&
           hepsi_sonlu(a.acisal_hiz_b) && hepsi_sonlu(a.dogrusal_ivme_b) && hepsi_sonlu(a.acisal_ivme_b) &&
           hepsi_sonlu(a.ozgul_kuvvet_b) && hepsi_sonlu(a.itki) && hepsi_sonlu(a.itki_istegi) &&
           hepsi_sonlu(a.havalanma) && hepsi_sonlu(a.itici_kuvvet_momenti) && std::isfinite(a.batik_oran) &&
           std::isfinite(a.batik_hacim) && std::isfinite(a.yuzey_sonumu_agirligi) &&
           std::isfinite(a.bara_gerilimi_v) && std::isfinite(a.paket_akimi_a) && std::isfinite(a.batarya_soc) &&
           hepsi_sonlu(a.itici_akimi);
}

// C¹ geçiş: x ≤ 0 → 1, x ≥ 1 → 0.
double yumusak_dusus(double t)
{
    if (t <= 0.0) {
        return 1.0;
    }
    if (t >= 1.0) {
        return 0.0;
    }
    return 1.0 - t * t * (3.0 - 2.0 * t);
}

double dortyuzlu_hacmi_dalga(const V& p0, const V& a, const V& b, const V& c)
{
    return ic::nokta(a - p0, ic::capraz(b - p0, c - p0)) / 6.0;
}

}  // namespace

struct Dunya::Ic {
    struct Girdi {
        std::array<double, kIticiSayisi> f_ss{};
    };
    struct Cikti {
        std::array<double, kIticiSayisi> itki{};
        std::array<double, kIticiSayisi> beta{};
        std::array<double, 6> tau_itici{};
        std::array<double, 6> nu_dot{};
        double batik_hacim = 0.0;
        double s = 0.0;
        double w_yuzey = 0.0;
    };

    // Parametreler
    AracParametreleri arac;
    OrtamParametreleri ortam;
    SayisalAyarlar sayisal;
    KutleDurumu kd;
    TuretilmisBuyuklukler tur;
    ic::IticiModeliIc model;

    // Önceden hesaplananlar
    double Mm[6][6] = {};      // M = M_RB + M_A
    double Minv[6][6] = {};    // M⁻¹ (kurulumda Cholesky ile)
    V ma_lin{}, ma_rot{};      // M_A köşegeni (sapma uygulanmış)
    double dl[6] = {};         // D_L köşegeni
    double dq[6] = {};         // D_NL katsayıları
    double ys[3] = {};         // yüzey sönümü katsayıları (heave, roll, pitch)
    V rg{};
    ic::M Io{};
    double m = 0.0;
    double rho = 0.0;
    double g = 0.0;
    double h = 0.0;            // adım, s
    double v_bara = 0.0;
    V akinti_n{};
    std::array<V, kIticiSayisi> r_i{};
    std::array<V, kIticiSayisi> e_i{};
    std::array<V, kIticiSayisi> rxe_i{};
    std::array<int, kIticiSayisi> kanal{};
    std::vector<ic::KapaliAg> aglar;
    double tam_hacim = 0.0;
    V tam_merkez_b{};
    double l_maks = 0.0;
    ic::DalgaAlani dalga;
    mutable std::vector<V> tampon;
    mutable std::vector<double> tampon_zrel;
    mutable DalgaBasincTamponu dalga_basinc_tamponu;
    mutable std::vector<double> dalga_zaman_fazlari;
    mutable double dalga_faz_zamani = std::numeric_limits<double>::quiet_NaN();
    // Dalgalı sudaki geri getirici (kuvvet, moment, batık) önbelleği: adım sonu çıktısı ile sıradaki RK4
    // başlangıcı aynı zaman ve pozu kullanır. Anahtar: zaman, NED konumu ve kuaterniyon bitleri + geri
    // getiriciyi belirleyen kütle/ortam durumunun parmak izi (m, rg, rho, g, tam_hacim, tam_merkez_b, l_maks) +
    // `geri_getirici_nesil`. Skaler değişim parmak izinden, ağ ve dalga içeriği değişimi nesil sayacından
    // ayırt edilir (Neon-3 Ö-10); bugün kurulumdan sonra bunları değiştiren yöntem yoktur.
    static constexpr std::size_t kGeriGetiriciAnahtar = static_cast<std::size_t>(kNu) + 1 + 1 + 1 + 3 + 1 + 1 + 1 + 3 + 1;
    struct DalgaGeriGetirici {
        std::array<std::uint64_t, kGeriGetiriciAnahtar> anahtar{};
        V kuvvet{};
        V moment{};
        ic::BatikSonuc batik{};
        bool gecerli = false;
    };
    mutable DalgaGeriGetirici dalga_geri_getirici;
    std::uint64_t geri_getirici_nesil = 0;

    // Geri getirici ve dalga faz önbelleklerini geçersiz kılar. `aglar`, `dalga`, kütle ya da ortam
    // verisini kurulumdan sonra değiştiren her yöntem (ör. torpido atışında kütle durumu geçişi,
    // yoğunluk/dalga arızası) bunu çağırmalıdır.
    void geri_getirici_gecersiz_kil() noexcept
    {
        ++geri_getirici_nesil;
        dalga_geri_getirici.gecerli = false;
        dalga_faz_zamani = std::numeric_limits<double>::quiet_NaN();
    }

    std::array<std::uint64_t, kGeriGetiriciAnahtar> geri_getirici_anahtari(double t_s, const X& xs) const noexcept
    {
        std::array<std::uint64_t, kGeriGetiriciAnahtar> a{};
        std::size_t n = 0;
        const auto bit = [](double v) { return std::bit_cast<std::uint64_t>(v); };
        a[n++] = bit(t_s);
        for (std::size_t i = 0; i < static_cast<std::size_t>(kNu); ++i) {
            a[n++] = bit(xs[i]);
        }
        a[n++] = geri_getirici_nesil;
        a[n++] = bit(m);
        a[n++] = bit(rg.x);
        a[n++] = bit(rg.y);
        a[n++] = bit(rg.z);
        a[n++] = bit(rho);
        a[n++] = bit(g);
        a[n++] = bit(tam_hacim);
        a[n++] = bit(tam_merkez_b.x);
        a[n++] = bit(tam_merkez_b.y);
        a[n++] = bit(tam_merkez_b.z);
        a[n++] = bit(l_maks);
        return a;
    }

    // Durum
    X x{};
    XF xf{};
    std::uint64_t adim = 0;
    // ESC başlatması, kanal sırası (A5 §3.3 baslatma_suresi_ns: nötr bekleme). notr_basi: komutun
    // kesintisiz nötr olduğu aralığın başı (ns); nötr değilse −1.
    std::array<bool, kIticiSayisi> esc_hazir{};
    std::array<std::int64_t, kIticiSayisi> notr_basi{};
    std::array<double, kIticiSayisi> pwm{};  // kanal sırası
    std::vector<std::pair<std::uint64_t, std::array<double, kIticiSayisi>>> bekleyen;
    std::array<double, kIticiSayisi> carpan{};  // itki çarpanı, kanal sırası (W4-K20)
    std::vector<std::pair<std::uint64_t, std::array<double, kIticiSayisi>>> bekleyen_carpan;
    // Aktüatör ve minimal güç arızaları (A5 Tablo 3.10-A; 04 §2.7.4, §2.7.6–§2.7.8)
    std::array<bool, kIticiSayisi> esc_kayip{};
    std::vector<std::pair<std::uint64_t, std::array<bool, kIticiSayisi>>> bekleyen_esc_kayip;
    bool guc_etkin = false;
    double soc = 1.0;
    double i_paket = 0.0;
    std::array<double, kIticiSayisi> itici_akimi{};
    double direnc_carpan = 1.0;
    bool bara_bagli = true;
    bool guc_cokmesi = false;
    std::vector<std::pair<std::uint64_t, double>> bekleyen_direnc;
    std::vector<std::pair<std::uint64_t, bool>> bekleyen_bara;
    std::uint64_t elektrik_yedek = 0;
    DurumAnlik anlik;
    bool kuruldu = false;
    bool hatali = false;
    std::uint64_t q_sapma = 0;

    // Hedefler, torpidolar ve çarpışma/ölüm olayları (W7-atis-simulasyon).
    std::vector<HedefTanimi> hedef_tanimlari;
    std::vector<HedefDurumu> hedefler;
    std::vector<V> hedef_onceki_konum;
    std::vector<TorpidoDurumu> torpidolar;
    std::vector<IsabetOlayi> isabetler;
    std::vector<TorpidoOlumOlayi> torpido_olumleri;

    std::string kur(const AracParametreleri& a, const OrtamParametreleri& o,
                    const BaslangicDurumu& b, const SayisalAyarlar& s);
    void kutle_ve_ag_guncelle(const std::array<bool, kFirlaticiSayisi>& yuklu);
    void hedefler_ve_torpidolar_adim(std::int64_t t_once_ns, std::int64_t t_sonra_ns);
    void turev(double t_s, const X& xs, const Y& y, X& d, Cikti* c) const;
    Y filtre_cikislari(const XF& f) const;
    void guc_coz(const Y& y_basi);
    void esc_guncelle();
    void geri_getirici(const V& p, const ic::M& R, V& f, V& mo, ic::BatikSonuc* bs) const;
    void geri_getirici_dalga(double t_s, const V& p, const ic::M& R, V& f, V& mo, ic::BatikSonuc& bs) const;
    void yuzey_hesapla();
    Girdi girdi_kur() const;
    bool turetilmis_sonlu() const;
    void anlik_doldur(const Girdi& gi, const Cikti& c);
};

// ------------------------------------------------------------------------------- kurulum
std::string Dunya::Ic::kur(const AracParametreleri& a, const OrtamParametreleri& o,
                           const BaslangicDurumu& b, const SayisalAyarlar& s)
{
    using ic::m3;
    using ic::M3;
    using ic::M6;
    using ic::S;
    using ic::v3;
    using ic::V3;

    arac = a;
    ortam = o;
    sayisal = s;

    // --- sayısal
    if (s.adim_ns <= 0) {
        return hata("SayisalAyarlar", "adim_ns pozitif olmalı");
    }
    if (!(s.yuzey_sonumu_gecis_derinligi > 0.0) || !sonlu(s.yuzey_sonumu_gecis_derinligi)) {
        return hata("SayisalAyarlar", "yuzey_sonumu_gecis_derinligi pozitif ve sonlu olmalı");
    }
    if (!(s.torpido_itki_n >= 0.0) || !sonlu(s.torpido_itki_n) ||
        !(s.torpido_motor_gecikme_s >= 0.0) || !sonlu(s.torpido_motor_gecikme_s) ||
        !(s.torpido_itki_rampa_s >= 0.0) || !sonlu(s.torpido_itki_rampa_s) ||
        !(s.torpido_yanma_s >= 0.0) || !sonlu(s.torpido_yanma_s) ||
        !(s.torpido_omur_s > 0.0) || !sonlu(s.torpido_omur_s)) {
        return hata("SayisalAyarlar", "torpido tahrik ve ömür parametreleri sonlu ve geçerli olmalı");
    }

    // --- sonluluk: fiziğin kullandığı bütün sayısal parametreler (itici modelininkiler
    // IticiModeliIc::kur'da). Sonlu girdilerden taşma kurulum sonundaki denetimlerle yakalanır.
    {
        const auto& hdr = a.hidrodinamik;
        const std::pair<const char*, bool> denetim[] = {
            {"arac.kutle", sonlu(a.kutle.kutle) && sonlu(a.kutle.hacim) && hepsi_sonlu(a.kutle.r_g) &&
                               hepsi_sonlu(a.kutle.r_b) && hepsi_sonlu(a.kutle.atalet[0]) &&
                               hepsi_sonlu(a.kutle.atalet[1]) && hepsi_sonlu(a.kutle.atalet[2]) &&
                               sonlu(a.kutle.trim_kutlesi) && hepsi_sonlu(a.kutle.trim_konumu)},
            {"arac.hidrodinamik", hepsi_sonlu(hdr.eklenmis_kutle) && hepsi_sonlu(hdr.dogrusal_sonum) &&
                                      hepsi_sonlu(hdr.karesel_sonum) && hepsi_sonlu(hdr.yuzey_sonum_orani) &&
                                      sonlu(hdr.belirsizlik.oteleme) && sonlu(hdr.belirsizlik.donme) &&
                                      hepsi_sonlu(hdr.sapma.eklenmis_kutle) &&
                                      hepsi_sonlu(hdr.sapma.dogrusal_sonum) &&
                                      hepsi_sonlu(hdr.sapma.karesel_sonum)},
            {"arac.batarya.v_sabit", sonlu(a.batarya.v_sabit)},
            {"arac.torpido", sonlu(a.torpido.boy) && sonlu(a.torpido.cap) && sonlu(a.torpido.kutle) &&
                                 sonlu(a.torpido.ayrilma_hizi) && sonlu(a.torpido.surukleme_katsayisi) &&
                                 sonlu(a.torpido.kanat_alani_duzlem)},
            {"arac.firlaticilar", hepsi_sonlu(a.firlaticilar[0].tup_konumu) &&
                                      hepsi_sonlu(a.firlaticilar[0].tup_ekseni) &&
                                      sonlu(a.firlaticilar[0].tup_su_kutlesi) &&
                                      hepsi_sonlu(a.firlaticilar[1].tup_konumu) &&
                                      hepsi_sonlu(a.firlaticilar[1].tup_ekseni) &&
                                      sonlu(a.firlaticilar[1].tup_su_kutlesi)},
            {"ortam", sonlu(o.yercekimi) && sonlu(o.su.yogunluk) && hepsi_sonlu(o.akinti.hiz_ned)},
            {"baslangic", hepsi_sonlu(b.konum) && hepsi_sonlu(b.yonelim) && hepsi_sonlu(b.hiz)},
        };
        for (const auto& [ad, tamam] : denetim) {
            if (!tamam) {
                return hata("A5 §3 (sonluluk)", std::string(ad) + " içinde sonlu olmayan değer var");
            }
        }
        for (const auto& t : a.iticiler) {
            if (!hepsi_sonlu(t.konum) || !hepsi_sonlu(t.yon)) {
                return hata("A5 §3 (sonluluk)", "arac.iticiler içinde sonlu olmayan değer var");
            }
        }
    }

    // --- arac.kutle (A5 §3.2, A5-K21)
    const auto& k = a.kutle;
    if (!(k.kutle > 0.0) || !(k.hacim > 0.0) || !sonlu(k.kutle) || !sonlu(k.hacim)) {
        return hata("A5 §3.2", "arac.kutle.kutle ve hacim pozitif ve sonlu olmalı");
    }
    if (!(k.trim_kutlesi >= 0.0)) {
        return hata("A5 §3.2", "trim_kutlesi ≥ 0 olmalı");
    }
    {
        const M3 I = m3(k.atalet);
        if (!I.allFinite() || (I - I.transpose()).cwiseAbs().maxCoeff() > 1e-12) {
            return hata("A5-K21", "atalet simetrik değil");
        }
        Eigen::SelfAdjointEigenSolver<M3> es(I);
        const V3 l = es.eigenvalues();
        if (!(l(0) > 0.0)) {
            return hata("A5-K21", "atalet pozitif tanımlı değil");
        }
        if (!(l(0) + l(1) >= l(2) && l(0) + l(2) >= l(1) && l(1) + l(2) >= l(0))) {
            return hata("A5-K21", "asal momentler üçgen eşitsizliğini sağlamıyor");
        }
    }

    // --- arac.hidrodinamik (A5 §3.2, A5-K26)
    const auto& hd = a.hidrodinamik;
    if (hd.isaret_kurali != "pozitif_buyukluk") {
        return hata("A5 §3.2", "isaret_kurali \"pozitif_buyukluk\" olmalı");
    }
    for (int i = 0; i < 6; ++i) {
        const auto u = static_cast<std::size_t>(i);
        if (!(hd.eklenmis_kutle[u] >= 0.0) || !(hd.dogrusal_sonum[u] >= 0.0) ||
            !(hd.karesel_sonum[u] >= 0.0)) {
            return hata("A5 §3.2", "eklenmiş kütle ve sönüm katsayıları ≥ 0 olmalı");
        }
        const double bant = (i < 3) ? hd.belirsizlik.oteleme : hd.belirsizlik.donme;
        for (double c : {hd.sapma.eklenmis_kutle[u], hd.sapma.dogrusal_sonum[u],
                         hd.sapma.karesel_sonum[u]}) {
            if (!(c >= 1.0 - bant && c <= 1.0 + bant)) {
                return hata("A5-K26", "sapma çarpanı belirsizlik bandının dışında");
            }
        }
    }
    for (int i = 0; i < 3; ++i) {
        if (!(hd.yuzey_sonum_orani[static_cast<std::size_t>(i)] >= 0.0)) {
            return hata("A5 §3.2", "yuzey_sonum_orani ≥ 0 olmalı");
        }
    }

    // --- iticiler (A5-K25, A5-K32)
    {
        std::array<bool, kIticiSayisi> gorulen{};
        Eigen::Matrix<double, 6, kIticiSayisi> B;
        for (int i = 0; i < kIticiSayisi; ++i) {
            const auto ui = static_cast<std::size_t>(i);
            const auto& t = a.iticiler[ui];
            if (t.kanal < 0 || t.kanal >= kIticiSayisi || gorulen[static_cast<std::size_t>(t.kanal)]) {
                return hata("A5-K25", "kanal değerleri 0–7 ve tekil olmalı");
            }
            gorulen[static_cast<std::size_t>(t.kanal)] = true;
            if (!birim_mi(t.yon) || !hepsi_sonlu(t.konum)) {
                return hata("A5-K32", "itici yönü birim vektör değil");
            }
            r_i[ui] = vv(t.konum);
            e_i[ui] = birim(t.yon);  // A5-K32: kabul edilen değer normalleştirilerek kullanılır
            rxe_i[ui] = ic::capraz(r_i[ui], e_i[ui]);
            kanal[ui] = t.kanal;
            B.col(i) << e_i[ui].x, e_i[ui].y, e_i[ui].z, rxe_i[ui].x, rxe_i[ui].y, rxe_i[ui].z;
        }
        Eigen::FullPivLU<Eigen::Matrix<double, 6, kIticiSayisi>> lu(B);
        if (lu.rank() != 6) {
            return hata("A5-K25", "itici matrisi B'nin rankı 6 değil");
        }
    }
    if (a.itici_modeli.gerilim_noktalari.empty() || a.itici_modeli.tam_gaz_akimi.empty() ||
        a.itici_modeli.tam_gaz_akimi.size() != a.itici_modeli.gerilim_noktalari.size()) {
        return hata("A5-K30", "tam_gaz_akimi boş olamaz ve gerilim_noktalari ile aynı uzunlukta olmalı");
    }
    if (std::string e = model.kur(a.itici_modeli, a.esc); !e.empty()) {
        return e;
    }

    // --- batarya (A5-K28; minimal güç modeli: 04 §2.7.6–§2.7.8)
    if (a.batarya.kip != BataryaKipi::ideal) {
        return hata("A5-K28", "yalnız ideal batarya kipi desteklenir");
    }
    if (!(a.batarya.v_sabit > 0.0 && a.batarya.v_sabit <= 26.0)) {
        return hata("A5 §3.4", "v_sabit (0, 26] V aralığında olmalı");
    }
    if (!sonlu(a.batarya.r_kablo) || !(a.batarya.r_kablo >= 0.0) || !sonlu(a.batarya.aviyonik_guc) ||
        !(a.batarya.aviyonik_guc >= 0.0) || !sonlu(a.batarya.kapasite) || !(a.batarya.kapasite >= 0.0)) {
        return hata("A5 §3.4", "batarya r_kablo, aviyonik_guc ve kapasite sonlu ve ≥ 0 olmalı");
    }
    if (!sonlu(b.batarya_soc) || !(b.batarya_soc >= 0.0 && b.batarya_soc <= 1.0)) {
        return hata("A5 §3.13", "baslangic.batarya_soc [0, 1] aralığında olmalı");
    }
    v_bara = a.batarya.v_sabit;

    // --- torpido ve fırlatıcılar (kütle durumu ve fırlatma için)
    if (!(a.torpido.boy > 0.0) || !(a.torpido.cap > 0.0) || !(a.torpido.kutle > 0.0) ||
        a.torpido.cap > a.torpido.boy) {
        return hata("A5 §3.5", "torpido boy, çap ve kütle pozitif olmalı (prolate: çap ≤ boy)");
    }
    if (!(a.torpido.ayrilma_hizi >= 0.0) || !(a.torpido.surukleme_katsayisi >= 0.0) ||
        !(a.torpido.kanat_alani_duzlem >= 0.0)) {
        return hata("A5 §3.5", "torpido ayrilma_hizi, surukleme_katsayisi ve kanat_alani_duzlem ≥ 0 olmalı");
    }
    for (const auto& f : a.firlaticilar) {
        if (!birim_mi(f.tup_ekseni) || !hepsi_sonlu(f.tup_konumu)) {
            return hata("A5-K32", "tup_ekseni birim vektör değil");
        }
        if (!(f.tup_su_kutlesi >= 0.0)) {
            return hata("A5 §3.5", "tup_su_kutlesi ≥ 0 olmalı");
        }
    }

    // --- ortam (A5 §3.9); dilim 1'in desteklemedikleri reddedilir
    if (!(o.yercekimi > 0.0) || !sonlu(o.yercekimi)) {
        return hata("A5 §3.9", "yercekimi pozitif olmalı");
    }
    if (!(o.su.yogunluk >= 900.0 && o.su.yogunluk <= 1100.0)) {
        return hata("A5 §3.9", "su.yogunluk [900, 1100] aralığında olmalı");
    }
    if (std::string de = dalga.kur(o, s.ana_tohum); !de.empty()) {
        return de;
    }
    if (o.ruzgar.hiz_ned != Vek3{0.0, 0.0, 0.0} || o.ruzgar.gauss_markov.etkin) {
        return hata("W3-fizik dilim 1", "rüzgâr gövdesi bu dilimde yok; hız sıfır olmalı");
    }
    if (o.akinti.gauss_markov.etkin) {
        return hata("W3-fizik dilim 1", "akıntının Gauss–Markov bileşeni bu dilimde yok");
    }
    if (!hepsi_sonlu(o.akinti.hiz_ned)) {
        return hata("A5 §3.9", "akinti.hiz_ned sonlu olmalı");
    }
    rho = o.su.yogunluk;
    g = o.yercekimi;
    akinti_n = vv(o.akinti.hiz_ned);

    // --- başlangıç (A5 §3.13)
    if (!birim_mi(b.yonelim)) {
        return hata("A5-K32", "baslangic.yonelim birim kuaterniyon değil");
    }
    if (!hepsi_sonlu(b.hiz) || !hepsi_sonlu(b.konum)) {
        return hata("A5 §3.13", "baslangic.konum ve hiz sonlu olmalı");
    }
    std::array<bool, kFirlaticiSayisi> yuklu{};
    for (const auto& ad : b.yuklu_tupler) {
        int i = -1;
        if (ad == "f1") {
            i = 0;
        } else if (ad == "f2") {
            i = 1;
        }
        if (i < 0 || yuklu[static_cast<std::size_t>(i)]) {
            return hata("A5-K86", "yuklu_tupler yalnız tekrarsız \"f1\", \"f2\" içerir");
        }
        yuklu[static_cast<std::size_t>(i)] = true;
    }

    // --- kütle durumları (A5-K22: dört yük birleşiminin hepsinde M SPD)
    auto kutle_matrisi = [&](const KutleDurumu& kb) {
        M6 Mk = M6::Zero();
        Mk.topLeftCorner<3, 3>() = kb.kutle * M3::Identity();
        Mk.topRightCorner<3, 3>() = -kb.kutle * S(v3(kb.r_g));
        Mk.bottomLeftCorner<3, 3>() = kb.kutle * S(v3(kb.r_g));
        Mk.bottomRightCorner<3, 3>() = m3(kb.atalet);
        for (int i = 0; i < 6; ++i) {
            const auto u = static_cast<std::size_t>(i);
            Mk(i, i) += hd.eklenmis_kutle[u] * hd.sapma.eklenmis_kutle[u];
        }
        return Mk;
    };
    for (int bit = 0; bit < 4; ++bit) {
        const M6 Mk = kutle_matrisi(kutle_durumu_turet(a, {(bit & 1) != 0, (bit & 2) != 0}));
        Eigen::LLT<M6> l(Mk);
        if (l.info() != Eigen::Success || (Mk - Mk.transpose()).cwiseAbs().maxCoeff() > 1e-12) {
            return hata("A5-K22", "M_RB + M_A simetrik pozitif tanımlı değil");
        }
    }
    kd = kutle_durumu_turet(a, yuklu);
    m = kd.kutle;
    rg = vv(kd.r_g);
    for (int i = 0; i < 3; ++i) {
        for (int j = 0; j < 3; ++j) {
            Io.m[i][j] = kd.atalet[static_cast<std::size_t>(i)][static_cast<std::size_t>(j)];
        }
    }
    const M6 M = kutle_matrisi(kd);
    const M6 Mi = Eigen::LLT<M6>(M).solve(M6::Identity());
    for (int i = 0; i < 6; ++i) {
        const auto u = static_cast<std::size_t>(i);
        for (int j = 0; j < 6; ++j) {
            Mm[i][j] = M(i, j);
            Minv[i][j] = Mi(i, j);
        }
        dl[i] = hd.dogrusal_sonum[u] * hd.sapma.dogrusal_sonum[u];
        dq[i] = hd.karesel_sonum[u] * hd.sapma.karesel_sonum[u];
    }
    auto mak = [&](int i) {
        const auto u = static_cast<std::size_t>(i);
        return hd.eklenmis_kutle[u] * hd.sapma.eklenmis_kutle[u];
    };
    ma_lin = {mak(0), mak(1), mak(2)};
    ma_rot = {mak(3), mak(4), mak(5)};

    // --- yüzerlik ağları: boş araç kutusu + dolu tüplerdeki torpidolar
    aglar.clear();
    aglar.push_back(ic::kutu_agi(vv(k.r_b), V{kKutuBoy, kKutuGenislik, k.hacim / (kKutuBoy * kKutuGenislik)}));
    for (std::size_t i = 0; i < static_cast<std::size_t>(kFirlaticiSayisi); ++i) {
        if (yuklu[i]) {
            aglar.push_back(ic::sferoid_agi(vv(a.firlaticilar[i].tup_konumu), vv(a.firlaticilar[i].tup_ekseni),
                                            a.torpido.boy / 2.0, a.torpido.cap / 2.0, kSferoidBoylam,
                                            kSferoidEnlem));
        }
    }
    tam_hacim = 0.0;
    V mom{};
    std::size_t en_cok_kose = 0;
    l_maks = 0.0;
    for (const auto& ag : aglar) {
        tam_hacim += ag.hacim;
        mom += ag.hacim * ag.merkez;
        en_cok_kose = std::max(en_cok_kose, ag.koseler.size());
        l_maks = std::max(l_maks, 2.0 * ag.sinir_yaricapi);
    }
    tam_merkez_b = mom / tam_hacim;
    tampon.reserve(en_cok_kose);
    tampon_zrel.reserve(en_cok_kose);
    if (dalga.etkin()) {
        dalga_basinc_tamponu.kur();
        dalga_zaman_fazlari.assign(dalga.bilesenler().size(), 0.0);
    }
    // Kurulum bitti: önceki kuruluma ait geri getirici ve dalga faz önbelleği kalmaz (Neon-3 Ö-10).
    geri_getirici_gecersiz_kil();

    h = static_cast<double>(s.adim_ns) * 1e-9;

    tur = {};
    tur.kutle = kd;
    for (int i = 0; i < 6; ++i) {
        for (int j = 0; j < 6; ++j) {
            tur.kutle_matrisi[static_cast<std::size_t>(i)][static_cast<std::size_t>(j)] = Mm[i][j];
        }
    }
    tur.tam_hacim_ag = tam_hacim;
    tur.tam_yuzerlik_merkezi_ag = dz(mom / tam_hacim);
    yuzey_hesapla();

    // --- başlangıç durumu
    x.fill(0.0);
    yaz(x, kP, vv(b.konum));
    const double qn = std::sqrt(b.yonelim[0] * b.yonelim[0] + b.yonelim[1] * b.yonelim[1] +
                                b.yonelim[2] * b.yonelim[2] + b.yonelim[3] * b.yonelim[3]);
    for (int i = 0; i < 4; ++i) {
        x[static_cast<std::size_t>(kQ + i)] = b.yonelim[static_cast<std::size_t>(i)] / qn;
    }
    for (int i = 0; i < 6; ++i) {
        x[static_cast<std::size_t>(kNu + i)] = b.hiz[static_cast<std::size_t>(i)];
    }
    xf.fill(0.0);
    adim = 0;
    pwm.fill(static_cast<double>(a.esc.pwm_notr_us));
    bekleyen.clear();
    bekleyen.reserve(4);
    carpan.fill(1.0);
    bekleyen_carpan.clear();
    bekleyen_carpan.reserve(4);
    esc_kayip.fill(false);
    bekleyen_esc_kayip.clear();
    bekleyen_esc_kayip.reserve(4);
    guc_etkin = s.guc_modeli_etkin;
    soc = b.batarya_soc;
    i_paket = 0.0;
    itici_akimi.fill(0.0);
    direnc_carpan = 1.0;
    bara_bagli = true;
    guc_cokmesi = false;
    bekleyen_direnc.clear();
    bekleyen_direnc.reserve(4);
    bekleyen_bara.clear();
    bekleyen_bara.reserve(4);
    hedef_tanimlari.clear();
    hedefler.clear();
    hedef_onceki_konum.clear();
    torpidolar.clear();
    torpidolar.reserve(8);
    isabetler.clear();
    isabetler.reserve(8);
    torpido_olumleri.clear();
    torpido_olumleri.reserve(8);
    elektrik_yedek = 0;
    q_sapma = 0;
    hatali = false;
    // Açılışta komut nötrdür (t = 0'dan beri); başlatma süresi 0 ise ESC hemen hazırdır.
    notr_basi.fill(0);
    esc_hazir.fill(a.esc.baslatma_suresi_ns == 0);

    // İtici filtresinin adım içi tam ayrıklaştırması.
    if (std::string e = model.ayriklastir(h); !e.empty()) {
        return e;
    }

    // Kurulum çıktılarının sonluluğu: türetilmiş büyüklükler, ilk türev, anlık görüntü.
    if (!turetilmis_sonlu()) {
        return hata("Sayısal", "kurulumda türetilen büyüklükler sonlu değil (parametre taşması)");
    }
    if (guc_etkin) {
        guc_coz(filtre_cikislari(xf));
    }
    esc_guncelle();
    const Girdi gi = girdi_kur();
    X turev0;
    Cikti cikti0;
    turev(0.0, x, filtre_cikislari(xf), turev0, &cikti0);
    if (!hepsi_sonlu(turev0)) {
        return hata("Sayısal", "başlangıç durumunda hareket denkleminin türevi sonlu değil (parametre taşması)");
    }
    anlik_doldur(gi, cikti0);
    if (!anlik_sonlu(anlik)) {
        return hata("Sayısal", "başlangıç anlık görüntüsü sonlu değil");
    }
    return {};
}

// Düz suda, düz yönelimde yüzer denge ve Otter yüzey sönümü katsayıları (04 §2.4).
void Dunya::Ic::kutle_ve_ag_guncelle(const std::array<bool, kFirlaticiSayisi>& yuklu)
{
    using ic::m3;
    using ic::M3;
    using ic::M6;
    using ic::S;
    using ic::v3;

    const auto& k = arac.kutle;
    const auto& hd = arac.hidrodinamik;

    kd = kutle_durumu_turet(arac, yuklu);
    m = kd.kutle;
    rg = vv(kd.r_g);
    for (int i = 0; i < 3; ++i) {
        for (int j = 0; j < 3; ++j) {
            Io.m[i][j] = kd.atalet[static_cast<std::size_t>(i)][static_cast<std::size_t>(j)];
        }
    }

    M6 Mk = M6::Zero();
    Mk.topLeftCorner<3, 3>() = kd.kutle * M3::Identity();
    Mk.topRightCorner<3, 3>() = -kd.kutle * S(v3(kd.r_g));
    Mk.bottomLeftCorner<3, 3>() = kd.kutle * S(v3(kd.r_g));
    Mk.bottomRightCorner<3, 3>() = m3(kd.atalet);
    for (int i = 0; i < 6; ++i) {
        const auto u = static_cast<std::size_t>(i);
        Mk(i, i) += hd.eklenmis_kutle[u] * hd.sapma.eklenmis_kutle[u];
    }
    const M6 Mi = Eigen::LLT<M6>(Mk).solve(M6::Identity());
    for (int i = 0; i < 6; ++i) {
        for (int j = 0; j < 6; ++j) {
            Mm[i][j] = Mk(i, j);
            Minv[i][j] = Mi(i, j);
            tur.kutle_matrisi[static_cast<std::size_t>(i)][static_cast<std::size_t>(j)] = Mm[i][j];
        }
    }

    aglar.clear();
    aglar.push_back(ic::kutu_agi(vv(k.r_b), V{kKutuBoy, kKutuGenislik, k.hacim / (kKutuBoy * kKutuGenislik)}));
    for (std::size_t i = 0; i < static_cast<std::size_t>(kFirlaticiSayisi); ++i) {
        if (yuklu[i]) {
            aglar.push_back(ic::sferoid_agi(vv(arac.firlaticilar[i].tup_konumu),
                                            vv(arac.firlaticilar[i].tup_ekseni),
                                            arac.torpido.boy / 2.0, arac.torpido.cap / 2.0,
                                            kSferoidBoylam, kSferoidEnlem));
        }
    }
    tam_hacim = 0.0;
    V mom{};
    std::size_t en_cok_kose = 0;
    l_maks = 0.0;
    for (const auto& ag : aglar) {
        tam_hacim += ag.hacim;
        mom += ag.hacim * ag.merkez;
        en_cok_kose = std::max(en_cok_kose, ag.koseler.size());
        l_maks = std::max(l_maks, 2.0 * ag.sinir_yaricapi);
    }
    tam_merkez_b = mom / tam_hacim;
    if (tampon.capacity() < en_cok_kose) {
        tampon.reserve(en_cok_kose);
    }
    if (tampon_zrel.capacity() < en_cok_kose) {
        tampon_zrel.reserve(en_cok_kose);
    }

    tur.kutle = kd;
    tur.tam_hacim_ag = tam_hacim;
    tur.tam_yuzerlik_merkezi_ag = dz(tam_merkez_b);
    geri_getirici_gecersiz_kil();
    yuzey_hesapla();
}

void Dunya::Ic::hedefler_ve_torpidolar_adim(std::int64_t t_once_ns, std::int64_t t_sonra_ns)
{
    const std::size_t nh = hedefler.size();
    hedef_onceki_konum.resize(nh);
    for (std::size_t i = 0; i < nh; ++i) {
        hedef_onceki_konum[i] = vv(hedefler[i].p_n);
        if (!hedefler[i].imha) {
            ic::hedef_durumu_hesapla(hedef_tanimlari[i], t_sonra_ns, hedefler[i]);
        }
    }

    if (torpidolar.empty()) {
        return;
    }

    const double t_once_s = static_cast<double>(t_once_ns) * 1e-9;
    const bool dalga_var = dalga.etkin();
    constexpr double kAlanSiniriM = 500.0;
    constexpr double kYuzeySiniriM = -0.05;
    constexpr double kCarpismaTolM = 0.08;

    for (TorpidoDurumu& torp : torpidolar) {
        if (!torp.etkin) {
            continue;
        }
        const V p_once = vv(torp.p_n);
        V v_su = akinti_n;
        if (dalga_var) {
            v_su += dalga.yorunge_hizi(p_once, t_once_s);
        }
        if (!ic::torpido_adim_ilerlet(torp, arac.torpido, sayisal, rho, g, v_su, h)) {
            torp.etkin = false;
            torpido_olumleri.push_back(TorpidoOlumOlayi{t_sonra_ns, adim, torp.a2_kimlik, 2u});
            continue;
        }
        const V p_sonra = vv(torp.p_n);

        // Sürekli (swept) çarpışma tespiti: tüm yaşayan hedeflere karşı en erken kesişim.
        std::size_t vuran_indis = nh;
        ic::KutuKesisimSonucu en_erken{};
        en_erken.tau = 2.0;
        for (std::size_t j = 0; j < nh; ++j) {
            if (hedefler[j].imha) {
                continue;
            }
            const ic::KutuKesisimSonucu r = ic::supurmeli_kutu_kesisim(
                p_once, p_sonra, hedef_onceki_konum[j], vv(hedefler[j].p_n),
                hedefler[j].q_nb, hedef_tanimlari[j].kutu_min, hedef_tanimlari[j].kutu_maks,
                kCarpismaTolM);
            if (r.carpti && r.tau < en_erken.tau) {
                en_erken = r;
                vuran_indis = j;
            }
        }
        if (vuran_indis < nh) {
            HedefDurumu& hd = hedefler[vuran_indis];
            torp.etkin = false;
            hd.imha = true;
            IsabetOlayi olay;
            olay.t_ns = t_sonra_ns;
            olay.adim_no = adim;
            olay.torpido_a2_kimlik = torp.a2_kimlik;
            olay.hedef_a2_kimlik = hd.a2_kimlik;
            olay.hedef_senaryo_kimlik = hd.senaryo_kimlik;
            olay.hedef_ad = hd.ad;
            olay.nokta_n = dz(en_erken.nokta_n);
            olay.normal_n = dz(en_erken.normal_n);
            olay.bagil_hiz_n = {torp.v_n[0] - hd.v_n[0], torp.v_n[1] - hd.v_n[1], torp.v_n[2] - hd.v_n[2]};
            isabetler.push_back(std::move(olay));
            continue;
        }

        // Alan dışı (yüzey / taban / yatay sınır) ya da ömür sonu.
        const bool taban_disi = ortam.derinlik > 0.0 && p_sonra.z > ortam.derinlik;
        const bool alan_disi = p_sonra.z < kYuzeySiniriM || taban_disi ||
                               std::abs(p_sonra.x) > kAlanSiniriM || std::abs(p_sonra.y) > kAlanSiniriM;
        if (alan_disi) {
            torp.etkin = false;
            torpido_olumleri.push_back(TorpidoOlumOlayi{t_sonra_ns, adim, torp.a2_kimlik, 2u});
        } else if (torp.yas_s >= sayisal.torpido_omur_s) {
            torp.etkin = false;
            torpido_olumleri.push_back(TorpidoOlumOlayi{t_sonra_ns, adim, torp.a2_kimlik, 3u});
        }
    }
}

void Dunya::Ic::yuzey_hesapla()
{
    const ic::M I3 = ic::donus(1.0, 0.0, 0.0, 0.0);
    auto hacim_z = [&](double z) {
        return ic::batik_hesapla(aglar, V{0.0, 0.0, z}, I3, HUGE_VAL, tampon).hacim;
    };
    const double hedef = m / rho;
    ys[0] = ys[1] = ys[2] = 0.0;
    tur.yuzeyde_denge_var = false;
    if (!(hedef < tam_hacim)) {
        return;  // yüzer denge yok (nötr ya da negatif yüzerlik)
    }
    // Sınırlar: ağların sınır kürelerinden.
    double lo = 0.0;   // her şey dışarıda
    double hi = 0.0;   // her şey batık
    for (const auto& ag : aglar) {
        lo = std::min(lo, -(ag.sinir_merkezi.z + ag.sinir_yaricapi) - 1.0);
        hi = std::max(hi, -(ag.sinir_merkezi.z - ag.sinir_yaricapi) + 1.0);
    }
    for (int i = 0; i < 200; ++i) {
        const double orta = 0.5 * (lo + hi);
        if (orta <= lo || orta >= hi) {
            break;
        }
        if (hacim_z(orta) < hedef) {
            lo = orta;
        } else {
            hi = orta;
        }
    }
    const double z0 = 0.5 * (lo + hi);
    tur.yuzeyde_denge_var = true;
    tur.denge_konumu_z = z0;

    // Sonlu farklarla geri getirici katılıklar (O_b etrafında; küçük açı).
    const double ez = 1e-6;
    const double awp = (hacim_z(z0 + ez) - hacim_z(z0 - ez)) / (2.0 * ez);
    tur.denge_su_hatti_alani = awp;
    const double c33 = rho * g * awp;
    auto moment = [&](int eksen, double aci) {
        const double sn = std::sin(aci / 2.0);
        const ic::M R = ic::donus(std::cos(aci / 2.0), eksen == 0 ? sn : 0.0, eksen == 1 ? sn : 0.0, 0.0);
        V f, mo;
        geri_getirici(V{0.0, 0.0, z0}, R, f, mo, nullptr);
        return eksen == 0 ? mo.x : mo.y;
    };
    const double ea = 1e-6;
    const double c44 = -(moment(0, ea) - moment(0, -ea)) / (2.0 * ea);
    const double c55 = -(moment(1, ea) - moment(1, -ea)) / (2.0 * ea);
    const double cii[3] = {c33, c44, c55};
    for (int i = 0; i < 3; ++i) {
        const double Mii = Mm[2 + i][2 + i];
        const double w = (cii[i] > 0.0) ? std::sqrt(cii[i] / Mii) : 0.0;
        const auto u = static_cast<std::size_t>(i);
        tur.yuzey_dogal_frekans[u] = w;
        ys[i] = 2.0 * arac.hidrodinamik.yuzey_sonum_orani[u] * w * Mii;
        tur.yuzey_sonum_katsayisi[u] = ys[i];
    }
}

// Hidrostatik + ağırlık (gövde çerçevesi, O_b'ye göre): kuvvet f, moment mo.
void Dunya::Ic::geri_getirici(const V& p, const ic::M& R, V& f, V& mo, ic::BatikSonuc* bs) const
{
    const ic::BatikSonuc b = ic::batik_hesapla(aglar, p, R, sayisal.yuzey_sonumu_gecis_derinligi, tampon);
    f = V{};
    mo = V{};
    if (b.hacim > 0.0) {
        const V c_n = b.moment / b.hacim;
        const V fb = ic::devrik_carp(R, V{0.0, 0.0, -rho * g * b.hacim});
        const V r = ic::devrik_carp(R, c_n - p);
        f += fb;
        mo += ic::capraz(r, fb);
    }
    const V fg = ic::devrik_carp(R, V{0.0, 0.0, m * g});
    f += fg;
    mo += ic::capraz(rg, fg);
    if (bs != nullptr) {
        *bs = b;
    }
}

// Dalgalı suda hidrostatik + dinamik basınç integrali ya da nokta modeli (04 §2.4).
void Dunya::Ic::geri_getirici_dalga(double t_s, const V& p, const ic::M& R, V& f, V& mo, ic::BatikSonuc& bs) const
{
    double d_ust_en_az = HUGE_VAL;
    for (const auto& ag : aglar) {
        const V c_n = p + R * ag.sinir_merkezi;
        d_ust_en_az = std::min(d_ust_en_az, c_n.z - ag.sinir_yaricapi);
    }
    const V fg = ic::devrik_carp(R, V{0.0, 0.0, m * g});
    const double gen_top = dalga.genlik_toplami();

    // 04 §2.4 nokta modeli koşulları: yüzey kesişmesi olanaksız ve tüm bileşenler uzun ya da sönümlü.
    if (d_ust_en_az >= gen_top + 1e-9 && dalga.nokta_modeli_uygun(d_ust_en_az, l_maks)) {
        const V p_cb = p + R * tam_merkez_b;
        const V fb = ic::devrik_carp(R, V{0.0, 0.0, -rho * g * tam_hacim});
        const V a_fk = dalga.yerel_ivme(p_cb, t_s);
        const V f_fk = (rho * tam_hacim) * ic::devrik_carp(R, a_fk);
        f = fb + f_fk + fg;
        mo = ic::capraz(tam_merkez_b, fb + f_fk) + ic::capraz(rg, fg);
        bs = {tam_hacim, {}, d_ust_en_az - gen_top};
        return;
    }

    // Ağ kırpma ve yüzey basınç integrali: dF = −p n dA, 3 noktalı kenar orta noktası kuralı.
    ic::BatikSonuc b_son;
    b_son.en_ust_derinlik = HUGE_VAL;
    V f_bas_n{};
    V m_bas_n{};
    dalga_basinc_tamponu.yeni_poz();
    const V p0{p.x, p.y, -dalga.yuzey_yuksekligi(p.x, p.y, t_s, dalga_zaman_fazlari)};

    // Basınç momenti doğrudan integralden gelir. Hacim momentine gerek yoktur.
    const auto ucgen_kat = [&](const V& va, const V& vb, const V& vc) {
        b_son.hacim += dortyuzlu_hacmi_dalga(p0, va, vb, vc);
        const V n_da = 0.5 * ic::capraz(vb - va, vc - va);
        const V orta[3] = {0.5 * (va + vb), 0.5 * (vb + vc), 0.5 * (vc + va)};
        for (const V& mq : orta) {
            const double basinc = dalga_basinc_tamponu.yukseklik(mq, t_s, dalga, dalga_zaman_fazlari);
            const double pg = rho * g * std::max(0.0, basinc);
            const V df_n = -(pg / 3.0) * n_da;
            f_bas_n += df_n;
            m_bas_n += ic::capraz(mq - p, df_n);
        }
    };

    for (const auto& ag : aglar) {
        const std::size_t nk = ag.koseler.size();
        tampon.resize(nk);
        tampon_zrel.resize(nk);
        double en_az = HUGE_VAL;
        double en_cok = -HUGE_VAL;
        bool tumu_batik = true;
        for (std::size_t i = 0; i < nk; ++i) {
            const V pw = p + R * ag.koseler[i];
            tampon[i] = pw;
            const double zr = pw.z + dalga.yuzey_yuksekligi(pw.x, pw.y, t_s, dalga_zaman_fazlari);
            tampon_zrel[i] = zr;
            en_az = std::min(en_az, zr);
            en_cok = std::max(en_cok, zr);
            tumu_batik &= zr >= 0.0;
        }
        b_son.en_ust_derinlik = std::min(b_son.en_ust_derinlik, en_az);
        if (en_cok <= 0.0) {
            continue;
        }
        if (tumu_batik) {
            for (const auto& u : ag.ucgenler) {
                ucgen_kat(tampon[static_cast<std::size_t>(u[0])],
                          tampon[static_cast<std::size_t>(u[1])],
                          tampon[static_cast<std::size_t>(u[2])]);
            }
            continue;
        }
        for (const auto& u : ag.ucgenler) {
            V cokgen[4];
            int nv = 0;
            for (std::size_t e = 0; e < 3; ++e) {
                const auto i0 = static_cast<std::size_t>(u[e]);
                const auto i1 = static_cast<std::size_t>(u[(e + 1u) % 3u]);
                const V& vp = tampon[i0];
                const V& vq = tampon[i1];
                const double zp = tampon_zrel[i0];
                const double zq = tampon_zrel[i1];
                const bool p_ic = zp >= 0.0;
                const bool q_ic = zq >= 0.0;
                if (p_ic) {
                    cokgen[nv++] = vp;
                }
                if (p_ic != q_ic) {
                    const double kesir = zp / (zp - zq);
                    cokgen[nv++] = vp + kesir * (vq - vp);
                }
            }
            for (int kk = 1; kk + 1 < nv; ++kk) {
                ucgen_kat(cokgen[0], cokgen[kk], cokgen[kk + 1]);
            }
        }
    }
    b_son.hacim = std::clamp(b_son.hacim, 0.0, tam_hacim);
    f = ic::devrik_carp(R, f_bas_n) + fg;
    mo = ic::devrik_carp(R, m_bas_n) + ic::capraz(rg, fg);
    bs = b_son;
}

void Dunya::Ic::turev(double t_s, const X& xs, const Y& y, X& d, Cikti* c) const
{
    using ic::capraz;
    using ic::carp;
    const V p = parca(xs, kP);
    const V v = parca(xs, kNu);
    const V w = parca(xs, kNu + 3);
    const ic::M R = donus(xs);
    const bool dalga_var = dalga.etkin();

    // Hidrostatik / dalga basıncı ve ağırlık
    ic::BatikSonuc bs;
    V f, mo;
    if (dalga_var) {
        if (t_s != dalga_faz_zamani) {
            dalga.zaman_fazlarini_hesapla(t_s, dalga_zaman_fazlari);
            dalga_faz_zamani = t_s;
        }
        // Adım sonu çıktısı ile sıradaki RK4 başlangıcı aynı zaman ve pozu kullanır. Bu integral kütle ve
        // ortam durumuna da bağlıdır; anahtar bunların parmak izini ve nesil sayacını taşır
        // (`geri_getirici_anahtari`, `geri_getirici_gecersiz_kil`).
        auto& onceki = dalga_geri_getirici;
        const auto anahtar = geri_getirici_anahtari(t_s, xs);
        if (!onceki.gecerli || onceki.anahtar != anahtar) {
            geri_getirici_dalga(t_s, p, R, onceki.kuvvet, onceki.moment, onceki.batik);
            onceki.anahtar = anahtar;
            onceki.gecerli = true;
        }
        f = onceki.kuvvet;
        mo = onceki.moment;
        bs = onceki.batik;
    } else {
        geri_getirici(p, R, f, mo, &bs);
    }
    const double s = std::clamp(bs.hacim / tam_hacim, 0.0, 1.0);

    // İticiler: F_i = c_i · β(h_i/R) · K(s) F_ss,i (c_i: itki çarpanı, W4-K20; arızasızda 1)
    V f_it{}, m_it{};
    for (int i = 0; i < kIticiSayisi; ++i) {
        const auto u = static_cast<std::size_t>(i);
        double derinlik = 0.0;
        if (dalga_var) {
            const V p_it = p + R * r_i[u];
            derinlik = p_it.z + dalga.yuzey_yuksekligi(p_it.x, p_it.y, t_s, dalga_zaman_fazlari);
        } else {
            derinlik = p.z + R.m[2][0] * r_i[u].x + R.m[2][1] * r_i[u].y + R.m[2][2] * r_i[u].z;
        }
        const double beta = model.havalanma(derinlik);
        const double F = beta * y[u] * carpan[static_cast<std::size_t>(kanal[u])];
        f_it += F * e_i[u];
        m_it += F * rxe_i[u];
        if (c != nullptr) {
            c->itki[u] = F;
            c->beta[u] = beta;
        }
    }
    f += f_it;
    mo += m_it;

    // Su hızı (akıntı + dalga yörünge hızı) ve gövde çerçevesindeki türevi ν̇_w (04 §2.3)
    V vc_b{};
    V nwd{};
    if (dalga_var) {
        V vw_d{}, aw_d{};
        ic::M grad_d{};
        dalga.kinematik(p, t_s, vw_d, aw_d, grad_d);
        vc_b = ic::devrik_carp(R, akinti_n + vw_d);
        const V a_su_n = aw_d + grad_d * (R * v);
        nwd = -capraz(w, vc_b) + ic::devrik_carp(R, a_su_n);
    } else {
        vc_b = ic::devrik_carp(R, akinti_n);
        nwd = -capraz(w, vc_b);
    }
    const V vr = v - vc_b;

    // Katı cisim Coriolis ve merkezcil terimleri, C_RB(ν) ν (O_b'ye göre, r_g ≠ 0)
    const V crb_f = m * capraz(w, v) + m * capraz(w, capraz(w, rg));
    const V crb_m = m * capraz(rg, capraz(w, v)) + capraz(w, Io * w);

    // Eklenmiş kütle Coriolis terimleri, C_A(ν_r) ν_r (Kirchhoff biçimi, köşegen M_A)
    const V a1 = carp(ma_lin, vr);
    const V a2 = carp(ma_rot, w);
    const V ca_f = capraz(w, a1);
    const V ca_m = capraz(vr, a1) + capraz(w, a2);

    // Sönüm: s (D_L + D_NL) ν_r + w_y D_yüzey ν_r
    const double nur[6] = {vr.x, vr.y, vr.z, w.x, w.y, w.z};
    double dv[6];
    for (int i = 0; i < 6; ++i) {
        dv[i] = s * (dl[i] + dq[i] * std::abs(nur[i])) * nur[i];
    }
    double wy = 0.0;
    if (bs.hacim > 0.0) {
        wy = yumusak_dusus(bs.en_ust_derinlik / sayisal.yuzey_sonumu_gecis_derinligi);
    }
    dv[2] += wy * ys[0] * nur[2];
    dv[3] += wy * ys[1] * nur[3];
    dv[4] += wy * ys[2] * nur[4];

    const V ma_nwd = carp(ma_lin, nwd);

    const double rhs[6] = {
        f.x - crb_f.x - ca_f.x - dv[0] + ma_nwd.x,
        f.y - crb_f.y - ca_f.y - dv[1] + ma_nwd.y,
        f.z - crb_f.z - ca_f.z - dv[2] + ma_nwd.z,
        mo.x - crb_m.x - ca_m.x - dv[3],
        mo.y - crb_m.y - ca_m.y - dv[4],
        mo.z - crb_m.z - ca_m.z - dv[5],
    };
    double nu_dot[6];
    for (int i = 0; i < 6; ++i) {
        double t = 0.0;
        for (int j = 0; j < 6; ++j) {
            t += Minv[i][j] * rhs[j];
        }
        nu_dot[i] = t;
    }

    yaz(d, kP, R * v);
    // q̇ = ½ q ⊗ [0, ω]
    const double qw = xs[kQ], qx = xs[kQ + 1], qy = xs[kQ + 2], qz = xs[kQ + 3];
    d[kQ] = 0.5 * (-qx * w.x - qy * w.y - qz * w.z);
    d[kQ + 1] = 0.5 * (qw * w.x + qy * w.z - qz * w.y);
    d[kQ + 2] = 0.5 * (qw * w.y - qx * w.z + qz * w.x);
    d[kQ + 3] = 0.5 * (qw * w.z + qx * w.y - qy * w.x);
    for (int i = 0; i < 6; ++i) {
        d[static_cast<std::size_t>(kNu + i)] = nu_dot[i];
    }

    if (c != nullptr) {
        c->tau_itici = {f_it.x, f_it.y, f_it.z, m_it.x, m_it.y, m_it.z};
        for (int i = 0; i < 6; ++i) {
            c->nu_dot[static_cast<std::size_t>(i)] = nu_dot[i];
        }
        c->batik_hacim = bs.hacim;
        c->s = s;
        c->w_yuzey = wy;
    }
}

Dunya::Ic::Girdi Dunya::Ic::girdi_kur() const
{
    Girdi gi;
    for (int i = 0; i < kIticiSayisi; ++i) {
        const auto u = static_cast<std::size_t>(i);
        const auto k = static_cast<std::size_t>(kanal[u]);
        gi.f_ss[u] = esc_hazir[k] ? model.durgun_itki(pwm[k], v_bara) : 0.0;
    }
    return gi;
}

// Elektrik–itki bağlaşımı (04 §2.7.4, §2.7.6–§2.7.8):
//   f(V) = V − E + R_top · (Σ_i I_i(V) + P_aux / V) = 0,   V ∈ [7 V, E].
// Birincil: sabit nokta (≤ 8 yineleme, ≤ 1 mV); yedek: 40 adımlı belirlenimci ikiye bölme.
// Kök yoksa güç çökmesi: ESC'ler kapanır, gerilim yalnız aviyonik yükünden çözülür.
void Dunya::Ic::guc_coz(const Y& y_basi)
{
    constexpr double kVAlt = 7.0;
    if (!bara_bagli) {
        v_bara = 0.0;
        i_paket = 0.0;
        itici_akimi.fill(0.0);
        guc_cokmesi = false;
        xf.fill(0.0);
        esc_hazir.fill(false);
        notr_basi.fill(-1);
        return;
    }
    const double E = arac.batarya.v_sabit;
    const double R_top = direnc_carpan * arac.batarya.r_kablo;
    const double P_aux = arac.batarya.aviyonik_guc;

    auto aviyonik_cokme = [&]() {
        guc_cokmesi = true;
        itici_akimi.fill(0.0);
        xf.fill(0.0);
        esc_hazir.fill(false);
        notr_basi.fill(-1);
        const double disc = E * E - 4.0 * R_top * P_aux;
        if (disc >= 0.0) {
            v_bara = 0.5 * (E + std::sqrt(disc));
            i_paket = v_bara > 0.0 ? P_aux / v_bara : 0.0;
        } else {
            v_bara = 0.0;
            i_paket = 0.0;
        }
    };

    if (E < kVAlt) {
        aviyonik_cokme();
        return;
    }

    auto itici_top = [&](double Vg) {
        double s_ak = 0.0;
        for (int i = 0; i < kIticiSayisi; ++i) {
            const auto u = static_cast<std::size_t>(i);
            s_ak += model.akim(Vg, y_basi[u]);
        }
        return s_ak;
    };
    auto toplam_akim = [&](double Vg) { return itici_top(Vg) + (Vg > 0.0 ? P_aux / Vg : 0.0); };
    auto kalinti = [&](double Vg) { return Vg - E + R_top * toplam_akim(Vg); };

    guc_cokmesi = false;
    if (R_top == 0.0) {
        v_bara = E;
    } else {
        double v_cozum = (v_bara >= kVAlt && v_bara <= E) ? v_bara : E;
        bool yakinsadi = false;
        for (int iter = 0; iter < 8; ++iter) {
            const double v_yeni = E - R_top * toplam_akim(v_cozum);
            if (!(v_yeni >= kVAlt && v_yeni <= E) || !std::isfinite(v_yeni)) {
                break;
            }
            v_cozum = v_yeni;
            if (std::abs(kalinti(v_cozum)) <= 1e-3) {
                yakinsadi = true;
                break;
            }
        }
        if (yakinsadi) {
            v_bara = v_cozum;
        } else {
            ++elektrik_yedek;
            double lo = kVAlt;
            double f_lo = kalinti(lo);
            if (f_lo > 0.0 && P_aux > 0.0) {
                // Sabit güçlü aviyonik yükte f(V) dışbükey olabilir: minimum V_min = √(R_top · P_aux).
                const double v_min = std::clamp(std::sqrt(R_top * P_aux), kVAlt, E);
                const double f_min = kalinti(v_min);
                if (f_min <= 0.0) {
                    lo = v_min;
                    f_lo = f_min;
                }
            }
            if (f_lo > 0.0) {
                aviyonik_cokme();
                return;
            }
            double hi = E;
            for (int iter = 0; iter < 40; ++iter) {
                const double orta = 0.5 * (lo + hi);
                if (kalinti(orta) <= 0.0) {
                    lo = orta;
                } else {
                    hi = orta;
                }
            }
            v_bara = 0.5 * (lo + hi);
        }
    }
    double top_i = 0.0;
    for (int i = 0; i < kIticiSayisi; ++i) {
        const auto u = static_cast<std::size_t>(i);
        const auto k = static_cast<std::size_t>(kanal[u]);
        const double ak = model.akim(v_bara, y_basi[u]);
        itici_akimi[k] = ak;
        top_i += ak;
    }
    i_paket = top_i + (v_bara > 0.0 ? P_aux / v_bara : 0.0);
}

// ESC başlatması (kanal başına; A5 §3.3 `baslatma_suresi_ns` nötr bekleme süresidir): komut
// [notr − olu_bant, notr + olu_bant] içinde kesintisiz `baslatma_suresi_ns` boyunca tutulunca
// ESC hazır olur. Bara kopması, güç çökmesi ya da `esc_sinyal_kaybi` altında ESC hazır olmaz
// ve süre sıfırlanır; arıza bitince yeniden `baslatma_suresi_ns` nötr beklenir (A5 Tablo 3.10-A).
void Dunya::Ic::esc_guncelle()
{
    const std::int64_t t = static_cast<std::int64_t>(adim) * sayisal.adim_ns;
    const bool guc_var = !guc_etkin || (bara_bagli && !guc_cokmesi && v_bara >= 7.0);
    for (std::size_t k = 0; k < static_cast<std::size_t>(kIticiSayisi); ++k) {
        if (!guc_var || esc_kayip[k]) {
            esc_hazir[k] = false;
            notr_basi[k] = -1;
            continue;
        }
        if (esc_hazir[k]) {
            continue;
        }
        // Arıza sonrasında notr_basi[k] == -1'dir; baslatma_suresi_ns == 0 olsa bile en az bir adım
        // nötr komut görülmeden (sonraki adımda t - notr_basi[k] >= 0) ESC hazır olmaz. İlk açılışta
        // esc_hazir[k] kur() içinde baslatma_suresi_ns == 0 için zaten true başlatılmıştır.
        if (notr_basi[k] >= 0 && t - notr_basi[k] >= arac.esc.baslatma_suresi_ns) {
            esc_hazir[k] = true;
            continue;
        }
        if (!model.notr_mu(pwm[k])) {
            notr_basi[k] = -1;
        } else if (notr_basi[k] < 0) {
            notr_basi[k] = t;
        }
    }
}

Y Dunya::Ic::filtre_cikislari(const XF& f) const
{
    Y y{};
    for (std::size_t i = 0; i < y.size(); ++i) {
        y[i] = model.filtre_cikisi(f.data() + i * static_cast<std::size_t>(ic::kAzamiFiltreDerecesi));
    }
    return y;
}

bool Dunya::Ic::turetilmis_sonlu() const
{
    bool tamam = std::isfinite(m) && std::isfinite(tam_hacim) && tam_hacim > 0.0 && std::isfinite(h);
    for (int i = 0; i < 6; ++i) {
        for (int j = 0; j < 6; ++j) {
            tamam = tamam && std::isfinite(Mm[i][j]) && std::isfinite(Minv[i][j]);
        }
        tamam = tamam && std::isfinite(dl[i]) && std::isfinite(dq[i]);
    }
    for (int i = 0; i < 3; ++i) {
        const auto u = static_cast<std::size_t>(i);
        tamam = tamam && std::isfinite(ys[i]) && std::isfinite(tur.yuzey_dogal_frekans[u]) &&
                std::isfinite(tur.tam_yuzerlik_merkezi_ag[u]);
    }
    tamam = tamam && std::isfinite(tur.denge_konumu_z) && std::isfinite(tur.denge_su_hatti_alani);
    return tamam;
}

void Dunya::Ic::anlik_doldur(const Girdi& gi, const Cikti& c)
{
    DurumAnlik& a = anlik;
    a.adim_no = adim;
    a.t_ns = static_cast<std::int64_t>(adim) * sayisal.adim_ns;
    a.konum_n = dz(parca(x, kP));
    a.yonelim = {x[kQ], x[kQ + 1], x[kQ + 2], x[kQ + 3]};
    const V v = parca(x, kNu);
    const V w = parca(x, kNu + 3);
    const V vd{c.nu_dot[0], c.nu_dot[1], c.nu_dot[2]};
    a.dogrusal_hiz_b = dz(v);
    a.acisal_hiz_b = dz(w);
    a.dogrusal_ivme_b = dz(vd);
    a.acisal_ivme_b = {c.nu_dot[3], c.nu_dot[4], c.nu_dot[5]};
    const ic::M R = donus(x);
    a.ozgul_kuvvet_b = dz(vd + ic::capraz(w, v) - ic::devrik_carp(R, V{0.0, 0.0, g}));
    for (int i = 0; i < kIticiSayisi; ++i) {
        const auto u = static_cast<std::size_t>(i);
        const auto k = static_cast<std::size_t>(kanal[u]);
        a.itki[k] = c.itki[u];
        a.itki_istegi[k] = gi.f_ss[u];
        a.havalanma[k] = c.beta[u];
    }
    a.pwm_us = pwm;
    a.itici_kuvvet_momenti = c.tau_itici;
    a.batik_oran = c.s;
    a.batik_hacim = c.batik_hacim;
    a.yuzey_sonumu_agirligi = c.w_yuzey;
    a.esc_hazir = esc_hazir;
    a.guc_modeli_etkin = guc_etkin;
    a.bara_gerilimi_v = v_bara;
    a.paket_akimi_a = i_paket;
    a.batarya_soc = soc;
    a.bara_bagli = bara_bagli;
    a.guc_cokmesi = guc_cokmesi;
    a.itici_akimi = itici_akimi;
    a.esc_sinyal_kaybi = esc_kayip;
}

// ------------------------------------------------------------------------------- Dunya
Dunya::Dunya() : ic_(std::make_unique<Ic>()) {}
Dunya::~Dunya() = default;
Dunya::Dunya(Dunya&&) noexcept = default;
Dunya& Dunya::operator=(Dunya&&) noexcept = default;

KurulumSonucu Dunya::kur(const AracParametreleri& arac, const OrtamParametreleri& ortam,
                         const BaslangicDurumu& baslangic, const SayisalAyarlar& sayisal)
{
    ic_ = std::make_unique<Ic>();
    const std::string e = ic_->kur(arac, ortam, baslangic, sayisal);
    KurulumSonucu s;
    s.tamam = e.empty();
    s.hata = e;
    ic_->kuruldu = s.tamam;
    return s;
}

AdimDurumu Dunya::adim()
{
    Ic& d = *ic_;
    if (!d.kuruldu) {
        return AdimDurumu::kurulmadi;
    }
    if (d.hatali) {
        return AdimDurumu::sayisal_hata;
    }
    // 1. Aktüatör komutu ve arızalar: bu adıma verilmiş girdiler yürürlüğe girer; güç ve ESC güncellenir.
    while (!d.bekleyen.empty() && d.bekleyen.front().first <= d.adim) {
        d.pwm = d.bekleyen.front().second;
        d.bekleyen.erase(d.bekleyen.begin());
    }
    while (!d.bekleyen_carpan.empty() && d.bekleyen_carpan.front().first <= d.adim) {
        d.carpan = d.bekleyen_carpan.front().second;
        d.bekleyen_carpan.erase(d.bekleyen_carpan.begin());
    }
    while (!d.bekleyen_esc_kayip.empty() && d.bekleyen_esc_kayip.front().first <= d.adim) {
        d.esc_kayip = d.bekleyen_esc_kayip.front().second;
        d.bekleyen_esc_kayip.erase(d.bekleyen_esc_kayip.begin());
    }
    while (!d.bekleyen_direnc.empty() && d.bekleyen_direnc.front().first <= d.adim) {
        d.direnc_carpan = d.bekleyen_direnc.front().second;
        if (d.direnc_carpan > 1.0) {
            d.guc_etkin = true;
        }
        d.bekleyen_direnc.erase(d.bekleyen_direnc.begin());
    }
    while (!d.bekleyen_bara.empty() && d.bekleyen_bara.front().first <= d.adim) {
        d.bara_bagli = d.bekleyen_bara.front().second;
        if (!d.bara_bagli) {
            d.guc_etkin = true;
        }
        d.bekleyen_bara.erase(d.bekleyen_bara.begin());
    }
    if (d.guc_etkin) {
        d.guc_coz(d.filtre_cikislari(d.xf));
    }
    d.esc_guncelle();
    const Ic::Girdi gi = d.girdi_kur();

    // 2. İtici filtreleri: F_ss adım boyunca sabit; t, t + h/2 ve t + h'deki durum tam
    // ayrıklaştırmayla (sıfırıncı derece tutma, matris üsteli) bulunur.
    XF f_yarim{}, f_son{};
    constexpr auto kD = static_cast<std::size_t>(ic::kAzamiFiltreDerecesi);
    for (std::size_t i = 0; i < static_cast<std::size_t>(kIticiSayisi); ++i) {
        d.model.filtre_ilerlet(d.xf.data() + i * kD, gi.f_ss[i], true, f_yarim.data() + i * kD);
        d.model.filtre_ilerlet(d.xf.data() + i * kD, gi.f_ss[i], false, f_son.data() + i * kD);
    }
    const Y y0 = d.filtre_cikislari(d.xf);
    const Y y_yarim = d.filtre_cikislari(f_yarim);
    const Y y_son = d.filtre_cikislari(f_son);

    // 3. Gövde: RK4; itici çıkışı ve dalga alanı aşama zamanlarındaki tam değeriyle.
    const double h = d.h;
    const double t0 = static_cast<double>(static_cast<std::int64_t>(d.adim) * d.sayisal.adim_ns) * 1e-9;
    const double t_yarim = t0 + 0.5 * h;
    const double t_son = static_cast<double>(static_cast<std::int64_t>(d.adim + 1u) * d.sayisal.adim_ns) * 1e-9;
    X k1, k2, k3, k4, ara;
    d.turev(t0, d.x, y0, k1, nullptr);
    for (std::size_t i = 0; i < ara.size(); ++i) ara[i] = d.x[i] + (h / 2.0) * k1[i];
    d.turev(t_yarim, ara, y_yarim, k2, nullptr);
    for (std::size_t i = 0; i < ara.size(); ++i) ara[i] = d.x[i] + (h / 2.0) * k2[i];
    d.turev(t_yarim, ara, y_yarim, k3, nullptr);
    for (std::size_t i = 0; i < ara.size(); ++i) ara[i] = d.x[i] + h * k3[i];
    d.turev(t_son, ara, y_son, k4, nullptr);
    X yeni;
    for (std::size_t i = 0; i < yeni.size(); ++i) {
        yeni[i] = d.x[i] + (h / 6.0) * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]);
    }

    // 4. Kuaterniyon normalleştirme
    const double qn = std::sqrt(yeni[kQ] * yeni[kQ] + yeni[kQ + 1] * yeni[kQ + 1] +
                                yeni[kQ + 2] * yeni[kQ + 2] + yeni[kQ + 3] * yeni[kQ + 3]);
    if (std::abs(qn - 1.0) > 1e-9) {
        ++d.q_sapma;
    }
    for (int i = 0; i < 4; ++i) {
        yeni[static_cast<std::size_t>(kQ + i)] /= qn;
    }
    if (!hepsi_sonlu(yeni) || !hepsi_sonlu(f_son)) {
        d.hatali = true;
        return AdimDurumu::sayisal_hata;
    }

    // 5. Adım sonu çıktıları (ν̇, gerçekleşen itki, batık oran) yeni durumda
    X kson;
    Ic::Cikti c;
    d.turev(t_son, yeni, y_son, kson, &c);
    if (!hepsi_sonlu(kson)) {
        d.hatali = true;
        return AdimDurumu::sayisal_hata;
    }
    d.x = yeni;
    d.xf = f_son;
    ++d.adim;
    // Batarya SoC güncellemesi RK4'ün dışında, tutulan akımla kesin ayrıklaştırmayla (04 §2.10).
    if (d.guc_etkin && d.arac.batarya.kapasite > 0.0) {
        d.soc = std::clamp(d.soc - d.i_paket * d.h / d.arac.batarya.kapasite, 0.0, 1.0);
    }
    d.anlik_doldur(gi, c);
    if (!anlik_sonlu(d.anlik)) {
        d.hatali = true;
        return AdimDurumu::sayisal_hata;
    }
    if (!d.hedefler.empty() || !d.torpidolar.empty()) {
        const std::int64_t t_once_ns = static_cast<std::int64_t>(d.adim - 1u) * d.sayisal.adim_ns;
        const std::int64_t t_sonra_ns = static_cast<std::int64_t>(d.adim) * d.sayisal.adim_ns;
        d.hedefler_ve_torpidolar_adim(t_once_ns, t_sonra_ns);
    }
    return AdimDurumu::tamam;
}

bool Dunya::itici_komutu_ver(std::uint64_t adim_no, const std::array<double, kIticiSayisi>& pwm_us)
{
    Ic& d = *ic_;
    if (!d.kuruldu || adim_no < d.adim || !hepsi_sonlu(pwm_us)) {
        return false;
    }
    auto it = std::lower_bound(d.bekleyen.begin(), d.bekleyen.end(), adim_no,
                               [](const auto& e, std::uint64_t a) { return e.first < a; });
    if (it != d.bekleyen.end() && it->first == adim_no) {
        it->second = pwm_us;
    } else {
        d.bekleyen.insert(it, {adim_no, pwm_us});
    }
    return true;
}

bool Dunya::itki_carpani_ver(std::uint64_t adim_no, const std::array<double, kIticiSayisi>& carpan)
{
    Ic& d = *ic_;
    if (!d.kuruldu || adim_no < d.adim) {
        return false;
    }
    for (double c : carpan) {
        if (!(c >= 0.0 && c <= 1.0)) {
            return false;
        }
    }
    auto it = std::lower_bound(d.bekleyen_carpan.begin(), d.bekleyen_carpan.end(), adim_no,
                               [](const auto& e, std::uint64_t a) { return e.first < a; });
    if (it != d.bekleyen_carpan.end() && it->first == adim_no) {
        it->second = carpan;
    } else {
        d.bekleyen_carpan.insert(it, {adim_no, carpan});
    }
    return true;
}

bool Dunya::esc_sinyal_kaybi_ver(std::uint64_t adim_no, const std::array<bool, kIticiSayisi>& kayip)
{
    Ic& d = *ic_;
    if (!d.kuruldu || adim_no < d.adim) {
        return false;
    }
    auto it = std::lower_bound(d.bekleyen_esc_kayip.begin(), d.bekleyen_esc_kayip.end(), adim_no,
                               [](const auto& e, std::uint64_t a) { return e.first < a; });
    if (it != d.bekleyen_esc_kayip.end() && it->first == adim_no) {
        it->second = kayip;
    } else {
        d.bekleyen_esc_kayip.insert(it, {adim_no, kayip});
    }
    return true;
}

bool Dunya::ic_direnc_carpani_ver(std::uint64_t adim_no, double carpan)
{
    Ic& d = *ic_;
    if (!d.kuruldu || adim_no < d.adim || !std::isfinite(carpan) || !(carpan >= 1.0)) {
        return false;
    }
    auto it = std::lower_bound(d.bekleyen_direnc.begin(), d.bekleyen_direnc.end(), adim_no,
                               [](const auto& e, std::uint64_t a) { return e.first < a; });
    if (it != d.bekleyen_direnc.end() && it->first == adim_no) {
        it->second = carpan;
    } else {
        d.bekleyen_direnc.insert(it, {adim_no, carpan});
    }
    return true;
}

bool Dunya::bara_bagli_ver(std::uint64_t adim_no, bool bagli)
{
    Ic& d = *ic_;
    if (!d.kuruldu || adim_no < d.adim) {
        return false;
    }
    auto it = std::lower_bound(d.bekleyen_bara.begin(), d.bekleyen_bara.end(), adim_no,
                               [](const auto& e, std::uint64_t a) { return e.first < a; });
    if (it != d.bekleyen_bara.end() && it->first == adim_no) {
        it->second = bagli;
    } else {
        d.bekleyen_bara.insert(it, {adim_no, bagli});
    }
    return true;
}

bool Dunya::kuruldu() const { return ic_->kuruldu; }
std::int64_t Dunya::zaman_ns() const { return static_cast<std::int64_t>(ic_->adim) * ic_->sayisal.adim_ns; }
std::uint64_t Dunya::adim_no() const { return ic_->adim; }
std::int64_t Dunya::adim_ns() const { return ic_->sayisal.adim_ns; }
const DurumAnlik& Dunya::durum() const { return ic_->anlik; }
const TuretilmisBuyuklukler& Dunya::turetilmis() const { return ic_->tur; }
std::uint64_t Dunya::kuaterniyon_sapma_sayaci() const { return ic_->q_sapma; }
std::uint64_t Dunya::elektrik_yedek_sayaci() const { return ic_->elektrik_yedek; }
const std::vector<DalgaBileseni>& Dunya::dalga_bilesenleri() const { return ic_->dalga.bilesenler(); }
std::uint64_t Dunya::dalga_tohumu() const { return ic_->dalga.tohum(); }

double Dunya::yuzey_yuksekligi(double x_n, double y_n, std::int64_t t_ns) const
{
    if (!ic_->dalga.etkin()) {
        return 0.0;
    }
    return ic_->dalga.yuzey_yuksekligi(x_n, y_n, static_cast<double>(t_ns) * 1e-9);
}

Vek3 Dunya::su_hizi(const Vek3& p_n, std::int64_t t_ns) const
{
    V v = ic_->akinti_n;
    if (ic_->dalga.etkin()) {
        v += ic_->dalga.yorunge_hizi(vv(p_n), static_cast<double>(t_ns) * 1e-9);
    }
    return dz(v);
}

Vek3 Dunya::su_ivmesi_yerel(const Vek3& p_n, std::int64_t t_ns) const
{
    if (!ic_->dalga.etkin()) {
        return {};
    }
    return dz(ic_->dalga.yerel_ivme(vv(p_n), static_cast<double>(t_ns) * 1e-9));
}

Mat3 Dunya::su_hiz_gradyani(const Vek3& p_n, std::int64_t t_ns) const
{
    Mat3 j{};
    if (!ic_->dalga.etkin()) {
        return j;
    }
    const ic::M g = ic_->dalga.hiz_gradyani(vv(p_n), static_cast<double>(t_ns) * 1e-9);
    for (int r = 0; r < 3; ++r) {
        for (int cc = 0; cc < 3; ++cc) {
            j[static_cast<std::size_t>(r)][static_cast<std::size_t>(cc)] = g.m[r][cc];
        }
    }
    return j;
}

double Dunya::mekanik_enerji() const
{
    const Ic& d = *ic_;
    const V p = parca(d.x, kP);
    const ic::M R = donus(d.x);
    double kinetik = 0.0;
    for (int i = 0; i < 6; ++i) {
        for (int j = 0; j < 6; ++j) {
            kinetik += 0.5 * d.x[static_cast<std::size_t>(kNu + i)] * d.Mm[i][j] * d.x[static_cast<std::size_t>(kNu + j)];
        }
    }
    const ic::BatikSonuc b = ic::batik_hesapla(d.aglar, p, R, HUGE_VAL, d.tampon);
    const double zG = p.z + R.m[2][0] * d.rg.x + R.m[2][1] * d.rg.y + R.m[2][2] * d.rg.z;
    return kinetik - d.m * d.g * zG + d.rho * d.g * b.moment.z;
}

void Dunya::hedefleri_ver(std::vector<HedefTanimi> hedefler)
{
    Ic& d = *ic_;
    d.hedef_tanimlari = std::move(hedefler);
    d.hedefler.clear();
    d.hedefler.reserve(d.hedef_tanimlari.size());
    d.hedef_onceki_konum.reserve(d.hedef_tanimlari.size());
    const std::int64_t t_ns = static_cast<std::int64_t>(d.adim) * d.sayisal.adim_ns;
    for (HedefTanimi& tanim : d.hedef_tanimlari) {
        tanim.yonelim = ic::kuaterniyon_normalle(tanim.yonelim);
        HedefDurumu hd;
        hd.senaryo_kimlik = tanim.senaryo_kimlik;
        hd.a2_kimlik = tanim.a2_kimlik;
        hd.ad = tanim.ad;
        hd.q_nb = tanim.yonelim;
        hd.imha = false;
        ic::hedef_durumu_hesapla(tanim, t_ns, hd);
        d.hedefler.push_back(std::move(hd));
    }
}

bool Dunya::torpido_firlat(int tup, std::uint32_t a2_kimlik, std::uint32_t a3_kimlik)
{
    Ic& d = *ic_;
    if (!d.kuruldu || d.hatali || tup < 0 || tup >= kFirlaticiSayisi) {
        return false;
    }
    const auto ut = static_cast<std::size_t>(tup);
    if (!d.kd.yuklu[ut]) {
        return false;
    }

    // 1. Kütle durumu geçişi: ilgili tüp boşalır, araç kütlesi/ataleti/M⁻¹/yüzerlik ağı güncellenir.
    const auto eski_yuklu = d.kd.yuklu;
    auto yeni_yuklu = eski_yuklu;
    yeni_yuklu[ut] = false;
    d.kutle_ve_ag_guncelle(yeni_yuklu);

    // 2. Darbe modeli (04 §2.8): w = [ε ; r_t × ε], 1/M_e = wᵀ M_v⁻¹ w, 1/m_e = 1/(m_t + A₁₁ + m_su).
    const auto& fir = d.arac.firlaticilar[ut];
    const V r_t = vv(fir.tup_konumu);
    const V eps = birim(fir.tup_ekseni);
    const V rxe = ic::capraz(r_t, eps);
    const double w_darbe[6] = {eps.x, eps.y, eps.z, rxe.x, rxe.y, rxe.z};

    double minv_w[6] = {};
    double inv_Me = 0.0;
    for (int i = 0; i < 6; ++i) {
        double s = 0.0;
        for (int j = 0; j < 6; ++j) {
            s += d.Minv[i][j] * w_darbe[j];
        }
        minv_w[i] = s;
        inv_Me += w_darbe[i] * s;
    }

    const double a = d.arac.torpido.boy * 0.5;
    const double b = d.arac.torpido.cap * 0.5;
    const double vol = (4.0 / 3.0) * std::numbers::pi * a * b * b;
    const double k1 = ic::prolate_lamb_k(a, b).k1;
    const double a11 = k1 * d.rho * vol;
    const double m_su = std::max(0.0, fir.tup_su_kutlesi);
    const double m_e = d.arac.torpido.kutle + a11 + m_su;
    const double inv_me = (m_e > 0.0) ? (1.0 / m_e) : std::numeric_limits<double>::quiet_NaN();
    const double v0 = d.arac.torpido.ayrilma_hizi;
    const double payda = inv_Me + inv_me;
    const double J = (payda > 0.0) ? (v0 / payda) : std::numeric_limits<double>::quiet_NaN();

    // Ayrılma öncesi araç konumu ve hızı (torpidonun başlangıç durumu için).
    const V p_arac = parca(d.x, kP);
    const ic::M R_nb = donus(d.x);
    const V v_arac_b = parca(d.x, kNu);
    const V w_arac_b = parca(d.x, kNu + 3);
    const V v_arac_n = R_nb * v_arac_b;

    const Vek3 torp_p = dz(p_arac + R_nb * r_t);
    const Vek3 torp_v = dz(v_arac_n + R_nb * (ic::capraz(w_arac_b, r_t) + (J / m_e) * eps));
    std::array<double, 6> yeni_nu{};
    for (int i = 0; i < 6; ++i) {
        yeni_nu[static_cast<std::size_t>(i)] = d.x[static_cast<std::size_t>(kNu + i)] - minv_w[i] * J;
    }
    if (!sonlu(J) || !sonlu(m_e) || !(m_e > 0.0) || !hepsi_sonlu(yeni_nu) ||
        !hepsi_sonlu(torp_p) || !hepsi_sonlu(torp_v)) {
        d.kutle_ve_ag_guncelle(eski_yuklu);
        return false;
    }

    // Geri tepme: Δν_araç = −M_v⁻¹ w J; anlık görüntü de bu sınırdaki sıçramayı yansıtır.
    for (int i = 0; i < 6; ++i) {
        d.x[static_cast<std::size_t>(kNu + i)] = yeni_nu[static_cast<std::size_t>(i)];
    }
    d.anlik.dogrusal_hiz_b = dz(parca(d.x, kNu));
    d.anlik.acisal_hiz_b = dz(parca(d.x, kNu + 3));

    // 3. Torpido başlangıç durumu: p_t = p_arac + R_nb r_t, v_t = v_arac_n + R_nb (ω × r_t + (J / m_e) ε).
    TorpidoDurumu torp;
    torp.a2_kimlik = a2_kimlik;
    torp.a3_kimlik = a3_kimlik;
    torp.kaynak_tup = static_cast<std::uint8_t>(tup + 1);
    torp.etkin = true;
    torp.yas_s = 0.0;
    torp.p_n = torp_p;
    torp.q_nb = {d.x[kQ], d.x[kQ + 1], d.x[kQ + 2], d.x[kQ + 3]};
    torp.v_n = torp_v;
    torp.w_b = {0.0, 0.0, 0.0};
    d.torpidolar.push_back(torp);
    return true;
}

const std::vector<HedefDurumu>& Dunya::hedefler() const { return ic_->hedefler; }
const std::vector<TorpidoDurumu>& Dunya::torpidolar() const { return ic_->torpidolar; }

void Dunya::isabetleri_al(std::vector<IsabetOlayi>& cikti)
{
    Ic& d = *ic_;
    if (d.isabetler.empty()) {
        return;
    }
    cikti.insert(cikti.end(), std::make_move_iterator(d.isabetler.begin()),
                 std::make_move_iterator(d.isabetler.end()));
    d.isabetler.clear();
}

void Dunya::torpido_olumlerini_al(std::vector<TorpidoOlumOlayi>& cikti)
{
    Ic& d = *ic_;
    if (d.torpido_olumleri.empty()) {
        return;
    }
    cikti.insert(cikti.end(), d.torpido_olumleri.begin(), d.torpido_olumleri.end());
    d.torpido_olumleri.clear();
}

}  // namespace ida::fizik
