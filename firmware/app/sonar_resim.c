/*
 * sonar_resim.c — kart ekranındaki Ping360 sonar haritasının donanımsız çizimi (W5-kart-ekran).
 *
 * Yalnız gösterim: hiçbir modüle çıktı vermez, `ida_link` gönderim işlevi çağırmaz,
 * `ida_in_t`/`ida_out_t` yazmaz. Girdi `const` okunur; satırlar kendi halkasına kopyalanır.
 *
 * ISO C17; donanım ve HAL başlığı yok. Kayan nokta yok: açı ve menzil hesabı tamsayıdır
 * (Q15/Q16 sabit nokta). Sinüs tablosu 4 gradyanda bir örneklenir, arada doğrusal
 * karıştırılır; 240 piksel yarıçapta konum hatası < 0,2 pikseldir (hesap).
 *
 * Çizim artımlıdır: `ida_ekran_resim_adim` en çok verilen piksel bütçesi kadar iş yapar.
 * Satır dilimi (kama) çağrılar arasında `(sat_p, sat_a, sat_s, sat_c)` ile sürer; kaplama
 * (halkalar, yazılar, tarama çizgisi, temas) ayrı bir adım listesiyle sürer.
 *
 * TEMAS eşikleri ayarlanmadı; ilk tahmindir (raporda "ayarlanmadı / tahmin").
 */
#include "sonar_resim.h"

#include <string.h>

#define EKRAN_W 480u
#define EKRAN_H 480u
#define MERKEZ_X 240u
#define MERKEZ_Y 225u
#define HARITA_R 150u

#define RENK_SIYAH 0x0000u
#define RENK_HALKA 0x5AEBu
#define RENK_YAZI 0xFFFFu
#define RENK_TEMAS 0xF800u

/* ---- görünüm ve temas eşikleri (ayarlanmadı / tahmin) ----------------------------------- */

#define TEMAS_KOR_MM 150u        /* kör mesafe: bundan yakın yankı sayılmaz               */
#define TEMAS_ESIK 90u           /* güçlü yankı eşiği, genlik 0–255                        */
#define TEMAS_KUME_ORNEK 6u      /* menzilde dar küme: en çok bu kadar ardışık örnek       */
#define TEMAS_ARKA_ORNEK 8u      /* kümenin iki yanındaki arka plan penceresi              */
#define TEMAS_ARKA_ESIK 40u      /* tepe, iki yandaki arka plandan en az bu kadar yüksek   */
#define TEMAS_ACI_BOSLUK 8u      /* ardışık satırlar arasında en çok gradyan boşluğu       */
#define TEMAS_MENZIL_TOL_MM 250u /* aynı aday sayılan menzil farkı                         */
#define TEMAS_KERTERIZ_TOL_DERECE 12u /* aynı temas sayılan kerteriz farkı                 */
#define TEMAS_AZAMI_GRAD 16u     /* bundan uzun aday düz duvardır: temas sayılmaz          */
#define TEMAS_ASGARI_SATIR 2u    /* en az bu kadar satırda görülmeli                       */
#define TEMAS_TUR_GRAD 400u      /* bir tam turda görülmeyen temas silinir                 */
#define VERI_YOK_US 2000000u     /* 2 s veri gelmezse VERI YOK                             */

#define ISARET_YARICAP 6  /* işaret kutusu yarısı (13 × 13) */

/* 4 gradyanda bir sinüs, Q15 (0 … 400 gradyan; 400 = 0). */
static const int16_t SIN_Q15[401] = {
    0, 515, 1029, 1544, 2057, 2571, 3084, 3596, 4107, 4617, 5126, 5634,
    6140, 6645, 7148, 7649, 8149, 8646, 9142, 9635, 10126, 10614, 11099, 11582,
    12062, 12539, 13013, 13484, 13952, 14415, 14876, 15333, 15786, 16235, 16680, 17121,
    17557, 17990, 18418, 18841, 19260, 19674, 20083, 20487, 20886, 21280, 21669, 22053,
    22431, 22803, 23170, 23531, 23886, 24235, 24579, 24916, 25247, 25572, 25891, 26203,
    26509, 26808, 27101, 27387, 27666, 27938, 28204, 28462, 28714, 28958, 29196, 29426,
    29648, 29864, 30072, 30273, 30466, 30652, 30830, 31000, 31163, 31318, 31466, 31606,
    31738, 31862, 31978, 32086, 32187, 32279, 32364, 32440, 32509, 32569, 32622, 32666,
    32702, 32731, 32751, 32763, 32767, 32763, 32751, 32731, 32702, 32666, 32622, 32569,
    32509, 32440, 32364, 32279, 32187, 32086, 31978, 31862, 31738, 31606, 31466, 31318,
    31163, 31000, 30830, 30652, 30466, 30273, 30072, 29864, 29648, 29426, 29196, 28958,
    28714, 28462, 28204, 27938, 27666, 27387, 27101, 26808, 26509, 26203, 25891, 25572,
    25247, 24916, 24579, 24235, 23886, 23531, 23170, 22803, 22431, 22053, 21669, 21280,
    20886, 20487, 20083, 19674, 19260, 18841, 18418, 17990, 17557, 17121, 16680, 16235,
    15786, 15333, 14876, 14415, 13952, 13484, 13013, 12539, 12062, 11582, 11099, 10614,
    10126, 9635, 9142, 8646, 8149, 7649, 7148, 6645, 6140, 5634, 5126, 4617,
    4107, 3596, 3084, 2571, 2057, 1544, 1029, 515, 0, -515, -1029, -1544,
    -2057, -2571, -3084, -3596, -4107, -4617, -5126, -5634, -6140, -6645, -7148, -7649,
    -8149, -8646, -9142, -9635, -10126, -10614, -11099, -11582, -12062, -12539, -13013, -13484,
    -13952, -14415, -14876, -15333, -15786, -16235, -16680, -17121, -17557, -17990, -18418, -18841,
    -19260, -19674, -20083, -20487, -20886, -21280, -21669, -22053, -22431, -22803, -23170, -23531,
    -23886, -24235, -24579, -24916, -25247, -25572, -25891, -26203, -26509, -26808, -27101, -27387,
    -27666, -27938, -28204, -28462, -28714, -28958, -29196, -29426, -29648, -29864, -30072, -30273,
    -30466, -30652, -30830, -31000, -31163, -31318, -31466, -31606, -31738, -31862, -31978, -32086,
    -32187, -32279, -32364, -32440, -32509, -32569, -32622, -32666, -32702, -32731, -32751, -32763,
    -32767, -32763, -32751, -32731, -32702, -32666, -32622, -32569, -32509, -32440, -32364, -32279,
    -32187, -32086, -31978, -31862, -31738, -31606, -31466, -31318, -31163, -31000, -30830, -30652,
    -30466, -30273, -30072, -29864, -29648, -29426, -29196, -28958, -28714, -28462, -28204, -27938,
    -27666, -27387, -27101, -26808, -26509, -26203, -25891, -25572, -25247, -24916, -24579, -24235,
    -23886, -23531, -23170, -22803, -22431, -22053, -21669, -21280, -20886, -20487, -20083, -19674,
    -19260, -18841, -18418, -17990, -17557, -17121, -16680, -16235, -15786, -15333, -14876, -14415,
    -13952, -13484, -13013, -12539, -12062, -11582, -11099, -10614, -10126, -9635, -9142, -8646,
    -8149, -7649, -7148, -6645, -6140, -5634, -5126, -4617, -4107, -3596, -3084, -2571,
    -2057, -1544, -1029, -515, 0,
};

