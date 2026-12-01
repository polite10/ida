/*
 * onizleme.c — kart ekranındaki sonar gösterimi (sonar_resim) için bağımsız PPM önizleme aracı
 * (W5-kart-ekran-2, W5-kart-ekran-duzeltme).
 *
 * Derleme (depo kökünden, CMake'siz tek komut; macOS'ta `cc` başka bir araca çözülüyorsa
 * `/usr/bin/cc` ve Xcode SDK'sını gösteren SDKROOT kullanılır):
 *   cc -std=c11 -O2 -Wall -Wextra -I firmware/app -I core/include \
 *      firmware/app/sonar_resim.c firmware/araclar/ekran_onizleme/onizleme.c \
 *      -lm -o onizleme
 *
 * Kullanım:
 *   ./onizleme <cikti_dizini>
 *
 * Üretilen dosyalar (P6, 480 × 480; yuvarlak panel dışı siyah maskeli):
 *   1_bos.ppm     — VERI YOK ekranı (önceki tarama sonrası temizlik dahil, B10)
 *   2_ceyrek.ppm  — ilk çeyrek tarama (0°–90°)
 *   3_havuz.ppm   — tam tur: dikdörtgen havuz duvarları (5 gradyan/satır) + cisim
 *   4_acik_su.ppm — açık su: yalnız geniş dip yankısı ve seyrek gürültü (1 200 örnek, 9 m)
 *   5_temas.ppm   — tam tur + dar hedef ve temas işareti (halka + kerteriz/menzil)
 *   6_otomatik_olcek_once.ppm — cihaz menzili 49,9 m, havuz 25 m: ilk tur (ölçek öğrenilmeden)
 *   6_otomatik_olcek.ppm      — aynı akış: tur sonunda görüntü ölçeği 20 m'ye iner, harita
 *                               yeniden kurulur (ikinci turun sonu)
 *   7_sayac_tasma.ppm — bant alanlarının en büyük değerleri (satır hızı 65 535, atlanan
 *                       4 294 967 295, dip 655 m, menzil 900 m): yazı taşması olmamalı
 *
 * Her sahneden sonra bir iç tutarlılık satırı yazılır: harita dairesinde sahibi yankı olan
 * her pikselin ekrandaki rengi, gölgedeki güncel yankı seviyesinin rengiyle aynı olmalıdır
 * ("uyumsuz=0"). Bu, kaplamaların (çizgi, iz, işaret, etiket) altındaki yankıyı bozmadığının
 * ve kaldırılırken güncel rengi geri koyduğunun bağımsız denetimidir.
 *
 * Adım bütçesi ADIM_BUTCE iş birimidir (kartta dilim zamanla sınırlıdır; buradaki değer
 * kartın bir dilimde harcadığı birimin kabaca karşılığıdır, tahmindir).
 */
#include "sonar_resim.h"

#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define PI_D 3.14159265358979323846
#ifndef ADIM_BUTCE
#define ADIM_BUTCE 400u
#endif
#define W    IDA_EKRAN_GENISLIK
#define H    IDA_EKRAN_YUKSEKLIK

static uint16_t fb[IDA_EKRAN_PIKSEL_SAYI];
static ida_ekran_resim_t resim;
static ida_ping360_t satir;

/* Deterministik sözde rastgele üreteç (gerçekçi akustik benek gürültüsü için). */
static uint32_t rng_durum = 0x13579BDFu;

static uint32_t rng_sonraki(void)
{
    uint32_t x = rng_durum;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    rng_durum = x;
    return x;
}

static uint8_t kirp_u8(int32_t v)
{
    if (v < 0) {
        return 0u;
    }
    if (v > 255) {
        return 255u;
    }
    return (uint8_t)v;
}

static void satir_sifirla(ida_ping360_t *s, uint16_t aci, uint16_t n, uint16_t sp)
{
    memset(s, 0, sizeof *s);
    s->hdr.type = IDA_SENS_PING360;
    s->hdr.flags = IDA_HF_VALID;
    s->angle_grad = aci;
    s->n_samples = n;
    s->sample_period = sp;
    s->tx_duration_us = 50u;
    s->tx_freq_khz = 750u;
    s->gain = 1u;
}

