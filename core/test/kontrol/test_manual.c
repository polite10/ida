/*
 * test_manual.c — saklı MANUAL eksenlerinin saklanma ve bırakılma kuralları için BAĞIMSIZ kabul
 * testi (W5-K79, W5-K80, W5-K81; EMNİYET; K20).
 *
 * Testi yazan kodu yazandan bağımsızdır: beklentiler koddan değil karar metninden çıkarıldı.
 *   - W5-K79 (docs/gorevler/W5-ortak.md; e9e1952): MANUAL eksenleri yalnız silahlı, acil kısıtı
 *     yok ve arıza < HOLD iken saklanır. Saklanmayan komutun etkisi, komut hiç gelmemiş gibidir.
 *   - W5-K80 (52b31cc): acil durdurmada bırakılır (acil bırakılınca eski eksen geri gelmez, yeni
 *     MANUAL gerekir) ve 500 ms içinde yenilenmezse geçersiz olur (500 ms TAHMİNDİR, ölçülmedi;
 *     derleme zamanı sabiti). Süre kabul edildiği andan sayılır: 499 ms geçerli, 500 ms bırakılmış
 *     (docs/gorevler/inceleme/W5-cekirdek-manual-emniyet-rapor.md §7 (2)).
 *   - W5-K81 (ac4ba0b): ARM ve FAILSAFE_RESET eksenleri yalnız GERÇEK geçişte bırakır; etkisiz
 *     kabul (zaten silahlıyken ARM, temizlenecek mandal yokken FAILSAFE_RESET) bırakmaz
 *     (docs/gorevler/inceleme/W5-sol-dar-cekirdek-1201.md; rapor §8).
 *   - W5-K72/K76: yer istasyonu kaybında (GCS_1) saklı eksenler bırakılır ve GCS_1 etkinken gelen
 *     MANUAL saklanmaz; arıza düzeyi HOLD ve üstündeyken de saklanmaz (K79). Bu test o durumda
 *     "MANUAL gelmiş koşunun çıktısı, gelmemiş koşununkiyle bit bit aynıdır" ölçütünü kullanır
 *     (çekirdek belirlenimcidir: A4-K27; test_belirlenimcilik).
 * Kapsanmayanlar: gerçek geçiş yapan FAILSAFE_RESET ve ARM (mandallı ama HOLD altı bir arıza
 * kurmak gerekir; silahsızdan silahlıya geçen ARM'da saklı eksen zaten olamaz); STABILIZE ve
 * DEPTH_HOLD kipleri (yalnız MANUAL kipi sınanır); bozuk kabul anı; reddedilen çağrı, out = NULL,
 * tick ve IMU_REJECTED başlangıçlı acil dönemleri.
 *
 * Düzenek test_acil.c'nin (Ç) bölümüyle aynıdır: gerçek çekirdek (ida_core_step), 1 m derinlikte
 * durgun araç, 5 ms adım, 10 Hz emniyet örneği.
 */
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

#include "destek.h"
#include "unity.h"

void setUp(void);
void tearDown(void);

#define ADIM_NS (5 * DS_MS)

static ida_core_t C;
static ida_in_t IN;
static ida_out_t OUT;

static uint32_t g_seq;
static int64_t g_t;
static uint32_t g_sq[16];
static uint32_t g_id;
static bool g_emn;      /* 10 Hz emniyet örneği verilsin mi                     */
static uint8_t g_estop; /* emniyet örneklerinin taşıdığı acil durdurma değeri   */
static bool g_kalp;     /* 1 Hz HEARTBEAT (yer istasyonu canlılığı) verilsin mi */
static int64_t g_t_kabul; /* son manual_gonder çağrısının zamanı                */

void setUp(void) {}
void tearDown(void) {}

typedef union {
    uint32_t u;
    float f;
} bit32_t;

static uint32_t bitler(float f)
{
    bit32_t b;
    b.f = f;
    return b.u;
}

static float mutlak(float x)
{
    return (x < 0.0f) ? -x : x;
}

static ida_sample_t *ornek(uint8_t tur, uint32_t pencere)
{
    ida_sample_t *s = &IN.samples[IN.n_samples++];
    (void)memset(s, 0, sizeof(*s));
    s->hdr.t_meas.ns = g_t;
    s->hdr.t_rx.ns = g_t;
    s->hdr.seq = ++g_sq[tur];
    s->hdr.window_ns = pencere;
    s->hdr.flags = (uint16_t)IDA_HF_VALID;
    s->hdr.type = tur;
    return s;
}

