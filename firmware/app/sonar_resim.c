/*
 * sonar_resim.c — kart ekranındaki Ping360 sonar haritasının donanımsız çizimi
 * (W5-kart-ekran / W5-kart-ekran-2).
 *
 * Yalnız gösterim: hiçbir modüle çıktı vermez, `ida_link` gönderim işlevi çağırmaz,
 * `ida_in_t`/`ida_out_t` yazmaz. Girdi `const` okunur; satırlar kendi halkasına kopyalanır.
 *
 * ISO C17; donanım ve HAL başlığı yok. Kayan nokta yok: açı, kama tarama, açısal ara
 * değerleme ve menzil hesabı tamsayıdır (Q15/Q16 sabit nokta). Sinüs tablosu 1 gradyanda
 * bir örneklenir, arada doğrusal karıştırılır.
 *
 * Çizim artımlıdır: `ida_ekran_resim_adim` en çok verilen piksel bütçesi kadar iş yapar.
 * Her gelen satır, bir önceki satırla arasındaki açı dilimini (kama) yatay tarama çizgisi
 * rasterleştirmesiyle boşluksuz doldurur; ardışık satırlar arasında açısal ara değerleme
 * ve yerel radyal hizalama uygulanarak basamaklı duvar görünümü giderilir. Kaplama (bantlar,
 * 45° etiketleri, tarama çizgisi + kısa sönen iz, temas halkası) yalnız değişen ya da
 * üstünden geçilen bölgede yenilenir.
 *
 * TEMAS eşikleri ayarlanmadı; ilk tahmindir.
 */
#include "sonar_resim.h"

#include <string.h>

#define EKRAN_W  IDA_EKRAN_GENISLIK
#define EKRAN_H  IDA_EKRAN_YUKSEKLIK
#define MERKEZ_X 240u
#define MERKEZ_Y 240u
#define HARITA_R IDA_EKRAN_HARITA_R /* 168 px; dörde tam bölünür (halkalar 42, 84, 126, 168) */

/* ---- renkler (RGB565; ayırıcı kaplama renkleri 32 kademeli paletle çakışmaz) ------------ */

#define RENK_ARKA        0x0064u /* çok koyu lacivert (0, 12, 32) = SONAR_PALET_32[0]      */
#define RENK_HALKA       0x1A0Cu /* soluk ince menzil halkası (24, 64, 96)                 */
#define RENK_DIS_HALKA   0x3372u /* dış harita çerçevesi ve eksen çentikleri (48, 108, 144)*/
#define RENK_PRUVA_OKU   0x7EBCu /* 0° pruva çentiği (120, 212, 224)                       */
#define RENK_ETIKET      0x5392u /* 45° ışını boyunca soluk menzil etiketi (82, 113, 148)  */
#define RENK_CIZGI       0x8FFFu /* parlak ince tarama çizgisi (136, 255, 255) — benzersiz */
#define RENK_TEMAS       0xFAA6u /* sade temas halkası (255, 84, 48) — benzersiz           */
#define RENK_TEMAS_YAZI  0xFF59u /* temas kerteriz/menzil yazısı (255, 232, 200) — benzersiz*/
#define RENK_TEMAS_GOLGE 0x0021u /* temas yazısı 1 px gölgesi (0, 4, 8) — benzersiz        */
#define RENK_YAZI_BASLIK 0x859Au /* bant başlık / ikincil metin (128, 176, 208)            */
#define RENK_YAZI_DEGER  0xF7DFu /* bant değer metni (240, 248, 255)                       */
#define RENK_DURUM_AKTIF 0x4755u /* oturum AKTIF (64, 232, 168)                            */
#define RENK_DURUM_IDLE  0xFE08u /* oturum IDLE (248, 192, 64)                             */
#define RENK_DURUM_YOK   0xFB4Cu /* bağlantı / veri yok vurgusu (248, 104, 96)             */

/* ---- yerleşim ve bütçe sabitleri (tüm yazılar merkez (240,240), r ≤ 228 px içinde) ------ */

#define UST_SATIR1_Y      32u  /* bağlantı durumu (ölçek 1, y=32..38, r_max ≈ 213,5 px)    */
#define UST_SATIR2_Y      44u  /* menzil ölçeği (ölçek 2, y=44..57, r_max ≈ 211,3 px)      */
#define ALT_SATIR1_Y      417u /* dip mesafesi (ölçek 2, y=417..430, r_max ≈ 201,5 px)     */
#define ALT_SATIR2_Y      437u /* satır/atlanan sayacı (ölçek 1, y=437..443, r_max ≈ 210,1)*/
#define UST_GENISLIK_1    16u
#define UST_GENISLIK_2    13u
#define ALT_GENISLIK_1    11u
#define ALT_GENISLIK_2    18u
#define ETIKET_DIS_GEN    6u

#define VERI_YOK_Y1       220u /* "VERI YOK" (ölçek 3, 21 px yüksek)                       */
#define VERI_YOK_Y2       248u /* "SONAR BEKLENIYOR" (ölçek 1, 7 px yüksek)                */

/* VERI YOK temizleme bölgesi: üst (y≤57) ve alt (y≥417) bantlara dokunmadan dış halka,
   çentikler ve 45° dış menzil etiketini (r ≤ 212 px) tamamen temizler (B10). */
#define TEMIZ_Y_BAS       62u
#define TEMIZ_Y_SON       414u
#define TEMIZ_YARICAP     212u

/* satir_basla işinin (kopya + 1 200 örnek kutulama + kayma + temas) bütçe karşılığı (B8). */
#define SATIR_BASLA_MALIYET 120u

/* Açısal ara değerleme yerel radyal hizalama sabitleri. */
#define KAYMA_ESIK        72u /* duvar / cisim tepesi eşiği (0–255)                        */
#define KAYMA_KOR_BIN     16u /* yakın alan dönüştürücü çınlaması sabit kalır              */
#define KAYMA_AZAMI_FARK  16  /* tek kamada izin verilen en büyük radyal kayma (px)        */
#define KAYMA_TEPE_AZAMI  4u

/* Tarama izi: merkezde yığılma olmaması için sönen iz r ≥ 14 px'ten başlar. */
#define IZ_IC_BASLANGIC   14u

/* ---- temas eşikleri (ayarlanmadı / tahmin) ---------------------------------------------- */

#define TEMAS_KOR_MM              150u /* kör mesafe: bundan yakın yankı sayılmaz          */
#define TEMAS_ESIK                90u  /* güçlü yankı eşiği, genlik 0–255                  */
#define TEMAS_KUME_ORNEK          6u   /* menzilde dar küme: en çok bu kadar ardışık örnek */
#define TEMAS_ARKA_ORNEK          8u   /* kümenin iki yanındaki arka plan penceresi        */
#define TEMAS_ARKA_ESIK           40u  /* tepe, iki yandaki arka plandan en az bu kadar    */
#define TEMAS_ACI_BOSLUK          8u   /* ardışık satırlar arasında en çok gradyan boşluğu */
#define TEMAS_MENZIL_TOL_MM       250u /* aynı aday sayılan menzil farkı                   */
#define TEMAS_KERTERIZ_TOL_DERECE 12u  /* aynı temas sayılan kerteriz farkı                */
#define TEMAS_AZAMI_GRAD          16u  /* bundan uzun aday düz duvardır: temas sayılmaz    */
#define TEMAS_ASGARI_SATIR        2u   /* en az bu kadar satırda görülmeli                 */
#define TEMAS_TUR_GRAD            400u /* bir tam turda görülmeyen temas silinir           */
#define VERI_YOK_US               2000000u /* 2 s veri gelmezse VERI YOK                   */

/* ---- 32 kademeli sonar şiddet paleti (koyu lacivert -> camgöbeği -> sarı -> beyaz) ------ */

static const uint16_t SONAR_PALET_32[32] = {
    0x0064u, 0x0085u, 0x00C7u, 0x0109u, /*  0– 3: koyu lacivert (arka plan ve düşük gürültü) */
    0x014Bu, 0x01ADu, 0x020Fu, 0x0291u, /*  4– 7: derin deniz mavisi                         */
    0x0313u, 0x03B5u, 0x0456u, 0x0CF7u, /*  8–11: mavi-turkuaz                               */
    0x1598u, 0x1E18u, 0x2E98u, 0x3EF7u, /* 12–15: parlak camgöbeği (duvar ve yapılar)        */
    0x5735u, 0x7752u, 0x976Fu, 0xB76Cu, /* 16–19: camgöbeği-yeşil -> sarı geçiş              */
    0xD769u, 0xEF66u, 0xF765u, 0xFF65u, /* 20–23: altın sarı (güçlü yankılar)                */
    0xFF88u, 0xFF8Bu, 0xFFAEu, 0xFFB1u, /* 24–27: parlak sarı                                */
    0xFFD3u, 0xFFD5u, 0xFFF7u, 0xFFF9u, /* 28–31: sıcak beyaz (en güçlü yankı tepeleri)      */
};

/* 1 gradyanda bir sinüs, Q15 (0 … 400 gradyan; 400 = 0). */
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

/* 5 × 7 yazı tipi, sütun başına 7 bit (bit 0 üst satır); ASCII 0x20 … 0x5E.
   0x5E ('^') derece halkası (°) olarak çizilir. */
static const uint8_t FONT[63][5] = {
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
    {0x00, 0x7F, 0x41, 0x41, 0x00}, /* [ */
    {0x02, 0x04, 0x08, 0x10, 0x20}, /* \ */
    {0x00, 0x41, 0x41, 0x7F, 0x00}, /* ] */
    {0x06, 0x09, 0x09, 0x06, 0x00}, /* ^ (derece halkası °) */
};

/* Temas işareti: yarıçapı 7 px, içi boş sade halka (40 benzersiz piksel; nişan çizgisi yok). */
#define TEMAS_HALKA_SAYI 40u
static const int8_t TEMAS_HALKA[TEMAS_HALKA_SAYI][2] = {
    {0, 7},   {0, -7},  {7, 0},   {-7, 0},
    {1, 7},   {-1, 7},  {1, -7},  {-1, -7},  {7, 1},   {-7, 1},  {7, -1},  {-7, -1},
    {2, 7},   {-2, 7},  {2, -7},  {-2, -7},  {7, 2},   {-7, 2},  {7, -2},  {-7, -2},
    {3, 6},   {-3, 6},  {3, -6},  {-3, -6},  {6, 3},   {-6, 3},  {6, -3},  {-6, -3},
    {4, 6},   {-4, 6},  {4, -6},  {-4, -6},  {6, 4},   {-6, 4},  {6, -4},  {-6, -4},
    {5, 5},   {-5, 5},  {5, -5},  {-5, -5},
};

