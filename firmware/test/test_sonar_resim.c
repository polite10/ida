/*
 * test_sonar_resim.c — donanımsız sonar haritası çizimi (firmware/app/sonar_resim.h) testleri.
 *
 * W5-kart-ekran kabul testleri: açı yönü (0/100/200/300 gradyan), menzil hesabı, bütçeli
 * çizimde yarım satırın tamamlanması, tampon dışına yazılmaması (koruma baytları), dar
 * cisimde temas ve kerteriz/menzil, düz duvarda temas çıkmaması, temasın zaman aşımı, bozuk
 * girdi. Ayrıca bir havuz turu çizip `build/<ön ayar>/sonar_resim_ornek.ppm` yazar (mimar
 * görüntüye bakar).
 */
#include "sonar_resim.h"
#include "unity.h"

#include <stdio.h>
#include <string.h>

void setUp(void);
void tearDown(void);
void setUp(void) {}
void tearDown(void) {}

#define W IDA_EKRAN_GENISLIK
#define H IDA_EKRAN_YUKSEKLIK
#define FB_SAYI (W * H)

static uint16_t fb_a[FB_SAYI + 2u];
static uint16_t fb_b[FB_SAYI + 2u];
static ida_ekran_resim_t resim_a;
static ida_ekran_resim_t resim_b;

#ifndef IDA_SONAR_ORNEK_YOLU
#define IDA_SONAR_ORNEK_YOLU "sonar_resim_ornek.ppm"
#endif

static void satir_kur(ida_ping360_t *s, uint16_t aci, uint16_t n, uint16_t sp, uint8_t taban)
{
    memset(s, 0, sizeof *s);
    s->angle_grad = aci;
    s->n_samples = n;
    s->sample_period = sp;
    s->tx_duration_us = 50u;
    s->tx_freq_khz = 500u;
    s->gain = 0u;
    s->hdr.type = IDA_SENS_PING360;
    /* Dizi sınırı açıkça denetlenir (MSVC /analyze C6386; geçerli girdide etkisi yoktur). */
    for (uint32_t i = 0u; i < n && i < IDA_PING360_MAX_SAMPLES; i++) {
        s->data[i] = taban;
    }
}

static void yanki_ekle(ida_ping360_t *s, uint16_t ornek, uint8_t genlik, uint16_t adet)
{
    for (uint32_t k = 0u; k < adet; k++) {
        const uint32_t i = (uint32_t)ornek + k;
        if (i < s->n_samples && i < IDA_PING360_MAX_SAMPLES) {
            s->data[i] = genlik;
        }
    }
}

static uint64_t sahte_zaman;

static void satir_ekle(ida_ekran_resim_t *r, const ida_ping360_t *s)
{
    sahte_zaman += 100000u;
    TEST_ASSERT_TRUE(ida_ekran_resim_satir_ekle(r, s, sahte_zaman));
}

static void tumunu_ciz(ida_ekran_resim_t *r)
{
    for (uint32_t i = 0u; i < 10000u; i++) {
        if (ida_ekran_resim_adim(r, 1000000u, sahte_zaman) == 0u) {
            return;
        }
    }
    TEST_FAIL_MESSAGE("çizim bitmedi");
}

/* Güçlü yankı pikseli: palet indisi >= 16 (yankı genliği >= 128 / 255; 32 kademeli palet). Kama iki satır
   arasında açısal olarak ara değerlenir (sonar_resim.c: "açısal ara değerleme"); bu yüzden en güçlü
   palet rengi (0xFFF9) yalnız kamanın satır açısındaki kenarında çıkabilir, tek renk aramak yerine
   güçlü yankı kademeleri birlikte aranır. */
#define GUCLU_ILK 16u

static bool guclu_piksel(const ida_ekran_resim_t *r, uint16_t renk)
{
    for (uint32_t k = GUCLU_ILK; k < 32u; k++) {
        if (r->palet32[k] == renk) {
            return true;
        }
    }
    return false;
}