static ida_sample_t *emniyet_ekle(uint8_t estop)
{
    ida_sample_t *s = &IN.samples[IN.n_samples++];
    ds_emniyet(s, g_t, ++g_sq[IDA_SENS_SAFETY]);
    s->u.safety.estop = estop;
    return s;
}

static void duyargalar(void)
{
    if ((g_seq % 2u) == 0u) {
        ida_sample_t *s = ornek((uint8_t)IDA_SENS_MAG, 0u);
        s->u.mag.field[0] = 25.6e-6f;
        s->u.mag.field[1] = 2.7e-6f;
        s->u.mag.field[2] = 40.3e-6f;
    }
    if ((g_seq % 8u) == 0u) {
        ida_sample_t *s = ornek((uint8_t)IDA_SENS_BARO, 18750000u);
        s->u.baro.p_abs = 111132.0f; /* sabit; BARO_KAL_D = 1 m ile kalibre edilir */
        s->u.baro.temp_c = 20.0f;
    }
    if ((g_seq % 20u) == 0u) {
        ida_sample_t *s = ornek((uint8_t)IDA_SENS_BATT, 100000000u);
        s->u.batt.voltage = 15.6f;
        s->u.batt.current = 1.0f;
    }
    if ((g_seq % 20u) == 10u) {
        (void)ornek((uint8_t)IDA_SENS_LEAK, 0u);
    }
    if (g_emn && ((g_seq % 20u) == 5u)) {
        (void)emniyet_ekle(g_estop);
    }
    if (g_kalp && ((g_seq % 200u) == 100u)) {
        ida_cmd_t *k = &IN.cmds[IN.n_cmds++];
        (void)memset(k, 0, sizeof(*k));
        k->cmd_id = ++g_id;
        k->type = (uint8_t)IDA_CMD_HEARTBEAT;
    }
}

static void girdi_kur(bool step)
{
    g_seq++;
    g_t += ADIM_NS;
    ds_girdi(&IN, g_t, g_seq, step);
    if (step) {
        IN.imu.imu.accel[2] = -9.80665f;
    }
    duyargalar();
}

static void cagir(void)
{
    const ida_rc_t rc = ida_core_step(&C, &IN, &OUT);
    ds_cikti_degismezleri(rc, &IN, &OUT);
    TEST_ASSERT_EQUAL(IDA_RC_OK, rc);
}

static void adim(void)
{
    girdi_kur(true);
    cagir();
}

static ida_cmd_t *komut_ekle(uint8_t tur)
{
    ida_cmd_t *k = &IN.cmds[IN.n_cmds++];
    (void)memset(k, 0, sizeof(*k));
    k->cmd_id = ++g_id;
    k->type = tur;
    return k;
}

static uint8_t komutla(uint8_t tur, uint8_t kip)
{
    girdi_kur(true);
    ida_cmd_t *k = komut_ekle(tur);
    if (tur == (uint8_t)IDA_CMD_SET_MODE) {
        k->u.set_mode.mode = kip;
    }
    const uint32_t id = k->cmd_id;
    cagir();
    const ida_cmd_result_t *r = ds_sonuc(&OUT, id);
    TEST_ASSERT_NOT_NULL(r);
    return r->ack;
}

/* Bir çağrıda x (X ekseni, gövde ileri) isteğiyle MANUAL gönderir; kabul anı bu çağrının now_w'sidir. */
static void manual_gonder(float x)
{
    girdi_kur(true);
    ida_cmd_t *k = komut_ekle((uint8_t)IDA_CMD_MANUAL);
    k->u.manual.axes[0] = x;
    cagir();
    g_t_kabul = g_t;
}

static float cikti_en_buyuk(void)
{
    float m = 0.0f;
    for (uint32_t i = 0u; i < IDA_PORT_N_THR; i++) {
        const float a = mutlak(OUT.thr_cmd[i]);
        if (a > m) {
            m = a;
        }
    }
    return m;
}

static bool cikti_notr(void)
{
    bool s = true;
    for (uint32_t i = 0u; i < IDA_PORT_N_THR; i++) {
        s = s && (bitler(OUT.thr_cmd[i]) == 0u);
    }
    return s;
}

/* Bırakılan eksenin çıktısı sıfıra iner; işaret biti ayrımı (-0,0) burada anlamsızdır, bu yüzden
   bit deseni yerine değer sıfırlığı denetlenir (acil durdurma testlerindeki 0x00000000 koşulu
   W5-K26'ya özgüdür). */