/* Gerçekçi taban gürültüsü + dönüştürücü yakın alan çınlaması. */
static void gurultu_ekle(ida_ping360_t *s, uint8_t taban, uint8_t benek_genlik)
{
    for (uint16_t i = 0u; i < s->n_samples; i++) {
        const uint32_t r = rng_sonraki();
        int32_t v = (int32_t)taban + (int32_t)(r % 13u) - 4;
        if ((r & 0x1Fu) == 0u) {
            v += (int32_t)((r >> 8) % benek_genlik);
        }
        /* Yakın alan dönüştürücü çınlaması (ilk ~16 örnek). */
        if (i < 16u) {
            v += (int32_t)(16u - i) * 3;
        }
        s->data[i] = kirp_u8(v);
    }
}

/* Gauss benzeri yumuşak yankı darbesi ekler (en büyük değerle birleştirir). */
static void yanki_darbesi(ida_ping360_t *s, double merkez, double yari_gen, double tepe)
{
    int32_t i0 = (int32_t)floor(merkez - yari_gen * 2.5);
    int32_t i1 = (int32_t)ceil(merkez + yari_gen * 2.5);
    if (i0 < 0) {
        i0 = 0;
    }
    if (i1 >= (int32_t)s->n_samples) {
        i1 = (int32_t)s->n_samples - 1;
    }
    for (int32_t i = i0; i <= i1; i++) {
        const double d = ((double)i - merkez) / yari_gen;
        const double w = exp(-0.5 * d * d);
        const int32_t jit = (int32_t)(rng_sonraki() % 11u) - 5;
        const uint8_t v = kirp_u8((int32_t)(tepe * w) + jit);
        if (v > s->data[i]) {
            s->data[i] = v;
        }
    }
}

/* Döndürülmüş dikdörtgen havuz duvarına olan ışın mesafesi (metre). */
static double havuz_duvar_menzil(uint16_t aci_grad, double yari_en, double yari_boy,
                                 double donus_deg)
{
    const double t = ((double)aci_grad * 2.0 * PI_D / 400.0) - (donus_deg * PI_D / 180.0);
    const double sx = fabs(sin(t));
    const double cz = fabs(cos(t));
    double r = 1e9;
    if (sx > 1e-9) {
        const double rx = yari_en / sx;
        if (rx < r) {
            r = rx;
        }
    }
    if (cz > 1e-9) {
        const double rz = yari_boy / cz;
        if (rz < r) {
            r = rz;
        }
    }
    return r;
}

static double aci_fark_grad(double a, double b)
{
    double d = fmod(a - b + 600.0, 400.0) - 200.0;
    return d;
}

static void adim_kos(ida_ekran_resim_t *r, uint64_t *simdi_us, uint32_t adim_sayisi,
                     uint32_t butce)
{
    for (uint32_t i = 0u; i < adim_sayisi; i++) {
        (void)ida_ekran_resim_adim(r, butce, *simdi_us);
        *simdi_us += 5000u; /* 200 Hz kart döngüsü */
    }
}

static void bitene_kadar_ciz(ida_ekran_resim_t *r, uint64_t simdi_us)
{
    for (uint32_t i = 0u; i < 20000u; i++) {
        if (ida_ekran_resim_adim(r, ADIM_BUTCE, simdi_us) == 0u) {
            return;
        }
    }
}

static uint8_t kanal_8bit(uint32_t v, uint32_t kaydir, uint32_t azami)
{
    return (uint8_t)(((v >> kaydir) & azami) * 255u / azami);
}