/* 5 × 7 yazı tipi, sütun başına 7 bit (bit 0 üst satır); ASCII 0x20 … 0x5A. */
static const uint8_t FONT[59][5] = {
    {0x00, 0x00, 0x00, 0x00, 0x00}, /* boşluk */
    {0x00, 0x00, 0x5F, 0x00, 0x00}, /* ! */
    {0x00, 0x07, 0x00, 0x07, 0x00}, /* " */
    {0x14, 0x7F, 0x14, 0x7F, 0x14}, /* # */
    {0x24, 0x2A, 0x7F, 0x2A, 0x12}, /* $ */
    {0x23, 0x13, 0x08, 0x64, 0x62}, /* % */
    {0x36, 0x49, 0x55, 0x22, 0x50}, /* & */
    {0x00, 0x05, 0x03, 0x00, 0x00}, /* ' */
    {0x00, 0x1C, 0x22, 0x41, 0x00}, /* ( */
    {0x00, 0x41, 0x22, 0x1C, 0x00}, /* ) */
    {0x14, 0x08, 0x3E, 0x08, 0x14}, /* * */
    {0x08, 0x08, 0x3E, 0x08, 0x08}, /* + */
    {0x00, 0x50, 0x30, 0x00, 0x00}, /* , */
    {0x08, 0x08, 0x08, 0x08, 0x08}, /* - */
    {0x00, 0x60, 0x60, 0x00, 0x00}, /* . */
    {0x20, 0x10, 0x08, 0x04, 0x02}, /* / */
    {0x3E, 0x51, 0x49, 0x45, 0x3E}, /* 0 */
    {0x00, 0x42, 0x7F, 0x40, 0x00}, /* 1 */
    {0x42, 0x61, 0x51, 0x49, 0x46}, /* 2 */
    {0x21, 0x41, 0x45, 0x4B, 0x31}, /* 3 */
    {0x18, 0x14, 0x12, 0x7F, 0x10}, /* 4 */
    {0x27, 0x45, 0x45, 0x45, 0x39}, /* 5 */
    {0x3C, 0x4A, 0x49, 0x49, 0x30}, /* 6 */
    {0x01, 0x71, 0x09, 0x05, 0x03}, /* 7 */
    {0x36, 0x49, 0x49, 0x49, 0x36}, /* 8 */
    {0x06, 0x49, 0x49, 0x29, 0x1E}, /* 9 */
    {0x00, 0x36, 0x36, 0x00, 0x00}, /* : */
    {0x00, 0x56, 0x36, 0x00, 0x00}, /* ; */
    {0x08, 0x14, 0x22, 0x41, 0x00}, /* < */
    {0x14, 0x14, 0x14, 0x14, 0x14}, /* = */
    {0x00, 0x41, 0x22, 0x14, 0x08}, /* > */
    {0x02, 0x01, 0x51, 0x09, 0x06}, /* ? */
    {0x32, 0x49, 0x79, 0x41, 0x3E}, /* @ */
    {0x7E, 0x11, 0x11, 0x11, 0x7E}, /* A */
    {0x7F, 0x49, 0x49, 0x49, 0x36}, /* B */
    {0x3E, 0x41, 0x41, 0x41, 0x22}, /* C */
    {0x7F, 0x41, 0x41, 0x22, 0x1C}, /* D */
    {0x7F, 0x49, 0x49, 0x49, 0x41}, /* E */
    {0x7F, 0x09, 0x09, 0x09, 0x01}, /* F */
    {0x3E, 0x41, 0x49, 0x49, 0x7A}, /* G */
    {0x7F, 0x08, 0x08, 0x08, 0x7F}, /* H */
    {0x00, 0x41, 0x7F, 0x41, 0x00}, /* I */
    {0x20, 0x40, 0x41, 0x3F, 0x01}, /* J */
    {0x7F, 0x08, 0x14, 0x22, 0x41}, /* K */
    {0x7F, 0x40, 0x40, 0x40, 0x40}, /* L */
    {0x7F, 0x02, 0x0C, 0x02, 0x7F}, /* M */
    {0x7F, 0x04, 0x08, 0x10, 0x7F}, /* N */
    {0x3E, 0x41, 0x41, 0x41, 0x3E}, /* O */
    {0x7F, 0x09, 0x09, 0x09, 0x06}, /* P */
    {0x3E, 0x41, 0x51, 0x21, 0x5E}, /* Q */
    {0x7F, 0x09, 0x19, 0x29, 0x46}, /* R */
    {0x46, 0x49, 0x49, 0x49, 0x31}, /* S */
    {0x01, 0x01, 0x7F, 0x01, 0x01}, /* T */
    {0x3F, 0x40, 0x40, 0x40, 0x3F}, /* U */
    {0x1F, 0x20, 0x40, 0x20, 0x1F}, /* V */
    {0x7F, 0x20, 0x18, 0x20, 0x7F}, /* W */
    {0x63, 0x14, 0x08, 0x14, 0x63}, /* X */
    {0x07, 0x08, 0x70, 0x08, 0x07}, /* Y */
    {0x61, 0x51, 0x49, 0x45, 0x43}, /* Z */
};

/* Temas işareti: küçük bir çarpı (17 nokta). */
static const int8_t ISARET_NOKTA[17][2] = {
    {0, 0},  {1, 0},  {-1, 0}, {0, 1},  {0, -1}, {2, 1},  {1, 2},  {-1, 2}, {-2, 1},
    {-2, -1}, {-1, -2}, {1, -2}, {2, -1}, {3, 0}, {-3, 0}, {0, 3}, {0, -3},
};

/* ---- küçük yardımcılar ------------------------------------------------------------------ */