/* ---- küçük yardımcılar ------------------------------------------------------------------ */

static void piksel(ida_ekran_resim_t *r, int32_t x, int32_t y, uint16_t renk)
{
    if (x >= 0 && y >= 0 && x < (int32_t)EKRAN_W && y < (int32_t)EKRAN_H) {
        r->tampon[(uint32_t)y * EKRAN_W + (uint32_t)x] = renk;
    }
}

static bool isaret_rengi_mi(uint16_t renk)
{
    return renk == RENK_TEMAS || renk == RENK_TEMAS_YAZI || renk == RENK_TEMAS_GOLGE;
}

static uint16_t isaret_tur_rengi(uint8_t tur)
{
    if (tur == 0u) {
        return RENK_TEMAS;
    }
    if (tur == 2u) {
        return RENK_TEMAS_YAZI;
    }
    return RENK_TEMAS_GOLGE;
}

/* Yarıçap kutusu rengi: iç menzil halkalarında zayıf yankı altında soluk halka korunur. */
static uint16_t kutu_renk(const ida_ekran_resim_t *r, uint32_t rad, uint8_t tepe)
{
    if (rad == 0u) {
        return RENK_DIS_HALKA;
    }
    if (rad == 1u || rad == HARITA_R / 4u || rad == HARITA_R / 2u ||
        rad == (3u * HARITA_R) / 4u) {
        return tepe >= 56u ? r->palet[tepe] : RENK_HALKA;
    }
    return r->palet[tepe];
}

/* Tamsayı karekök (v < 262 144 için 9 sabit adım; bölme ve kayan nokta yok). */
static uint16_t isqrt32(uint32_t v)
{
    uint32_t res = 0u;
    uint32_t bit = 1u << 16;
    while (bit != 0u) {
        if (v >= res + bit) {
            v -= res + bit;
            res = (res >> 1) + bit;
        } else {
            res >>= 1;
        }
        bit >>= 2;
    }
    return (uint16_t)res;
}

static int32_t div_ceil_i32(int32_t num, int32_t den)
{
    if (num >= 0) {
        return (num + den - 1) / den;
    }
    return -((-num) / den);
}

static int32_t div_floor_i32(int32_t num, int32_t den)
{
    if (num >= 0) {
        return num / den;
    }
    return -((-num + den - 1) / den);
}