static bool ppm_yaz(const char *dizin, const char *ad, const uint16_t *tampon)
{
    char yol[512];
    size_t dlen = strlen(dizin);
    while (dlen > 1u && dizin[dlen - 1u] == '/') {
        dlen--;
    }
    int n = snprintf(yol, sizeof yol, "%.*s/%s", (int)dlen, dizin, ad);
    if (n <= 0 || (size_t)n >= sizeof yol) {
        fprintf(stderr, "Hata: yol cok uzun: %s/%s\n", dizin, ad);
        return false;
    }

    FILE *f = fopen(yol, "wb");
    if (f == NULL) {
        fprintf(stderr, "Hata: dosya acilamadi: %s\n", yol);
        return false;
    }
    if (fprintf(f, "P6\n%u %u\n255\n", W, H) <= 0) {
        fclose(f);
        return false;
    }

    /* Yuvarlak 480 × 480 panel maskesi: merkez (239.5, 239.5), yarıçap 240 px dışı siyah. */
    static uint8_t satir_rgb[W * 3u];
    for (uint32_t y = 0u; y < H; y++) {
        const int32_t dy2 = 2 * (int32_t)y - 479;
        for (uint32_t x = 0u; x < W; x++) {
            const int32_t dx2 = 2 * (int32_t)x - 479;
            if ((int64_t)dx2 * dx2 + (int64_t)dy2 * dy2 > (int64_t)480 * 480) {
                satir_rgb[x * 3u + 0u] = 0u;
                satir_rgb[x * 3u + 1u] = 0u;
                satir_rgb[x * 3u + 2u] = 0u;
            } else {
                const uint16_t v = tampon[y * W + x];
                satir_rgb[x * 3u + 0u] = kanal_8bit(v, 11u, 31u);
                satir_rgb[x * 3u + 1u] = kanal_8bit(v, 5u, 63u);
                satir_rgb[x * 3u + 2u] = kanal_8bit(v, 0u, 31u);
            }
        }
        if (fwrite(satir_rgb, 1u, sizeof satir_rgb, f) != sizeof satir_rgb) {
            fclose(f);
            return false;
        }
    }
    if (fclose(f) != 0) {
        return false;
    }
    return true;
}

static void denetim_yaz(const char *ad);

static bool sahne_1_bos(const char *dizin)
{
    rng_durum = 0x11112222u;
    ida_ekran_resim_kur(&resim, fb);
    uint64_t t = 1000000u;

    /* Önce kısa bir tarama beslenir, sonra 2,5 s kesinti uygulanır (B10 doğrulaması). */
    ida_ekran_durum_t d = {2u, 10u, 0u, true, 160u};
    ida_ekran_resim_durum(&resim, &d);
    for (uint16_t k = 0u; k < 20u; k++) {
        const uint16_t aci = (uint16_t)((k * 5u) % 400u);
        satir_sifirla(&satir, aci, 600u, 200u);
        gurultu_ekle(&satir, 10u, 20u);
        yanki_darbesi(&satir, 420.0, 4.0, 140.0);
        (void)ida_ekran_resim_satir_ekle(&resim, &satir, t);
        adim_kos(&resim, &t, 20u, ADIM_BUTCE);
    }

    /* Bağlantı ve sonar akışı kesilir. */
    t += 2600000u;
    d.baglanti = 0u;
    d.satir_hz = 0u;
    d.ping1d_var = false;
    d.ping1d_cm = 0u;
    ida_ekran_resim_durum(&resim, &d);
    bitene_kadar_ciz(&resim, t);

    if (!ppm_yaz(dizin, "1_bos.ppm", fb)) {
        return false;
    }
    printf("1_bos.ppm     : VERI YOK (onceki harita temizlendi, atlanan=%u)\n",
           (unsigned)ida_ekran_resim_atlanan(&resim));
    denetim_yaz("1_bos");
    return true;
}

static bool sahne_2_ceyrek(const char *dizin)
{
    rng_durum = 0x22223333u;
    ida_ekran_resim_kur(&resim, fb);
    uint64_t t = 1000000u;
    const ida_ekran_durum_t d = {2u, 12u, 0u, true, 185u};
    ida_ekran_resim_durum(&resim, &d);

    const double ornek_m = 200.0 * 25e-9 * 1500.0 / 2.0; /* 3,75 mm */
    for (uint16_t aci = 0u; aci <= 100u; aci = (uint16_t)(aci + 2u)) {
        satir_sifirla(&satir, aci, 600u, 200u);
        gurultu_ekle(&satir, 10u, 22u);
        const double rm = havuz_duvar_menzil(aci, 1.9, 1.5, 8.0);
        if (rm < 2.2) {
            yanki_darbesi(&satir, rm / ornek_m, 4.5, 140.0);
        }
        /* Sağ-üst çeyrekte belirgin bir şamandıra / direk yankısı (54 grad, 1,10 m). */
        const double af = aci_fark_grad((double)aci, 54.0);
        if (fabs(af) <= 8.0) {
            const double w = exp(-0.5 * (af / 3.5) * (af / 3.5));
            yanki_darbesi(&satir, 1.10 / ornek_m, 3.0, 235.0 * w);
        }
        (void)ida_ekran_resim_satir_ekle(&resim, &satir, t);
        adim_kos(&resim, &t, 16u, ADIM_BUTCE);
    }
    bitene_kadar_ciz(&resim, t);

    if (!ppm_yaz(dizin, "2_ceyrek.ppm", fb)) {
        return false;
    }
    printf("2_ceyrek.ppm  : alinan=%u atlanan=%u harcanan_px=%u\n",
           (unsigned)ida_ekran_resim_alinan(&resim), (unsigned)ida_ekran_resim_atlanan(&resim),
           (unsigned)resim.harcanan_piksel);
    denetim_yaz("2_ceyrek");
    return true;
}