static uint16_t rgb565(uint32_t r, uint32_t g, uint32_t b)
{
    return (uint16_t)(((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3));
}

static void piksel(ida_ekran_resim_t *r, int32_t x, int32_t y, uint16_t renk)
{
    if (x >= 0 && y >= 0 && x < (int32_t)EKRAN_W && y < (int32_t)EKRAN_H) {
        r->tampon[(uint32_t)y * EKRAN_W + (uint32_t)x] = renk;
    }
}

static int32_t sin_q15(uint32_t t_q16)
{
    t_q16 %= 400u << 16;
    const uint32_t i = t_q16 >> 16;
    const uint32_t f = t_q16 & 0xFFFFu;
    const int32_t a = SIN_Q15[i];
    const int32_t b = SIN_Q15[i + 1u];
    return a + (int32_t)(((int64_t)(b - a) * (int32_t)f) >> 16);
}

static int32_t cos_q15(uint32_t t_q16)
{
    return sin_q15(t_q16 + (100u << 16));
}

/* p · sin/cos(Q15), en yakın piksele yuvarlanır (kesme küçük yarıçaplarda kama genişliğini
   yok ediyordu). */
static int32_t dikey_bilesen(int32_t p, int32_t s)
{
    const int32_t yuvarla = s >= 0 ? 16384 : -16384;
    return (int32_t)(((int64_t)p * s + yuvarla) / 32768);
}

static uint32_t metin_uzunluk(const char *s)
{
    uint32_t n = 0u;
    while (s[n] != '\0') {
        n++;
    }
    return n;
}

static uint16_t metin_genislik(const char *s, uint8_t olcek)
{
    const uint32_t n = metin_uzunluk(s);
    if (n == 0u) {
        return 0u;
    }
    return (uint16_t)((n * 6u - 1u) * (uint32_t)olcek);
}

static uint16_t metin_orta_x(const char *s, uint8_t olcek)
{
    return (uint16_t)((EKRAN_W - metin_genislik(s, olcek)) / 2u);
}

static char *yaz_str(char *p, const char *s)
{
    while (*s != '\0') {
        *p++ = *s++;
    }
    *p = '\0';
    return p;
}

static char *yaz_u32(char *p, uint32_t v)
{
    char t[10];
    uint32_t n = 0u;
    do {
        t[n++] = (char)('0' + (char)(v % 10u));
        v /= 10u;
    } while (v != 0u && n < sizeof t);
    while (n > 0u) {
        *p++ = t[--n];
    }
    *p = '\0';
    return p;
}

/* mm -> "D.DD" (metre, iki ondalık); 0 … 99 999 mm aralığında. */
static char *yaz_metre(char *p, uint32_t mm)
{
    uint32_t tam = mm / 1000u;
    uint32_t kesir = mm % 1000u;
    if (tam >= 100u) {
        tam = 99u;
        kesir = 999u;
    }
    if (tam < 10u) {
        *p++ = ' ';
    }
    p = yaz_u32(p, tam);
    *p++ = '.';
    *p++ = (char)('0' + (char)(kesir / 100u));
    *p++ = (char)('0' + (char)((kesir / 10u) % 10u));
    *p = '\0';
    return p;
}

/* ---- palette ---------------------------------------------------------------------------- */

static void palet_kur(ida_ekran_resim_t *r)
{
    /* siyah -> koyu mavi -> mavi -> turkuaz -> sarı -> açık sarı */
    static const uint8_t durak[6] = {0u, 48u, 110u, 160u, 220u, 255u};
    static const uint8_t kr[6] = {0u, 0u, 0u, 0u, 255u, 255u};
    static const uint8_t kg[6] = {0u, 20u, 120u, 210u, 235u, 255u};
    static const uint8_t kb[6] = {0u, 90u, 160u, 190u, 0u, 200u};
    for (uint32_t i = 0u; i < 256u; i++) {
        uint32_t s = 0u;
        while (s < 4u && i > durak[s + 1u]) {
            s++;
        }
        const uint32_t taban = durak[s];
        const uint32_t boy = (uint32_t)durak[s + 1u] - taban;
        const int32_t f = boy == 0u ? 0 : (int32_t)((i - taban) * 256u / boy);
        int32_t rr = (int32_t)kr[s] + ((int32_t)kr[s + 1u] - kr[s]) * f / 256;
        int32_t gg = (int32_t)kg[s] + ((int32_t)kg[s + 1u] - kg[s]) * f / 256;
        int32_t bb = (int32_t)kb[s] + ((int32_t)kb[s + 1u] - kb[s]) * f / 256;
        if (rr < 0) {
            rr = 0;
        } else if (rr > 255) {
            rr = 255;
        }
        if (gg < 0) {
            gg = 0;
        } else if (gg > 255) {
            gg = 255;
        }
        if (bb < 0) {
            bb = 0;
        } else if (bb > 255) {
            bb = 255;
        }
        r->palet[i] = rgb565((uint32_t)rr, (uint32_t)gg, (uint32_t)bb);
    }
}

/* ---- temas izleme ----------------------------------------------------------------------- */

static uint32_t ornek_aralik_um(uint16_t sp)
{
    uint64_t v = (uint64_t)sp * 18750u / 1000u; /* sp × 25 ns × c / 2, µm */
    if (v == 0u) {
        v = 1u;
    }
    return (uint32_t)v;
}

static uint32_t ornek_menzil_mm(uint16_t i, uint16_t sp)
{
    return (uint32_t)(((uint64_t)(2u * (uint32_t)i + 1u) * sp * 9375u) / 1000000u);
}

static bool temas_adayi_bul(const ida_ekran_satir_t *s, uint16_t *idx, uint8_t *tepe)
{
    const uint32_t aralik = ornek_aralik_um(s->sample_period);
    uint32_t kor = (TEMAS_KOR_MM * 1000u + aralik - 1u) / aralik;
    if (kor >= s->n_samples) {
        return false;
    }
    uint32_t i = kor;
    while (i < s->n_samples && s->data[i] < TEMAS_ESIK) {
        i++;
    }
    if (i >= s->n_samples) {
        return false;
    }
    uint32_t j = i;
    uint8_t t = s->data[i];
    while (j + 1u < s->n_samples && s->data[j + 1u] >= TEMAS_ESIK) {
        j++;
        if (j - i + 1u > TEMAS_KUME_ORNEK) {
            return false; /* menzilde geniş: dar küme değil */
        }
        if (s->data[j] > t) {
            t = s->data[j];
        }
    }
    uint32_t once = 0u, sonra = 0u, no = 0u, ns = 0u;
    for (uint32_t k = 0u; k < TEMAS_ARKA_ORNEK; k++) {
        if (i > kor + k) {
            once += s->data[i - 1u - k];
            no++;
        }
        if (j + 1u + k < s->n_samples) {
            sonra += s->data[j + 1u + k];
            ns++;
        }
    }
    if (no == 0u || ns == 0u) {
        return false;
    }
    if ((uint32_t)t < once / no + TEMAS_ARKA_ESIK) {
        return false;
    }
    if ((uint32_t)t < sonra / ns + TEMAS_ARKA_ESIK) {
        return false;
    }
    *idx = (uint16_t)((i + j) / 2u);
    *tepe = t;
    return true;
}

static void temas_sil_kerteriz(ida_ekran_resim_t *r, uint16_t kerteriz)
{
    for (uint32_t i = 0u; i < IDA_EKRAN_TEMAS_AZAMI; i++) {
        ida_ekran_temas_t *t = &r->temas[i];
        if (!t->var) {
            continue;
        }
        uint16_t fark = (uint16_t)((kerteriz + 360u - t->kerteriz_derece) % 360u);
        if (fark > 180u) {
            fark = (uint16_t)(360u - fark);
        }
        if (fark <= TEMAS_KERTERIZ_TOL_DERECE) {
            t->var = false;
        }
    }
}

static void temas_ekle(ida_ekran_resim_t *r, uint16_t aci_grad, uint32_t menzil_mm)
{
    const uint16_t kerteriz = ida_ekran_kerteriz(aci_grad);
    ida_ekran_temas_t *bos = NULL;
    ida_ekran_temas_t *en_uzak = &r->temas[0];
    for (uint32_t i = 0u; i < IDA_EKRAN_TEMAS_AZAMI; i++) {
        ida_ekran_temas_t *t = &r->temas[i];
        uint16_t fark = (uint16_t)((kerteriz + 360u - t->kerteriz_derece) % 360u);
        if (fark > 180u) {
            fark = (uint16_t)(360u - fark);
        }
        if (t->var && fark <= TEMAS_KERTERIZ_TOL_DERECE &&
            (t->menzil_mm > menzil_mm ? t->menzil_mm - menzil_mm : menzil_mm - t->menzil_mm) <=
                TEMAS_MENZIL_TOL_MM) {
            t->kerteriz_derece = kerteriz;
            t->menzil_mm = menzil_mm;
            t->son_aci_toplam = r->aci_toplam;
            return;
        }
        if (!t->var && bos == NULL) {
            bos = t;
        }
        if (t->var && t->menzil_mm > en_uzak->menzil_mm) {
            en_uzak = t;
        }
    }
    ida_ekran_temas_t *hedef = bos != NULL ? bos : en_uzak;
    hedef->var = true;
    hedef->kerteriz_derece = kerteriz;
    hedef->menzil_mm = menzil_mm;
    hedef->son_aci_toplam = r->aci_toplam;
}

static void aday_kapat(ida_ekran_resim_t *r)
{
    if (!r->aday.var) {
        return;
    }
    const uint16_t genislik =
        (uint16_t)((r->aday.son + 400u - r->aday.bas) % 400u);
    if (!r->aday.duvar && genislik <= TEMAS_AZAMI_GRAD &&
        r->aday.satir >= TEMAS_ASGARI_SATIR) {
        const uint16_t orta = (uint16_t)((r->aday.bas + genislik / 2u) % 400u);
        temas_ekle(r, orta, r->aday.menzil_mm);
    }
    r->aday.var = false;
    r->aday.duvar = false;
    r->aday.satir = 0u;
}

static void temaslari_sil(ida_ekran_resim_t *r)
{
    for (uint32_t i = 0u; i < IDA_EKRAN_TEMAS_AZAMI; i++) {
        r->temas[i].var = false;
    }
}

static void temas_satir_isle(ida_ekran_resim_t *r, const ida_ekran_satir_t *s)
{
    const uint16_t aci = s->angle_grad;
    const uint32_t delta =
        r->onceki_aci_var ? (uint32_t)((aci + 400u - r->onceki_aci) % 400u) : 0u;
    r->aci_toplam += delta;
    r->onceki_aci = aci;
    r->onceki_aci_var = true;

    for (uint32_t i = 0u; i < IDA_EKRAN_TEMAS_AZAMI; i++) {
        ida_ekran_temas_t *t = &r->temas[i];
        if (t->var && r->aci_toplam - t->son_aci_toplam >= TEMAS_TUR_GRAD) {
            t->var = false; /* bir tam turda yeniden görülmedi */
        }
    }

    if (r->aday.var && delta > TEMAS_ACI_BOSLUK) {
        aday_kapat(r);
    }

    uint16_t idx = 0u;
    uint8_t tepe = 0u;
    if (!temas_adayi_bul(s, &idx, &tepe)) {
        (void)tepe;
        aday_kapat(r);
        return;
    }
    const uint32_t menzil = ornek_menzil_mm(idx, s->sample_period);
    if (r->aday.var && delta <= TEMAS_ACI_BOSLUK &&
        (r->aday.menzil_mm > menzil ? r->aday.menzil_mm - menzil : menzil - r->aday.menzil_mm) <=
            TEMAS_MENZIL_TOL_MM) {
        r->aday.son = aci;
        r->aday.menzil_mm = menzil;
        r->aday.satir++;
        const uint16_t genislik =
            (uint16_t)((r->aday.son + 400u - r->aday.bas) % 400u);
        if (genislik > TEMAS_AZAMI_GRAD) {
            r->aday.duvar = true;
            temas_sil_kerteriz(r, ida_ekran_kerteriz(aci));
        }
        return;
    }
    aday_kapat(r);
    r->aday.var = true;
    r->aday.duvar = false;
    r->aday.bas = aci;
    r->aday.son = aci;
    r->aday.menzil_mm = menzil;
    r->aday.satir = 1u;
}

static const ida_ekran_temas_t *temas_en_yakin(const ida_ekran_resim_t *r)
{
    const ida_ekran_temas_t *en = NULL;
    for (uint32_t i = 0u; i < IDA_EKRAN_TEMAS_AZAMI; i++) {
        const ida_ekran_temas_t *t = &r->temas[i];
        if (t->var && (en == NULL || t->menzil_mm < en->menzil_mm)) {
            en = t;
        }
    }
    return en;
}

/* ---- yazı ve şekil çizimi --------------------------------------------------------------- */

static void yazi_basla(ida_ekran_resim_t *r, uint16_t x, uint16_t y, const char *metin,
                       uint8_t olcek)
{
    r->yazi_metin = metin;
    r->yazi_x = x;
    r->yazi_y = y;
    r->yazi_olcek = olcek;
    r->yazi_sutun = 0u;
    r->yazi_satir = 0u;
    r->yazi_dx = 0u;
    r->yazi_dy = 0u;
}

/* Bütçe biterse false; yazı bittiyse true. Piksel başına bütçe tüketilir. */
static bool yazi_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    while (*r->yazi_metin != '\0') {
        if (r->yazi_sutun >= 5u) {
            r->yazi_sutun = 0u;
            r->yazi_metin++;
            r->yazi_x = (uint16_t)(r->yazi_x + 6u * r->yazi_olcek);
            continue;
        }
        if (*butce == 0u) {
            return false;
        }
        char c = *r->yazi_metin;
        if (c < ' ' || c > 'Z') {
            c = ' ';
        }
        const uint8_t *g = FONT[(uint8_t)c - 0x20u];
        const bool dolu = (g[r->yazi_sutun] & (uint8_t)(1u << r->yazi_satir)) != 0u;
        const int32_t px = (int32_t)r->yazi_x +
                           (int32_t)((uint32_t)r->yazi_sutun * r->yazi_olcek + r->yazi_dx);
        const int32_t py = (int32_t)r->yazi_y +
                           (int32_t)((uint32_t)r->yazi_satir * r->yazi_olcek + r->yazi_dy);
        piksel(r, px, py, dolu ? RENK_YAZI : RENK_SIYAH);
        (*butce)--;
        r->yazi_dy++;
        if (r->yazi_dy >= r->yazi_olcek) {
            r->yazi_dy = 0u;
            r->yazi_dx++;
            if (r->yazi_dx >= r->yazi_olcek) {
                r->yazi_dx = 0u;
                r->yazi_satir++;
                if (r->yazi_satir >= 7u) {
                    r->yazi_satir = 0u;
                    r->yazi_sutun++;
                }
            }
        }
    }
    return true;
}