static uint32_t guclu_say(const ida_ekran_resim_t *r, const uint16_t *fb)
{
    uint32_t n = 0u;
    for (uint32_t i = 0u; i < FB_SAYI; i++) {
        if (guclu_piksel(r, fb[i])) {
            n++;
        }
    }
    return n;
}

static void piksel_merkez(int32_t *dx, int32_t *dy, const ida_ekran_resim_t *r, const uint16_t *fb)
{
    int64_t sx = 0, sy = 0;
    uint32_t n = 0u;
    for (uint32_t y = 0u; y < H; y++) {
        for (uint32_t x = 0u; x < W; x++) {
            if (guclu_piksel(r, fb[y * W + x])) {
                sx += (int32_t)x;
                sy += (int32_t)y;
                n++;
            }
        }
    }
    TEST_ASSERT_GREATER_THAN_UINT32(0u, n);
    *dx = (int32_t)(sx / (int64_t)n) - 240;
    *dy = (int32_t)(sy / (int64_t)n) - 240; /* harita merkezi (240, 240): MERKEZ_X/MERKEZ_Y */
}

static void test_menzil(void)
{
    TEST_ASSERT_EQUAL_UINT32(2250u, ida_ekran_menzil_mm(600u, 200u));
    TEST_ASSERT_EQUAL_UINT32(900000u, ida_ekran_menzil_mm(1200u, 40000u));
    TEST_ASSERT_EQUAL_UINT32(0u, ida_ekran_menzil_mm(0u, 200u));
    TEST_ASSERT_EQUAL_UINT32(0u, ida_ekran_menzil_mm(600u, 0u));
}

static void test_kerteriz(void)
{
    TEST_ASSERT_EQUAL_UINT16(0u, ida_ekran_kerteriz(0u));
    TEST_ASSERT_EQUAL_UINT16(90u, ida_ekran_kerteriz(100u));
    TEST_ASSERT_EQUAL_UINT16(180u, ida_ekran_kerteriz(200u));
    TEST_ASSERT_EQUAL_UINT16(270u, ida_ekran_kerteriz(300u));
    TEST_ASSERT_EQUAL_UINT16(359u, ida_ekran_kerteriz(399u));
}

static void aci_yonu(uint16_t aci, int32_t beklenen_x_isaret, int32_t beklenen_y_isaret)
{
    ida_ping360_t s;
    ida_ekran_resim_t *r = &resim_a;
    ida_ekran_resim_kur(r, &fb_a[1]);
    /* Önceki satır (yankısız) açı adımını 4 gradyana çıkarır: kama tek piksel değil. */
    satir_kur(&s, (uint16_t)((aci + 396u) % 400u), 600u, 200u, 5u);
    satir_ekle(r, &s);
    tumunu_ciz(r);
    satir_kur(&s, aci, 600u, 200u, 5u);
    yanki_ekle(&s, 450u, 255u, 3u); /* uzak yankı: kama yarıçapta geniş (≈ 7 piksel) */
    satir_ekle(r, &s);
    tumunu_ciz(r);
    int32_t dx, dy;
    piksel_merkez(&dx, &dy, r, &fb_a[1]);
    if (beklenen_x_isaret == 0) {
        TEST_ASSERT_LESS_OR_EQUAL_INT32(3, dx < 0 ? -dx : dx);
    } else {
        TEST_ASSERT_TRUE(beklenen_x_isaret > 0 ? dx > 5 : dx < -5);
    }
    if (beklenen_y_isaret == 0) {
        TEST_ASSERT_LESS_OR_EQUAL_INT32(3, dy < 0 ? -dy : dy);
    } else {
        TEST_ASSERT_TRUE(beklenen_y_isaret > 0 ? dy > 5 : dy < -5);
    }
    TEST_ASSERT_EQUAL_UINT32(2u, ida_ekran_resim_alinan(r));
}