static bool cikti_sifir(void)
{
    return cikti_en_buyuk() == 0.0f;
}

static bool estop_engeli(void)
{
    return (OUT.fc.inhibit_mask & IDA_FCI_ESTOP) != 0u;
}

/* Gözlem eşiği: "itki üretiliyor". Kuvvet isteği 1,0 × MAN_TAU_X = 40 N olduğu için çıktı bunun
   çok üstündedir; eşik karardan değil gözlem tasarımından gelir (itkinin var/yok ayrımı). */
#define ITKI_VAR 0.05f

/* Kurulum: hizalanmış, silahlı, MANUAL kipi, saklı eksen yok. Başlangıç denetimi: eksen
   gelmedikçe MANUAL kipinde çıktı tam nötrdür (A4-K49 satırı: manual nötr). */
static void kur_manual(void)
{
    TEST_ASSERT_EQUAL(IDA_RC_OK, ds_kur(&C));
    g_seq = 0u;
    g_t = 2000 * DS_MS;
    (void)memset(g_sq, 0, sizeof(g_sq));
    g_id = 0u;
    g_emn = true;
    g_estop = 0u;
    g_kalp = true;
    const float bir = 1.0f;
    (void)memcpy(&C.prm.yururluk.ham[IDA_PRM_baro_kal_d], &bir, sizeof(bir));
    for (uint32_t i = 0u; i < 600u; i++) { /* hizalama ve ölçüm ufku */
        adim();
    }
    TEST_ASSERT_EQUAL_UINT8(IDA_ACK_ACCEPTED, komutla((uint8_t)IDA_CMD_ARM, 0u));
    TEST_ASSERT_EQUAL_UINT8(IDA_ACK_ACCEPTED,
                            komutla((uint8_t)IDA_CMD_SET_MODE, (uint8_t)IDA_MODE_MANUAL));
    for (uint32_t i = 0u; i < 100u; i++) {
        adim();
        TEST_ASSERT_TRUE_MESSAGE(cikti_notr(), "kurulum: eksen yokken MANUAL kipinde çıktı nötr değil");
    }
    TEST_ASSERT_TRUE(OUT.armed);
    TEST_ASSERT_EQUAL_UINT8(IDA_MODE_MANUAL, OUT.status.mode);
    TEST_ASSERT_FALSE(estop_engeli());
}

/* n adım; her adımda çıktı tam nötr olmalı. */
static void notr_adimlar(uint32_t n, const char *ileti)
{
    for (uint32_t i = 0u; i < n; i++) {
        adim();
        TEST_ASSERT_TRUE_MESSAGE(cikti_notr(), ileti);
    }
}

/* Acil durdurma değerini bir çağrıda bir emniyet örneğiyle bildirir. */
static void acil_ornegi(uint8_t estop)
{
    g_estop = estop;
    girdi_kur(true);
    (void)emniyet_ekle(estop);
    cagir();
}

/* ---- Pozitif denetim: saklama koşulları tutarken eksen uygulanır ---------------------------- */

static void test_k79_kosullar_tutarken_eksen_uygulanir(void)
{
    kur_manual();
    manual_gonder(1.0f);
    float en = 0.0f;
    for (uint32_t i = 0u; i < 20u; i++) { /* 100 ms */
        adim();
        if (cikti_en_buyuk() > en) {
            en = cikti_en_buyuk();
        }
    }
    TEST_ASSERT_TRUE_MESSAGE(en > ITKI_VAR, "silahlı, acil yok, arıza yok: MANUAL itki üretmedi");
}

/* ---- W5-K79: acil kısıtı varken gelen MANUAL saklanmaz -------------------------------------- */

#define K79_ADIM 80u /* kısıt kalktıktan sonra gözlenen adım (500 ms'nin altında) */