static bool daire_adim(ida_ekran_resim_t *r, uint16_t yaricap, uint32_t *butce)
{
    /* Orta nokta çizgi algoritması: bölme yok, 8 simetrik nokta. */
    while (r->sekil_x <= r->sekil_y) {
        if (*butce == 0u) {
            return false;
        }
        const int32_t x = r->sekil_x;
        const int32_t y = r->sekil_y;
        const int32_t px = (int32_t)MERKEZ_X;
        const int32_t py = (int32_t)MERKEZ_Y;
        piksel(r, px + x, py - y, RENK_HALKA);
        piksel(r, px - x, py - y, RENK_HALKA);
        piksel(r, px + x, py + y, RENK_HALKA);
        piksel(r, px - x, py + y, RENK_HALKA);
        piksel(r, px + y, py - x, RENK_HALKA);
        piksel(r, px - y, py - x, RENK_HALKA);
        piksel(r, px + y, py + x, RENK_HALKA);
        piksel(r, px - y, py + x, RENK_HALKA);
        *butce = *butce > 8u ? *butce - 8u : 0u;
        r->sekil_x++;
        if (r->cizgi_hata < 0) {
            r->cizgi_hata += 2 * r->sekil_x + 1;
        } else {
            r->sekil_y--;
            r->cizgi_hata += 2 * (r->sekil_x - r->sekil_y) + 1;
        }
        (void)yaricap;
    }
    return true;
}