static void test_aci_yonu(void)
{
    aci_yonu(0u, 0, -1);   /* pruva: yukarı */
    aci_yonu(100u, 1, 0);  /* sancak: saat yönünde 90° */
    aci_yonu(200u, 0, 1);  /* kıç: aşağı */
    aci_yonu(300u, -1, 0); /* iskele: saat yönünde 270° */
}

static void test_butceli_yarim_satir(void)
{
    ida_ping360_t s;
    ida_ekran_resim_kur(&resim_a, &fb_a[1]);
    ida_ekran_resim_kur(&resim_b, &fb_b[1]);
    satir_kur(&s, 100u, 600u, 200u, 5u);
    yanki_ekle(&s, 100u, 255u, 3u);
    satir_ekle(&resim_a, &s);
    satir_ekle(&resim_b, &s);
    tumunu_ciz(&resim_a);
    uint32_t cagri = 0u;
    for (uint32_t i = 0u; i < 100000u; i++) {
        cagri++;
        if (ida_ekran_resim_adim(&resim_b, 7u, sahte_zaman) == 0u) {
            break;
        }
    }
    TEST_ASSERT_GREATER_THAN_UINT32(50u, cagri); /* satır gerçekten parçalara bölündü */
    TEST_ASSERT_EQUAL_UINT16_ARRAY(&fb_a[1], &fb_b[1], FB_SAYI);
}

static void test_tampon_tasmaz(void)
{
    ida_ping360_t s;
    ida_ekran_resim_kur(&resim_a, &fb_a[1]);
    fb_a[0] = 0xA5A5u;
    fb_a[FB_SAYI + 1u] = 0x5A5Au;
    for (uint16_t aci = 0u; aci < 400u; aci = (uint16_t)(aci + 5u)) {
        satir_kur(&s, aci, 600u, 200u, 10u);
        yanki_ekle(&s, (uint16_t)(40u + (aci % 200u)), 200u, 3u);
        satir_ekle(&resim_a, &s);
        tumunu_ciz(&resim_a);
    }
    TEST_ASSERT_EQUAL_UINT16(0xA5A5u, fb_a[0]);
    TEST_ASSERT_EQUAL_UINT16(0x5A5Au, fb_a[FB_SAYI + 1u]);
}

/* Dar cisim: 100, 105, 110 gradyanlarda aynı menzilde güçlü yankı; sonraki satırda yok. */
static void dar_cisim_serisi(ida_ekran_resim_t *r, uint16_t bas, uint16_t ornek)
{
    static const uint16_t acilar[4] = {0u, 5u, 10u, 15u};
    ida_ping360_t s;
    for (uint32_t k = 0u; k < 4u; k++) {
        satir_kur(&s, (uint16_t)(bas + acilar[k]), 600u, 200u, 5u);
        if (k < 3u) {
            yanki_ekle(&s, ornek, 220u, 2u);
        }
        satir_ekle(r, &s);
        tumunu_ciz(r);
    }
}

static void test_dar_cisim_temas(void)
{
    ida_ekran_resim_kur(&resim_a, &fb_a[1]);
    dar_cisim_serisi(&resim_a, 100u, 100u);
    uint16_t kerteriz = 0u;
    uint32_t menzil = 0u;
    TEST_ASSERT_TRUE(ida_ekran_resim_temas(&resim_a, &kerteriz, &menzil));
    TEST_ASSERT_EQUAL_UINT16(95u, kerteriz); /* 100,105,110 -> orta 105 gradyan */
    TEST_ASSERT_UINT32_WITHIN(5u, 376u, menzil); /* (2·100+1)·200·0,009375 mm */
}