static bool sahne_3_havuz(const char *dizin)
{
    rng_durum = 0x33334444u;
    ida_ekran_resim_kur(&resim, fb);
    uint64_t t = 1000000u;
    const ida_ekran_durum_t d = {2u, 10u, 0u, true, 142u};
    ida_ekran_resim_durum(&resim, &d);

    const double ornek_m = 200.0 * 25e-9 * 1500.0 / 2.0; /* 3,75 mm; max 2,25 m */
    /* 5 gradyan adımla tam tur (sahte_sim.py ekran ile aynı adım; 81 satır = kapalı daire). */
    for (uint32_t k = 0u; k <= 80u; k++) {
        const uint16_t aci = (uint16_t)((k * 5u) % 400u);
        satir_sifirla(&satir, aci, 600u, 200u);
        gurultu_ekle(&satir, 10u, 24u);
        const double rm = havuz_duvar_menzil(aci, 1.95, 1.40, 12.0);
        if (rm < 2.22) {
            const double kose = (rm > 1.85) ? 25.0 : 0.0;
            yanki_darbesi(&satir, rm / ornek_m, 4.5, 130.0 + kose);
            /* Duvar arkasında hafif çoklu yansıma izi. */
            if (rm + 0.14 < 2.22) {
                yanki_darbesi(&satir, (rm + 0.14) / ornek_m, 6.0, 58.0);
            }
        }
        /* Havuz içinde genişçe bir blok/cisim (245 grad, 0,92 m; geniş olduğu için TEMAS değil). */
        const double af = aci_fark_grad((double)aci, 245.0);
        if (fabs(af) <= 12.0) {
            const double w = exp(-0.5 * (af / 6.0) * (af / 6.0));
            yanki_darbesi(&satir, 0.92 / ornek_m, 5.0, 242.0 * w);
        }
        (void)ida_ekran_resim_satir_ekle(&resim, &satir, t);
        adim_kos(&resim, &t, 20u, ADIM_BUTCE);
    }
    bitene_kadar_ciz(&resim, t);

    if (!ppm_yaz(dizin, "3_havuz.ppm", fb)) {
        return false;
    }
    printf("3_havuz.ppm   : alinan=%u atlanan=%u ort_px/satir=%u\n",
           (unsigned)ida_ekran_resim_alinan(&resim), (unsigned)ida_ekran_resim_atlanan(&resim),
           (unsigned)(resim.cizilen != 0u ? resim.harcanan_piksel / resim.cizilen : 0u));
    denetim_yaz("3_havuz");
    return true;
}