static void cizgi_pikseli(ida_ekran_resim_t *r, int32_t x, int32_t y)
{
    if (x < 0 || y < 0 || x >= (int32_t)EKRAN_W || y >= (int32_t)EKRAN_H ||
        r->cizgi_yedek_adet >= IDA_EKRAN_CIZGI_YEDEK) {
        return;
    }
    const uint32_t yer = (uint32_t)y * EKRAN_W + (uint32_t)x;
    r->cizgi_yer[r->cizgi_yedek_adet] = yer;
    r->cizgi_renk[r->cizgi_yedek_adet] = r->tampon[yer];
    r->cizgi_yedek_adet++;
    r->tampon[yer] = RENK_YAZI;
}

static bool cizgi_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    /* Tam Bresenham: `cizgi_dx`/`cizgi_dy` mutlak, yön `cizgi_sx`/`cizgi_sy`. Dört çeyrekte de
       uç noktaya ulaşır. `cizgi_adim_kalan` yapısal güvencedir: bir çizgi en çok
       max(|dx|, |dy|) + 1 piksel sürer; hata olsa bile döngü sonsuza gitmez. */
    const int32_t ady = -(int32_t)r->cizgi_dy;
    for (;;) {
        if (*butce == 0u) {
            return false;
        }
        cizgi_pikseli(r, (int32_t)MERKEZ_X + r->sekil_x, (int32_t)MERKEZ_Y - r->sekil_y);
        (*butce)--;
        if (r->sekil_x == (int16_t)((int32_t)r->cizgi_dx * r->cizgi_sx) &&
            r->sekil_y == (int16_t)((int32_t)r->cizgi_dy * r->cizgi_sy)) {
            return true;
        }
        if (r->cizgi_adim_kalan == 0u) {
            /* Ulaşılmadıysa uç noktaya atla (beklenmez; yalnız güvence). */
            r->sekil_x = (int16_t)((int32_t)r->cizgi_dx * r->cizgi_sx);
            r->sekil_y = (int16_t)((int32_t)r->cizgi_dy * r->cizgi_sy);
            return true;
        }
        r->cizgi_adim_kalan--;
        const int32_t e2 = 2 * r->cizgi_hata;
        if (e2 >= ady) {
            r->cizgi_hata += ady;
            r->sekil_x = (int16_t)(r->sekil_x + r->cizgi_sx);
        }
        if (e2 <= (int32_t)r->cizgi_dx) {
            r->cizgi_hata += (int32_t)r->cizgi_dx;
            r->sekil_y = (int16_t)(r->sekil_y + r->cizgi_sy);
        }
    }
}

static bool isaret_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    while (r->isaret_i < 17u) {
        if (*butce == 0u) {
            return false;
        }
        const int32_t dx = ISARET_NOKTA[r->isaret_i][0];
        const int32_t dy = ISARET_NOKTA[r->isaret_i][1];
        piksel(r, (int32_t)r->isaret_x + dx, (int32_t)r->isaret_y - dy, RENK_TEMAS);
        r->isaret_i++;
        (*butce)--;
    }
    return true;
}

/* ---- tarama çizgisi ve temas işareti yedeği --------------------------------------------- */

/* Çizgiyi, çizilirken saklanan renkleri geri koyarak siler (aynı piksel kümesi; artık kalmaz). */
static void cizgi_geri(ida_ekran_resim_t *r)
{
    while (r->cizgi_yedek_adet > 0u) {
        r->cizgi_yedek_adet--;
        r->tampon[r->cizgi_yer[r->cizgi_yedek_adet]] = r->cizgi_renk[r->cizgi_yedek_adet];
    }
}

static void isaret_yedek_al(ida_ekran_resim_t *r, int16_t x, int16_t y)
{
    for (int32_t dy = -ISARET_YARICAP; dy <= ISARET_YARICAP; dy++) {
        for (int32_t dx = -ISARET_YARICAP; dx <= ISARET_YARICAP; dx++) {
            const int32_t px = (int32_t)x + dx;
            const int32_t py = (int32_t)y + dy;
            uint16_t v = 0u;
            if (px >= 0 && py >= 0 && px < (int32_t)EKRAN_W && py < (int32_t)EKRAN_H) {
                v = r->tampon[(uint32_t)py * EKRAN_W + (uint32_t)px];
            }
            r->isaret_yedek[(uint32_t)(dy + ISARET_YARICAP) * 13u +
                            (uint32_t)(dx + ISARET_YARICAP)] = v;
        }
    }
    r->isaret_x = x;
    r->isaret_y = y;
    r->isaret_var = true;
}

static void isaret_yedek_geri(ida_ekran_resim_t *r)
{
    if (!r->isaret_var) {
        return;
    }
    for (int32_t dy = -ISARET_YARICAP; dy <= ISARET_YARICAP; dy++) {
        for (int32_t dx = -ISARET_YARICAP; dx <= ISARET_YARICAP; dx++) {
            const int32_t px = (int32_t)r->isaret_x + dx;
            const int32_t py = (int32_t)r->isaret_y + dy;
            if (px >= 0 && py >= 0 && px < (int32_t)EKRAN_W && py < (int32_t)EKRAN_H) {
                r->tampon[(uint32_t)py * EKRAN_W + (uint32_t)px] =
                    r->isaret_yedek[(uint32_t)(dy + ISARET_YARICAP) * 13u +
                                    (uint32_t)(dx + ISARET_YARICAP)];
            }
        }
    }
    r->isaret_var = false;
}

/* ---- kaplama (adım listesi) -------------------------------------------------------------- */

static void kap_ekle(ida_ekran_resim_t *r, ida_kap_tur_t tur, uint16_t a, uint16_t b,
                     uint16_t c, const char *metin)
{
    if (r->kaplama_sayi >= IDA_EKRAN_KAPLAMA_ADIM) {
        return;
    }
    ida_kap_adim_t *s = &r->kaplama[r->kaplama_sayi++];
    s->tur = (uint8_t)tur;
    s->a = a;
    s->b = b;
    s->c = c;
    s->metin = metin;
}

/* Metni iki yandan boslukla sabit genislige getirir: satir her yenilemede ayni alani boyar. */
static void sabit_genislik(char *s, uint32_t genislik)
{
    const uint32_t n = metin_uzunluk(s);
    if (n >= genislik) {
        return;
    }
    const uint32_t sol = (genislik - n) / 2u;
    memmove(s + sol, s, n);
    memset(s, ' ', sol);
    memset(s + sol + n, ' ', genislik - sol - n);
    s[genislik] = '\0';
}

#define ALT_GENISLIK   17u
#define TEMAS_GENISLIK 15u
#define ETIKET_GENISLIK 7u