static void k79_acil_kosusu(bool manual_ver, float *kayit /* [K79_ADIM][IDA_PORT_N_THR] */)
{
    kur_manual();
    notr_adimlar(40u, "acil öncesi MANUAL kipinde nötr olmalı");
    acil_ornegi(1u);
    TEST_ASSERT_TRUE(estop_engeli());
    for (uint32_t i = 0u; i < 10u; i++) {
        adim();
    }
    TEST_ASSERT_TRUE(estop_engeli());
    if (manual_ver) {
        manual_gonder(1.0f); /* etkin acil kısıtlayıcı: saklanmamalı */
    }
    for (uint32_t i = 0u; i < 10u; i++) {
        adim();
        TEST_ASSERT_TRUE(estop_engeli());
        TEST_ASSERT_TRUE(cikti_notr());
    }
    g_estop = 0u; /* gevşetme: gevşek örneğin kabul edildiği çağrı (kalkış çağrısı) */
    acil_ornegi(0u);
    TEST_ASSERT_FALSE(estop_engeli());
    for (uint32_t i = 0u; i < K79_ADIM; i++) {
        adim();
        for (uint32_t j = 0u; j < IDA_PORT_N_THR; j++) {
            kayit[(i * IDA_PORT_N_THR) + j] = OUT.thr_cmd[j];
        }
        TEST_ASSERT_TRUE_MESSAGE(cikti_notr(),
                                 "acil altında gelen MANUAL saklandı ve acil bırakılınca itki döndü");
    }
    if (manual_ver) {
        /* Komuttan beri geçen süre 500 ms'nin altında: sıfır çıktı süreyle açıklanamaz. */
        TEST_ASSERT_TRUE((g_t - g_t_kabul) < (500 * DS_MS));
    }
}

static float KAYIT_A[K79_ADIM * IDA_PORT_N_THR];
static float KAYIT_B[K79_ADIM * IDA_PORT_N_THR];

static void test_k79_acil_altinda_gelen_manual_saklanmaz(void)
{
    k79_acil_kosusu(false, KAYIT_A);
    k79_acil_kosusu(true, KAYIT_B);
    for (uint32_t i = 0u; i < (K79_ADIM * IDA_PORT_N_THR); i++) {
        TEST_ASSERT_TRUE(bitler(KAYIT_A[i]) == bitler(KAYIT_B[i]));
    }
}

/* ---- W5-K79 (arıza düzeyi) ve W5-K72/K76 (GCS_1): yer istasyonu kaybında gelen MANUAL --------- */

#define K79_GCS_ADIM 120u /* komuttan sonra 600 ms; fark tek bir komuttan doğabilir */

static void k79_gcs_kosusu(bool manual_ver, float *kayit)
{
    kur_manual();
    g_kalp = false; /* HEARTBEAT kesilir; GCS_KAYIP_MS varsayılanı 3 s (A4-K52) */
    for (uint32_t i = 0u; i < 700u; i++) { /* 3,5 s */
        adim();
    }
    /* Yer istasyonu kaybı arıza düzeyini en az HOLD yapmıştır (02 §4.3; test_gorev_arm.c: MANUAL'da
       HEARTBEAT kaybı → HOLD). */
    TEST_ASSERT_TRUE_MESSAGE(OUT.fs_level >= (uint8_t)IDA_FS_HOLD,
                             "kurulum: yer istasyonu kaybı HOLD ve üstü arıza düzeyi üretmedi");
    if (manual_ver) {
        manual_gonder(1.0f);
    } else {
        adim();
    }
    for (uint32_t i = 0u; i < K79_GCS_ADIM; i++) {
        adim();
        for (uint32_t j = 0u; j < IDA_PORT_N_THR; j++) {
            kayit[(i * IDA_PORT_N_THR) + j] = OUT.thr_cmd[j];
        }
    }
}

static float KAYIT_C[K79_GCS_ADIM * IDA_PORT_N_THR];
static float KAYIT_D[K79_GCS_ADIM * IDA_PORT_N_THR];

static void test_k79_hold_ustu_ariza_ve_gcs_kaybinda_manual_saklanmaz(void)
{
    k79_gcs_kosusu(false, KAYIT_C);
    k79_gcs_kosusu(true, KAYIT_D);
    for (uint32_t i = 0u; i < (K79_GCS_ADIM * IDA_PORT_N_THR); i++) {
        TEST_ASSERT_TRUE_MESSAGE(bitler(KAYIT_C[i]) == bitler(KAYIT_D[i]),
                                 "arıza ≥ HOLD / GCS_1 altında gelen MANUAL çıktıyı etkiledi (saklandı)");
    }
}

/* ---- W5-K80: acil durdurma saklı eksenleri bırakır ------------------------------------------ */