static int32_t olcek_q8(int32_t sh, uint32_t u)
{
    const int32_t prod = sh * (int32_t)u;
    if (prod >= 0) {
        return (prod + 128) / 256;
    }
    return -((-prod + 128) / 256);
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

/* p · sin/cos(Q15), en yakın piksele yuvarlanır (32 bit; 64 bit bölme çağrısı yok). */
static int32_t dikey_bilesen(int32_t p, int32_t s)
{
    const int32_t prod = p * s;
    if (prod >= 0) {
        return (prod + 16384) / 32768;
    }
    return -((-prod + 16384) / 32768);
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
    const uint16_t g = metin_genislik(s, olcek);
    if (g >= EKRAN_W) {
        return 0u;
    }
    return (uint16_t)((EKRAN_W - g) / 2u);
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

/* mm -> sıkı metre metni (başta boşluk yok): <10 m "D.DD", <100 m "DD.D", ≥100 m "DDD". */
static char *yaz_metre_sik(char *p, uint32_t mm)
{
    if (mm < 10000u) {
        const uint32_t tam = mm / 1000u;
        const uint32_t kesir = mm % 1000u;
        p = yaz_u32(p, tam);
        *p++ = '.';
        *p++ = (char)('0' + (char)(kesir / 100u));
        *p++ = (char)('0' + (char)((kesir / 10u) % 10u));
        *p = '\0';
        return p;
    }
    if (mm < 100000u) {
        const uint32_t tam = mm / 1000u;
        const uint32_t ondalik = (mm % 1000u) / 100u;
        p = yaz_u32(p, tam);
        *p++ = '.';
        *p++ = (char)('0' + (char)ondalik);
        *p = '\0';
        return p;
    }
    uint32_t tam = mm / 1000u;
    if (tam > 999u) {
        tam = 999u;
    }
    return yaz_u32(p, tam);
}

/* Metni iki yandan boşlukla sabit genişliğe getirir: bant satırı her yenilemede aynı alanı boyar. */
static void sabit_genislik(char *s, uint32_t genislik)
{
    const uint32_t n = metin_uzunluk(s);
    if (n >= genislik) {
        s[genislik] = '\0';
        return;
    }
    const uint32_t sol = (genislik - n) / 2u;
    memmove(s + sol, s, n);
    memset(s, ' ', sol);
    memset(s + sol + n, ' ', genislik - sol - n);
    s[genislik] = '\0';
}

static bool aci_aralik_kesisir(uint16_t bas, uint16_t adim, uint16_t a0, uint16_t a1)
{
    const uint32_t b0 = bas;
    const uint32_t b1 = (uint32_t)bas + adim;
    if (b1 < 400u) {
        return b0 <= a1 && b1 >= a0;
    }
    return (b0 <= a1) || ((b1 - 400u) >= a0);
}

static bool kutu_kesisir(int16_t ax0, int16_t ay0, int16_t ax1, int16_t ay1,
                         int16_t bx0, int16_t by0, int16_t bx1, int16_t by1)
{
    return ax0 <= bx1 && ax1 >= bx0 && ay0 <= by1 && ay1 >= by0;
}

static void izleri_sifirla(ida_ekran_resim_t *r)
{
    for (uint32_t s = 0u; s < IDA_EKRAN_IZ_ADET; s++) {
        r->iz_adet[s] = 0u;
        r->iz_kademe[s] = 0u;
    }
    r->iz_son_slot = (uint8_t)(IDA_EKRAN_IZ_ADET - 1u);
    r->iz_adim_i = 0u;
}

/* ---- palet ------------------------------------------------------------------------------ */

static void palet_kur(ida_ekran_resim_t *r)
{
    for (uint32_t i = 0u; i < 256u; i++) {
        r->palet[i] = SONAR_PALET_32[i >> 3];
    }
}

/* ---- temas izleme (yalnız gösterim; hiçbir modüle çıktı vermez) ------------------------- */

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
    const uint32_t kor = (TEMAS_KOR_MM * 1000u + aralik - 1u) / aralik;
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
        const uint32_t mf = t->menzil_mm > menzil_mm ? t->menzil_mm - menzil_mm
                                                     : menzil_mm - t->menzil_mm;
        if (t->var && fark <= TEMAS_KERTERIZ_TOL_DERECE && mf <= TEMAS_MENZIL_TOL_MM) {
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
    const uint16_t genislik = (uint16_t)((r->aday.son + 400u - r->aday.bas) % 400u);
    if (!r->aday.duvar && genislik <= TEMAS_AZAMI_GRAD && r->aday.satir >= TEMAS_ASGARI_SATIR) {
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
            t->var = false;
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
    const uint32_t mf = r->aday.menzil_mm > menzil ? r->aday.menzil_mm - menzil
                                                   : menzil - r->aday.menzil_mm;
    if (r->aday.var && delta <= TEMAS_ACI_BOSLUK && mf <= TEMAS_MENZIL_TOL_MM) {
        r->aday.son = aci;
        r->aday.menzil_mm = menzil;
        r->aday.satir++;
        const uint16_t genislik = (uint16_t)((r->aday.son + 400u - r->aday.bas) % 400u);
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

/* ---- artımlı yazı, şekil, tarama çizgisi + kısa iz ve temas işareti çizimi -------------- */

static void yazi_basla(ida_ekran_resim_t *r, uint16_t x, uint16_t y, const char *metin,
                       uint8_t olcek, uint16_t renk, bool saydam)
{
    r->yazi_metin = metin;
    r->yazi_x = x;
    r->yazi_y = y;
    r->yazi_olcek = olcek;
    r->yazi_renk = renk;
    r->yazi_saydam = saydam;
    r->yazi_sutun = 0u;
    r->yazi_satir = 0u;
    r->yazi_dx = 0u;
    r->yazi_dy = 0u;
}

/* Bütçe biterse false; yazı bittiyse true. Saydam kipte yalnız harf pikselleri boyanır
   (ve temas işaretinin üstüne yazılmaz); opak kipte 6 sütunluk hücre tamamen temizlenir. */
static bool yazi_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    const uint8_t sutun_sinir = r->yazi_saydam ? 5u : 6u;
    while (*r->yazi_metin != '\0') {
        if (r->yazi_sutun >= sutun_sinir) {
            r->yazi_sutun = 0u;
            r->yazi_metin++;
            r->yazi_x = (uint16_t)(r->yazi_x + 6u * (uint32_t)r->yazi_olcek);
            continue;
        }
        if (*butce == 0u) {
            return false;
        }
        bool dolu = false;
        if (r->yazi_sutun < 5u) {
            char c = *r->yazi_metin;
            if (c < ' ' || c > '^') {
                c = ' ';
            }
            const uint8_t *g = FONT[(uint8_t)c - 0x20u];
            dolu = (g[r->yazi_sutun] & (uint8_t)(1u << r->yazi_satir)) != 0u;
        }
        const int32_t px = (int32_t)r->yazi_x +
                           (int32_t)((uint32_t)r->yazi_sutun * r->yazi_olcek + r->yazi_dx);
        const int32_t py = (int32_t)r->yazi_y +
                           (int32_t)((uint32_t)r->yazi_satir * r->yazi_olcek + r->yazi_dy);
        if (!r->yazi_saydam) {
            piksel(r, px, py, dolu ? r->yazi_renk : RENK_ARKA);
        } else if (dolu && px >= 0 && py >= 0 && px < (int32_t)EKRAN_W && py < (int32_t)EKRAN_H) {
            const uint32_t yer = (uint32_t)py * EKRAN_W + (uint32_t)px;
            if (!isaret_rengi_mi(r->tampon[yer]) && r->tampon[yer] != RENK_CIZGI) {
                r->tampon[yer] = r->yazi_renk;
            }
        }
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

static bool dikdortgen_adim(ida_ekran_resim_t *r, uint16_t x0, uint16_t y0, uint16_t gen,
                            uint16_t yuk, uint16_t renk, bool koru, uint32_t *butce)
{
    while (r->dik_y < yuk) {
        while (r->dik_x < gen) {
            if (*butce == 0u) {
                return false;
            }
            const int32_t px = (int32_t)x0 + (int32_t)r->dik_x;
            const int32_t py = (int32_t)y0 + (int32_t)r->dik_y;
            if (px >= 0 && py >= 0 && px < (int32_t)EKRAN_W && py < (int32_t)EKRAN_H) {
                const uint32_t yer = (uint32_t)py * EKRAN_W + (uint32_t)px;
                if (!koru || (!isaret_rengi_mi(r->tampon[yer]) && r->tampon[yer] != RENK_CIZGI)) {
                    r->tampon[yer] = renk;
                }
            }
            (*butce)--;
            r->dik_x++;
        }
        r->dik_x = 0u;
        r->dik_y++;
    }
    return true;
}

static bool daire_adim(ida_ekran_resim_t *r, uint16_t renk, uint32_t *butce)
{
    /* Orta nokta algoritması: sekil_x her adımda 1 artar, yapısal olarak sınırlı. */
    while (r->sekil_x <= r->sekil_y) {
        if (*butce == 0u) {
            return false;
        }
        const int32_t x = r->sekil_x;
        const int32_t y = r->sekil_y;
        const int32_t px = (int32_t)MERKEZ_X;
        const int32_t py = (int32_t)MERKEZ_Y;
        piksel(r, px + x, py - y, renk);
        piksel(r, px - x, py - y, renk);
        piksel(r, px + x, py + y, renk);
        piksel(r, px - x, py + y, renk);
        piksel(r, px + y, py - x, renk);
        piksel(r, px - y, py - x, renk);
        piksel(r, px + y, py + x, renk);
        piksel(r, px - y, py + x, renk);
        *butce = *butce > 8u ? *butce - 8u : 0u;
        r->sekil_x++;
        if (r->cizgi_hata < 0) {
            r->cizgi_hata += 2 * r->sekil_x + 1;
        } else {
            r->sekil_y--;
            r->cizgi_hata += 2 * (r->sekil_x - r->sekil_y) + 1;
        }
    }
    return true;
}

/* Tarama çizgisi ve gerisindeki 2 sönen iz kademesinin beklenen rengi (RGB565 karışım). */
static uint16_t iz_beklenen_renk(uint16_t bg, uint8_t kademe)
{
    if (kademe == 0u) {
        return RENK_CIZGI;
    }
    uint32_t r5 = (bg >> 11) & 31u;
    uint32_t g6 = (bg >> 5) & 63u;
    uint32_t b5 = bg & 31u;
    if (kademe == 1u) {
        /* %50 camgöbeği parlaması: altındaki yankı hâlâ okunur. */
        r5 = (r5 + 10u) >> 1;
        g6 = (g6 + 56u) >> 1;
        b5 = (b5 + 30u) >> 1;
    } else {
        /* %25 soluk fosfor izi. */
        r5 = (3u * r5 + 10u) >> 2;
        g6 = (3u * g6 + 56u) >> 2;
        b5 = (3u * b5 + 30u) >> 2;
    }
    return (uint16_t)((r5 << 11) | (g6 << 5) | b5);
}

/* En eski iz yuvasını (kademe 2) arka plana geri koyar; yalnız değişmemiş iz pikselleri döner. */
static bool iz_geri_adim(ida_ekran_resim_t *r, uint8_t slot, uint32_t *butce)
{
    const uint16_t adet = r->iz_adet[slot];
    const uint8_t kademe = r->iz_kademe[slot];
    if (r->iz_adim_i < IZ_IC_BASLANGIC && kademe >= 1u) {
        r->iz_adim_i = IZ_IC_BASLANGIC;
    }
    while (r->iz_adim_i < adet) {
        if (*butce == 0u) {
            return false;
        }
        const uint32_t yer = r->iz_yer[slot][r->iz_adim_i];
        const uint16_t bg = r->iz_renk[slot][r->iz_adim_i];
        if (r->tampon[yer] == iz_beklenen_renk(bg, kademe)) {
            r->tampon[yer] = bg;
        }
        r->iz_adim_i++;
        (*butce)--;
    }
    r->iz_adet[slot] = 0u;
    r->iz_adim_i = 0u;
    return true;
}

/* İz yuvasını bir kademe soldurur (0->1 ya da 1->2). 0->1 geçişinde merkezdeki ilk
   IZ_IC_BASLANGIC piksel hemen geri konur; dışarıdaki piksellerde yeni kama tarafından
   ezilmişse taze renk yedeğe alınıp soldurulur. */
static bool iz_sol_adim(ida_ekran_resim_t *r, uint8_t slot, uint32_t *butce)
{
    const uint16_t adet = r->iz_adet[slot];
    const uint8_t eski = r->iz_kademe[slot];
    const uint8_t yeni = (uint8_t)(eski + 1u);
    if (r->iz_adim_i < IZ_IC_BASLANGIC && eski >= 1u) {
        r->iz_adim_i = IZ_IC_BASLANGIC;
    }
    while (r->iz_adim_i < adet) {
        if (*butce == 0u) {
            return false;
        }
        const uint32_t yer = r->iz_yer[slot][r->iz_adim_i];
        const uint16_t cur = r->tampon[yer];
        const uint16_t bg = r->iz_renk[slot][r->iz_adim_i];
        if (eski == 0u && r->iz_adim_i < IZ_IC_BASLANGIC) {
            if (cur == RENK_CIZGI) {
                r->tampon[yer] = bg;
            }
        } else if (!isaret_rengi_mi(cur)) {
            if (eski == 0u) {
                if (cur != RENK_CIZGI) {
                    r->iz_renk[slot][r->iz_adim_i] = cur;
                }
                r->tampon[yer] = iz_beklenen_renk(r->iz_renk[slot][r->iz_adim_i], yeni);
            } else if (cur == iz_beklenen_renk(bg, eski)) {
                r->tampon[yer] = iz_beklenen_renk(bg, yeni);
            }
        }
        r->iz_adim_i++;
        (*butce)--;
    }
    r->iz_kademe[slot] = yeni;
    r->iz_adim_i = 0u;
    return true;
}

static uint16_t iz_gercek_arka_plan(const ida_ekran_resim_t *r, uint8_t aktif_slot, uint32_t yer,
                                    uint16_t indis)
{
    if (indis < IZ_IC_BASLANGIC) {
        return r->tampon[yer];
    }
    for (uint8_t s = 0u; s < IDA_EKRAN_IZ_ADET; s++) {
        if (s == aktif_slot || r->iz_adet[s] == 0u) {
            continue;
        }
        uint16_t bas = indis >= 2u ? (uint16_t)(indis - 2u) : 0u;
        if (bas < IZ_IC_BASLANGIC) {
            bas = IZ_IC_BASLANGIC;
        }
        uint16_t son = (uint16_t)(indis + 3u);
        if (son > r->iz_adet[s]) {
            son = r->iz_adet[s];
        }
        for (uint16_t j = bas; j < son; j++) {
            if (r->iz_yer[s][j] == yer) {
                return r->iz_renk[s][j];
            }
        }
    }
    return r->tampon[yer];
}

static void cizgi_pikseli(ida_ekran_resim_t *r, int32_t x, int32_t y)
{
    const uint8_t slot = r->iz_aktif_slot;
    if (x < 0 || y < 0 || x >= (int32_t)EKRAN_W || y >= (int32_t)EKRAN_H ||
        r->iz_adet[slot] >= IDA_EKRAN_CIZGI_YEDEK) {
        return;
    }
    const uint32_t yer = (uint32_t)y * EKRAN_W + (uint32_t)x;
    const uint16_t mevcut = r->tampon[yer];
    if (mevcut == RENK_CIZGI || isaret_rengi_mi(mevcut)) {
        return; /* temas halkası/yazısı çizginin üstünde temiz kalır */
    }
    const uint16_t idx = r->iz_adet[slot];
    r->iz_yer[slot][idx] = yer;
    r->iz_renk[slot][idx] = iz_gercek_arka_plan(r, slot, yer, idx);
    r->iz_adet[slot] = (uint16_t)(idx + 1u);
    r->tampon[yer] = RENK_CIZGI;
}

static bool cizgi_ciz_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    /* Tam Bresenham (dört çeyrek); cizgi_adim_kalan yapısal sonlanma güvencesidir (B1). */
    const int32_t ady = -(int32_t)r->cizgi_dy;
    const int16_t bitis_x = (int16_t)((int32_t)r->cizgi_dx * r->cizgi_sx);
    const int16_t bitis_y = (int16_t)((int32_t)r->cizgi_dy * r->cizgi_sy);
    for (;;) {
        if (*butce == 0u) {
            return false;
        }
        cizgi_pikseli(r, (int32_t)MERKEZ_X + r->sekil_x, (int32_t)MERKEZ_Y - r->sekil_y);
        (*butce)--;
        if (r->sekil_x == bitis_x && r->sekil_y == bitis_y) {
            return true;
        }
        if (r->cizgi_adim_kalan == 0u) {
            r->sekil_x = bitis_x;
            r->sekil_y = bitis_y;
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

/* ---- temas işareti (küçük halka + kerteriz/menzil etiketi; B11-güvenli) ----------------- */

static bool kutu_daire_icinde(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t r_sinir)
{
    const int32_t r2 = r_sinir * r_sinir;
    const int32_t xs[2] = {x0 - (int32_t)MERKEZ_X, x1 - (int32_t)MERKEZ_X};
    const int32_t ys[2] = {y0 - (int32_t)MERKEZ_Y, y1 - (int32_t)MERKEZ_Y};
    for (uint32_t i = 0u; i < 2u; i++) {
        for (uint32_t j = 0u; j < 2u; j++) {
            if (xs[i] * xs[i] + ys[j] * ys[j] > r2) {
                return false;
            }
        }
    }
    return true;
}

/* Temas etiketini ("124^ 1.05M") halkanın yanına, harita dairesi içinde kalacak biçimde koyar. */
static void temas_etiket_hazirla(ida_ekran_resim_t *r, int16_t mx, int16_t my,
                                 uint16_t kerteriz, uint32_t menzil_mm)
{
    char *p = yaz_u32(r->temas_yazi, kerteriz);
    *p++ = '^'; /* derece halkası ° */
    *p++ = ' ';
    p = yaz_metre_sik(p, menzil_mm);
    *p++ = 'M';
    *p = '\0';

    const int32_t tw = (int32_t)metin_genislik(r->temas_yazi, 1u);
    const int32_t th = 7;
    const int32_t sinir = (int32_t)HARITA_R - 4;

    const int32_t aday[4][2] = {
        {(int32_t)mx + 11, (int32_t)my - 3},
        {(int32_t)mx - 11 - tw, (int32_t)my - 3},
        {(int32_t)mx - tw / 2, (int32_t)my + 11},
        {(int32_t)mx - tw / 2, (int32_t)my - 11 - th},
    };
    int32_t tx = ((int32_t)mx >= (int32_t)MERKEZ_X) ? ((int32_t)mx - 11 - tw) : ((int32_t)mx + 11);
    int32_t ty = ((int32_t)my >= (int32_t)MERKEZ_Y) ? ((int32_t)my - 11 - th) : ((int32_t)my + 11);
    for (uint32_t k = 0u; k < 4u; k++) {
        if (kutu_daire_icinde(aday[k][0], aday[k][1], aday[k][0] + tw + 1, aday[k][1] + th + 1,
                              sinir)) {
            tx = aday[k][0];
            ty = aday[k][1];
            break;
        }
    }

    r->isaret_x = mx;
    r->isaret_y = my;
    r->isaret_tag_x = (int16_t)tx;
    r->isaret_tag_y = (int16_t)ty;
    r->isaret_kerteriz = kerteriz;
    r->isaret_menzil_mm = menzil_mm;

    int32_t x0 = (int32_t)mx - 8;
    int32_t y0 = (int32_t)my - 8;
    int32_t x1 = (int32_t)mx + 8;
    int32_t y1 = (int32_t)my + 8;
    if (tx < x0) {
        x0 = tx;
    }
    if (ty < y0) {
        y0 = ty;
    }
    if (tx + tw + 1 > x1) {
        x1 = tx + tw + 1;
    }
    if (ty + th + 1 > y1) {
        y1 = ty + th + 1;
    }
    r->isaret_bb_x0 = (int16_t)x0;
    r->isaret_bb_y0 = (int16_t)y0;
    r->isaret_bb_x1 = (int16_t)x1;
    r->isaret_bb_y1 = (int16_t)y1;
}

static void isaret_piksel_ekle(ida_ekran_resim_t *r, int32_t px, int32_t py, uint8_t tur)
{
    if (px < 0 || py < 0 || px >= (int32_t)EKRAN_W || py >= (int32_t)EKRAN_H ||
        r->isaret_adet >= IDA_EKRAN_ISARET_YEDEK) {
        return;
    }
    const uint32_t yer = (uint32_t)py * EKRAN_W + (uint32_t)px;
    const uint16_t mevcut = r->tampon[yer];
    if (isaret_rengi_mi(mevcut)) {
        return; /* aynı piksel zaten daha yüksek öncelikle eklendi; yineleme yok */
    }
    r->isaret_yer[r->isaret_adet] = yer;
    r->isaret_renk[r->isaret_adet] = mevcut;
    r->isaret_tur[r->isaret_adet] = tur;
    r->isaret_adet++;
    r->tampon[yer] = isaret_tur_rengi(tur);
}

static bool isaret_geri_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    while (r->isaret_i < r->isaret_adet) {
        if (*butce == 0u) {
            return false;
        }
        const uint32_t yer = r->isaret_yer[r->isaret_i];
        if (isaret_rengi_mi(r->tampon[yer])) {
            r->tampon[yer] = r->isaret_renk[r->isaret_i];
        }
        r->isaret_i++;
        (*butce)--;
    }
    r->isaret_adet = 0u;
    r->isaret_i = 0u;
    r->isaret_var = false;
    return true;
}

/* B11: Kama temas bölgesinden geçince yalnız üstünden geçilen temas pikselleri tazelenir;
   dokunulmayan pikseller hiç silinmez, yeni arka plan renkleri yedeğe alınır. */
static bool isaret_tazele_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    while (r->isaret_i < r->isaret_adet) {
        if (*butce == 0u) {
            return false;
        }
        const uint32_t yer = r->isaret_yer[r->isaret_i];
        const uint16_t mevcut = r->tampon[yer];
        if (!isaret_rengi_mi(mevcut)) {
            r->isaret_renk[r->isaret_i] = mevcut;
            r->tampon[yer] = isaret_tur_rengi(r->isaret_tur[r->isaret_i]);
        }
        r->isaret_i++;
        (*butce)--;
    }
    return true;
}

/* Yeni temas halkasını ve kompakt etiketi artımlı çizer (öncelik: halka -> yazı -> gölge). */
static bool isaret_ciz_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    if (r->isaret_faz == 0u) {
        while (r->isaret_i < TEMAS_HALKA_SAYI) {
            if (*butce == 0u) {
                return false;
            }
            const int32_t px = (int32_t)r->isaret_x + TEMAS_HALKA[r->isaret_i][0];
            const int32_t py = (int32_t)r->isaret_y - TEMAS_HALKA[r->isaret_i][1];
            isaret_piksel_ekle(r, px, py, 0u);
            r->isaret_i++;
            (*butce)--;
        }
        r->isaret_faz = 1u;
        r->isaret_harf = 0u;
        r->isaret_sutun = 0u;
        r->isaret_satir = 0u;
    }
    while (r->isaret_faz <= 2u) {
        const uint8_t tur = r->isaret_faz == 1u ? 2u : 1u;
        const int32_t kay = r->isaret_faz == 1u ? 0 : 1;
        while (r->temas_yazi[r->isaret_harf] != '\0') {
            if (*butce == 0u) {
                return false;
            }
            char c = r->temas_yazi[r->isaret_harf];
            if (c < ' ' || c > '^') {
                c = ' ';
            }
            const uint8_t *g = FONT[(uint8_t)c - 0x20u];
            if ((g[r->isaret_sutun] & (uint8_t)(1u << r->isaret_satir)) != 0u) {
                const int32_t px = (int32_t)r->isaret_tag_x +
                                   (int32_t)((uint32_t)r->isaret_harf * 6u + r->isaret_sutun) +
                                   kay;
                const int32_t py = (int32_t)r->isaret_tag_y + (int32_t)r->isaret_satir + kay;
                isaret_piksel_ekle(r, px, py, tur);
            }
            (*butce)--;
            r->isaret_satir++;
            if (r->isaret_satir >= 7u) {
                r->isaret_satir = 0u;
                r->isaret_sutun++;
                if (r->isaret_sutun >= 5u) {
                    r->isaret_sutun = 0u;
                    r->isaret_harf++;
                }
            }
        }
        r->isaret_faz++;
        r->isaret_harf = 0u;
        r->isaret_sutun = 0u;
        r->isaret_satir = 0u;
    }
    r->isaret_var = true;
    return true;
}

/* ---- kaplama adımları (seçici yenileme) ------------------------------------------------- */

static void kap_ekle(ida_ekran_resim_t *r, ida_kap_tur_t tur, uint8_t bayrak, uint16_t a,
                     uint16_t b, uint16_t c, uint16_t d, uint16_t renk, const char *metin)
{
    if (r->kaplama_sayi >= IDA_EKRAN_KAPLAMA_ADIM) {
        return;
    }
    ida_kap_adim_t *s = &r->kaplama[r->kaplama_sayi++];
    s->tur = (uint8_t)tur;
    s->bayrak = bayrak;
    s->a = a;
    s->b = b;
    s->c = c;
    s->d = d;
    s->renk = renk;
    s->metin = metin;
}

static void ust_bant_ekle(ida_ekran_resim_t *r)
{
    const ida_ekran_durum_t *d = &r->durum;
    uint16_t durum_renk = RENK_DURUM_YOK;
    if (d->baglanti == 2u) {
        (void)yaz_str(r->ust_yazi[0], "BAGLANTI: AKTIF");
        durum_renk = RENK_DURUM_AKTIF;
    } else if (d->baglanti == 1u) {
        (void)yaz_str(r->ust_yazi[0], "BAGLANTI: IDLE");
        durum_renk = RENK_DURUM_IDLE;
    } else {
        (void)yaz_str(r->ust_yazi[0], "BAGLANTI: YOK");
    }
    sabit_genislik(r->ust_yazi[0], UST_GENISLIK_1);

    uint16_t menzil_renk = RENK_YAZI_BASLIK;
    if (!r->veri_yok && r->son_satir_menzil_mm != 0u) {
        char *p = yaz_str(r->ust_yazi[1], "MENZIL ");
        p = yaz_metre_sik(p, r->son_satir_menzil_mm);
        (void)yaz_str(p, "M");
        menzil_renk = RENK_YAZI_DEGER;
    } else {
        (void)yaz_str(r->ust_yazi[1], "MENZIL --");
    }
    sabit_genislik(r->ust_yazi[1], UST_GENISLIK_2);

    kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(r->ust_yazi[0], 1u), UST_SATIR1_Y, 1u, 0u,
             durum_renk, r->ust_yazi[0]);
    kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(r->ust_yazi[1], 2u), UST_SATIR2_Y, 2u, 0u,
             menzil_renk, r->ust_yazi[1]);
}

static void alt_bant_ekle(ida_ekran_resim_t *r)
{
    const ida_ekran_durum_t *d = &r->durum;
    uint16_t dip_renk = RENK_YAZI_BASLIK;
    if (d->ping1d_var) {
        char *p = yaz_str(r->alt_yazi[0], "DIP ");
        p = yaz_metre_sik(p, (uint32_t)d->ping1d_cm * 10u);
        (void)yaz_str(p, "M");
        dip_renk = RENK_YAZI_DEGER;
    } else {
        (void)yaz_str(r->alt_yazi[0], "DIP --");
    }
    sabit_genislik(r->alt_yazi[0], ALT_GENISLIK_1);

    char *p = yaz_str(r->alt_yazi[1], "SAT:");
    p = yaz_u32(p, d->satir_hz);
    p = yaz_str(p, "/S ATL:");
    (void)yaz_u32(p, r->atlanan + d->atlanan);
    sabit_genislik(r->alt_yazi[1], ALT_GENISLIK_2);

    kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(r->alt_yazi[0], 2u), ALT_SATIR1_Y, 2u, 0u,
             dip_renk, r->alt_yazi[0]);
    kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(r->alt_yazi[1], 1u), ALT_SATIR2_Y, 1u, 0u,
             RENK_YAZI_BASLIK, r->alt_yazi[1]);
}

/* 45° ışını boyunca (50 gradyan, sağ-üst çeyrek) soluk menzil etiketleri: her etiketin
   arkasına yazıdan 2 px taşan arka plan dolgusu çizilir ki altındaki yankıyla karışmasın.
   En dıştaki halka (4.) etiketi harita dairesinin hemen dışında durur (r ≥ 172,5 > 168). */
static void etiketleri_ekle(ida_ekran_resim_t *r, bool dis_dahil)
{
    if (r->veri_yok || r->son_satir_menzil_mm == 0u) {
        return;
    }
    /* sin(45°) = cos(45°) ≈ 23170 / 32768. */
    static const uint16_t oran[4] = {1u, 2u, 3u, 4u};
    const uint32_t son = dis_dahil ? 4u : 3u;
    for (uint32_t i = 0u; i < son; i++) {
        const uint32_t mm = r->son_satir_menzil_mm * oran[i] / 4u;
        char *p = yaz_metre_sik(r->etiket[i], mm);
        *p++ = 'M';
        *p = '\0';
        const uint32_t yaricap = (HARITA_R * oran[i]) / 4u;
        const int32_t ofset = dikey_bilesen((int32_t)yaricap, 23170);
        if (i < 3u) {
            const uint16_t ex = (uint16_t)((int32_t)MERKEZ_X + ofset + 3);
            const uint16_t ey = (uint16_t)((int32_t)MERKEZ_Y - ofset - 10);
            const uint16_t tw = metin_genislik(r->etiket[i], 1u);
            kap_ekle(r, IDA_KAP_DIKDORTGEN, 1u, (uint16_t)(ex - 2u), (uint16_t)(ey - 2u),
                     (uint16_t)(tw + 4u), 11u, RENK_ARKA, NULL);
            kap_ekle(r, IDA_KAP_YAZI, 1u, ex, ey, 1u, 0u, RENK_ETIKET, r->etiket[i]);
        } else {
            const uint16_t ex = (uint16_t)((int32_t)MERKEZ_X + ofset + 5);
            const uint16_t ey = (uint16_t)((int32_t)MERKEZ_Y - ofset - 11);
            kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)(ex - 2u), (uint16_t)(ey - 2u),
                     (uint16_t)(ETIKET_DIS_GEN * 6u + 3u), 11u, RENK_ARKA, NULL);
            kap_ekle(r, IDA_KAP_YAZI, 1u, ex, ey, 1u, 0u, RENK_ETIKET, r->etiket[i]);
        }
    }
}