static void alt_serit_kur(ida_ekran_resim_t *r)
{
    const ida_ekran_durum_t *d = &r->durum;
    char *p;
    (void)yaz_str(r->alt[0], d->baglanti == 2u ? "LINK:RUN" : (d->baglanti == 1u ? "LINK:IDLE"
                                                                                : "LINK:YOK"));
    p = yaz_str(r->alt[1], "SATIR:");
    (void)yaz_u32(p, d->satir_hz);
    p = yaz_str(r->alt[2], "ATLANAN:");
    (void)yaz_u32(p, r->atlanan + d->atlanan);
    if (d->ping1d_var) {
        p = yaz_str(r->alt[3], "DIP:");
        p = yaz_metre(p, (uint32_t)d->ping1d_cm * 10u);
        (void)yaz_str(p, "M");
    } else {
        (void)yaz_str(r->alt[3], "DIP:--");
    }
    for (uint32_t i = 0u; i < 4u; i++) {
        sabit_genislik(r->alt[i], ALT_GENISLIK);
    }
}

static void temas_yazi_kur(ida_ekran_resim_t *r, const ida_ekran_temas_t *t)
{
    char *p;
    (void)yaz_str(r->temas_yazi[0], "TEMAS");
    p = yaz_str(r->temas_yazi[1], "KERTERIZ:");
    (void)yaz_u32(p, t->kerteriz_derece);
    p = yaz_str(r->temas_yazi[2], "MENZIL:");
    p = yaz_metre(p, t->menzil_mm);
    (void)yaz_str(p, "M");
    sabit_genislik(r->temas_yazi[0], 5u);
    sabit_genislik(r->temas_yazi[1], TEMAS_GENISLIK);
    sabit_genislik(r->temas_yazi[2], TEMAS_GENISLIK);
}

static void temas_yazi_ekle(ida_ekran_resim_t *r)
{
    kap_ekle(r, IDA_KAP_YAZI, metin_orta_x(r->temas_yazi[0], 2u), 30u, 2u, r->temas_yazi[0]);
    kap_ekle(r, IDA_KAP_YAZI, metin_orta_x(r->temas_yazi[1], 1u), 54u, 1u, r->temas_yazi[1]);
    kap_ekle(r, IDA_KAP_YAZI, metin_orta_x(r->temas_yazi[2], 1u), 66u, 1u, r->temas_yazi[2]);
}

/* Temas kalmadiysa onceki TEMAS satirlari bosluklarla silinir (eski temas gosterilmez). */
static void temas_yazi_sil(ida_ekran_resim_t *r)
{
    if (!r->temas_yazili) {
        return;
    }
    r->temas_yazi[0][0] = '\0';
    r->temas_yazi[1][0] = '\0';
    r->temas_yazi[2][0] = '\0';
    sabit_genislik(r->temas_yazi[0], 5u);
    sabit_genislik(r->temas_yazi[1], TEMAS_GENISLIK);
    sabit_genislik(r->temas_yazi[2], TEMAS_GENISLIK);
    temas_yazi_ekle(r);
    r->temas_yazili = false;
}

/* `tam`: halkalar, etiketler ve yazılar da yenilenir; değilse yalnız çizgi ve temas işareti. */
static void kaplama_kur(ida_ekran_resim_t *r, bool tam)
{
    r->kaplama_sayi = 0u;
    r->kaplama_indis = 0u;
    r->adim_basladi = false;

    /* Çizim sırasının tersiyle geri al: önce işaret, sonra çizgi. */
    isaret_yedek_geri(r);
    cizgi_geri(r);
    if (r->cizgi_gerek) {
        r->cizgi_aci = r->son_satir.angle_grad;
        r->cizgi_var = r->son_satir.n_samples != 0u;
        r->cizgi_gerek = false;
    }

    if (tam) {
        const char *h = "C=1500 M/S";
        kap_ekle(r, IDA_KAP_YAZI, metin_orta_x(h, 1u), 14u, 1u, h);
    }

    if (r->veri_yok) {
        if (tam) {
            const char *h = "VERI YOK";
            kap_ekle(r, IDA_KAP_YAZI, metin_orta_x(h, 3u), 150u, 3u, h);
            r->veri_yok_yazili = true;
            temas_yazi_sil(r);
        }
    } else {
        if (tam && r->veri_yok_yazili) {
            const char *h = "        ";
            kap_ekle(r, IDA_KAP_YAZI, metin_orta_x(h, 3u), 150u, 3u, h);
            r->veri_yok_yazili = false;
        }
        if (tam && r->harita_dolu) {
            static const uint16_t oran[4] = {1u, 2u, 3u, 4u};
            for (uint32_t i = 0u; i < 4u; i++) {
                const uint16_t yaricap = (uint16_t)((HARITA_R * oran[i]) / 4u);
                kap_ekle(r, IDA_KAP_DAIRE, yaricap, 0u, 0u, NULL);
            }
            if (r->son_satir_menzil_mm != 0u) {
                for (uint32_t i = 0u; i < 4u; i++) {
                    const uint32_t mm = r->son_satir_menzil_mm * oran[i] / 4u;
                    char *p = yaz_metre(r->etiket[i], mm);
                    *p++ = 'M';
                    *p = '\0';
                    sabit_genislik(r->etiket[i], ETIKET_GENISLIK);
                    const uint16_t yaricap = (uint16_t)((HARITA_R * oran[i]) / 4u);
                    kap_ekle(r, IDA_KAP_YAZI, (uint16_t)(MERKEZ_X + yaricap + 3u),
                             (uint16_t)(MERKEZ_Y - 4), 1u, r->etiket[i]);
                }
            }
        }
        if (r->cizgi_var && r->harita_dolu) {
            const uint32_t aci = (uint32_t)r->cizgi_aci << 16;
            const int32_t sx = sin_q15(aci);
            const int32_t cc = cos_q15(aci);
            const int16_t dx = (int16_t)dikey_bilesen((int32_t)HARITA_R, sx);
            const int16_t dy = (int16_t)dikey_bilesen((int32_t)HARITA_R, cc);
            kap_ekle(r, IDA_KAP_CAKTI, (uint16_t)dx, (uint16_t)dy, 0u, NULL);
        }
        const ida_ekran_temas_t *t = temas_en_yakin(r);
        if (t != NULL && r->harita_dolu) {
            uint32_t aci = (uint32_t)t->kerteriz_derece * 400u / 360u;
            if (aci >= 400u) {
                aci -= 400u;
            }
            const uint32_t tq = aci << 16;
            const int32_t sx = sin_q15(tq);
            const int32_t cc = cos_q15(tq);
            const int32_t rp = (int32_t)((uint64_t)t->menzil_mm * HARITA_R /
                                         (r->son_satir_menzil_mm != 0u
                                              ? (uint64_t)r->son_satir_menzil_mm
                                              : 1u));
            const int16_t mx = (int16_t)((int32_t)MERKEZ_X + dikey_bilesen(rp, sx));
            const int16_t my = (int16_t)((int32_t)MERKEZ_Y - dikey_bilesen(rp, cc));
            kap_ekle(r, IDA_KAP_ISARET, (uint16_t)mx, (uint16_t)my, 0u, NULL);
            if (tam) {
                temas_yazi_kur(r, t);
                temas_yazi_ekle(r);
                r->temas_yazili = true;
            }
        } else if (tam) {
            temas_yazi_sil(r);
        }
    }

    if (tam) {
        alt_serit_kur(r);
        for (uint32_t i = 0u; i < 4u; i++) {
            kap_ekle(r, IDA_KAP_YAZI, metin_orta_x(r->alt[i], 1u),
                     (uint16_t)(396u + 10u * i), 1u, r->alt[i]);
        }
    }
    r->kaplama_aktif = true;
}