static void test_duz_duvar_temas_yok(void)
{
    ida_ping360_t s;
    ida_ekran_resim_kur(&resim_a, &fb_a[1]);
    for (uint16_t k = 0u; k < 20u; k++) {
        satir_kur(&s, (uint16_t)(k * 5u), 600u, 200u, 5u);
        yanki_ekle(&s, 200u, 180u, 3u);
        satir_ekle(&resim_a, &s);
        tumunu_ciz(&resim_a);
    }
    /* Duvarın bittiği satır (yankısız) adayı kapatır. */
    satir_kur(&s, 100u, 600u, 200u, 5u);
    satir_ekle(&resim_a, &s);
    tumunu_ciz(&resim_a);
    TEST_ASSERT_FALSE(ida_ekran_resim_temas(&resim_a, NULL, NULL));
}

static void test_temas_zaman_asimi(void)
{
    ida_ping360_t s;
    ida_ekran_resim_kur(&resim_a, &fb_a[1]);
    dar_cisim_serisi(&resim_a, 100u, 100u);
    TEST_ASSERT_TRUE(ida_ekran_resim_temas(&resim_a, NULL, NULL));
    /* Bir tam tur (400 gradyan) boyunca yankısız satırlar: temas silinir. */
    for (uint16_t k = 0u; k < 81u; k++) {
        satir_kur(&s, (uint16_t)((115u + k * 5u) % 400u), 600u, 200u, 5u);
        satir_ekle(&resim_a, &s);
        tumunu_ciz(&resim_a);
    }
    TEST_ASSERT_FALSE(ida_ekran_resim_temas(&resim_a, NULL, NULL));
}

static void test_bozuk_girdi(void)
{
    ida_ping360_t s;
    ida_ekran_resim_kur(&resim_a, &fb_a[1]);
    satir_kur(&s, 0u, 600u, 200u, 5u);
    TEST_ASSERT_FALSE(ida_ekran_resim_satir_ekle(&resim_a, NULL, 0u));
    s.n_samples = 0u;
    TEST_ASSERT_FALSE(ida_ekran_resim_satir_ekle(&resim_a, &s, 0u));
    s.n_samples = 1201u;
    TEST_ASSERT_FALSE(ida_ekran_resim_satir_ekle(&resim_a, &s, 0u));
    s.n_samples = 600u;
    s.angle_grad = 400u;
    TEST_ASSERT_FALSE(ida_ekran_resim_satir_ekle(&resim_a, &s, 0u));
    s.angle_grad = 10u;
    s.sample_period = 0u;
    TEST_ASSERT_FALSE(ida_ekran_resim_satir_ekle(&resim_a, &s, 0u));
    TEST_ASSERT_EQUAL_UINT32(0u, ida_ekran_resim_alinan(&resim_a));
    TEST_ASSERT_EQUAL_UINT32(5u, resim_a.gecersiz);
}

static void test_veri_yok(void)
{
    ida_ping360_t s;
    ida_ekran_resim_kur(&resim_a, &fb_a[1]);
    satir_kur(&s, 396u, 600u, 200u, 5u);
    satir_ekle(&resim_a, &s);
    tumunu_ciz(&resim_a);
    satir_kur(&s, 0u, 600u, 200u, 5u);
    yanki_ekle(&s, 450u, 255u, 3u);
    satir_ekle(&resim_a, &s);
    tumunu_ciz(&resim_a);
    TEST_ASSERT_GREATER_THAN_UINT32(0u, guclu_say(&resim_a, &fb_a[1]));
    /* 2 s veri yok: harita temizlenir ve VERI YOK çizilir. */
    for (uint32_t i = 0u; i < 100000u; i++) {
        if (ida_ekran_resim_adim(&resim_a, 1000000u, sahte_zaman + 2500000u) == 0u) {
            break;
        }
    }
    TEST_ASSERT_EQUAL_UINT32(0u, guclu_say(&resim_a, &fb_a[1]));
    TEST_ASSERT_FALSE(ida_ekran_resim_temas(&resim_a, NULL, NULL));
}

static uint8_t bes_bit(uint32_t v, uint32_t kaydir, uint32_t azami)
{
    return (uint8_t)(((v >> kaydir) & azami) * 255u / azami);
}