static void cerceve_ekle(ida_ekran_resim_t *r)
{
    /* İç soluk menzil halkaları (42, 84, 126) ve dış çerçeve halkası (168). */
    kap_ekle(r, IDA_KAP_DAIRE, 0u, (uint16_t)(HARITA_R / 4u), 0u, 0u, 0u, RENK_HALKA, NULL);
    kap_ekle(r, IDA_KAP_DAIRE, 0u, (uint16_t)(HARITA_R / 2u), 0u, 0u, 0u, RENK_HALKA, NULL);
    kap_ekle(r, IDA_KAP_DAIRE, 0u, (uint16_t)((3u * HARITA_R) / 4u), 0u, 0u, 0u, RENK_HALKA, NULL);
    kap_ekle(r, IDA_KAP_DAIRE, 0u, (uint16_t)HARITA_R, 0u, 0u, 0u, RENK_DIS_HALKA, NULL);

    /* Dış çentikler (harita dışına, kamalar tarafından hiç ezilmez): pruva vurgulu. */
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)(MERKEZ_X - 1u),
             (uint16_t)(MERKEZ_Y - HARITA_R - 5u), 3u, 5u, RENK_PRUVA_OKU, NULL);
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)MERKEZ_X,
             (uint16_t)(MERKEZ_Y - HARITA_R - 7u), 1u, 2u, RENK_PRUVA_OKU, NULL);
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)(MERKEZ_X + HARITA_R + 1u),
             (uint16_t)MERKEZ_Y, 4u, 1u, RENK_DIS_HALKA, NULL);
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)MERKEZ_X,
             (uint16_t)(MERKEZ_Y + HARITA_R + 1u), 1u, 4u, RENK_DIS_HALKA, NULL);
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)(MERKEZ_X - HARITA_R - 4u),
             (uint16_t)MERKEZ_Y, 4u, 1u, RENK_DIS_HALKA, NULL);
    /* Merkez araç noktası. */
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)MERKEZ_X, (uint16_t)MERKEZ_Y, 1u, 1u,
             RENK_DIS_HALKA, NULL);
}