static bool kaplama_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    while (r->kaplama_indis < r->kaplama_sayi) {
        const ida_kap_adim_t *a = &r->kaplama[r->kaplama_indis];
        bool bitti = false;
        if (!r->adim_basladi) {
            switch (a->tur) {
            case IDA_KAP_DAIRE:
                r->sekil_x = 0;
                r->sekil_y = (int16_t)a->a;
                r->cizgi_hata = 1 - (int32_t)a->a;
                break;
            case IDA_KAP_YAZI:
                yazi_basla(r, a->a, a->b, a->metin, (uint8_t)a->c);
                break;
            case IDA_KAP_CAKTI: {
                const int32_t hx = (int16_t)a->a;
                const int32_t hy = (int16_t)a->b;
                r->sekil_x = 0;
                r->sekil_y = 0;
                r->cizgi_dx = (uint16_t)(hx < 0 ? -hx : hx);
                r->cizgi_dy = (uint16_t)(hy < 0 ? -hy : hy);
                r->cizgi_sx = (int8_t)(hx < 0 ? -1 : 1);
                r->cizgi_sy = (int8_t)(hy < 0 ? -1 : 1);
                r->cizgi_hata = (int32_t)r->cizgi_dx - (int32_t)r->cizgi_dy;
                r->cizgi_adim_kalan =
                    (uint16_t)(r->cizgi_dx > r->cizgi_dy ? r->cizgi_dx : r->cizgi_dy);
                break;
            }
            case IDA_KAP_ISARET:
                isaret_yedek_al(r, (int16_t)a->a, (int16_t)a->b);
                r->isaret_i = 0u;
                break;
            default:
                break;
            }
            r->adim_basladi = true;
        }
        switch (a->tur) {
        case IDA_KAP_DAIRE:
            bitti = daire_adim(r, a->a, butce);
            break;
        case IDA_KAP_YAZI:
            bitti = yazi_adim(r, butce);
            break;
        case IDA_KAP_CAKTI:
            bitti = cizgi_adim(r, butce);
            break;
        case IDA_KAP_ISARET:
            bitti = isaret_adim(r, butce);
            break;
        default:
            bitti = true;
            break;
        }
        if (!bitti) {
            return false;
        }
        r->adim_basladi = false;
        r->kaplama_indis++;
    }
    return true;
}

/* ---- satır dilimi ----------------------------------------------------------------------- */

static void kuyruk_ilerle(ida_ekran_resim_t *r)
{
    r->kuyruk_bas = (uint8_t)((r->kuyruk_bas + 1u) % IDA_EKRAN_KUYRUK);
    r->kuyruk_adet--;
}

static void satir_basla(ida_ekran_resim_t *r)
{
    /* Satır kuyruktan çizim başında alınır: yuva hemen boşalır, çizim `son_satir` kopyasından
       sürer. Böylece halka doluyken gelen satır, çizilmekte olan satırın verisini ezemez ve
       satır sonunda ikinci bir satır sayılmadan düşmez. */
    const ida_ekran_satir_t *s = &r->kuyruk[r->kuyruk_bas];
    r->son_satir = *s;
    kuyruk_ilerle(r);
    s = &r->son_satir;
    r->son_satir_menzil_mm = ida_ekran_menzil_mm(s->n_samples, s->sample_period);

    uint16_t adim = 1u;
    if (r->son_aci_var) {
        adim = (uint16_t)((s->angle_grad + 400u - r->son_aci) % 400u);
        if (adim == 0u || adim > 20u) {
            adim = 1u;
        }
    }
    r->son_aci = s->angle_grad;
    r->son_aci_var = true;

    r->sat_n = s->n_samples;
    r->sat_sp = s->sample_period;
    r->sat_aci_grad = s->angle_grad;
    r->sat_adim_q16 = (uint32_t)adim << 16;
    const uint32_t aci_q16 = (uint32_t)s->angle_grad << 16;
    r->sat_bas_q16 = (aci_q16 + (400u << 16) - r->sat_adim_q16 / 2u) % (400u << 16);
    r->sat_p = 0u;
    r->sat_a = 0u;
    r->sat_alt = 0u;
    r->satir_aktif = true;

    /* Dilim, işaret ve çizgi altındaki pikselleri değiştirebilir: önce ikisi geri alınır;
       yoksa sonraki silme eski (bayat) pikselleri geri koyardı. */
    isaret_yedek_geri(r);
    cizgi_geri(r);

    temas_satir_isle(r, s);
}

static bool satir_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    while (r->sat_p < HARITA_R) {
        if (r->sat_alt == 0u) {
            uint32_t alt = ((uint32_t)r->sat_p * (r->sat_adim_q16 >> 16) * 24u + 999u) / 1000u;
            if (alt == 0u) {
                alt = 1u;
            }
            if (alt > 64u) {
                alt = 64u;
            }
            r->sat_alt = (uint16_t)alt;
            const uint32_t delta = r->sat_adim_q16 / alt;
            r->sat_ds = sin_q15(delta);
            r->sat_dc = cos_q15(delta);
            r->sat_s = sin_q15(r->sat_bas_q16);
            r->sat_c = cos_q15(r->sat_bas_q16);
            /* Bu yarıçap pikseline düşen BÜTÜN örneklerin en büyüğü: tek örnek seçmek dar
               yankıları atlıyor, duvarı kesik gösteriyordu. */
            uint32_t i = (uint32_t)r->sat_p * r->sat_n / HARITA_R;
            if (i >= r->sat_n) {
                i = (uint32_t)r->sat_n - 1u;
            }
            uint32_t uc = ((uint32_t)r->sat_p + 1u) * r->sat_n / HARITA_R;
            if (uc > r->sat_n) {
                uc = r->sat_n;
            }
            uint8_t tepe = r->son_satir.data[i];
            for (uint32_t k = i + 1u; k < uc; k++) {
                if (r->son_satir.data[k] > tepe) {
                    tepe = r->son_satir.data[k];
                }
            }
            r->sat_i = (uint16_t)i;
            const bool halka = r->sat_p == HARITA_R / 4u || r->sat_p == HARITA_R / 2u ||
                               r->sat_p == (3u * HARITA_R) / 4u;
            r->sat_renk = halka ? RENK_HALKA : r->palet[tepe];
            r->sat_a = 0u;
        }
        while (r->sat_a <= r->sat_alt) {
            if (*butce == 0u) {
                return false;
            }
            const int32_t x =
                (int32_t)MERKEZ_X + dikey_bilesen((int32_t)r->sat_p, r->sat_s);
            const int32_t y =
                (int32_t)MERKEZ_Y - dikey_bilesen((int32_t)r->sat_p, r->sat_c);
            piksel(r, x, y, r->sat_renk);
            (*butce)--;
            r->sat_a++;
            if (r->sat_a <= r->sat_alt) {
                const int32_t ns =
                    (int32_t)(((int64_t)r->sat_s * r->sat_dc + (int64_t)r->sat_c * r->sat_ds) >>
                              15);
                const int32_t nc =
                    (int32_t)(((int64_t)r->sat_c * r->sat_dc - (int64_t)r->sat_s * r->sat_ds) >>
                              15);
                r->sat_s = ns;
                r->sat_c = nc;
            }
        }
        r->sat_p++;
        r->sat_alt = 0u;
    }
    return true;
}