static void test_k80_acil_saklilari_birakir_ve_yeni_manual_gerekir(void)
{
    kur_manual();
    for (uint32_t i = 0u; i < 30u; i++) { /* 3 s boyunca 10 Hz yenileme: eksen saklı ve etkin */
        manual_gonder(1.0f);
        for (uint32_t j = 0u; j < 19u; j++) {
            adim();
        }
    }
    TEST_ASSERT_TRUE_MESSAGE(cikti_en_buyuk() > ITKI_VAR, "saklı eksen itki üretmiyor (ön koşul)");
    const int64_t t_son = g_t_kabul;
    /* Acil durdurma son MANUAL'dan hemen sonra; bırakılışı t_son + 500 ms'den önce. */
    acil_ornegi(1u);
    TEST_ASSERT_TRUE(estop_engeli());
    TEST_ASSERT_TRUE(cikti_notr());
    for (uint32_t i = 0u; i < 10u; i++) {
        adim();
        TEST_ASSERT_TRUE(estop_engeli());
        TEST_ASSERT_TRUE(cikti_notr());
    }
    acil_ornegi(0u); /* kalkış çağrısı */
    TEST_ASSERT_FALSE(estop_engeli());
    TEST_ASSERT_TRUE(OUT.armed);
    TEST_ASSERT_EQUAL_UINT8(IDA_MODE_MANUAL, OUT.status.mode);
    TEST_ASSERT_TRUE_MESSAGE(cikti_notr(), "kalkış çağrısında eski eksen geri geldi");
    while ((g_t - t_son) < (480 * DS_MS)) { /* 500 ms'nin içinde; süre dolumu devrede değil */
        adim();
        TEST_ASSERT_TRUE_MESSAGE(cikti_notr(), "acil bırakılınca eski eksen geri geldi (K80)");
    }
    TEST_ASSERT_TRUE((g_t - t_son) < (500 * DS_MS));
    /* Yeni MANUAL komutu eksenleri yeniden uygular (kalkış rampası içinde ve sonrasında). */
    manual_gonder(1.0f);
    float en = 0.0f;
    for (uint32_t i = 0u; i < 120u; i++) {
        adim();
        if (cikti_en_buyuk() > en) {
            en = cikti_en_buyuk();
        }
    }
    TEST_ASSERT_TRUE_MESSAGE(en > ITKI_VAR, "acilden sonra yeni MANUAL itki üretmedi");
}

/* ---- W5-K80: 500 ms içinde yenilenmeyen eksen bırakılır ------------------------------------- */

/* kabul anından d_ms sonraki adıma kadar ilerler (5 ms adımla tam katı). */
static void kabulden_sonra(int64_t t_kabul, int64_t d_ms)
{
    while ((g_t - t_kabul) < (d_ms * DS_MS)) {
        adim();
    }
    TEST_ASSERT_TRUE((g_t - t_kabul) == (d_ms * DS_MS));
}

/* Çıktı itki değişim hızıyla sınırlıdır: eksen bırakılınca çıktı bir anda değil, birkaç adımda
   sıfıra iner. Bu yüzden "500 ms'de bırakılmış" şöyle sınanır: kabulden 490 ve 495 ms sonra çıktı
   kararlı ve itkili (azalmıyor); 500 ms'lik çağrıda (now - kabul = 500 ms) çıktı azalmaya başlar
   (bırakma o çağrıda uygulandı); çıktı en çok 200 ms içinde tam nötre iner (sınır gözlem
   tasarımıdır, karardan değil) ve yeni MANUAL gelmedikçe nötr kalır. */
static void sure_dolumu_bekle(int64_t t0)
{
    kabulden_sonra(t0, 490);
    const float kararli = cikti_en_buyuk();
    TEST_ASSERT_TRUE_MESSAGE(kararli > ITKI_VAR, "490 ms'de eksen geçerli ve itkili olmalı");
    adim(); /* t0 + 495 ms: 499 ms'den önce geçerli */
    TEST_ASSERT_TRUE((g_t - t0) == (495 * DS_MS));
    TEST_ASSERT_TRUE_MESSAGE(!(cikti_en_buyuk() < (0.995f * kararli)), "495 ms'de eksen daha bırakılmamalı");
    adim(); /* t0 + 500 ms */
    TEST_ASSERT_TRUE((g_t - t0) == (500 * DS_MS));
    TEST_ASSERT_TRUE_MESSAGE(cikti_en_buyuk() < (0.995f * kararli), "500 ms'de eksen bırakılmamış (K80)");
    uint32_t n = 0u;
    while (!cikti_sifir() && (n < 40u)) { /* 200 ms */
        const float onceki = cikti_en_buyuk();
        adim();
        TEST_ASSERT_TRUE_MESSAGE(!(cikti_en_buyuk() > onceki), "bırakılan eksenin çıktısı yeniden arttı");
        n++;
    }
    TEST_ASSERT_TRUE_MESSAGE(cikti_sifir(), "eksen bırakıldı ama çıktı 200 ms içinde sıfıra inmedi");
    for (uint32_t i = 0u; i < 100u; i++) {
        adim();
        TEST_ASSERT_TRUE_MESSAGE(cikti_sifir(), "süre dolduktan sonra yeni MANUAL olmadan itki döndü");
    }
}