static bool sahne_4_acik_su(const char *dizin)
{
    rng_durum = 0x44445555u;
    ida_ekran_resim_kur(&resim, fb);
    uint64_t t = 1000000u;
    const ida_ekran_durum_t d = {2u, 15u, 1u, true, 480u};
    ida_ekran_resim_durum(&resim, &d);

    /* 1 200 örnek, sample_period = 400 -> 9,00 m menzil (açık su). */
    const double ornek_m = 400.0 * 25e-9 * 1500.0 / 2.0; /* 7,5 mm */
    for (uint32_t k = 0u; k <= 200u; k++) {
        const uint16_t aci = (uint16_t)((k * 2u) % 400u);
        satir_sifirla(&satir, aci, 1200u, 400u);
        gurultu_ekle(&satir, 8u, 28u);

        /* Yalnız hafif eğimli geniş deniz tabanı yankı kuşağı (5,4–6,3 m arası, yumuşak). */
        const double rad = (double)aci * 2.0 * PI_D / 400.0;
        const double dip_m = 5.8 + 0.45 * sin(rad - 0.7) + 0.18 * cos(2.0 * rad);
        yanki_darbesi(&satir, dip_m / ornek_m, 34.0, 96.0 + 18.0 * sin(rad + 0.4));
        /* Seyrek su kolonu saçılmaları. */
        if ((rng_sonraki() % 7u) == 0u) {
            const double sr = 1.5 + (double)(rng_sonraki() % 650u) * 0.01;
            yanki_darbesi(&satir, sr / ornek_m, 6.0, 52.0);
        }
        (void)ida_ekran_resim_satir_ekle(&resim, &satir, t);
        adim_kos(&resim, &t, 13u, ADIM_BUTCE);
    }
    bitene_kadar_ciz(&resim, t);

    if (!ppm_yaz(dizin, "4_acik_su.ppm", fb)) {
        return false;
    }
    printf("4_acik_su.ppm : alinan=%u atlanan=%u ort_px/satir=%u\n",
           (unsigned)ida_ekran_resim_alinan(&resim), (unsigned)ida_ekran_resim_atlanan(&resim),
           (unsigned)(resim.cizilen != 0u ? resim.harcanan_piksel / resim.cizilen : 0u));
    denetim_yaz("4_acik_su");
    return true;
}

static bool sahne_5_temas(const char *dizin)
{
    rng_durum = 0x55556666u;
    ida_ekran_resim_kur(&resim, fb);
    uint64_t t = 1000000u;
    const ida_ekran_durum_t d = {2u, 15u, 0u, true, 215u};
    ida_ekran_resim_durum(&resim, &d);

    const double ornek_m = 200.0 * 25e-9 * 1500.0 / 2.0; /* 3,75 mm; max 2,25 m */
    /* Tam tur + 310 gradyana kadar ikinci geçişin bir kısmı (tarama çizgisi 279°'de durur,
       temas 124° / 1,05 m konumunda aktif kalır). */
    for (uint32_t k = 0u; k <= 355u; k++) {
        const uint16_t aci = (uint16_t)((k * 2u) % 400u);
        satir_sifirla(&satir, aci, 600u, 200u);
        gurultu_ekle(&satir, 9u, 18u);

        const double rm = havuz_duvar_menzil(aci, 2.0, 1.55, 10.0);
        if (rm < 2.22) {
            yanki_darbesi(&satir, rm / ornek_m, 4.5, 126.0);
        }

        /* Dar, güçlü hedef: 138 gradyan (124°), 1,05 m (örnek 280), 3 örnek genişlik. */
        const double af = aci_fark_grad((double)aci, 138.0);
        if (fabs(af) <= 4.5) {
            const uint16_t oi = (uint16_t)(1.05 / ornek_m);
            if (oi >= 2u && oi + 2u < satir.n_samples) {
                satir.data[oi - 1u] = 205u;
                satir.data[oi] = 250u;
                satir.data[oi + 1u] = 205u;
            }
        }
        (void)ida_ekran_resim_satir_ekle(&resim, &satir, t);
        adim_kos(&resim, &t, 13u, ADIM_BUTCE);
    }
    bitene_kadar_ciz(&resim, t);

    uint16_t kerteriz = 0u;
    uint32_t menzil_mm = 0u;
    const bool temas_var = ida_ekran_resim_temas(&resim, &kerteriz, &menzil_mm);
    if (!ppm_yaz(dizin, "5_temas.ppm", fb)) {
        return false;
    }
    printf("5_temas.ppm   : alinan=%u atlanan=%u temas=%s (%u deg, %.2f m) ort_px/satir=%u\n",
           (unsigned)ida_ekran_resim_alinan(&resim), (unsigned)ida_ekran_resim_atlanan(&resim),
           temas_var ? "VAR" : "YOK", (unsigned)kerteriz, (double)menzil_mm / 1000.0,
           (unsigned)(resim.cizilen != 0u ? resim.harcanan_piksel / resim.cizilen : 0u));
    denetim_yaz("5_temas");
    return true;
}

/* İç tutarlılık: sahibi yankı olan harita pikseli, gölgedeki seviyenin rengini göstermeli.
   Renk kuralı sonar_resim.c'deki `yanki_rengi` ile aynı tanımdan burada ayrıca yazılmıştır. */