static void satir_bitir(ida_ekran_resim_t *r)
{
    /* Kuyruk satır başında boşaltıldı; burada ikinci bir satır düşmez. */
    r->satir_aktif = false;
    r->cizilen++;
    if (!r->harita_dolu) {
        r->harita_dolu = true;
        r->kaplama_gerek = true;
        r->tam_yapildi = false; /* ilk harita: halkalar ve etiketler hemen */
    }
    r->cizgi_gerek = true;
}

static bool temizle_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    while (r->temiz_y < 2u * HARITA_R) {
        while (r->temiz_x < 2u * HARITA_R) {
            if (*butce == 0u) {
                return false;
            }
            const int32_t x = (int32_t)MERKEZ_X - (int32_t)HARITA_R + r->temiz_x;
            const int32_t y = (int32_t)MERKEZ_Y - (int32_t)HARITA_R + r->temiz_y;
            piksel(r, x, y, r->palet[0]);
            (*butce)--;
            r->temiz_x++;
        }
        r->temiz_x = 0u;
        r->temiz_y++;
    }
    return true;
}

/* ---- genel arayüz ----------------------------------------------------------------------- */

void ida_ekran_resim_kur(ida_ekran_resim_t *r, uint16_t *tampon)
{
    memset(r, 0, sizeof *r);
    r->tampon = tampon;
    palet_kur(r);
    for (uint32_t i = 0u; i < IDA_EKRAN_PIKSEL_SAYI; i++) {
        tampon[i] = RENK_SIYAH;
    }
    r->kaplama_gerek = true;
}

bool ida_ekran_resim_satir_ekle(ida_ekran_resim_t *r, const ida_ping360_t *satir,
                                uint64_t simdi_us)
{
    if (satir == NULL || satir->n_samples == 0u ||
        satir->n_samples > IDA_PING360_MAX_SAMPLES ||
        satir->angle_grad >= IDA_PING360_ANGLE_COUNT || satir->sample_period == 0u) {
        r->gecersiz++;
        return false;
    }
    if (r->kuyruk_adet >= IDA_EKRAN_KUYRUK) {
        kuyruk_ilerle(r); /* en eski satır düşer */
        r->atlanan++;
    }
    ida_ekran_satir_t *s =
        &r->kuyruk[(uint32_t)(r->kuyruk_bas + r->kuyruk_adet) % IDA_EKRAN_KUYRUK];
    s->angle_grad = satir->angle_grad;
    s->n_samples = satir->n_samples;
    s->sample_period = satir->sample_period;
    memcpy(s->data, satir->data, satir->n_samples);
    r->kuyruk_adet++;
    r->alinan++;
    r->son_satir_us = simdi_us;
    r->zaman_basladi = true;
    if (r->veri_yok) {
        /* Veri yeniden başladı: süren harita temizliği bitirilir, sonra yeni satırlar çizilir
           (eski harita yeni veriyle karışmasın). */
        r->veri_yok = false;
        r->harita_dolu = false;
        r->cizgi_var = false;
        r->kaplama_gerek = true;
        r->tam_yapildi = false;
    }
    return true;
}

void ida_ekran_resim_durum(ida_ekran_resim_t *r, const ida_ekran_durum_t *d)
{
    if (r->durum.baglanti != d->baglanti || r->durum.satir_hz != d->satir_hz ||
        r->durum.atlanan != d->atlanan || r->durum.ping1d_var != d->ping1d_var ||
        r->durum.ping1d_cm != d->ping1d_cm) {
        r->durum = *d;
        r->durum_degisti = true;
    }
}

uint32_t ida_ekran_resim_adim(ida_ekran_resim_t *r, uint32_t butce_piksel, uint64_t simdi_us)
{
    if (!r->zaman_basladi) {
        r->son_satir_us = simdi_us;
        r->zaman_basladi = true;
    }
    if (!r->veri_yok && simdi_us - r->son_satir_us > VERI_YOK_US) {
        r->veri_yok = true;
        aday_kapat(r);
        temaslari_sil(r);
        r->kaplama_gerek = true;
        if (r->harita_dolu) {
            r->temizle_aktif = true;
            r->temiz_x = 0u;
            r->temiz_y = 0u;
        }
        isaret_yedek_geri(r);
        cizgi_geri(r);
        r->tam_yapildi = false; /* VERI YOK hemen yazılır */
    }

    uint32_t butce = butce_piksel;
    uint32_t sonuc;
    for (;;) {
        if (r->temizle_aktif) {
            if (temizle_adim(r, &butce)) {
                r->temizle_aktif = false;
                r->harita_dolu = false;
                r->cizgi_var = false;
            }
            if (butce == 0u) {
                sonuc = 1u;
                break;
            }
            continue;
        }
        if (r->satir_aktif) {
            if (satir_adim(r, &butce)) {
                satir_bitir(r);
            }
            if (butce == 0u) {
                sonuc = 1u;
                break;
            }
            continue;
        }
        if (r->kaplama_aktif) {
            if (kaplama_adim(r, &butce)) {
                r->kaplama_aktif = false; /* istek bayrağı kurulurken temizlendi */
            }
            if (butce == 0u) {
                sonuc = 1u;
                break;
            }
            continue;
        }
        /* Tam kaplama aralığı dolduysa ya da zorlandıysa tam; değilse satır sonrası hafif. */
        const bool tam_zamani =
            !r->tam_yapildi || simdi_us - r->son_tam_us >= IDA_EKRAN_TAM_ARALIK_US;
        if ((r->kaplama_gerek && tam_zamani) || r->cizgi_gerek) {
            if (tam_zamani) {
                r->kaplama_gerek = false;
                r->tam_yapildi = true;
                r->son_tam_us = simdi_us;
            }
            kaplama_kur(r, tam_zamani);
            continue;
        }
        if (r->kuyruk_adet > 0u) {
            satir_basla(r);
            continue;
        }
        if (r->durum_degisti) {
            r->durum_degisti = false;
            r->kaplama_gerek = true;
            continue;
        }
        sonuc = 0u;
        break;
    }
    r->harcanan_piksel += butce_piksel - butce;
    return sonuc;
}

bool ida_ekran_resim_temas(const ida_ekran_resim_t *r, uint16_t *kerteriz_derece,
                           uint32_t *menzil_mm)
{
    const ida_ekran_temas_t *t = temas_en_yakin(r);
    if (t == NULL) {
        return false;
    }
    if (kerteriz_derece != NULL) {
        *kerteriz_derece = t->kerteriz_derece;
    }
    if (menzil_mm != NULL) {
        *menzil_mm = t->menzil_mm;
    }
    return true;
}

uint32_t ida_ekran_resim_alinan(const ida_ekran_resim_t *r)
{
    return r->alinan;
}

uint32_t ida_ekran_resim_atlanan(const ida_ekran_resim_t *r)
{
    return r->atlanan;
}

uint32_t ida_ekran_menzil_mm(uint16_t n_samples, uint16_t sample_period)
{
    if (n_samples == 0u || sample_period == 0u) {
        return 0u;
    }
    return (uint32_t)(((uint64_t)n_samples * sample_period * 18750u) / 1000000u);
}

uint16_t ida_ekran_kerteriz(uint16_t angle_grad)
{
    const uint32_t d = ((uint32_t)angle_grad % IDA_PING360_ANGLE_COUNT) * 360u;
    return (uint16_t)((d + IDA_PING360_ANGLE_COUNT / 2u) / IDA_PING360_ANGLE_COUNT);
}