static void kaplama_baslat(ida_ekran_resim_t *r)
{
    r->kaplama_indis = 0u;
    r->adim_basladi = false;
    r->kaplama_aktif = r->kaplama_sayi > 0u;
}

/* Satır sonu hafif kaplaması:
   1) En eski iz yuvasını (kademe 2) geri al, gerideki 2 izi (1->2, 0->1) soldur.
   2) Gerekirse 45° etiketlerini (dolgu + metin) tazele.
   3) Temas halkasını/etiketini yalnız değiştiyse ya da kama üstünden geçtiyse yenile (B11).
   4) Güncel parlak tarama çizgisini boşalan yuvaya çiz. */
static void kaplama_kur_satir_sonu(ida_ekran_resim_t *r)
{
    r->kaplama_sayi = 0u;

    /* Önce en eski iz geri konur (kademe 2), sonra 1->2, sonra 0->1 soldurulur. */
    for (uint8_t s = 0u; s < IDA_EKRAN_IZ_ADET; s++) {
        if (r->iz_adet[s] > 0u && r->iz_kademe[s] >= 2u) {
            kap_ekle(r, IDA_KAP_IZ_GERI, s, 0u, 0u, 0u, 0u, 0u, NULL);
        }
    }
    for (uint8_t s = 0u; s < IDA_EKRAN_IZ_ADET; s++) {
        if (r->iz_adet[s] > 0u && r->iz_kademe[s] == 1u) {
            kap_ekle(r, IDA_KAP_IZ_SOL, s, 0u, 0u, 0u, 0u, 0u, NULL);
        }
    }
    for (uint8_t s = 0u; s < IDA_EKRAN_IZ_ADET; s++) {
        if (r->iz_adet[s] > 0u && r->iz_kademe[s] == 0u) {
            kap_ekle(r, IDA_KAP_IZ_SOL, s, 0u, 0u, 0u, 0u, 0u, NULL);
        }
    }

    if (r->etiket_gerek || r->etiket_dis_gerek) {
        etiketleri_ekle(r, r->etiket_dis_gerek);
        r->etiket_gerek = false;
        r->etiket_dis_gerek = false;
    }

    const ida_ekran_temas_t *t = r->harita_dolu ? temas_en_yakin(r) : NULL;
    if (t != NULL && r->son_satir_menzil_mm != 0u) {
        uint32_t aci = (uint32_t)t->kerteriz_derece * 400u / 360u;
        if (aci >= 400u) {
            aci -= 400u;
        }
        const uint32_t tq = aci << 16;
        const int32_t sx = sin_q15(tq);
        const int32_t cc = cos_q15(tq);
        int32_t rp = (int32_t)((uint64_t)t->menzil_mm * (HARITA_R - 1u) / r->son_satir_menzil_mm);
        if (rp > (int32_t)(HARITA_R - 1u)) {
            rp = (int32_t)(HARITA_R - 1u);
        }
        const int16_t mx = (int16_t)((int32_t)MERKEZ_X + dikey_bilesen(rp, sx));
        const int16_t my = (int16_t)((int32_t)MERKEZ_Y - dikey_bilesen(rp, cc));

        const bool ayni = r->isaret_var && r->isaret_x == mx && r->isaret_y == my &&
                          r->isaret_kerteriz == t->kerteriz_derece &&
                          r->isaret_menzil_mm == t->menzil_mm;
        if (ayni) {
            if (kutu_kesisir(r->sat_bb_x0, r->sat_bb_y0, r->sat_bb_x1, r->sat_bb_y1,
                             r->isaret_bb_x0, r->isaret_bb_y0, r->isaret_bb_x1,
                             r->isaret_bb_y1)) {
                kap_ekle(r, IDA_KAP_ISARET_TAZELE, 0u, 0u, 0u, 0u, 0u, 0u, NULL);
            }
        } else {
            if (r->isaret_var) {
                kap_ekle(r, IDA_KAP_ISARET_GERI, 0u, 0u, 0u, 0u, 0u, 0u, NULL);
            }
            kap_ekle(r, IDA_KAP_ISARET_CIZ, 0u, (uint16_t)mx, (uint16_t)my, t->kerteriz_derece,
                     (uint16_t)(t->menzil_mm > 65535u ? 65535u : t->menzil_mm), 0u, NULL);
            r->isaret_menzil_mm = t->menzil_mm;
        }
    } else if (r->isaret_var) {
        kap_ekle(r, IDA_KAP_ISARET_GERI, 0u, 0u, 0u, 0u, 0u, 0u, NULL);
    }

    r->cizgi_aci = r->son_satir.angle_grad;
    r->cizgi_var = r->son_satir.n_samples != 0u;
    r->cizgi_gerek = false;
    if (r->cizgi_var && r->harita_dolu && !r->veri_yok) {
        const uint8_t yeni_slot = (uint8_t)((r->iz_son_slot + 1u) % IDA_EKRAN_IZ_ADET);
        r->iz_son_slot = yeni_slot;
        const uint32_t aci = (uint32_t)r->cizgi_aci << 16;
        const int32_t sx = sin_q15(aci);
        const int32_t cc = cos_q15(aci);
        const int16_t dx = (int16_t)dikey_bilesen((int32_t)(HARITA_R - 1u), sx);
        const int16_t dy = (int16_t)dikey_bilesen((int32_t)(HARITA_R - 1u), cc);
        kap_ekle(r, IDA_KAP_CIZGI_CIZ, yeni_slot, (uint16_t)dx, (uint16_t)dy, 0u, 0u, RENK_CIZGI,
                 NULL);
    }

    kaplama_baslat(r);
}