static uint32_t golge_uyumsuz(const ida_ekran_resim_t *r, const uint16_t *tampon)
{
    uint32_t uyumsuz = 0u;
    for (int32_t y = -167; y <= 167; y++) {
        const int32_t ay = y < 0 ? -y : y;
        const int32_t dx = (int32_t)r->disk_x[ay];
        for (int32_t x = -dx; x <= dx; x++) {
            const uint8_t b = r->golge[r->golge_ofs[(uint32_t)(y + 167)] + (uint32_t)(x + dx)];
            if ((b >> 5) != 0u) {
                continue;
            }
            const uint32_t d2 = (uint32_t)(x * x + y * y);
            const bool halka = (d2 >= 42u * 42u && d2 < 43u * 43u) ||
                               (d2 >= 84u * 84u && d2 < 85u * 85u) ||
                               (d2 >= 126u * 126u && d2 < 127u * 127u) || d2 < 4u;
            uint16_t beklenen = r->palet32[b & 31u];
            if (d2 == 0u) {
                beklenen = 0x3372u;
            } else if (halka && (b & 31u) < 7u) {
                beklenen = 0x1A0Cu;
            }
            if (tampon[(uint32_t)(240 - y) * W + (uint32_t)(240 + x)] != beklenen) {
                uyumsuz++;
            }
        }
    }
    return uyumsuz;
}

static void denetim_yaz(const char *ad)
{
    /* VERI YOK ekranında orta alan harita değildir (halkasız düz zemin + yazı): denetlenmez. */
    printf("  %-13s: golge uyumsuz=%u  bant=[%s|%s|%s|%s] (uzunluk %u/%u/%u/%u)\n", ad,
           (unsigned)(resim.veri_yok ? 0u : golge_uyumsuz(&resim, fb)), resim.ust_yazi[0], resim.ust_yazi[1],
           resim.alt_yazi[0], resim.alt_yazi[1], (unsigned)strlen(resim.ust_yazi[0]),
           (unsigned)strlen(resim.ust_yazi[1]), (unsigned)strlen(resim.alt_yazi[0]),
           (unsigned)strlen(resim.alt_yazi[1]));
}

/* Kare havuzun duvarına ışın mesafesi (metre); araç havuz merkezinden (ax, ay) kadar kaçık. */
static double kare_havuz_menzil(uint16_t aci_grad, double yari, double ax, double ay)
{
    const double t = (double)aci_grad * 2.0 * PI_D / 400.0;
    const double sx = sin(t);
    const double cy = cos(t);
    double r = 1e9;
    if (sx > 1e-9) {
        r = fmin(r, (yari - ax) / sx);
    } else if (sx < -1e-9) {
        r = fmin(r, (-yari - ax) / sx);
    }
    if (cy > 1e-9) {
        r = fmin(r, (yari - ay) / cy);
    } else if (cy < -1e-9) {
        r = fmin(r, (-yari - ay) / cy);
    }
    return r;
}

/* Gerçekçi durum: cihaz menzili 49,9 m (1 200 örnek, sample_period 2 218), havuz 25 m × 25 m.
   İlk turda harita cihaz menziliyle çizilir (havuz küçük); tur sonunda en uzak anlamlı yankı
   (köşe ≈ 18,9 m) 20 m ölçeğine sığdığı için görüntü ölçeği 20 m olur ve harita yeniden kurulur. */