static void test_k80_500ms_gecerli_500ms_birakilmis(void)
{
    kur_manual();
    manual_gonder(1.0f);
    const int64_t t0 = g_t_kabul;
    float en = 0.0f;
    while ((g_t - t0) < (400 * DS_MS)) {
        adim();
        if (cikti_en_buyuk() > en) {
            en = cikti_en_buyuk();
        }
    }
    TEST_ASSERT_TRUE_MESSAGE(en > ITKI_VAR, "500 ms dolmadan eksen uygulanmadı");
    sure_dolumu_bekle(t0);
}

static void test_k80_yenilenen_komut_sureyi_bastan_baslatir(void)
{
    kur_manual();
    manual_gonder(1.0f);
    const int64_t t0 = g_t_kabul;
    kabulden_sonra(t0, 400);
    manual_gonder(1.0f); /* t0 + 405 ms: yenileme */
    const int64_t t1 = g_t_kabul;
    /* t0'dan 500 ms geçti ama t1'den geçmedi: eksen hâlâ geçerli ve itki kararlı. */
    kabulden_sonra(t1, 150);
    TEST_ASSERT_TRUE((g_t - t0) > (500 * DS_MS));
    TEST_ASSERT_TRUE_MESSAGE(cikti_en_buyuk() > ITKI_VAR, "yenilenen eksen ilk komutun süresiyle bırakıldı");
    sure_dolumu_bekle(t1);
}

/* ---- W5-K81: etkisiz ARM ve FAILSAFE_RESET eksenleri bırakmaz ------------------------------- */

static void k81_kosu(uint8_t komut_turu)
{
    kur_manual();
    manual_gonder(1.0f);
    const int64_t t0 = g_t_kabul;
    kabulden_sonra(t0, 100);
    TEST_ASSERT_TRUE(cikti_en_buyuk() > ITKI_VAR);
    /* Zaten silahlı: ARM etkisiz kabul (A4 §3.17); mandallı arıza yok: FAILSAFE_RESET etkisiz kabul. */
    TEST_ASSERT_EQUAL_UINT8(IDA_ACK_ACCEPTED, komutla(komut_turu, 0u));
    TEST_ASSERT_TRUE_MESSAGE(cikti_en_buyuk() > ITKI_VAR,
                             "etkisiz kabul edilen komutun çağrısında eksen bırakıldı (K81)");
    while ((g_t - t0) < (490 * DS_MS)) {
        adim();
        TEST_ASSERT_TRUE_MESSAGE(cikti_en_buyuk() > ITKI_VAR,
                                 "etkisiz kabul sonrası eksen bırakıldı; yalnız süre keser (K81)");
    }
    TEST_ASSERT_TRUE(OUT.armed);
    TEST_ASSERT_EQUAL_UINT8(IDA_MODE_MANUAL, OUT.status.mode);
    sure_dolumu_bekle(t0); /* süre kabul anından sayılır: etkisiz komut süreyi sıfırlamaz */
}

static void test_k81_etkisiz_arm_birakmaz(void)
{
    k81_kosu((uint8_t)IDA_CMD_ARM);
}

static void test_k81_etkisiz_failsafe_reset_birakmaz(void)
{
    k81_kosu((uint8_t)IDA_CMD_FAILSAFE_RESET);
}

int main(void)
{
    UNITY_BEGIN();
    RUN_TEST(test_k79_kosullar_tutarken_eksen_uygulanir);
    RUN_TEST(test_k79_acil_altinda_gelen_manual_saklanmaz);
    RUN_TEST(test_k79_hold_ustu_ariza_ve_gcs_kaybinda_manual_saklanmaz);
    RUN_TEST(test_k80_acil_saklilari_birakir_ve_yeni_manual_gerekir);
    RUN_TEST(test_k80_500ms_gecerli_500ms_birakilmis);
    RUN_TEST(test_k80_yenilenen_komut_sureyi_bastan_baslatir);
    RUN_TEST(test_k81_etkisiz_arm_birakmaz);
    RUN_TEST(test_k81_etkisiz_failsafe_reset_birakmaz);
    return UNITY_END();
}