/* Yapısal kaplama: VERI YOK yazısı / silme veya harita çerçevesi. Çizgi ve temas silinmez (B11). */
static void kaplama_kur_yapisal(ida_ekran_resim_t *r)
{
    r->kaplama_sayi = 0u;
    if (r->veri_yok_sil_gerek) {
        static const char *const bos1 = "        ";
        static const char *const bos2 = "                ";
        kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(bos1, 3u), VERI_YOK_Y1, 3u, 0u, RENK_ARKA, bos1);
        kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(bos2, 1u), VERI_YOK_Y2, 1u, 0u, RENK_ARKA, bos2);
        r->veri_yok_sil_gerek = false;
        r->veri_yok_yazili = false;
    }
    if (r->veri_yok_yazi_gerek) {
        static const char *const h1 = "VERI YOK";
        static const char *const h2 = "SONAR BEKLENIYOR";
        kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(h1, 3u), VERI_YOK_Y1, 3u, 0u, RENK_DURUM_YOK,
                 h1);
        kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(h2, 1u), VERI_YOK_Y2, 1u, 0u, RENK_YAZI_BASLIK,
                 h2);
        r->veri_yok_yazi_gerek = false;
        r->veri_yok_yazili = true;
    }
    if (r->cerceve_gerek && !r->veri_yok) {
        cerceve_ekle(r);
        r->cerceve_gerek = false;
    }
    kaplama_baslat(r);
}