static bool sahne_6_otomatik_olcek(const char *dizin)
{
    rng_durum = 0x66667777u;
    ida_ekran_resim_kur(&resim, fb);
    uint64_t t = 1000000u;
    const ida_ekran_durum_t d = {2u, 15u, 0u, true, 310u};
    ida_ekran_resim_durum(&resim, &d);

    const uint16_t sp = 2218u;
    const double ornek_m = (double)sp * 25e-9 * 1500.0 / 2.0; /* 41,6 mm; 1 200 örnek = 49,9 m */
    for (uint32_t k = 0u; k <= 520u; k++) {
        const uint16_t aci = (uint16_t)((k * 2u) % 400u);
        satir_sifirla(&satir, aci, 1200u, sp);
        gurultu_ekle(&satir, 9u, 22u);
        const double rm = kare_havuz_menzil(aci, 12.5, 1.0, -0.8);
        yanki_darbesi(&satir, rm / ornek_m, 2.2, 132.0);
        /* Havuzda bir direk (310 gradyan, 7,5 m). */
        const double af = aci_fark_grad((double)aci, 310.0);
        if (fabs(af) <= 6.0) {
            const double w = exp(-0.5 * (af / 2.5) * (af / 2.5));
            yanki_darbesi(&satir, 7.5 / ornek_m, 1.6, 230.0 * w);
        }
        (void)ida_ekran_resim_satir_ekle(&resim, &satir, t);
        adim_kos(&resim, &t, 13u, ADIM_BUTCE);
        if (k == 198u) {
            bitene_kadar_ciz(&resim, t);
            if (!ppm_yaz(dizin, "6_otomatik_olcek_once.ppm", fb)) {
                return false;
            }
            printf("6_otomatik_olcek_once.ppm : cihaz=%.1f m olcek=%.1f m\n",
                   (double)resim.cihaz_mm / 1000.0, (double)resim.olcek_mm / 1000.0);
            denetim_yaz("6_once");
        }
    }
    bitene_kadar_ciz(&resim, t);
    if (!ppm_yaz(dizin, "6_otomatik_olcek.ppm", fb)) {
        return false;
    }
    printf("6_otomatik_olcek.ppm : alinan=%u atlanan=%u cihaz=%.1f m olcek=%.1f m\n",
           (unsigned)ida_ekran_resim_alinan(&resim), (unsigned)ida_ekran_resim_atlanan(&resim),
           (double)resim.cihaz_mm / 1000.0, (double)resim.olcek_mm / 1000.0);
    denetim_yaz("6_otomatik");
    return true;
}

/* Bant alanlarının en büyük değerleri: yazı ayrılan genişliği ve tamponu aşmamalı (#1). */
static bool sahne_7_sayac_tasma(const char *dizin)
{
    rng_durum = 0x77778888u;
    ida_ekran_resim_kur(&resim, fb);
    uint64_t t = 1000000u;
    /* İncelemedeki örnek (satır hızı 100, atlanan 1 000 000 000), sonra türlerin en büyükleri. */
    ida_ekran_durum_t d = {2u, 100u, 1000000000u, true, 65535u};
    ida_ekran_resim_durum(&resim, &d);

    /* 1 200 örnek, sample_period 40 000 -> 900 m cihaz menzili (etiketler "225M" … "900M"). */
    const double ornek_m = 40000.0 * 25e-9 * 1500.0 / 2.0;
    for (uint32_t k = 0u; k <= 120u; k++) {
        const uint16_t aci = (uint16_t)((k * 2u) % 400u);
        satir_sifirla(&satir, aci, 1200u, 40000u);
        gurultu_ekle(&satir, 9u, 20u);
        yanki_darbesi(&satir, 840.0 / ornek_m, 6.0, 128.0);
        (void)ida_ekran_resim_satir_ekle(&resim, &satir, t);
        adim_kos(&resim, &t, 13u, ADIM_BUTCE);
        if (k == 60u) {
            denetim_yaz("7_ornek");
            d.satir_hz = 65535u;
            d.atlanan = UINT32_MAX;
            ida_ekran_resim_durum(&resim, &d);
        }
    }
    bitene_kadar_ciz(&resim, t);
    if (!ppm_yaz(dizin, "7_sayac_tasma.ppm", fb)) {
        return false;
    }
    printf("7_sayac_tasma.ppm : alinan=%u atlanan=%u\n",
           (unsigned)ida_ekran_resim_alinan(&resim), (unsigned)ida_ekran_resim_atlanan(&resim));
    denetim_yaz("7_azami");
    return true;
}

int main(int argc, char **argv)
{
    const char *dizin = (argc >= 2 && argv[1][0] != '\0') ? argv[1] : ".";
    const bool ok = sahne_1_bos(dizin) && sahne_2_ceyrek(dizin) && sahne_3_havuz(dizin) &&
                    sahne_4_acik_su(dizin) && sahne_5_temas(dizin) &&
                    sahne_6_otomatik_olcek(dizin) && sahne_7_sayac_tasma(dizin);
    return ok ? 0 : 1;
}