static void ppm_yaz(const char *yol)
{
    FILE *f = NULL;
#if defined(_MSC_VER)
    /* MSVC fopen'ı güvensiz sayar (C4996); fopen_s aynı işi yapar. */
    if (fopen_s(&f, yol, "wb") != 0) {
        f = NULL;
    }
#else
    f = fopen(yol, "wb");
#endif
    TEST_ASSERT_NOT_NULL(f);
    TEST_ASSERT_GREATER_THAN_INT(0, fprintf(f, "P6\n%u %u\n255\n", W, H));
    for (uint32_t i = 0u; i < FB_SAYI; i++) {
        const uint16_t v = fb_a[1u + i];
        const uint8_t rgb[3] = {bes_bit(v, 11u, 31u), bes_bit(v, 5u, 63u), bes_bit(v, 0u, 31u)};
        TEST_ASSERT_EQUAL_UINT(3u, fwrite(rgb, 1u, 3u, f));
    }
    TEST_ASSERT_EQUAL_INT(0, fclose(f));
}

/* B4 (inceleme): halka doluyken çizilmekte olan satırın verisi ezilmez ve her düşen satır
   sayılır. Çizim başlarken satır kuyruktan alınır; `son_satir` kopyası değişmemeli. */
static void test_halka_dolu_aktif_satir(void)
{
    ida_ping360_t s;
    ida_ekran_resim_t *r = &resim_b;
    ida_ekran_resim_kur(r, &fb_b[1]);
    uint64_t simdi = 1000000u;

    for (uint16_t k = 0u; k < 4u; k++) {
        satir_kur(&s, (uint16_t)(k * 5u), 600u, 200u, 5u);
        yanki_ekle(&s, (uint16_t)(100u + k), 200u, 2u);
        TEST_ASSERT_TRUE(ida_ekran_resim_satir_ekle(r, &s, simdi));
        simdi += 1000u;
    }
    TEST_ASSERT_EQUAL_UINT8(4u, r->kuyruk_adet);

    /* İlk satırın çizimi başlasın (kaplama önce biter) ama bitmesin. */
    uint32_t koruma = 0u;
    while (!r->satir_aktif && koruma++ < 100000u) {
        TEST_ASSERT_EQUAL_UINT32(1u, ida_ekran_resim_adim(r, 7u, simdi));
        simdi += 1000u;
    }
    TEST_ASSERT_TRUE(r->satir_aktif);
    TEST_ASSERT_EQUAL_UINT8(3u, r->kuyruk_adet); /* çizilen satır kuyruktan çıktı */
    const ida_ekran_satir_t cizilen = r->son_satir;

    /* Halka dolu; çizim sürerken 6 yeni satır gelir. */
    for (uint16_t k = 0u; k < 6u; k++) {
        satir_kur(&s, (uint16_t)(20u + k * 5u), 600u, 200u, 9u);
        TEST_ASSERT_TRUE(ida_ekran_resim_satir_ekle(r, &s, simdi));
        simdi += 1000u;
        (void)ida_ekran_resim_adim(r, 3u, simdi);
    }
    TEST_ASSERT_EQUAL_UINT16_ARRAY(cizilen.data, r->son_satir.data, 600);
    TEST_ASSERT_EQUAL_UINT16(cizilen.angle_grad, r->son_satir.angle_grad);

    for (uint32_t i = 0u; i < 10000u; i++) {
        if (ida_ekran_resim_adim(r, 1000u, simdi) == 0u) {
            break;
        }
        simdi += 1000u;
    }
    TEST_ASSERT_EQUAL_UINT8(0u, r->kuyruk_adet);
    TEST_ASSERT_FALSE(r->satir_aktif);
    TEST_ASSERT_EQUAL_UINT32(10u, ida_ekran_resim_alinan(r));
    TEST_ASSERT_EQUAL_UINT32(5u, ida_ekran_resim_atlanan(r));
    TEST_ASSERT_EQUAL_UINT32(5u, r->cizilen);
    TEST_ASSERT_EQUAL_UINT32(ida_ekran_resim_alinan(r),
                             r->cizilen + ida_ekran_resim_atlanan(r));
}