/* Üst/alt bilgi bantları ve gerekirse 45° etiketleri (tarama çizgisi ve temasa dokunmaz; B11). */
static void kaplama_kur_bantlar(ida_ekran_resim_t *r, uint64_t simdi_us)
{
    r->kaplama_sayi = 0u;
    if (r->ust_bant_gerek) {
        ust_bant_ekle(r);
        r->ust_bant_gerek = false;
    }
    if (r->alt_bant_gerek) {
        alt_bant_ekle(r);
        r->alt_bant_gerek = false;
    }
    if ((r->etiket_gerek || r->etiket_dis_gerek) && !r->veri_yok && r->harita_dolu) {
        etiketleri_ekle(r, r->etiket_dis_gerek);
        r->etiket_gerek = false;
        r->etiket_dis_gerek = false;
    }
    r->bant_yapildi = true;
    r->son_bant_us = simdi_us;
    kaplama_baslat(r);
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
            case IDA_KAP_DIKDORTGEN:
                r->dik_x = 0u;
                r->dik_y = 0u;
                break;
            case IDA_KAP_YAZI:
                yazi_basla(r, a->a, a->b, a->metin, (uint8_t)a->c, a->renk,
                           (a->bayrak & 1u) != 0u);
                break;
            case IDA_KAP_IZ_GERI:
            case IDA_KAP_IZ_SOL:
                r->iz_adim_i = 0u;
                break;
            case IDA_KAP_CIZGI_CIZ: {
                const int32_t hx = (int16_t)a->a;
                const int32_t hy = (int16_t)a->b;
                r->iz_aktif_slot = a->bayrak;
                r->iz_adet[r->iz_aktif_slot] = 0u;
                r->iz_kademe[r->iz_aktif_slot] = 0u;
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
            case IDA_KAP_ISARET_GERI:
            case IDA_KAP_ISARET_TAZELE:
                r->isaret_i = 0u;
                break;
            case IDA_KAP_ISARET_CIZ:
                temas_etiket_hazirla(r, (int16_t)a->a, (int16_t)a->b, a->c,
                                     r->isaret_menzil_mm != 0u ? r->isaret_menzil_mm
                                                               : (uint32_t)a->d);
                r->isaret_adet = 0u;
                r->isaret_i = 0u;
                r->isaret_faz = 0u;
                r->isaret_harf = 0u;
                r->isaret_sutun = 0u;
                r->isaret_satir = 0u;
                break;
            default:
                break;
            }
            r->adim_basladi = true;
        }
        switch (a->tur) {
        case IDA_KAP_DAIRE:
            bitti = daire_adim(r, a->renk, butce);
            break;
        case IDA_KAP_DIKDORTGEN:
            bitti = dikdortgen_adim(r, a->a, a->b, a->c, a->d, a->renk, (a->bayrak & 1u) != 0u,
                                    butce);
            break;
        case IDA_KAP_YAZI:
            bitti = yazi_adim(r, butce);
            break;
        case IDA_KAP_IZ_GERI:
            bitti = iz_geri_adim(r, a->bayrak, butce);
            break;
        case IDA_KAP_IZ_SOL:
            bitti = iz_sol_adim(r, a->bayrak, butce);
            break;
        case IDA_KAP_CIZGI_CIZ:
            bitti = cizgi_ciz_adim(r, butce);
            break;
        case IDA_KAP_ISARET_GERI:
            bitti = isaret_geri_adim(r, butce);
            break;
        case IDA_KAP_ISARET_TAZELE:
            bitti = isaret_tazele_adim(r, butce);
            break;
        case IDA_KAP_ISARET_CIZ:
            bitti = isaret_ciz_adim(r, butce);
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

/* ---- satır dilimi: açısal ara değerlemeli boşluksuz kama rasterleştirmesi --------------- */

static void kuyruk_ilerle(ida_ekran_resim_t *r)
{
    r->kuyruk_bas = (uint8_t)((r->kuyruk_bas + 1u) % IDA_EKRAN_KUYRUK);
    r->kuyruk_adet--;
}

static void satir_kutula(ida_ekran_resim_t *r, const ida_ekran_satir_t *s)
{
    /* 1 200'e kadar menzil örneğini bölmesiz olarak HARITA_R (168) kutuya indirir;
       hem ham genlik profili (`yeni_bin`, açısal ara değerleme için) hem düz renk tablosu
       (`bin_renk`, karışım kapalıyken doğrudan kullanım için) üretilir. */
    const uint32_t n = s->n_samples;
    uint32_t k = 0u;
    uint32_t acc = 0u;
    for (uint32_t p = 0u; p < HARITA_R; p++) {
        acc += n;
        uint32_t k_son = k;
        while (acc >= HARITA_R) {
            acc -= HARITA_R;
            k_son++;
        }
        const uint32_t idx0 = k < n ? k : (n - 1u);
        uint32_t idx1 = k_son <= idx0 ? (idx0 + 1u) : k_son;
        if (idx1 > n) {
            idx1 = n;
        }
        uint8_t tepe = s->data[idx0];
        for (uint32_t j = idx0 + 1u; j < idx1; j++) {
            if (s->data[j] > tepe) {
                tepe = s->data[j];
            }
        }
        k = k_son;
        r->yeni_bin[p] = tepe;
        r->bin_renk[p] = kutu_renk(r, p, tepe);
    }
}

/* İki ardışık satır profili arasında (ışın 0 -> ışın 1) eşleşen baskın yankı tepelerinin
   radyal kaymasını bulur; böylece 5 gradyan gibi geniş adımlarda eğik düz duvarlar
   basamaklanmadan kesintisiz düz çizgi olarak ara değerlenir. */
static uint32_t tepe_bul(const uint8_t *prof, uint16_t *konum, uint32_t azami)
{
    uint32_t adet = 0u;
    uint32_t i = KAYMA_KOR_BIN;
    while (i < HARITA_R && adet < azami) {
        if (prof[i] < KAYMA_ESIK) {
            i++;
            continue;
        }
        uint32_t en_i = i;
        uint8_t en_v = prof[i];
        uint32_t j = i + 1u;
        while (j < HARITA_R && prof[j] >= KAYMA_ESIK) {
            if (prof[j] > en_v) {
                en_v = prof[j];
                en_i = j;
            }
            j++;
        }
        konum[adet++] = (uint16_t)en_i;
        i = j;
    }
    return adet;
}

static void kayma_hesapla(const uint8_t *p0, const uint8_t *p1, int8_t *kayma)
{
    uint16_t k0[KAYMA_TEPE_AZAMI];
    uint16_t k1[KAYMA_TEPE_AZAMI];
    const uint32_t n0 = tepe_bul(p0, k0, KAYMA_TEPE_AZAMI);
    const uint32_t n1 = tepe_bul(p1, k1, KAYMA_TEPE_AZAMI);

    bool kullanildi[KAYMA_TEPE_AZAMI] = {false, false, false, false};
    uint16_t dugum_r[KAYMA_TEPE_AZAMI];
    int16_t dugum_sh[KAYMA_TEPE_AZAMI];
    uint32_t dugum_n = 0u;

    for (uint32_t a = 0u; a < n0; a++) {
        int32_t en_fark = KAYMA_AZAMI_FARK + 1;
        uint32_t en_b = n1;
        for (uint32_t b = 0u; b < n1; b++) {
            if (kullanildi[b]) {
                continue;
            }
            const int32_t diff = (int32_t)k1[b] - (int32_t)k0[a];
            const int32_t mut = diff < 0 ? -diff : diff;
            if (mut < en_fark) {
                en_fark = mut;
                en_b = b;
            }
        }
        if (en_b < n1) {
            kullanildi[en_b] = true;
            const uint16_t orta = (uint16_t)(((uint32_t)k0[a] + (uint32_t)k1[en_b]) / 2u);
            const int16_t sh = (int16_t)((int32_t)k1[en_b] - (int32_t)k0[a]);
            if (dugum_n == 0u || orta > dugum_r[dugum_n - 1u]) {
                dugum_r[dugum_n] = orta;
                dugum_sh[dugum_n] = sh;
                dugum_n++;
            }
        }
    }

    if (dugum_n == 0u) {
        memset(kayma, 0, HARITA_R);
        return;
    }

    uint32_t onceki_r = KAYMA_KOR_BIN;
    int32_t onceki_sh = 0;
    for (uint32_t rad = 0u; rad < onceki_r && rad < HARITA_R; rad++) {
        kayma[rad] = 0;
    }
    for (uint32_t d = 0u; d < dugum_n; d++) {
        const uint32_t hedef_r = dugum_r[d];
        const int32_t hedef_sh = dugum_sh[d];
        if (hedef_r <= onceki_r) {
            continue;
        }
        const int32_t aralik = (int32_t)(hedef_r - onceki_r);
        for (uint32_t rad = onceki_r; rad < hedef_r && rad < HARITA_R; rad++) {
            const int32_t num = onceki_sh * (int32_t)(hedef_r - rad) +
                                hedef_sh * (int32_t)(rad - onceki_r);
            const int32_t v = num >= 0 ? (num + aralik / 2) / aralik
                                       : -((-num + aralik / 2) / aralik);
            kayma[rad] = (int8_t)v;
        }
        onceki_r = hedef_r;
        onceki_sh = hedef_sh;
    }
    for (uint32_t rad = onceki_r; rad < HARITA_R; rad++) {
        kayma[rad] = (int8_t)onceki_sh;
    }
}

static void satir_basla(ida_ekran_resim_t *r, uint32_t *butce)
{
    /* Satır kuyruktan çizim başında alınır: yuva hemen boşalır, çizim `son_satir` kopyasından
       sürer (B4: dolu halkada gelen satır çizilmekte olan satırı ezemez). */
    r->son_satir = r->kuyruk[r->kuyruk_bas];
    kuyruk_ilerle(r);
    const ida_ekran_satir_t *s = &r->son_satir;

    const uint32_t menzil_mm = ida_ekran_menzil_mm(s->n_samples, s->sample_period);
    const bool menzil_degisti = menzil_mm != r->onceki_menzil_mm;
    r->son_satir_menzil_mm = menzil_mm;
    if (menzil_degisti) {
        r->onceki_menzil_mm = menzil_mm;
        r->ust_bant_gerek = true;
        r->etiket_gerek = true;
        r->etiket_dis_gerek = true;
    }

    /* Kama aralığı: bir önceki satırla güncel satır arasındaki açı dilimi [bas, bas + adim).
       Ardışık kamalar tam sınır paylaşır; arada boşluk ya da örtüşme kalmaz. */
    const uint16_t aci = s->angle_grad;
    uint16_t bas_grad;
    uint16_t adim_grad;
    int8_t yon = 0;
    if (!r->son_aci_var) {
        bas_grad = (uint16_t)((aci + 399u) % 400u);
        adim_grad = 2u;
    } else {
        const uint16_t cw = (uint16_t)((aci + 400u - r->son_aci) % 400u);
        const uint16_t ccw = (uint16_t)((r->son_aci + 400u - aci) % 400u);
        if (cw > 0u && cw <= 20u) {
            bas_grad = r->son_aci;
            adim_grad = cw;
            yon = 1;
        } else if (ccw > 0u && ccw <= 20u) {
            bas_grad = aci;
            adim_grad = ccw;
            yon = -1;
        } else {
            bas_grad = (uint16_t)((aci + 399u) % 400u);
            adim_grad = 2u;
        }
    }
    r->son_aci = aci;
    r->son_aci_var = true;
    r->sat_bas_grad = bas_grad;
    r->sat_adim_grad = adim_grad;
    r->sat_yon = yon;

    /* Açısal ara değerleme yalnız: önceki satır varsa, menzil değişmediyse, yön değişmediyse
       ve açı farkı tek kama adımı içindeyse (atlanan satır / sıçrama yoksa) etkinleşir. */
    const bool yon_uygun = (yon != 0) && (r->son_yon == 0 || r->son_yon == yon);
    const bool adim_uygun = (adim_grad <= 10u) &&
                            (r->son_adim_grad == 0u || adim_grad <= r->son_adim_grad);
    r->sat_karisim = r->onceki_profil_var && !menzil_degisti && yon_uygun && adim_uygun;

    if (yon != 0) {
        r->son_yon = yon;
        r->son_adim_grad = adim_grad;
    } else {
        r->son_yon = 0;
        r->son_adim_grad = 0u;
    }

    const uint32_t t0_q16 = (uint32_t)bas_grad << 16;
    const uint32_t t1_q16 = ((uint32_t)(bas_grad + adim_grad) % 400u) << 16;
    r->sat_s0 = sin_q15(t0_q16);
    r->sat_c0 = cos_q15(t0_q16);
    r->sat_s1 = sin_q15(t1_q16);
    r->sat_c1 = cos_q15(t1_q16);

    const int32_t x0 = dikey_bilesen((int32_t)HARITA_R, r->sat_s0);
    const int32_t y0 = dikey_bilesen((int32_t)HARITA_R, r->sat_c0);
    const int32_t x1 = dikey_bilesen((int32_t)HARITA_R, r->sat_s1);
    const int32_t y1 = dikey_bilesen((int32_t)HARITA_R, r->sat_c1);

    int32_t xmin = 0;
    int32_t xmax = 0;
    int32_t ymin = 0;
    int32_t ymax = 0;
    if (x0 < xmin) {
        xmin = x0;
    }
    if (x1 < xmin) {
        xmin = x1;
    }
    if (x0 > xmax) {
        xmax = x0;
    }
    if (x1 > xmax) {
        xmax = x1;
    }
    if (y0 < ymin) {
        ymin = y0;
    }
    if (y1 < ymin) {
        ymin = y1;
    }
    if (y0 > ymax) {
        ymax = y0;
    }
    if (y1 > ymax) {
        ymax = y1;
    }
    xmin--;
    xmax++;
    ymin--;
    ymax++;

    const int32_t r_ic = (int32_t)(HARITA_R - 1u);
    if (bas_grad == 0u || (uint32_t)bas_grad + adim_grad >= 400u) {
        ymax = r_ic;
    }
    if (bas_grad <= 100u && (uint32_t)bas_grad + adim_grad >= 100u) {
        xmax = r_ic;
    }
    if (bas_grad <= 200u && (uint32_t)bas_grad + adim_grad >= 200u) {
        ymin = -r_ic;
    }
    if (bas_grad <= 300u && (uint32_t)bas_grad + adim_grad >= 300u) {
        xmin = -r_ic;
    }
    if (xmin < -r_ic) {
        xmin = -r_ic;
    }
    if (xmax > r_ic) {
        xmax = r_ic;
    }
    if (ymin < -r_ic) {
        ymin = -r_ic;
    }
    if (ymax > r_ic) {
        ymax = r_ic;
    }

    r->sat_y = (int16_t)ymin;
    r->sat_y_son = (int16_t)ymax;
    r->sat_span_var = false;
    r->sat_bb_x0 = (int16_t)((int32_t)MERKEZ_X + xmin);
    r->sat_bb_x1 = (int16_t)((int32_t)MERKEZ_X + xmax);
    r->sat_bb_y0 = (int16_t)((int32_t)MERKEZ_Y - ymax);
    r->sat_bb_y1 = (int16_t)((int32_t)MERKEZ_Y - ymin);

    satir_kutula(r, s);
    if (r->sat_karisim) {
        if (r->sat_yon > 0) {
            kayma_hesapla(r->onceki_bin, r->yeni_bin, r->sat_kayma);
        } else {
            kayma_hesapla(r->yeni_bin, r->onceki_bin, r->sat_kayma);
        }
    }
    temas_satir_isle(r, s);

    /* Merkez piksel (0, 0) her zaman araç noktasıyla korunur. */
    r->tampon[MERKEZ_Y * EKRAN_W + MERKEZ_X] = r->bin_renk[0];
    r->satir_aktif = true;

    /* B8: satir_basla işinin süresini bütçeden düş, aynı dilimde fazla piksel çizilmesin. */
    *butce = *butce > SATIR_BASLA_MALIYET ? *butce - SATIR_BASLA_MALIYET : 0u;
}

static bool satir_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    /* Her satır y ∈ [-167, +167] için dışbükey kama aralığı [x_lo, x_hi] tam olarak
       hesaplanır; d² = x² + y², r = floor(sqrt(d²)) ve yarı-düzlem uzaklıkları (d0, d1)
       piksel başına artımlı yürür. Döngüler sat_y <= sat_y_son ve sat_x <= sat_x_son
       ile yapısal olarak sınırlıdır. */
    const uint32_t r2_sinir = (uint32_t)HARITA_R * (uint32_t)HARITA_R - 1u;
    const uint8_t *const prof0 = r->sat_yon > 0 ? r->onceki_bin : r->yeni_bin;
    const uint8_t *const prof1 = r->sat_yon > 0 ? r->yeni_bin : r->onceki_bin;

    while (r->sat_y <= r->sat_y_son) {
        if (!r->sat_span_var) {
            const int32_t y32 = (int32_t)r->sat_y;
            const uint32_t y2 = (uint32_t)(y32 * y32);
            if (y2 > r2_sinir) {
                r->sat_y++;
                continue;
            }
            const int32_t x_disk = (int32_t)isqrt32(r2_sinir - y2);
            int32_t x_lo = -x_disk;
            int32_t x_hi = x_disk;

            /* Yarı düzlem 0: x·c0 >= y·s0 */
            const int32_t n0 = y32 * r->sat_s0;
            if (r->sat_c0 > 0) {
                const int32_t lo = div_ceil_i32(n0, r->sat_c0);
                if (lo > x_lo) {
                    x_lo = lo;
                }
            } else if (r->sat_c0 < 0) {
                const int32_t hi = div_floor_i32(-n0, -r->sat_c0);
                if (hi < x_hi) {
                    x_hi = hi;
                }
            } else if (n0 > 0) {
                x_lo = 1;
                x_hi = 0;
            }

            /* Yarı düzlem 1: x·c1 <= y·s1 - 1 */
            if (x_lo <= x_hi) {
                const int32_t n1 = y32 * r->sat_s1 - 1;
                if (r->sat_c1 > 0) {
                    const int32_t hi = div_floor_i32(n1, r->sat_c1);
                    if (hi < x_hi) {
                        x_hi = hi;
                    }
                } else if (r->sat_c1 < 0) {
                    const int32_t lo = div_ceil_i32(-n1, -r->sat_c1);
                    if (lo > x_lo) {
                        x_lo = lo;
                    }
                } else if (n1 < 0) {
                    x_lo = 1;
                    x_hi = 0;
                }
            }

            if (x_lo > x_hi) {
                r->sat_y++;
                continue;
            }

            const uint32_t d2 = (uint32_t)(x_lo * x_lo) + y2;
            uint16_t rad = isqrt32(d2);
            if (rad >= HARITA_R) {
                rad = (uint16_t)(HARITA_R - 1u);
            }
            r->sat_x = (int16_t)x_lo;
            r->sat_x_son = (int16_t)x_hi;
            r->sat_d2 = d2;
            r->sat_rad = rad;
            r->sat_r2 = (uint32_t)rad * (uint32_t)rad;
            r->sat_rp1_2 = (uint32_t)(rad + 1u) * (uint32_t)(rad + 1u);
            r->sat_d0 = x_lo * r->sat_c0 - y32 * r->sat_s0;
            r->sat_d1 = y32 * r->sat_s1 - x_lo * r->sat_c1;
            r->sat_span_var = true;
        }

        const uint32_t satir_taban =
            (uint32_t)((int32_t)MERKEZ_Y - (int32_t)r->sat_y) * EKRAN_W;
        while (r->sat_x <= r->sat_x_son) {
            if (*butce == 0u) {
                return false;
            }
            const uint32_t px = (uint32_t)((int32_t)MERKEZ_X + (int32_t)r->sat_x);
            uint16_t renk;
            if (r->sat_karisim) {
                const uint32_t d0u = r->sat_d0 > 0 ? (uint32_t)r->sat_d0 : 0u;
                const uint32_t d1u = r->sat_d1 > 0 ? (uint32_t)r->sat_d1 : 0u;
                const uint32_t payda = d0u + d1u;
                uint32_t u = payda > 0u ? ((d0u << 8) / payda) : 128u;
                if (u > 256u) {
                    u = 256u;
                }
                const int32_t sh = (int32_t)r->sat_kayma[r->sat_rad];
                int32_t rp = (int32_t)r->sat_rad - olcek_q8(sh, u);
                int32_t rc = (int32_t)r->sat_rad + olcek_q8(sh, 256u - u);
                if (rp < 0) {
                    rp = 0;
                } else if (rp >= (int32_t)HARITA_R) {
                    rp = (int32_t)HARITA_R - 1;
                }
                if (rc < 0) {
                    rc = 0;
                } else if (rc >= (int32_t)HARITA_R) {
                    rc = (int32_t)HARITA_R - 1;
                }
                const uint32_t tepe =
                    ((256u - u) * (uint32_t)prof0[rp] + u * (uint32_t)prof1[rc] + 128u) >> 8;
                renk = kutu_renk(r, r->sat_rad, (uint8_t)tepe);
            } else {
                renk = r->bin_renk[r->sat_rad];
            }
            r->tampon[satir_taban + px] = renk;
            (*butce)--;

            const int32_t sonraki_d2 = (int32_t)r->sat_d2 + 2 * (int32_t)r->sat_x + 1;
            r->sat_x++;
            r->sat_d0 += r->sat_c0;
            r->sat_d1 -= r->sat_c1;
            if (r->sat_x <= r->sat_x_son) {
                r->sat_d2 = sonraki_d2 > 0 ? (uint32_t)sonraki_d2 : 0u;
                if (r->sat_d2 < r->sat_r2 && r->sat_rad > 0u) {
                    r->sat_rp1_2 = r->sat_r2;
                    r->sat_rad--;
                    r->sat_r2 -= 2u * (uint32_t)r->sat_rad + 1u;
                } else if (r->sat_d2 >= r->sat_rp1_2 && r->sat_rad + 1u < HARITA_R) {
                    r->sat_r2 = r->sat_rp1_2;
                    r->sat_rad++;
                    r->sat_rp1_2 += 2u * (uint32_t)r->sat_rad + 1u;
                }
            }
        }
        r->sat_y++;
        r->sat_span_var = false;
    }
    return true;
}

static void satir_bitir(ida_ekran_resim_t *r)
{
    r->satir_aktif = false;
    r->cizilen++;
    memcpy(r->onceki_bin, r->yeni_bin, HARITA_R);
    r->onceki_profil_var = true;
    if (!r->harita_dolu) {
        r->harita_dolu = true;
        r->etiket_gerek = true;
        r->etiket_dis_gerek = true;
    }
    /* 45° ışını üzerindeki menzil etiketleri yalnız o açıdan geçilince yenilenir. */
    if (aci_aralik_kesisir(r->sat_bas_grad, r->sat_adim_grad, 30u, 74u)) {
        r->etiket_gerek = true;
    }
    r->cizgi_gerek = true;
}

/* B10: VERI YOK geçişinde harita dairesi, dış halka, çentikler ve 45° dış menzil etiketini
   içeren tüm orta alan (r ≤ 212 px, y ∈ [62, 414]) eksiksiz temizlenir. */
static bool temizle_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    const uint32_t r2_max = (uint32_t)TEMIZ_YARICAP * (uint32_t)TEMIZ_YARICAP;
    while (r->temiz_y <= TEMIZ_Y_SON) {
        if (!r->temiz_span_var) {
            const int32_t dy = (int32_t)r->temiz_y - (int32_t)MERKEZ_Y;
            const uint32_t dy2 = (uint32_t)(dy * dy);
            if (dy2 > r2_max) {
                r->temiz_y++;
                continue;
            }
            const uint32_t dx = isqrt32(r2_max - dy2);
            r->temiz_x = (uint16_t)(MERKEZ_X > dx ? MERKEZ_X - dx : 0u);
            r->temiz_x_son =
                (uint16_t)(MERKEZ_X + dx < EKRAN_W ? MERKEZ_X + dx : EKRAN_W - 1u);
            r->temiz_span_var = true;
        }
        const uint32_t satir_taban = (uint32_t)r->temiz_y * EKRAN_W;
        while (r->temiz_x <= r->temiz_x_son) {
            if (*butce == 0u) {
                return false;
            }
            r->tampon[satir_taban + r->temiz_x] = RENK_ARKA;
            r->temiz_x++;
            if (r->temiz_x <= r->temiz_x_son) {
                r->tampon[satir_taban + r->temiz_x] = RENK_ARKA;
                r->temiz_x++;
            }
            (*butce)--;
        }
        r->temiz_y++;
        r->temiz_span_var = false;
    }
    return true;
}

/* ---- genel arayüz ----------------------------------------------------------------------- */

void ida_ekran_resim_kur(ida_ekran_resim_t *r, uint16_t *tampon)
{
    memset(r, 0, sizeof *r);
    r->tampon = tampon;
    palet_kur(r);
    izleri_sifirla(r);
    for (uint32_t i = 0u; i < IDA_EKRAN_PIKSEL_SAYI; i++) {
        tampon[i] = RENK_ARKA;
    }
    r->cerceve_gerek = true;
    r->ust_bant_gerek = true;
    r->alt_bant_gerek = true;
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
        /* Veri yeniden başladı: süren harita temizliği bitirilir, sonra VERI YOK yazısı
           silinip çerçeve kurulur ve yeni satırlar çizilir. */
        r->veri_yok = false;
        r->veri_yok_yazi_gerek = false;
        if (r->veri_yok_yazili) {
            r->veri_yok_sil_gerek = true;
        }
        r->harita_dolu = false;
        r->son_aci_var = false;
        r->onceki_profil_var = false;
        r->son_yon = 0;
        r->son_adim_grad = 0u;
        r->cizgi_var = false;
        izleri_sifirla(r);
        r->isaret_var = false;
        r->isaret_adet = 0u;
        r->cerceve_gerek = true;
        r->etiket_gerek = true;
        r->etiket_dis_gerek = true;
        r->ust_bant_gerek = true;
        r->alt_bant_gerek = true;
    }
    return true;
}

void ida_ekran_resim_durum(ida_ekran_resim_t *r, const ida_ekran_durum_t *d)
{
    if (r->durum.baglanti != d->baglanti) {
        r->ust_bant_gerek = true;
    }
    if (r->durum.satir_hz != d->satir_hz || r->durum.atlanan != d->atlanan ||
        r->durum.ping1d_var != d->ping1d_var || r->durum.ping1d_cm != d->ping1d_cm) {
        r->alt_bant_gerek = true;
    }
    r->durum = *d;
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
        r->satir_aktif = false;
        r->kaplama_aktif = false;
        r->cizgi_gerek = false;
        r->cizgi_var = false;
        r->onceki_profil_var = false;
        r->son_yon = 0;
        r->son_adim_grad = 0u;
        izleri_sifirla(r);
        r->isaret_var = false;
        r->isaret_adet = 0u;
        r->cerceve_gerek = false;
        r->etiket_gerek = false;
        r->etiket_dis_gerek = false;
        r->veri_yok_sil_gerek = false;
        r->temizle_aktif = true;
        r->temiz_y = TEMIZ_Y_BAS;
        r->temiz_span_var = false;
        r->son_satir_menzil_mm = 0u;
        r->onceki_menzil_mm = 0u;
        r->veri_yok_yazi_gerek = true;
        r->ust_bant_gerek = true;
        r->alt_bant_gerek = true;
    }

    const uint32_t atlanan_toplam = r->atlanan + r->durum.atlanan;
    if (atlanan_toplam != r->onceki_atlanan_toplam) {
        r->onceki_atlanan_toplam = atlanan_toplam;
        r->alt_bant_gerek = true;
    }

    uint32_t butce = butce_piksel;
    uint32_t sonuc;
    for (;;) {
        if (r->temizle_aktif) {
            if (temizle_adim(r, &butce)) {
                r->temizle_aktif = false;
                r->harita_dolu = false;
                r->cizgi_var = false;
                izleri_sifirla(r);
                r->isaret_var = false;
                r->isaret_adet = 0u;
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
                r->kaplama_aktif = false;
            }
            if (butce == 0u) {
                sonuc = 1u;
                break;
            }
            continue;
        }
        if (r->cizgi_gerek) {
            kaplama_kur_satir_sonu(r);
            if (r->kaplama_aktif) {
                continue;
            }
        }
        if (r->veri_yok_sil_gerek || r->veri_yok_yazi_gerek ||
            (r->cerceve_gerek && !r->veri_yok)) {
            kaplama_kur_yapisal(r);
            if (r->kaplama_aktif) {
                continue;
            }
        }
        const bool bant_gerek = r->ust_bant_gerek || r->alt_bant_gerek ||
                                ((r->etiket_gerek || r->etiket_dis_gerek) && !r->veri_yok &&
                                 r->harita_dolu);
        const bool bant_zamani =
            !r->bant_yapildi || (simdi_us - r->son_bant_us >= IDA_EKRAN_TAM_ARALIK_US);
        if (r->kuyruk_adet > 0u) {
            if (bant_gerek && r->bant_yapildi && bant_zamani) {
                kaplama_kur_bantlar(r, simdi_us);
                if (r->kaplama_aktif) {
                    continue;
                }
            }
            satir_basla(r, &butce);
            if (butce == 0u) {
                sonuc = 1u;
                break;
            }
            continue;
        }
        if (bant_gerek && (bant_zamani || r->veri_yok)) {
            kaplama_kur_bantlar(r, simdi_us);
            if (r->kaplama_aktif) {
                continue;
            }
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