/* B5 (inceleme): gerçek satır hızında bütçe yetiyor mu? 600 piksel/adım, 200 adım/s,
   15 satır/s, 1 200 örnek, 1 gradyan adımı; bir tam turda `atlanan == 0`. */
static void test_butce_gercek_hiz(void)
{
    static ida_ping360_t s;
    ida_ekran_resim_t *r = &resim_b;
    ida_ekran_resim_kur(r, &fb_b[1]);

    const uint64_t adim_us = 5000u;           /* 200 adım/s */
    const uint64_t satir_us = 1000000u / 15u; /* ≈ 15 satır/s */
    uint64_t simdi = 1000000u;
    uint64_t sonraki_satir = simdi;
    uint32_t eklenen = 0u;
    uint32_t cagri = 0u;

    while (eklenen < 400u || r->kuyruk_adet > 0u || r->satir_aktif) {
        if (eklenen < 400u && simdi >= sonraki_satir) {
            satir_kur(&s, (uint16_t)(eklenen % 400u), 1200u, 200u, 5u);
            TEST_ASSERT_TRUE(ida_ekran_resim_satir_ekle(r, &s, simdi));
            eklenen++;
            sonraki_satir += satir_us;
        }
        (void)ida_ekran_resim_adim(r, 600u, simdi);
        simdi += adim_us;
        cagri++;
        TEST_ASSERT_LESS_THAN_UINT32(200000u, cagri); /* güvence */
    }
    TEST_ASSERT_EQUAL_UINT32(0u, ida_ekran_resim_atlanan(r));
    TEST_ASSERT_EQUAL_UINT32(400u, ida_ekran_resim_alinan(r));
    TEST_ASSERT_EQUAL_UINT32(400u, r->cizilen);
    /* Sürdürülebilir sınır 120 000 piksel/s / 15 satır/s = 8 000 piksel/satır. */
    const uint32_t satir_basi = r->harcanan_piksel / r->cizilen;
    printf("B5 butce: %u satir, %u piksel, satir basina ~%u piksel, %u adim\n",
           r->cizilen, r->harcanan_piksel, satir_basi, cagri);
}

/* Yapay havuz turu: çepeçevre duvar (sabit menzil) + içinde dar tek cisim. */
static void test_ornek_goruntu(void)
{
    ida_ping360_t s;
    ida_ekran_resim_kur(&resim_a, &fb_a[1]);
    for (uint16_t aci = 0u; aci < 400u; aci = (uint16_t)(aci + 5u)) {
        satir_kur(&s, aci, 600u, 200u, 6u);
        yanki_ekle(&s, 480u, 120u, 3u); /* 1,8 m duvar */
        int16_t fark = (int16_t)((aci + 400u - 130u) % 400u);
        if (fark > 200) {
            fark = (int16_t)(400 - fark);
        }
        if (fark >= -5 && fark <= 5) {
            yanki_ekle(&s, 293u, 230u, 2u); /* 1,1 m'de dar cisim */
        }
        satir_ekle(&resim_a, &s);
        tumunu_ciz(&resim_a);
    }
    ppm_yaz(IDA_SONAR_ORNEK_YOLU);
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_menzil);
    RUN_TEST(test_kerteriz);
    RUN_TEST(test_aci_yonu);
    RUN_TEST(test_butceli_yarim_satir);
    RUN_TEST(test_halka_dolu_aktif_satir);
    RUN_TEST(test_butce_gercek_hiz);
    RUN_TEST(test_tampon_tasmaz);
    RUN_TEST(test_dar_cisim_temas);
    RUN_TEST(test_duz_duvar_temas_yok);
    RUN_TEST(test_temas_zaman_asimi);
    RUN_TEST(test_bozuk_girdi);
    RUN_TEST(test_veri_yok);
    RUN_TEST(test_ornek_goruntu);
    return UNITY_END();
}
