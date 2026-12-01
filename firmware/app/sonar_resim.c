/*
 * sonar_resim.c — kart ekranındaki Ping360 sonar haritasının donanımsız çizimi
 * (W5-kart-ekran / W5-kart-ekran-2 / W5-kart-ekran-duzeltme).
 *
 * Yalnız gösterim: hiçbir modüle çıktı vermez, `ida_link` gönderim işlevi çağırmaz,
 * `ida_in_t`/`ida_out_t` yazmaz. Girdi `const` okunur; satırlar kendi halkasına kopyalanır.
 *
 * ISO C17; donanım ve HAL başlığı yok. Kayan nokta yok: açı, kama tarama, açısal ara
 * değerleme ve menzil hesabı tamsayıdır (Q15/Q16 sabit nokta). Sinüs tablosu 1 gradyanda
 * bir örneklenir, arada doğrusal karıştırılır.
 *
 * Katmanlar ve piksel sahipliği. Harita dairesinin her pikseli için gölgede bir bayt tutulur:
 * alt 5 bit o pikselin güncel yankı seviyesi, üst 3 bit pikselin ekrandaki sahibi. Kama
 * (yeni satır) her zaman gölgedeki seviyeyi günceller, çerçeve tamponuna ise yalnız pikselin
 * sahibi yankıysa yazar: tarama çizgisi, sönen iz, temas işareti ve menzil etiketi kama
 * geçerken silinmez. Kaplama kaldırılırken ya da soldurulurken renk gölgedeki güncel
 * seviyeden üretilir; ayrı piksel yedeği tutulmaz, eski renk geri gelemez.
 *
 * İş birimi. `ida_ekran_resim_adim` bütçesi piksel değil iş birimidir; her birim sabit
 * sınırlı iştir ve hiçbir hazırlık adımı bütçe dışında koşmaz:
 *   kama pikseli (karışımlı ya da düz) ................ 1 birim / piksel
 *   kama yatay kesiti kurulumu (boş kesit dahil) ...... 4 birim / kesit
 *   yazı, dikdörtgen, halka, çizgi, işaret ............ 1 birim / piksel ya da sınanan yazı biti
 *   haritanın gölgeden yeniden boyanması .............. 1 birim / 2 piksel
 *   ekran temizleme (sabit renk) ...................... 1 birim / 4 piksel
 *   gölgenin sıfırlanması ............................. 1 birim / 64 bayt
 *   satır başlangıcı (kopya, ölçek, kama geometrisi) .. 32 birim
 *   kaplama listesi kurulumu (satır sonu, çerçeve) .... 16 birim; bant metinleri 32 birim
 *   örnek taraması (tek geçiş) ........................ 1 birim / 8 örnek
 *   tarama sonu (tur birikimi, temas izleme) .......... 8 birim
 *   menzil kutulama ................................... 1 birim / kutu + 1 birim / 4 örnek
 *   kayma tepe eşleme ................................. 24 birim
 *   kayma ve ters tablo doldurma ...................... 1 birim / 2 kutu
 *   temas işareti kurulumu (etiket metni ve yeri) ..... 8 birim
 *
 * Bütçe kuralı. Bölünebilen iş (piksel, örnek, bayt, tablo kutusu) kalan bütçeye göre küçülür:
 * kalan 1 birimse 1 birimlik iş yapılır. Bölünemeyen iş (yukarıdaki sabit maliyetli adımlar,
 * kama kesiti kurulumu, bir kutunun kutulanması) yalnız maliyetinin tamamı kalan bütçeye
 * sığıyorsa başlar (`butce_ayir`); sığmıyorsa o çağrıda başlatılmaz, çağrı kalan bütçeyi
 * harcamadan döner ve adım yeterli bütçesi olan sonraki çağrıya kalır. En büyük bölünemez
 * maliyet IDA_EKRAN_ASGARI_BUTCE'dir; çağrı bütçesi bundan küçük değilse yapılan iş bütçeyi
 * hiçbir yolda aşmaz. Daha küçük bütçeyle çağıranda çizim yine ilerler: çağrının bütün bütçesi
 * sıradaki bölünemez adımdan küçükse (o çağrıda başka hiçbir iş yapılamadıysa) o tek adım
 * koşar ve aşan kısım `fazla` olarak sayılır (yarım kalan iş kaldığı yerden sürer).
 *
 * TEMAS eşikleri ve otomatik ölçeğin "anlamlı yankı" eşiği ayarlanmadı; ilk tahmindir.
 */
#include "sonar_resim.h"

#include <string.h>

/* Sıcak döngüler çağıranın içine açılmaz: tek büyük işlevde yazmaç yetmediği için döngü
   değişkenleri yığına taşıyordu (kartta piksel başına ≈ 80 çevrim ölçüldü). Derleyiciye özgü
   tek satır budur; tanımadığı derleyicide boş kalır ve davranış değişmez. */
#if defined(__GNUC__)
#define IDA_ACILMAZ __attribute__((noinline))
#else
#define IDA_ACILMAZ
#endif

#define EKRAN_W  IDA_EKRAN_GENISLIK
#define EKRAN_H  IDA_EKRAN_YUKSEKLIK
#define MERKEZ_X 240u
#define MERKEZ_Y 240u
#define HARITA_R IDA_EKRAN_HARITA_R /* 168 px; dörde tam bölünür (halkalar 42, 84, 126, 168) */
#define HALKA_1  (HARITA_R / 4u)
#define HALKA_2  (HARITA_R / 2u)
#define HALKA_3  ((3u * HARITA_R) / 4u)

/* ---- renkler (RGB565; ayırıcı kaplama renkleri 32 kademeli paletle çakışmaz) ------------ */

#define RENK_ARKA        0x0064u /* çok koyu lacivert (0, 12, 32) = SONAR_PALET_32[0]      */
#define RENK_HALKA       0x1A0Cu /* soluk ince menzil halkası (24, 64, 96)                 */
#define RENK_DIS_HALKA   0x3372u /* dış harita çerçevesi ve eksen çentikleri (48, 108, 144)*/
#define RENK_PRUVA_OKU   0x7EBCu /* 0° pruva çentiği (120, 212, 224)                       */
#define RENK_ETIKET      0x5392u /* 45° ışını boyunca soluk menzil etiketi (82, 113, 148)  */
#define RENK_CIZGI       0x8FFFu /* parlak ince tarama çizgisi (136, 255, 255)             */
#define RENK_TEMAS       0xFAA6u /* sade temas halkası (255, 84, 48)                       */
#define RENK_TEMAS_YAZI  0xFF59u /* temas kerteriz/menzil yazısı (255, 232, 200)           */
#define RENK_TEMAS_GOLGE 0x0021u /* temas yazısı 1 px gölgesi (0, 4, 8)                    */
#define RENK_YAZI_BASLIK 0x859Au /* bant başlık / ikincil metin (128, 176, 208)            */
#define RENK_YAZI_DEGER  0xF7DFu /* bant değer metni (240, 248, 255)                       */
#define RENK_DURUM_AKTIF 0x4755u /* oturum AKTIF (64, 232, 168)                            */
#define RENK_DURUM_IDLE  0xFE08u /* oturum IDLE (248, 192, 64)                             */
#define RENK_DURUM_YOK   0xFB4Cu /* bağlantı / veri yok vurgusu (248, 104, 96)             */

/* ---- gölge baytı: alt 5 bit yankı seviyesi, üst 3 bit sahip ---------------------------- */

#define SAHIP_YANKI   0u
#define SAHIP_ETIKET  1u /* harita içi menzil etiketi (dolgu + yazı)                       */
#define SAHIP_IZ0     2u /* 2, 3, 4: tarama çizgisi / iz yuvaları                          */
#define SAHIP_ISARET  5u /* temas halkası ve yazısı                                        */
#define SEVIYE_MASKE  31u
#define HALKA_SEVIYE  7u /* bundan zayıf yankıda (genlik < 56) menzil halkası görünür      */

/* ---- yerleşim sabitleri (tüm yazılar merkez (240,240), r ≤ 228 px içinde) --------------- */

#define UST_SATIR1_Y      32u  /* bağlantı durumu (ölçek 1, y=32..38, r_max ≈ 213,5 px)    */
#define UST_SATIR2_Y      44u  /* görüntü ölçeği (ölçek 2, y=44..57, r_max ≈ 211,3 px)     */
#define ALT_SATIR1_Y      417u /* dip mesafesi (ölçek 2, y=417..430, r_max ≈ 201,5 px)     */
#define ALT_SATIR2_Y      437u /* satır/atlanan sayacı (ölçek 1, y=437..443, r_max ≈ 211 px)*/
#define UST_GENISLIK_1    16u
#define UST_GENISLIK_2    13u
#define ALT_GENISLIK_1    11u
#define ALT_GENISLIK_2    19u  /* "SAT:999+/S ATL:999K" en uzun hâl; yarı genişlik 57 px    */
#define ETIKET_DIS_GEN    6u

#define VERI_YOK_Y1       220u /* "VERI YOK" (ölçek 3, 21 px yüksek)                       */
#define VERI_YOK_Y2       248u /* "SONAR BEKLENIYOR" (ölçek 1, 7 px yüksek)                */

/* VERI YOK temizleme bölgesi: üst (y≤57) ve alt (y≥417) bantlara dokunmadan dış halka,
   çentikler ve 45° dış menzil etiketini (r ≤ 212 px) tamamen temizler (B10). */
#define TEMIZ_Y_BAS       62u
#define TEMIZ_Y_SON       414u
#define TEMIZ_YARICAP     212u

/* ---- iş birimi karşılıkları ------------------------------------------------------------- */

#define SATIR_BASLA_MALIYET 32u
#define KAPLAMA_KUR_MALIYET 16u  /* satır sonu / çerçeve kaplama listesinin kurulması       */
#define BANT_KUR_MALIYET    32u  /* bant metinlerinin biçimlenmesi ve karşılaştırılması    */
#define KAMA_KESIT_MALIYET  4u
#define KAYMA_ESLE_MALIYET  24u
#define TARA_ORNEK          8u   /* bir birimde taranan örnek                              */
#define TARA_BLOK           4u   /* tarama en çok dört birimlik (32 örnek) bloklarla ilerler;
                                    blok kalan bütçeden büyük olamaz                       */
#define TARA_BITIR_MALIYET  8u   /* tarama sonu: tur birikimi ve temas izleme               */
#define ISARET_KUR_MALIYET  8u   /* temas işareti etiket metni ve yerinin hazırlanması      */
/* Bir kutunun kutulanması: 1 + (kutuya düşen örnek) / 4; kutuya en çok
   IDA_PING360_MAX_SAMPLES / HARITA_R + 1 örnek düşer. */
#define KUTU_AZAMI_MALIYET  (1u + (IDA_PING360_MAX_SAMPLES / HARITA_R + 1u) / 4u)
#define TABLO_KUTU          2u   /* bir birimde doldurulan kayma / ters tablo kutusu       */
#define GOLGE_SIL_BAYT      64u  /* bir birimde sıfırlanan gölge baytı                     */
#define KUR_KOTA            32u  /* yeniden boyama ile satır işi bu kadar birimle dönüşür  */
#define KUR_SIRA_ATLA       8u   /* satır birikirken yeniden boyama 8 dönüşte bir koşar    */

/* Bölünemeyen her adım IDA_EKRAN_ASGARI_BUTCE'ye sığar; yeniden boyamayla dönüşümlü koşan satır
   işine verilen kota da bundan küçük değildir (kota yüzünden hiçbir adım ertelenmez). */
_Static_assert(SATIR_BASLA_MALIYET <= IDA_EKRAN_ASGARI_BUTCE &&
                   BANT_KUR_MALIYET <= IDA_EKRAN_ASGARI_BUTCE &&
                   KAPLAMA_KUR_MALIYET <= IDA_EKRAN_ASGARI_BUTCE &&
                   KAYMA_ESLE_MALIYET <= IDA_EKRAN_ASGARI_BUTCE &&
                   KAMA_KESIT_MALIYET <= IDA_EKRAN_ASGARI_BUTCE &&
                   TARA_BITIR_MALIYET <= IDA_EKRAN_ASGARI_BUTCE &&
                   ISARET_KUR_MALIYET <= IDA_EKRAN_ASGARI_BUTCE &&
                   KUTU_AZAMI_MALIYET <= IDA_EKRAN_ASGARI_BUTCE &&
                   KUR_KOTA >= IDA_EKRAN_ASGARI_BUTCE,
               "bolunemeyen adim asgari butceye sigmali");
#define BANT_AZAMI_BEKLEME_US 2000000u /* satır birikse de bantlar en geç 2 s'de bir yenilenir */

/* Satır hazırlığı ve çizim evreleri (`hat_faz`). */
#define HAZ_TARA       0u
#define HAZ_TARA_SON   1u
#define HAZ_KUTULA     2u
#define HAZ_KAYMA      3u
#define HAZ_DOLDUR     4u
#define HAZ_TERS       5u
#define HAZ_KAMA       6u

/* Açısal ara değerleme yerel radyal hizalama sabitleri. */
#define KAYMA_ESIK        72u /* duvar / cisim tepesi eşiği (0–255)                        */
#define KAYMA_KOR_BIN     16u /* yakın alan dönüştürücü çınlaması sabit kalır              */
#define KAYMA_AZAMI_FARK  16  /* tek kamada izin verilen en büyük radyal kayma (px)        */
#define KAYMA_TEPE_AZAMI  IDA_EKRAN_KAYMA_TEPE
#define KARISIM_AZAMI_GRAD 10u /* bundan geniş kamada ara değerleme yapılmaz               */
#define KAMA_AZAMI_GRAD    20u /* bundan geniş açı farkı sıçramadır: dar kama çizilir      */

/* Tarama izi: merkezde yığılma olmaması için sönen iz r ≥ 14 px'ten başlar. */
#define IZ_IC_BASLANGIC   14u

/* ---- otomatik görüntü ölçeği (ayarlanmadı / tahmin) ------------------------------------- */

#define OLCEK_ASGARI_MM     1000u /* en küçük görüntü ölçeği: 1 m                           */
#define UZAK_ESIK_TABAN     64u   /* anlamlı yankı: en az bu genlik …                      */
#define UZAK_ESIK_PAY       5u    /* … ve satır tepesinin 5/8'i (ardışık iki örnekte)      */
#define UZAK_ESIK_PAYDA     8u
#define OLCEK_BUYUT_YUZDE   97u   /* en uzak yankı ölçeğin %97'sini aşarsa ölçek büyür     */
#define OLCEK_KUCULT_YUZDE  90u   /* daha küçük basamağın %90'ına sığarsa ölçek küçülür    */
#define OLCEK_TUR_GRAD      400u  /* karar bir tam turluk taramada bir kez verilir         */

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

/* Örnek taraması 64'ten küçük örnekleri üst iki bitinden tanır (dört örnek tek sınama). */
_Static_assert(UZAK_ESIK_TABAN == 64u && TEMAS_ESIK >= 64u, "tarama hizli yolu on kosulu");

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

/* Bölünemeyen (sabit maliyetli) bir adım için bütçe ayırır. Maliyetin tamamı kalan bütçeye
   sığıyorsa düşülür ve adım koşabilir (true). Sığmıyorsa adım bu çağrıda BAŞLATILMAZ (false):
   `ertelendi` kurulur, çağrı kalan bütçeyi harcamadan döner ve adım sonraki çağrıya kalır;
   böylece hiçbir çağrı kalan bütçesinden fazla iş yapmaz.
   `zorla`: çağrının bütün bütçesi bu adımdan küçüktü ve çağrıda başka iş yapılamadı
   (`ida_ekran_resim_adim` kurar; yalnız bütçe < IDA_EKRAN_ASGARI_BUTCE iken olabilir). O tek
   adım koşar; bütçeyi aşan kısım `fazla`ya yazılır, çizim hiçbir bütçede takılmaz. */
static bool butce_ayir(ida_ekran_resim_t *r, uint32_t *butce, uint32_t maliyet)
{
    if (*butce >= maliyet) {
        *butce -= maliyet;
        return true;
    }
    if (r->zorla) {
        r->zorla = false;
        r->fazla += maliyet - *butce;
        *butce = 0u;
        return true;
    }
    r->ertelendi = true;
    return false;
}

static void piksel(ida_ekran_resim_t *r, int32_t x, int32_t y, uint16_t renk)
{
    if (x >= 0 && y >= 0 && x < (int32_t)EKRAN_W && y < (int32_t)EKRAN_H) {
        r->tampon[(uint32_t)y * EKRAN_W + (uint32_t)x] = renk;
    }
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

/* ---- harita gölgesi --------------------------------------------------------------------- */

/* Merkeze göre (x sağa, y yukarı) piksel harita dairesindeyse gölge indisini verir. */
static bool golge_yer(const ida_ekran_resim_t *r, int32_t x, int32_t y, uint32_t *gi)
{
    const int32_t ay = y < 0 ? -y : y;
    if (ay >= (int32_t)HARITA_R) {
        return false;
    }
    const int32_t dx = (int32_t)r->disk_x[ay];
    if (x < -dx || x > dx) {
        return false;
    }
    *gi = r->golge_ofs[(uint32_t)(y + (int32_t)HARITA_R - 1)] + (uint32_t)(x + dx);
    return true;
}

static bool halka_d2(uint32_t d2)
{
    return (d2 >= HALKA_1 * HALKA_1 && d2 < (HALKA_1 + 1u) * (HALKA_1 + 1u)) ||
           (d2 >= HALKA_2 * HALKA_2 && d2 < (HALKA_2 + 1u) * (HALKA_2 + 1u)) ||
           (d2 >= HALKA_3 * HALKA_3 && d2 < (HALKA_3 + 1u) * (HALKA_3 + 1u));
}

/* Yankı katmanının rengi: seviye ve merkeze uzaklığın karesinden. Zayıf yankıda menzil
   halkası ve merkez araç noktası görünür; kama döngüsündeki `bayrak` kuralıyla aynıdır. */
static uint16_t yanki_rengi(const ida_ekran_resim_t *r, uint32_t sev, uint32_t d2)
{
    if (d2 == 0u) {
        return RENK_DIS_HALKA;
    }
    if (sev < HALKA_SEVIYE && (d2 < 4u || halka_d2(d2))) {
        return RENK_HALKA;
    }
    return r->palet32[sev];
}

/* Harita içinde sahipli piksel: etiket, işaretin altına yazılmaz; işaret her şeyin üstündedir. */
static void sahipli_piksel(ida_ekran_resim_t *r, int32_t px, int32_t py, uint16_t renk,
                           uint32_t sahip)
{
    uint32_t gi = 0u;
    if (!golge_yer(r, px - (int32_t)MERKEZ_X, (int32_t)MERKEZ_Y - py, &gi)) {
        return;
    }
    const uint32_t b = r->golge[gi];
    if (sahip == SAHIP_ETIKET && (b >> 5) == SAHIP_ISARET) {
        return;
    }
    r->golge[gi] = (uint8_t)((sahip << 5) | (b & SEVIYE_MASKE));
    r->golge_temiz = false; /* sahiplik yazıldı: sonraki ölçek değişimi gölgeyi sıfırlamalı */
    r->tampon[(uint32_t)py * EKRAN_W + (uint32_t)px] = renk;
}

static void izleri_sifirla(ida_ekran_resim_t *r)
{
    for (uint32_t s = 0u; s < IDA_EKRAN_IZ_ADET; s++) {
        r->iz_var[s] = false;
        r->iz_kademe[s] = 0u;
    }
    r->iz_adim_i = 0u;
}

/* ---- sınırlı yazıcı: bant ve etiket metinleri tampon boyunu aşamaz (#1) ------------------ */

typedef struct {
    char *p;
    char *son; /* sonlandırıcının yazılabileceği son konum */
} yazici_t;

static void yz_ac(yazici_t *y, char *tampon, uint32_t kapasite)
{
    y->p = tampon;
    y->son = tampon + (kapasite - 1u);
    *y->p = '\0';
}

static void yz_kar(yazici_t *y, char c)
{
    if (y->p < y->son) {
        *y->p++ = c;
        *y->p = '\0';
    }
}

static void yz_str(yazici_t *y, const char *s)
{
    while (*s != '\0') {
        yz_kar(y, *s++);
    }
}

static void yz_u32(yazici_t *y, uint32_t v)
{
    char t[10];
    uint32_t n = 0u;
    do {
        t[n++] = (char)('0' + (char)(v % 10u));
        v /= 10u;
    } while (v != 0u && n < sizeof t);
    while (n > 0u) {
        /* Dizin önce azaltılır ve sınırı açıkça denetlenir (n ≤ sizeof t kuruludur; yalnızca
           MSVC /analyze'ın `--n` okumasını -1 sanmasını önler, davranış aynıdır). */
        n--;
        if (n < sizeof t) {
            yz_kar(y, t[n]);
        }
    }
}

/* mm -> sıkı metre metni (başta boşluk yok): <10 m "D.DD", <100 m "DD.D", ≥100 m "DDD". */
static void yz_metre(yazici_t *y, uint32_t mm)
{
    if (mm < 10000u) {
        const uint32_t kesir = mm % 1000u;
        yz_u32(y, mm / 1000u);
        yz_kar(y, '.');
        yz_kar(y, (char)('0' + (char)(kesir / 100u)));
        yz_kar(y, (char)('0' + (char)((kesir / 10u) % 10u)));
        return;
    }
    if (mm < 100000u) {
        yz_u32(y, mm / 1000u);
        yz_kar(y, '.');
        yz_kar(y, (char)('0' + (char)((mm % 1000u) / 100u)));
        return;
    }
    uint32_t tam = mm / 1000u;
    if (tam > 999u) {
        tam = 999u;
    }
    yz_u32(y, tam);
}

/* Sayaç en çok 4 karakter: 0–9999 olduğu gibi, 10 000–999 999 "NNNK", üstü ">1M". */
static void yz_sayac(yazici_t *y, uint32_t v)
{
    if (v < 10000u) {
        yz_u32(y, v);
    } else if (v < 1000000u) {
        yz_u32(y, v / 1000u);
        yz_kar(y, 'K');
    } else {
        yz_str(y, ">1M");
    }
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

/* Metni iki yandan boşlukla sabit genişliğe getirir (genislik < tampon boyu olmalı):
   bant satırı her yenilemede aynı hücreleri kullanır. */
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

/* `ilk`: kör mesafeden sonra TEMAS_ESIK'i geçen ilk örnek (ileri taramada bulunur; yoksa n).
   Buradan sonrası sabit sınırlıdır (en çok TEMAS_KUME_ORNEK + 2 · TEMAS_ARKA_ORNEK örnek). */
static bool temas_adayi_bul(const ida_ekran_satir_t *s, uint32_t kor, uint32_t ilk,
                            uint16_t *idx)
{
    if (ilk >= s->n_samples) {
        return false;
    }
    const uint32_t i = ilk;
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

/* Temas izleme saat yönündeki taramaya göre yazılmıştır (açı farkı ve aday genişliği saat
   yönünde ölçülür). Ters taramada bu hesap yanlış sonuç verir (#10): o yöndeki davranış
   doğrulanana kadar temas katmanı ters taramada bilerek gizlenir. */
static void temas_gizle(ida_ekran_resim_t *r, uint16_t aci)
{
    r->aday.var = false;
    r->aday.duvar = false;
    r->aday.satir = 0u;
    temaslari_sil(r);
    r->onceki_aci = aci;
    r->onceki_aci_var = true;
}

static void temas_satir_isle(ida_ekran_resim_t *r, const ida_ekran_satir_t *s, uint32_t kor,
                             uint32_t ilk)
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
    if (!temas_adayi_bul(s, kor, ilk, &idx)) {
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

/* ---- artımlı yazı, dikdörtgen ve çerçeve halkası ---------------------------------------- */

static void yazi_basla(ida_ekran_resim_t *r, uint16_t x, uint16_t y, const char *metin,
                       uint8_t olcek, uint16_t renk, bool sahipli, uint32_t maske)
{
    r->yazi_metin = metin;
    r->yazi_maske = maske;
    r->yazi_x = x;
    r->yazi_y = y;
    r->yazi_olcek = olcek;
    r->yazi_renk = renk;
    r->yazi_sahipli = sahipli;
    r->yazi_harf = 0u;
    r->yazi_sutun = 0u;
    r->yazi_satir = 0u;
    r->yazi_dx = 0u;
    r->yazi_dy = 0u;
}

/* Bütçe biterse false; yazı bittiyse true. Sahipli kipte (harita içi etiket) yalnız harf
   pikselleri etiket sahipliğiyle boyanır; opak kipte 6 sütunluk hücre arka planla birlikte
   yazılır. Maskede biti 0 olan karakter hücresi atlanır (ekranda zaten aynı karakter var). */
static IDA_ACILMAZ bool yazi_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    const uint8_t sutun_sinir = r->yazi_sahipli ? 5u : 6u;
    const uint32_t olcek = r->yazi_olcek;
    for (;;) {
        char c = r->yazi_metin[r->yazi_harf];
        if (c == '\0') {
            return true;
        }
        const bool atla = r->yazi_harf < 32u && ((r->yazi_maske >> r->yazi_harf) & 1u) == 0u;
        if (atla || r->yazi_sutun >= sutun_sinir) {
            r->yazi_sutun = 0u;
            r->yazi_satir = 0u;
            r->yazi_dx = 0u;
            r->yazi_dy = 0u;
            r->yazi_harf++;
            continue;
        }
        if (*butce == 0u) {
            return false;
        }
        bool dolu = false;
        if (r->yazi_sutun < 5u) {
            if (c < ' ' || c > '^') {
                c = ' ';
            }
            const uint8_t *g = FONT[(uint8_t)c - 0x20u];
            dolu = (g[r->yazi_sutun] & (uint8_t)(1u << r->yazi_satir)) != 0u;
        }
        const int32_t px = (int32_t)r->yazi_x +
                           (int32_t)(((uint32_t)r->yazi_harf * 6u + r->yazi_sutun) * olcek +
                                     r->yazi_dx);
        const int32_t py = (int32_t)r->yazi_y + (int32_t)((uint32_t)r->yazi_satir * olcek +
                                                          r->yazi_dy);
        if (!r->yazi_sahipli) {
            piksel(r, px, py, dolu ? r->yazi_renk : RENK_ARKA);
        } else if (dolu) {
            sahipli_piksel(r, px, py, r->yazi_renk, SAHIP_ETIKET);
        }
        (*butce)--;
        r->yazi_dy++;
        if (r->yazi_dy >= olcek) {
            r->yazi_dy = 0u;
            r->yazi_dx++;
            if (r->yazi_dx >= olcek) {
                r->yazi_dx = 0u;
                r->yazi_satir++;
                if (r->yazi_satir >= 7u) {
                    r->yazi_satir = 0u;
                    r->yazi_sutun++;
                }
            }
        }
    }
}

static bool dikdortgen_adim(ida_ekran_resim_t *r, uint16_t x0, uint16_t y0, uint16_t gen,
                            uint16_t yuk, uint16_t renk, bool sahipli, uint32_t *butce)
{
    while (r->dik_y < yuk) {
        while (r->dik_x < gen) {
            if (*butce == 0u) {
                return false;
            }
            const int32_t px = (int32_t)x0 + (int32_t)r->dik_x;
            const int32_t py = (int32_t)y0 + (int32_t)r->dik_y;
            if (sahipli) {
                sahipli_piksel(r, px, py, renk, SAHIP_ETIKET);
            } else {
                piksel(r, px, py, renk);
            }
            (*butce)--;
            r->dik_x++;
        }
        r->dik_x = 0u;
        r->dik_y++;
    }
    return true;
}

/* Yarıçap bandı [ro, ro + 1) içindeki pikseller (kama ve yeniden boyamadaki halka kuralıyla
   aynı tanım). Her yazılan piksel bir birimdir; kesit kurulumu da bir birimdir (#3).
   Döngü sekil_y ≤ ro ve sekil_x ≤ halka_x_son ile yapısal olarak sınırlıdır. */
static bool halka_adim(ida_ekran_resim_t *r, uint16_t ro16, uint16_t renk, uint32_t *butce)
{
    const int32_t ro = (int32_t)ro16;
    while ((int32_t)r->sekil_y <= ro) {
        if (*butce == 0u) {
            return false;
        }
        const int32_t y = (int32_t)r->sekil_y;
        if (!r->halka_span_var) {
            const uint32_t t = (uint32_t)(ro * ro - y * y);
            r->sekil_x = (int16_t)(t == 0u ? 0 : (int32_t)isqrt32(t - 1u) + 1);
            r->halka_x_son = (int16_t)isqrt32((uint32_t)((ro + 1) * (ro + 1) - 1 - y * y));
            r->halka_taraf = 0u;
            r->halka_span_var = true;
            (*butce)--;
            continue;
        }
        if (r->sekil_x > r->halka_x_son) {
            r->sekil_y++;
            r->halka_span_var = false;
            continue;
        }
        const int32_t x = r->halka_taraf == 0u ? (int32_t)r->sekil_x : -(int32_t)r->sekil_x;
        piksel(r, (int32_t)MERKEZ_X + x, (int32_t)MERKEZ_Y - y, renk);
        (*butce)--;
        if (r->halka_taraf == 0u && r->sekil_x != 0) {
            r->halka_taraf = 1u;
        } else {
            r->halka_taraf = 0u;
            r->sekil_x++;
        }
    }
    return true;
}

/* ---- tarama çizgisi ve sönen iz (gölgede sahipli; ayrı piksel yedeği yok) --------------- */

/* Sönen iz kademesinin rengi: yankı palet renginin camgöbeğiyle karışımı (tablo kurulumu). */
static uint16_t iz_rengi(uint16_t bg, uint32_t kademe)
{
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

static void cizgi_basla(ida_ekran_resim_t *r, uint32_t yuva)
{
    const int32_t hx = r->iz_dx[yuva];
    const int32_t hy = r->iz_dy[yuva];
    r->sekil_x = 0;
    r->sekil_y = 0;
    r->cizgi_dx = (uint16_t)(hx < 0 ? -hx : hx);
    r->cizgi_dy = (uint16_t)(hy < 0 ? -hy : hy);
    r->cizgi_sx = (int8_t)(hx < 0 ? -1 : 1);
    r->cizgi_sy = (int8_t)(hy < 0 ? -1 : 1);
    r->cizgi_hata = (int32_t)r->cizgi_dx - (int32_t)r->cizgi_dy;
    r->cizgi_adim_kalan = (uint16_t)(r->cizgi_dx > r->cizgi_dy ? r->cizgi_dx : r->cizgi_dy);
    r->iz_adim_i = 0u;
}

/* Yuvanın çizgisini merkezden uca yürür: tam Bresenham (dört çeyrek). Ana eksen her adımda
   bir ilerlediğinden çizgi tam `cizgi_adim_kalan + 1` pikseldir; bu sayaç yapısal sonlanma
   güvencesidir (B1). Aynı uç nokta her zaman aynı piksel dizisini verir: çiz, soldur ve geri
   al aynı pikselleri dolaşır. Her piksel bir iş birimidir; durum yerel değişkenlerde yürür.

   ÇİZ: pikseli yuvaya alır (işaret ve etiketin altında kalır; eski iz yuvalarından devralır).
   SOL/GERİ: yalnız hâlâ bu yuvanın olan piksele dokunur; renk gölgedeki GÜNCEL yankıdan
   üretilir (#4: üst üste gelen izlerde eski renk geri konamaz). Sönen izin rengi, yankı
   seviyesinin palet renginin camgöbeğiyle karışımıdır (`iz_palet`, kurulumda hesaplanır).
   Soldurmada (0 -> 1) merkezdeki ilk IZ_IC_BASLANGIC piksel bırakılır: iz merkezde yığılmaz. */
static IDA_ACILMAZ bool cizgi_yuru(ida_ekran_resim_t *r, uint32_t yuva, uint8_t tur,
                                   uint32_t *butce)
{
    const int32_t dx = (int32_t)r->cizgi_dx;
    const int32_t dy = (int32_t)r->cizgi_dy;
    const int32_t sx = (int32_t)r->cizgi_sx;
    const int32_t sy = (int32_t)r->cizgi_sy;
    const uint32_t etiket = SAHIP_IZ0 + yuva;
    const uint32_t kademe = r->iz_kademe[yuva];
    const uint16_t *const iz_palet = r->iz_palet[kademe == 0u ? 0u : 1u];
    int32_t x = (int32_t)r->sekil_x;
    int32_t y = (int32_t)r->sekil_y;
    int32_t hata = r->cizgi_hata;
    uint32_t kalan = r->cizgi_adim_kalan;
    uint32_t indis = r->iz_adim_i;
    uint32_t b_kalan = *butce;
    bool bitti = false;

    r->golge_temiz = false; /* çizgi yuvası gölgeye sahiplik yazar */
    while (b_kalan != 0u) {
        b_kalan--;
        const int32_t ay = y < 0 ? -y : y;
        if (ay < (int32_t)HARITA_R) {
            const int32_t yari = (int32_t)r->disk_x[ay];
            if (x >= -yari && x <= yari) {
                uint8_t *const g = &r->golge[r->golge_ofs[(uint32_t)(y + (int32_t)HARITA_R - 1)] +
                                             (uint32_t)(x + yari)];
                uint16_t *const fb = &r->tampon[(uint32_t)((int32_t)MERKEZ_Y - y) * EKRAN_W +
                                                (uint32_t)((int32_t)MERKEZ_X + x)];
                const uint32_t b = *g;
                const uint32_t sahip = b >> 5;
                const uint32_t sev = b & SEVIYE_MASKE;
                if (tur == IDA_KAP_CIZGI_CIZ) {
                    if (sahip != SAHIP_ISARET && sahip != SAHIP_ETIKET) {
                        *g = (uint8_t)((etiket << 5) | sev);
                        *fb = RENK_CIZGI;
                    }
                } else if (sahip == etiket) {
                    if (tur == IDA_KAP_IZ_GERI || (kademe == 0u && indis < IZ_IC_BASLANGIC)) {
                        *g = (uint8_t)sev;
                        *fb = yanki_rengi(r, sev, (uint32_t)(x * x + y * y));
                    } else {
                        *fb = iz_palet[sev];
                    }
                }
            }
        }
        if (kalan == 0u) {
            bitti = true;
            break;
        }
        kalan--;
        indis++;
        const int32_t e2 = 2 * hata;
        if (e2 >= -dy) {
            hata -= dy;
            x += sx;
        }
        if (e2 <= dx) {
            hata += dx;
            y += sy;
        }
    }
    r->sekil_x = (int16_t)x;
    r->sekil_y = (int16_t)y;
    r->cizgi_hata = hata;
    r->cizgi_adim_kalan = (uint16_t)kalan;
    r->iz_adim_i = (uint16_t)indis;
    *butce = b_kalan;
    return bitti;
}

/* ---- temas işareti (küçük halka + kerteriz/menzil etiketi) ------------------------------ */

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
    yazici_t y;
    yz_ac(&y, r->temas_yazi, sizeof r->temas_yazi);
    yz_u32(&y, kerteriz);
    yz_kar(&y, '^'); /* derece halkası ° */
    yz_kar(&y, ' ');
    yz_metre(&y, menzil_mm);
    yz_kar(&y, 'M');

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
}

/* İşaretin bir pikseli (ekran koordinatı). ÇİZ: sahipliği alır. GERİ: yalnız hâlâ işaretin
   olan pikseli gölgedeki güncel yankıya döndürür. Harita dairesi dışına hiç yazılmaz. */
static void isaret_nokta(ida_ekran_resim_t *r, int32_t px, int32_t py, uint16_t renk, bool ciz)
{
    if (ciz) {
        sahipli_piksel(r, px, py, renk, SAHIP_ISARET);
        return;
    }
    const int32_t x = px - (int32_t)MERKEZ_X;
    const int32_t y = (int32_t)MERKEZ_Y - py;
    uint32_t gi = 0u;
    if (!golge_yer(r, x, y, &gi)) {
        return;
    }
    const uint32_t b = r->golge[gi];
    if ((b >> 5) != SAHIP_ISARET) {
        return;
    }
    r->golge[gi] = (uint8_t)(b & SEVIYE_MASKE);
    r->tampon[(uint32_t)py * EKRAN_W + (uint32_t)px] =
        yanki_rengi(r, b & SEVIYE_MASKE, (uint32_t)(x * x + y * y));
}

static void isaret_basla(ida_ekran_resim_t *r)
{
    r->isaret_faz = 0u;
    r->isaret_harf = 0u;
    r->isaret_sutun = 0u;
    r->isaret_satir = 0u;
    r->isaret_i = 0u;
}

/* İşareti artımlı çizer ya da kaldırır; sıra yazı gölgesi -> yazı -> halka (sonraki öncekinin
   üstüne yazar). Çiz ve kaldır aynı geometriyi dolaşır: `temas_yazi` ve konum arada değişmez. */
static IDA_ACILMAZ bool isaret_adim(ida_ekran_resim_t *r, bool ciz, uint32_t *butce)
{
    while (r->isaret_faz < 2u) {
        const int32_t kay = r->isaret_faz == 0u ? 1 : 0;
        const uint16_t renk = r->isaret_faz == 0u ? RENK_TEMAS_GOLGE : RENK_TEMAS_YAZI;
        while (r->isaret_harf < sizeof r->temas_yazi && r->temas_yazi[r->isaret_harf] != '\0') {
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
                isaret_nokta(r, px, py, renk, ciz);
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
    while (r->isaret_i < TEMAS_HALKA_SAYI) {
        if (*butce == 0u) {
            return false;
        }
        const int32_t px = (int32_t)r->isaret_x + TEMAS_HALKA[r->isaret_i][0];
        const int32_t py = (int32_t)r->isaret_y - TEMAS_HALKA[r->isaret_i][1];
        isaret_nokta(r, px, py, RENK_TEMAS, ciz);
        r->isaret_i++;
        (*butce)--;
    }
    return true;
}

/* ---- kaplama adımları (seçici yenileme) ------------------------------------------------- */

static void kap_ekle(ida_ekran_resim_t *r, ida_kap_tur_t tur, uint8_t bayrak, uint16_t a,
                     uint16_t b, uint16_t c, uint16_t d, uint16_t renk, const char *metin,
                     uint32_t maske)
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
    s->maske = maske;
    s->metin = metin;
}

/* Bant satırı: yeni metin ekrandakiyle karakter karakter karşılaştırılır; yalnız değişen
   hücreler çizilir (renk değiştiyse ya da ekrandaki hâl bilinmiyorsa hepsi). */
static void bant_satir_ekle(ida_ekran_resim_t *r, char *ekrandaki, uint32_t genislik,
                            uint32_t indis, uint16_t y, uint8_t olcek, uint16_t renk)
{
    sabit_genislik(r->bant_yeni, genislik);
    const bool tam = r->bant_tam || r->bant_renk[indis] != renk;
    uint32_t maske = 0u;
    uint32_t i = 0u;
    for (; i < genislik && r->bant_yeni[i] != '\0'; i++) {
        if (tam || ekrandaki[i] != r->bant_yeni[i]) {
            maske |= 1u << i;
        }
        ekrandaki[i] = r->bant_yeni[i];
    }
    ekrandaki[i] = '\0';
    r->bant_renk[indis] = renk;
    if (maske != 0u) {
        kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(ekrandaki, olcek), y, olcek, 0u, renk,
                 ekrandaki, maske);
    }
}

static void ust_bant_ekle(ida_ekran_resim_t *r)
{
    const ida_ekran_durum_t *d = &r->durum;
    yazici_t y;
    uint16_t durum_renk = RENK_DURUM_YOK;
    yz_ac(&y, r->bant_yeni, sizeof r->bant_yeni);
    if (d->baglanti == 2u) {
        yz_str(&y, "BAGLANTI: AKTIF");
        durum_renk = RENK_DURUM_AKTIF;
    } else if (d->baglanti == 1u) {
        yz_str(&y, "BAGLANTI: IDLE");
        durum_renk = RENK_DURUM_IDLE;
    } else {
        yz_str(&y, "BAGLANTI: YOK");
    }
    bant_satir_ekle(r, r->ust_yazi[0], UST_GENISLIK_1, 0u, UST_SATIR1_Y, 1u, durum_renk);

    /* Gösterilen menzil, haritanın dış halkasına karşılık gelen GÖRÜNTÜ ölçeğidir. */
    uint16_t menzil_renk = RENK_YAZI_BASLIK;
    yz_ac(&y, r->bant_yeni, sizeof r->bant_yeni);
    if (!r->veri_yok && r->olcek_mm != 0u) {
        yz_str(&y, "MENZIL ");
        yz_metre(&y, r->olcek_mm);
        yz_kar(&y, 'M');
        menzil_renk = RENK_YAZI_DEGER;
    } else {
        yz_str(&y, "MENZIL --");
    }
    bant_satir_ekle(r, r->ust_yazi[1], UST_GENISLIK_2, 1u, UST_SATIR2_Y, 2u, menzil_renk);
}

static void alt_bant_ekle(ida_ekran_resim_t *r)
{
    const ida_ekran_durum_t *d = &r->durum;
    yazici_t y;
    uint16_t dip_renk = RENK_YAZI_BASLIK;
    yz_ac(&y, r->bant_yeni, sizeof r->bant_yeni);
    if (d->ping1d_var) {
        yz_str(&y, "DIP ");
        yz_metre(&y, (uint32_t)d->ping1d_cm * 10u);
        yz_kar(&y, 'M');
        dip_renk = RENK_YAZI_DEGER;
    } else {
        yz_str(&y, "DIP --");
    }
    bant_satir_ekle(r, r->alt_yazi[0], ALT_GENISLIK_1, 2u, ALT_SATIR1_Y, 2u, dip_renk);

    /* En uzun hâl "SAT:999+/S ATL:999K" = 19 karakter = ALT_GENISLIK_2 (#1). Sığmayan sayı
       kesilmez; açık bir gösterime geçer. Yazıcı ayrıca tampon boyunu aşamaz. */
    yz_ac(&y, r->bant_yeni, sizeof r->bant_yeni);
    yz_str(&y, "SAT:");
    if (d->satir_hz > 999u) {
        yz_str(&y, "999+");
    } else {
        yz_u32(&y, d->satir_hz);
    }
    yz_str(&y, "/S ATL:");
    uint32_t toplam = r->atlanan + d->atlanan;
    if (toplam < r->atlanan) {
        toplam = UINT32_MAX; /* toplam taştı: doygun */
    }
    yz_sayac(&y, toplam);
    bant_satir_ekle(r, r->alt_yazi[1], ALT_GENISLIK_2, 3u, ALT_SATIR2_Y, 1u, RENK_YAZI_BASLIK);
}

/* 45° ışını boyunca (50 gradyan, sağ-üst çeyrek) soluk menzil etiketleri. Harita içindeki üç
   etiket (dolgu + yazı) gölgede etiket sahipliğiyle çizilir: kama ve tarama çizgisi üstlerine
   yazmaz, her geçişte yeniden çizilmeleri gerekmez. Ölçek değişince bütün harita gölgeden
   yeniden kurulduğu için eski etiketin pikseli kalmaz (#8). En dıştaki (4.) etiket harita
   dairesinin dışındadır ve sabit genişlikte opak kutuya yazılır. */
static void etiketleri_ekle(ida_ekran_resim_t *r, bool ic, bool dis)
{
    if (r->veri_yok || r->olcek_mm == 0u) {
        return;
    }
    for (uint32_t i = 0u; i < 4u; i++) {
        if ((i < 3u && !ic) || (i == 3u && !dis)) {
            continue;
        }
        const uint32_t mm = (uint32_t)(((uint64_t)r->olcek_mm * (i + 1u)) / 4u);
        yazici_t y;
        yz_ac(&y, r->etiket[i], sizeof r->etiket[i]);
        yz_metre(&y, mm);
        yz_kar(&y, 'M');
        const uint32_t yaricap = (HARITA_R * (i + 1u)) / 4u;
        /* sin(45°) = cos(45°) ≈ 23170 / 32768. */
        const int32_t ofset = dikey_bilesen((int32_t)yaricap, 23170);
        if (i < 3u) {
            const uint16_t ex = (uint16_t)((int32_t)MERKEZ_X + ofset + 3);
            const uint16_t ey = (uint16_t)((int32_t)MERKEZ_Y - ofset - 10);
            const uint16_t tw = metin_genislik(r->etiket[i], 1u);
            kap_ekle(r, IDA_KAP_DIKDORTGEN, 1u, (uint16_t)(ex - 2u), (uint16_t)(ey - 2u),
                     (uint16_t)(tw + 4u), 11u, RENK_ARKA, NULL, 0u);
            kap_ekle(r, IDA_KAP_YAZI, 1u, ex, ey, 1u, 0u, RENK_ETIKET, r->etiket[i],
                     UINT32_MAX);
        } else {
            sabit_genislik(r->etiket[i], ETIKET_DIS_GEN);
            const uint16_t ex = (uint16_t)((int32_t)MERKEZ_X + ofset + 5);
            const uint16_t ey = (uint16_t)((int32_t)MERKEZ_Y - ofset - 11);
            kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)(ex - 2u), (uint16_t)(ey - 2u),
                     (uint16_t)(ETIKET_DIS_GEN * 6u + 3u), 11u, RENK_ARKA, NULL, 0u);
            kap_ekle(r, IDA_KAP_YAZI, 0u, ex, ey, 1u, 0u, RENK_ETIKET, r->etiket[i],
                     UINT32_MAX);
        }
    }
}

static void etiket_bayraklarini_isle(ida_ekran_resim_t *r)
{
    if ((r->etiket_gerek || r->etiket_dis_gerek) && !r->veri_yok && r->olcek_mm != 0u) {
        etiketleri_ekle(r, r->etiket_gerek, r->etiket_dis_gerek);
        r->etiket_gerek = false;
        r->etiket_dis_gerek = false;
    }
}

static void kaplama_baslat(ida_ekran_resim_t *r)
{
    r->kaplama_indis = 0u;
    r->adim_basladi = false;
    r->kaplama_aktif = r->kaplama_sayi > 0u;
}

/* Harita dışı çerçeve: dış halka (yarıçap 168 bandı) ve eksen çentikleri. İç menzil halkaları
   ve merkez noktası yankı katmanının parçasıdır; gölgeden boyanır. */
static void kaplama_kur_cerceve(ida_ekran_resim_t *r)
{
    r->kaplama_sayi = 0u;
    kap_ekle(r, IDA_KAP_HALKA, 0u, (uint16_t)HARITA_R, 0u, 0u, 0u, RENK_DIS_HALKA, NULL, 0u);
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)(MERKEZ_X - 1u),
             (uint16_t)(MERKEZ_Y - HARITA_R - 5u), 3u, 4u, RENK_PRUVA_OKU, NULL, 0u);
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)MERKEZ_X,
             (uint16_t)(MERKEZ_Y - HARITA_R - 7u), 1u, 2u, RENK_PRUVA_OKU, NULL, 0u);
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)(MERKEZ_X + HARITA_R + 2u),
             (uint16_t)MERKEZ_Y, 4u, 1u, RENK_DIS_HALKA, NULL, 0u);
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)MERKEZ_X,
             (uint16_t)(MERKEZ_Y + HARITA_R + 2u), 1u, 4u, RENK_DIS_HALKA, NULL, 0u);
    kap_ekle(r, IDA_KAP_DIKDORTGEN, 0u, (uint16_t)(MERKEZ_X - HARITA_R - 5u),
             (uint16_t)MERKEZ_Y, 4u, 1u, RENK_DIS_HALKA, NULL, 0u);
    r->cerceve_gerek = false;
    kaplama_baslat(r);
}

/* Satır sonu kaplaması. Sıra, tarama çizgisinin hiç kaybolmamasını sağlar (B11):
   1) en eski iz yuvası bırakılır (kademe 2),
   2) temas işareti konumu/değeri değiştiyse ESKİ işaret kaldırılır,
   3) güncel çizgi boşalan yuvaya çizilir,
   4) işaret yeni yerine çizilir,
   5) eski izler bir kademe soldurulur (önce 1->2, sonra eski parlak çizgi 0->1),
   6) gerekiyorsa menzil etiketleri çizilir.
   İşaret, yeni çizgiden ÖNCE kaldırılır: çizgi işaretin sahip olduğu pikselleri atlar, bu
   yüzden işaret çizgiden sonra kaldırılsaydı güncel çizgide işaretin eski yerinde boşluk
   kalırdı. Bu sırayla çizgi eski işaretin yerinden kesintisiz geçer; yeni işaret çizginin
   üstüne gelir. İşaret yalnız çizginin çizimi boyunca ekranda yoktur. (Daha önce çizilmiş
   sönen izlerin kaldırılan işaretin altındaki boşluğu kalır; izler en çok iki satırda söner.)
   Kama, sahipli piksellere yazmadığı için işaret ve etiketin her geçişte tazelenmesi gerekmez. */
static void kaplama_kur_satir_sonu(ida_ekran_resim_t *r)
{
    r->kaplama_sayi = 0u;
    r->cizgi_gerek = false;

    /* Temas işareti: görüntü ölçeğinin dışındaki temas çizilmez. */
    const ida_ekran_temas_t *t = temas_en_yakin(r);
    bool istenen = false;
    int16_t mx = 0;
    int16_t my = 0;
    if (t != NULL && r->olcek_mm != 0u && t->menzil_mm <= r->olcek_mm) {
        uint32_t aci = (uint32_t)t->kerteriz_derece * 400u / 360u;
        if (aci >= 400u) {
            aci -= 400u;
        }
        const uint32_t tq = aci << 16;
        const int32_t rp =
            (int32_t)(((uint64_t)t->menzil_mm * (HARITA_R - 1u)) / r->olcek_mm);
        mx = (int16_t)((int32_t)MERKEZ_X + dikey_bilesen(rp, sin_q15(tq)));
        my = (int16_t)((int32_t)MERKEZ_Y - dikey_bilesen(rp, cos_q15(tq)));
        istenen = true;
    }
    const bool ayni = istenen && r->isaret_var && r->isaret_x == mx && r->isaret_y == my &&
                      r->isaret_kerteriz == t->kerteriz_derece &&
                      r->isaret_menzil_mm == t->menzil_mm;

    int32_t bos = -1;
    for (uint8_t s = 0u; s < IDA_EKRAN_IZ_ADET; s++) {
        if (r->iz_var[s] && r->iz_kademe[s] >= 2u) {
            kap_ekle(r, IDA_KAP_IZ_GERI, s, 0u, 0u, 0u, 0u, 0u, NULL, 0u);
            if (bos < 0) {
                bos = (int32_t)s;
            }
        }
    }
    for (uint8_t s = 0u; s < IDA_EKRAN_IZ_ADET && bos < 0; s++) {
        if (!r->iz_var[s]) {
            bos = (int32_t)s;
        }
    }
    if (!ayni && r->isaret_var) {
        kap_ekle(r, IDA_KAP_ISARET_GERI, 0u, 0u, 0u, 0u, 0u, 0u, NULL, 0u);
    }
    if (bos >= 0) {
        const uint32_t aci = (uint32_t)r->son_satir.angle_grad << 16;
        const int16_t dx = (int16_t)dikey_bilesen((int32_t)(HARITA_R - 1u), sin_q15(aci));
        const int16_t dy = (int16_t)dikey_bilesen((int32_t)(HARITA_R - 1u), cos_q15(aci));
        kap_ekle(r, IDA_KAP_CIZGI_CIZ, (uint8_t)bos, (uint16_t)dx, (uint16_t)dy, 0u, 0u,
                 RENK_CIZGI, NULL, 0u);
    }
    if (!ayni && istenen) {
        kap_ekle(r, IDA_KAP_ISARET_CIZ, 0u, (uint16_t)mx, (uint16_t)my, t->kerteriz_derece, 0u,
                 0u, NULL, 0u);
        r->isaret_hedef_menzil_mm = t->menzil_mm;
    }
    for (uint8_t s = 0u; s < IDA_EKRAN_IZ_ADET; s++) {
        if (r->iz_var[s] && r->iz_kademe[s] == 1u) {
            kap_ekle(r, IDA_KAP_IZ_SOL, s, 0u, 0u, 0u, 0u, 0u, NULL, 0u);
        }
    }
    for (uint8_t s = 0u; s < IDA_EKRAN_IZ_ADET; s++) {
        if (r->iz_var[s] && r->iz_kademe[s] == 0u) {
            kap_ekle(r, IDA_KAP_IZ_SOL, s, 0u, 0u, 0u, 0u, 0u, NULL, 0u);
        }
    }

    etiket_bayraklarini_isle(r);
    kaplama_baslat(r);
}

/* VERI YOK yazısı (ekran temizliği bittikten sonra). */
static void kaplama_kur_veri_yok(ida_ekran_resim_t *r)
{
    static const char *const h1 = "VERI YOK";
    static const char *const h2 = "SONAR BEKLENIYOR";
    r->kaplama_sayi = 0u;
    kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(h1, 3u), VERI_YOK_Y1, 3u, 0u, RENK_DURUM_YOK, h1,
             UINT32_MAX);
    kap_ekle(r, IDA_KAP_YAZI, 0u, metin_orta_x(h2, 1u), VERI_YOK_Y2, 1u, 0u, RENK_YAZI_BASLIK,
             h2, UINT32_MAX);
    r->veri_yok_yazi_gerek = false;
    r->veri_yok_yazili = true;
    kaplama_baslat(r);
}

/* Üst/alt bilgi bantları ve gerekirse menzil etiketleri. */
static void kaplama_kur_bantlar(ida_ekran_resim_t *r, uint64_t simdi_us)
{
    r->kaplama_sayi = 0u;
    const bool ikisi = r->ust_bant_gerek && r->alt_bant_gerek;
    if (r->ust_bant_gerek) {
        ust_bant_ekle(r);
        r->ust_bant_gerek = false;
    }
    if (r->alt_bant_gerek) {
        alt_bant_ekle(r);
        r->alt_bant_gerek = false;
    }
    if (ikisi) {
        r->bant_tam = false;
    }
    etiket_bayraklarini_isle(r);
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
            /* İşaret kurulumu (etiket metni ve yeri) bölünemez: bütçeye sığmıyorsa bekler. */
            if (a->tur == IDA_KAP_ISARET_CIZ && !butce_ayir(r, butce, ISARET_KUR_MALIYET)) {
                return false;
            }
            switch (a->tur) {
            case IDA_KAP_HALKA:
                r->sekil_y = (int16_t)(-(int32_t)a->a);
                r->halka_span_var = false;
                break;
            case IDA_KAP_DIKDORTGEN:
                r->dik_x = 0u;
                r->dik_y = 0u;
                break;
            case IDA_KAP_YAZI:
                yazi_basla(r, a->a, a->b, a->metin, (uint8_t)a->c, a->renk,
                           (a->bayrak & 1u) != 0u, a->maske);
                break;
            case IDA_KAP_CIZGI_CIZ:
                r->iz_dx[a->bayrak] = (int16_t)a->a;
                r->iz_dy[a->bayrak] = (int16_t)a->b;
                r->iz_kademe[a->bayrak] = 0u;
                r->iz_var[a->bayrak] = true;
                cizgi_basla(r, a->bayrak);
                break;
            case IDA_KAP_IZ_GERI:
            case IDA_KAP_IZ_SOL:
                cizgi_basla(r, a->bayrak);
                break;
            case IDA_KAP_ISARET_GERI:
                isaret_basla(r);
                break;
            case IDA_KAP_ISARET_CIZ:
                temas_etiket_hazirla(r, (int16_t)a->a, (int16_t)a->b, a->c,
                                     r->isaret_hedef_menzil_mm);
                isaret_basla(r);
                r->isaret_var = true; /* yarım çizilmiş işaret de kaldırılabilir olmalı */
                break;
            default:
                break;
            }
            r->adim_basladi = true;
        }
        switch (a->tur) {
        case IDA_KAP_HALKA:
            bitti = halka_adim(r, a->a, a->renk, butce);
            break;
        case IDA_KAP_DIKDORTGEN:
            bitti = dikdortgen_adim(r, a->a, a->b, a->c, a->d, a->renk, (a->bayrak & 1u) != 0u,
                                    butce);
            break;
        case IDA_KAP_YAZI:
            bitti = yazi_adim(r, butce);
            break;
        case IDA_KAP_CIZGI_CIZ:
            bitti = cizgi_yuru(r, a->bayrak, a->tur, butce);
            break;
        case IDA_KAP_IZ_GERI:
            bitti = cizgi_yuru(r, a->bayrak, a->tur, butce);
            if (bitti) {
                r->iz_var[a->bayrak] = false;
            }
            break;
        case IDA_KAP_IZ_SOL:
            bitti = cizgi_yuru(r, a->bayrak, a->tur, butce);
            if (bitti) {
                r->iz_kademe[a->bayrak]++;
            }
            break;
        case IDA_KAP_ISARET_GERI:
            bitti = isaret_adim(r, false, butce);
            if (bitti) {
                r->isaret_var = false;
                r->etiket_gerek = true; /* işaretin örttüğü etiket pikselleri yeniden çizilir */
            }
            break;
        case IDA_KAP_ISARET_CIZ:
            bitti = isaret_adim(r, true, butce);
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

/* ---- otomatik görüntü ölçeği ------------------------------------------------------------ */

/* En uzak anlamlı yankıyı içine alan en küçük ölçek: 1-2-5 basamakları (1 m, 2 m, 5 m, 10 m,
   …) ve en üstte cihaz menzili. Koşul: uzak ≤ yuzde/100 · ölçek. Cihaz menzilini aşmaz.
   Döngü yapısal olarak sınırlıdır (en çok 30 basamak). */
static uint32_t olcek_sec(uint32_t uzak_mm, uint32_t cihaz_mm, uint32_t yuzde)
{
    static const uint8_t carpan[3] = {1u, 2u, 5u};
    uint64_t on = OLCEK_ASGARI_MM;
    for (uint32_t i = 0u; i < 10u; i++) {
        for (uint32_t j = 0u; j < 3u; j++) {
            const uint64_t c = on * carpan[j];
            if (c >= cihaz_mm) {
                return cihaz_mm;
            }
            if ((uint64_t)uzak_mm * 100u <= c * yuzde) {
                return (uint32_t)c;
            }
        }
        on *= 10u;
    }
    return cihaz_mm;
}

/* Yeniden boyamayı başlatır. `yazi_once`: önce yalnız VERI YOK yazısının bulunduğu satır
   kuşağı boyanır (yazı hemen kalkar), ardından tam geçiş yapılır. */
static void kur_baslat(ida_ekran_resim_t *r, bool yazi_once)
{
    r->kur_aktif = true;
    r->kur_sira = true;
    r->kur_span_var = false;
    r->kur_yazi_gecisi = yazi_once;
    if (yazi_once) {
        r->kur_y = (int16_t)((int32_t)MERKEZ_Y - (int32_t)VERI_YOK_Y1);
        r->kur_y_son = (int16_t)((int32_t)MERKEZ_Y - (int32_t)(VERI_YOK_Y2 + 7u));
    } else {
        r->kur_y = (int16_t)(HARITA_R - 1u);
        r->kur_y_son = (int16_t)(-(int32_t)(HARITA_R - 1u));
    }
}

/* Eski ölçeğe ait bütün harita içeriğini geçersiz kılar: gölge sıfırlanır (kısa, satır işini
   bekleten evre), sonra harita gölgeden yeniden boyanır (satırlarla dönüşümlü). Kaplamaların
   sahipliği gölgeyle birlikte silinir; çizgi, işaret ve etiketler yeni ölçekte yeniden çizilir. */
static void harita_sifirla(ida_ekran_resim_t *r)
{
    r->golge_sil_aktif = true;
    r->golge_sil_i = 0u;
    r->golge_temiz = false;
    kur_baslat(r, false);
    izleri_sifirla(r);
    r->isaret_var = false;
    r->onceki_profil_var = false;
    r->etiket_gerek = true;
    r->etiket_dis_gerek = true;
}

/* Gölge temizse (sıfırlandıktan sonra hiçbir yankı ya da sahiplik yazılmadıysa) sıfırlama
   atlanır: açılışta ve VERI YOK'tan dönüşte geçersiz kılınacak içerik yoktur. */
static void olcek_degistir(ida_ekran_resim_t *r, uint32_t yeni_mm)
{
    r->olcek_mm = yeni_mm;
    r->ust_bant_gerek = true;
    r->etiket_gerek = true;
    r->etiket_dis_gerek = true;
    if (!r->golge_temiz && !r->golge_sil_aktif) {
        harita_sifirla(r);
    }
}

/* Bir tam turluk taramanın sonunda verilen karar (histerezisli; her satırda değişmez). */
static uint32_t olcek_karar(ida_ekran_resim_t *r)
{
    const uint32_t uzak = r->tur_uzak_mm;
    r->tur_uzak_mm = 0u;
    r->tur_grad = 0u;
    if (uzak == 0u) {
        return r->olcek_mm; /* turda anlamlı yankı yok: ölçek korunur */
    }
    const uint32_t buyuk = olcek_sec(uzak, r->cihaz_mm, OLCEK_BUYUT_YUZDE);
    if (!r->olcek_ogrenildi) {
        r->olcek_ogrenildi = true;
        return buyuk;
    }
    if (buyuk > r->olcek_mm) {
        return buyuk;
    }
    const uint32_t kucuk = olcek_sec(uzak, r->cihaz_mm, OLCEK_KUCULT_YUZDE);
    if (kucuk < r->olcek_mm) {
        return kucuk;
    }
    return r->olcek_mm;
}

/* ---- satır hazırlığı (kaldığı yerden sürer) ve kama rasterleştirmesi --------------------- */

static void kuyruk_ilerle(ida_ekran_resim_t *r)
{
    r->kuyruk_bas = (uint8_t)((r->kuyruk_bas + 1u) % IDA_EKRAN_KUYRUK);
    r->kuyruk_adet--;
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

/* (onceki_r, onceki_sh) noktasından `dg` düğümüne giden doğrunun Q16 eğimi; son düğümden
   sonra kayma sabittir (eğim 0). Düğümler artan yarıçaplıdır: payda > 0. */
static int32_t kayma_egim(const ida_ekran_resim_t *r, uint32_t dg, int32_t onceki_r,
                          int32_t onceki_sh)
{
    if (dg >= r->dugum_n) {
        return 0;
    }
    const int32_t aralik = (int32_t)r->dugum_r[dg] - onceki_r;
    if (aralik <= 0) {
        return 0;
    }
    return (((int32_t)r->dugum_sh[dg] - onceki_sh) * 65536) / aralik;
}

/* Tepe eşleme: en çok KAYMA_TEPE_AZAMI düğüm (yarıçap, kayma), yarıçapa göre artan. */
static void kayma_dugumleri(ida_ekran_resim_t *r, const uint8_t *p0, const uint8_t *p1)
{
    uint16_t k0[KAYMA_TEPE_AZAMI];
    uint16_t k1[KAYMA_TEPE_AZAMI];
    const uint32_t n0 = tepe_bul(p0, k0, KAYMA_TEPE_AZAMI);
    const uint32_t n1 = tepe_bul(p1, k1, KAYMA_TEPE_AZAMI);
    bool kullanildi[KAYMA_TEPE_AZAMI] = {false, false, false, false};
    uint32_t dugum_n = 0u;
    uint32_t onceki = KAYMA_KOR_BIN;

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
            const uint32_t orta = ((uint32_t)k0[a] + (uint32_t)k1[en_b]) / 2u;
            if (orta > onceki) {
                r->dugum_r[dugum_n] = (uint16_t)orta;
                r->dugum_sh[dugum_n] = (int16_t)((int32_t)k1[en_b] - (int32_t)k0[a]);
                dugum_n++;
                onceki = orta;
            }
        }
    }
    r->dugum_n = (uint8_t)dugum_n;
    r->kay_d = 0u;
    r->kay_rad = 0u;
    r->kay_onceki_r = (uint16_t)KAYMA_KOR_BIN;
    r->kay_onceki_sh = 0;
    r->kay_egim = kayma_egim(r, 0u, (int32_t)KAYMA_KOR_BIN, 0);
}

/* Örnek dizisinin 16 baytlık bloklarla kopyası; `n` 16'nın katına yukarı yuvarlanır. Her iki
   dizi de IDA_PING360_MAX_SAMPLES (16'nın katı) bayttır: dizi dışına taşılmaz. Bayt bayt
   kütüphane kopyasına göre kat kat hızlıdır (kartta 1 200 örnek ≈ 40 µs sürüyordu). */
_Static_assert(IDA_PING360_MAX_SAMPLES % 16u == 0u, "ornek dizisi 16 baytin kati olmali");
_Static_assert(IDA_EKRAN_HARITA_R % 8u == 0u, "profil dizisi 8 baytin kati olmali");
static void ornek_kopyala(uint8_t *hedef, const uint8_t *kaynak, uint32_t n)
{
    for (uint32_t i = 0u; i < n; i += 16u) {
        uint32_t w[4];
        memcpy(w, kaynak + i, sizeof w);
        memcpy(hedef + i, w, sizeof w);
    }
}

/* Satır halkadan alınır (B4: yuva hemen boşalır, çizim `son_satir` kopyasından sürer), görüntü
   ölçeği ve kama geometrisi kurulur. Sabit sınırlı, bölünemeyen iştir: çağıran önce
   SATIR_BASLA_MALIYET birimi ayırır (`butce_ayir`); sığmıyorsa satır o çağrıda başlatılmaz.
   Örnek taraması, kutulama ve tablolar sonraki evrelerde bütçeyle sürer (#2). */
static IDA_ACILMAZ void hat_basla(ida_ekran_resim_t *r)
{
    const ida_ekran_satir_t *k = &r->kuyruk[r->kuyruk_bas];
    r->son_satir.angle_grad = k->angle_grad;
    r->son_satir.n_samples = k->n_samples;
    r->son_satir.sample_period = k->sample_period;
    r->son_satir.kopuk = k->kopuk;
    ornek_kopyala(r->son_satir.data, k->data, k->n_samples);
    kuyruk_ilerle(r);
    const ida_ekran_satir_t *s = &r->son_satir;

    /* Görüntü ölçeği: cihaz menzili değiştiyse baştan öğrenilir; yoksa tur sonu kararı.
       Menzil, kör mesafe ve gösterilen örnek sayısı (64 bit bölmeler) yalnız satır biçimi ya
       da ölçek değişince yeniden hesaplanır. */
    uint32_t olcek = r->olcek_mm;
    const bool bicim_degisti = s->n_samples != r->on_n || s->sample_period != r->on_sp;
    if (bicim_degisti) {
        r->on_n = s->n_samples;
        r->on_sp = s->sample_period;
        const uint32_t cihaz_mm = ida_ekran_menzil_mm(s->n_samples, s->sample_period);
        const uint32_t aralik = ornek_aralik_um(s->sample_period);
        uint32_t kor = (TEMAS_KOR_MM * 1000u + aralik - 1u) / aralik;
        if (kor > s->n_samples) {
            kor = s->n_samples;
        }
        r->tara_kor = (uint16_t)kor;
        if (cihaz_mm != r->cihaz_mm) {
            r->cihaz_mm = cihaz_mm;
            r->tur_uzak_mm = 0u;
            r->tur_grad = 0u;
            r->olcek_ogrenildi = false;
            r->olcek_karar_bekliyor = false;
            olcek = cihaz_mm;
        }
    }
    if (r->olcek_karar_bekliyor) {
        olcek = olcek_karar(r);
        r->olcek_karar_bekliyor = false;
    }
    if (olcek == 0u) {
        olcek = 1u; /* 1 mm'den kısa cihaz menzili: bölme güvencesi */
    }
    const bool olcek_degisti = olcek != r->olcek_mm;
    if (olcek_degisti) {
        olcek_degistir(r, olcek);
    }
    /* `golge_temiz` burada düşürülmez: bu satırın başlattığı sıfırlama bitince bayrak yeniden
       kurulur ve satırın kaması ile kaplamaları ondan SONRA yazılır. Bayrağı gölgeye yazan
       yollar düşürür (kama_adim, sahipli_piksel, cizgi_yuru); böylece hemen sonraki satır
       ölçeği yeniden değiştirirse bu satırın yankıları ve sahiplikleri de geçersiz kılınır. */
    if (bicim_degisti || olcek_degisti) {
        uint32_t goster = (uint32_t)(((uint64_t)s->n_samples * r->olcek_mm) /
                                     (r->cihaz_mm != 0u ? r->cihaz_mm : 1u));
        if (goster > s->n_samples) {
            goster = s->n_samples;
        }
        if (goster == 0u) {
            goster = 1u;
        }
        r->goster_n = (uint16_t)goster;
    }

    /* Kama aralığı: bir önceki satırla güncel satır arasındaki açı dilimi [bas, bas + adim).
       Ardışık kamalar tam sınır paylaşır; arada boşluk ya da örtüşme kalmaz. */
    const uint16_t aci = s->angle_grad;
    uint16_t bas_grad;
    uint16_t adim_grad;
    uint16_t delta = 0u;
    int8_t yon = 0;
    if (!r->son_aci_var) {
        bas_grad = (uint16_t)((aci + 399u) % 400u);
        adim_grad = 2u;
    } else {
        const uint16_t cw = (uint16_t)((aci + 400u - r->son_aci) % 400u);
        const uint16_t ccw = (uint16_t)((r->son_aci + 400u - aci) % 400u);
        delta = cw < ccw ? cw : ccw;
        if (cw > 0u && cw <= KAMA_AZAMI_GRAD) {
            bas_grad = r->son_aci;
            adim_grad = cw;
            yon = 1;
        } else if (ccw > 0u && ccw <= KAMA_AZAMI_GRAD) {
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
    r->sat_adim_grad = adim_grad;
    r->sat_yon = yon;
    r->sat_ters = yon < 0;
    r->tur_grad = (uint16_t)(r->tur_grad + delta);

    /* Açısal ara değerleme yalnız süreklilik varsa yapılır (#9): önceki profil geçerli, arada
       satır düşmedi (halkadan düşen satır `kopuk` ile, bağlantı katmanında tamamlanamayan
       satır sayaç değişimiyle bilinir), yön aynı ve açı adımı olağan. Büyüyen adım, ardışık
       iki satırda aynı görülmeden olağan adım olarak kaydedilmez. */
    const bool kopuk = s->kopuk != 0u || r->durum.atlanan != r->onceki_bag_atlanan;
    r->onceki_bag_atlanan = r->durum.atlanan;
    const bool yon_uygun = yon != 0 && (r->son_yon == 0 || r->son_yon == yon);
    bool adim_uygun = false;
    if (yon == 0) {
        r->son_adim_grad = 0u;
        r->aday_adim_grad = 0u;
    } else if (kopuk) {
        r->aday_adim_grad = 0u;
    } else if (r->son_adim_grad != 0u && adim_grad > r->son_adim_grad) {
        if (adim_grad == r->aday_adim_grad) {
            r->son_adim_grad = adim_grad;
            r->aday_adim_grad = 0u;
            adim_uygun = true;
        } else {
            r->aday_adim_grad = adim_grad;
        }
    } else {
        r->son_adim_grad = adim_grad;
        r->aday_adim_grad = 0u;
        adim_uygun = true;
    }
    r->sat_karisim = r->onceki_profil_var && !kopuk && yon_uygun && adim_uygun &&
                     adim_grad <= KARISIM_AZAMI_GRAD;
    r->son_yon = yon;

    const uint32_t t0_q16 = (uint32_t)bas_grad << 16;
    const uint32_t t1_q16 = ((uint32_t)(bas_grad + adim_grad) % 400u) << 16;
    r->sat_s0 = sin_q15(t0_q16);
    r->sat_c0 = cos_q15(t0_q16);
    r->sat_s1 = sin_q15(t1_q16);
    r->sat_c1 = cos_q15(t1_q16);

    /* Kamanın düşey kapsamı: merkez ve iki kenar ucu; 0 ya da 200 gradyanı içeriyorsa uç. */
    const int32_t y0 = dikey_bilesen((int32_t)HARITA_R, r->sat_c0);
    const int32_t y1 = dikey_bilesen((int32_t)HARITA_R, r->sat_c1);
    int32_t ymin = 0;
    int32_t ymax = 0;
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
    ymin--;
    ymax++;
    const int32_t r_ic = (int32_t)(HARITA_R - 1u);
    if (bas_grad == 0u || (uint32_t)bas_grad + adim_grad >= 400u) {
        ymax = r_ic;
    }
    if (bas_grad <= 200u && (uint32_t)bas_grad + adim_grad >= 200u) {
        ymin = -r_ic;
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
    r->sat_ipucu_var = false;

    /* Örnek taraması: kör mesafeden sonraki bölüm, tek geçiş. Anlamlı yankı eşiği bir önceki
       satırın tepesinden türetilir (bu satırın tepesi tarama bitmeden bilinmez). */
    uint32_t esik = ((uint32_t)r->onceki_tepe * UZAK_ESIK_PAY) / UZAK_ESIK_PAYDA;
    if (esik < UZAK_ESIK_TABAN) {
        esik = UZAK_ESIK_TABAN;
    }
    r->tara_esik = (uint8_t)esik;
    r->tara_i = r->tara_kor;
    r->tara_ilk = s->n_samples;
    r->tara_uzak = s->n_samples;
    r->tara_tepe = 0u;
    r->tara_ardisik = false;
    r->hat_faz = HAZ_TARA;
    r->satir_aktif = true;
}

/* Örnek taraması bitince: tur birikimi, temas izleme, kutulamaya geçiş. */
static void tarama_bitir(ida_ekran_resim_t *r)
{
    const ida_ekran_satir_t *s = &r->son_satir;
    if (r->tara_uzak < s->n_samples) {
        const uint32_t mm = ornek_menzil_mm(r->tara_uzak, s->sample_period);
        if (mm > r->tur_uzak_mm) {
            r->tur_uzak_mm = mm;
        }
    }
    r->onceki_tepe = r->tara_tepe;
    if (r->tur_grad >= OLCEK_TUR_GRAD) {
        r->olcek_karar_bekliyor = true;
    }
    if (r->sat_ters) {
        temas_gizle(r, s->angle_grad);
    } else {
        temas_satir_isle(r, s, r->tara_kor, r->tara_ilk);
    }
    r->kut_p = 0u;
    r->kut_k = 0u;
    r->kut_acc = 0u;
    r->hat_faz = HAZ_KUTULA;
}

/* Kama: her yatay kesit için dışbükey aralık [x_lo, x_hi] tam hesaplanır (kesit başına en çok
   iki bölme, bütçeden KAMA_KESIT_MALIYET birim; boş kesit de sayılır). Kesit boyunca
   yarıçap r = floor(sqrt(x² + y²)) (artığı e = d² − r² ile) ve kenar 0'a uzaklık d0 piksel
   başına artımlı yürür.
   Açısal oran u = d0 / (d0 + d1) bölmeyle değil, kamanın genişliğinin yarıçapla orantılı
   olmasından (d0 + d1 ≈ K · r) kurulan `ters` tablosuyla bulunur: u = (d0 · ters[r]) >> 22.
   Döngüler sat_y ≤ sat_y_son ve kesit uzunluğuyla yapısal olarak sınırlıdır. */
static IDA_ACILMAZ bool kama_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    const uint8_t *const prof0 = r->sat_yon > 0 ? r->onceki_bin : r->yeni_bin;
    const uint8_t *const prof1 = r->sat_yon > 0 ? r->yeni_bin : r->onceki_bin;
    const ida_ekran_rad_t *const tab = r->rad_tab;
    const uint16_t *const palet = r->palet32;
    const int32_t c0 = r->sat_c0;

    r->golge_temiz = false; /* kama gölgeye yankı seviyesi yazar */
    while (r->sat_y <= r->sat_y_son) {
        if (*butce == 0u) {
            return false;
        }
        const int32_t y32 = (int32_t)r->sat_y;
        const int32_t ay = y32 < 0 ? -y32 : y32;
        if (ay >= (int32_t)HARITA_R) {
            r->sat_y++;
            continue;
        }
        const int32_t x_disk = (int32_t)r->disk_x[ay];
        if (!r->sat_span_var) {
            /* Kesit kurulumu bölünemez: maliyeti kalan bütçeye sığmıyorsa sonraki çağrıya kalır. */
            if (!butce_ayir(r, butce, KAMA_KESIT_MALIYET)) {
                return false;
            }
            int32_t x_lo = -x_disk;
            int32_t x_hi = x_disk;

            /* Yarı düzlem 0: x·c0 >= y·s0 */
            const int32_t n0 = y32 * r->sat_s0;
            if (c0 > 0) {
                const int32_t lo = div_ceil_i32(n0, c0);
                if (lo > x_lo) {
                    x_lo = lo;
                }
            } else if (c0 < 0) {
                const int32_t hi = div_floor_i32(-n0, -c0);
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

            /* Kesitin ilk pikselinin yarıçapı: önceki kesitinkinden birkaç adımla bulunur
               (komşu kesitlerde az değişir); bulunamazsa ya da ilk kesitte karekök. */
            const uint32_t d2 = (uint32_t)(x_lo * x_lo + y32 * y32);
            uint32_t rad = r->sat_ipucu_rad;
            bool tamam = false;
            if (r->sat_ipucu_var) {
                for (uint32_t deneme = 0u; deneme < 6u; deneme++) {
                    if (rad * rad > d2) {
                        rad--;
                    } else if ((rad + 1u) * (rad + 1u) <= d2) {
                        rad++;
                    } else {
                        tamam = true;
                        break;
                    }
                }
            }
            if (!tamam) {
                rad = isqrt32(d2); /* ≤ 167: piksel dairenin içinde */
            }
            r->sat_ipucu_rad = (uint16_t)rad;
            r->sat_ipucu_var = true;
            r->sat_x = (int16_t)x_lo;
            r->sat_x_son = (int16_t)x_hi;
            r->sat_e = (int32_t)(d2 - rad * rad); /* 0 ≤ e ≤ 2·rad */
            r->sat_rad = (uint16_t)rad;
            r->sat_d0 = x_lo * c0 - y32 * r->sat_s0;
            r->sat_span_var = true;
            if (*butce == 0u) {
                return false;
            }
        }

        /* Kesitin bütçeye sığan parçası (n ≥ 1): durum yerel değişkenlerde yürür. Gölge her
           zaman güncellenir; ekrana yalnız pikselin sahibi yankıysa yazılır (#7). */
        const int32_t x = (int32_t)r->sat_x;
        const int32_t x_son = (int32_t)r->sat_x_son;
        uint32_t n = (uint32_t)(x_son - x + 1);
        if (n > *butce) {
            n = *butce;
        }
        uint8_t *g = &r->golge[r->golge_ofs[(uint32_t)(y32 + (int32_t)HARITA_R - 1)] +
                               (uint32_t)(x + x_disk)];
        uint8_t *const g_son = g + n;
        uint16_t *fb = &r->tampon[(uint32_t)((int32_t)MERKEZ_Y - y32) * EKRAN_W +
                                  (uint32_t)((int32_t)MERKEZ_X + x)];
        int32_t d0 = r->sat_d0;
        int32_t e = r->sat_e;    /* d² − rad²: yarıçap, artık 0 … 2·rad dışına çıkınca değişir */
        uint32_t rad = r->sat_rad;
        int32_t dd = 2 * x + 1;  /* d²'nin bir sonraki piksele artışı */
        if (r->sat_karisim) {
            do {
                const ida_ekran_rad_t *const t = &tab[rad];
                uint32_t u = 0u;
                if (d0 > 0) {
                    u = ((uint32_t)d0 * t->ters) >> 22;
                    if (u > 256u) {
                        u = 256u;
                    }
                }
                uint32_t rp = rad;
                uint32_t rc = rad;
                const int32_t sh = (int32_t)t->kayma;
                if (sh != 0) {
                    /* round(sh·u/256) ve round(sh·(256−u)/256); |sh| ≤ 16 olduğundan +4096
                       kaydırma öncesi değeri eksi olmaktan çıkarır. */
                    const int32_t a = ((sh * (int32_t)u + 128 + 4096) >> 8) - 16;
                    const int32_t b = ((sh * (int32_t)(256u - u) + 128 + 4096) >> 8) - 16;
                    int32_t t0 = (int32_t)rad - a;
                    int32_t t1 = (int32_t)rad + b;
                    if (t0 < 0) {
                        t0 = 0;
                    } else if (t0 >= (int32_t)HARITA_R) {
                        t0 = (int32_t)HARITA_R - 1;
                    }
                    if (t1 < 0) {
                        t1 = 0;
                    } else if (t1 >= (int32_t)HARITA_R) {
                        t1 = (int32_t)HARITA_R - 1;
                    }
                    rp = (uint32_t)t0;
                    rc = (uint32_t)t1;
                }
                const uint32_t sev =
                    (((256u - u) * (uint32_t)prof0[rp] + u * (uint32_t)prof1[rc] + 128u) >> 8) >> 3;
                uint16_t renk = palet[sev];
                const uint32_t fl = t->bayrak;
                if (fl != 0u) {
                    if (fl == 2u) {
                        renk = RENK_DIS_HALKA;
                    } else if (sev < HALKA_SEVIYE) {
                        renk = RENK_HALKA;
                    }
                }
                const uint32_t b = *g;
                if (b <= SEVIYE_MASKE) {
                    *fb = renk;
                }
                *g++ = (uint8_t)((b & 0xE0u) | sev);
                fb++;
                e += dd;
                dd += 2;
                d0 += c0;
                if (e < 0) {
                    rad--;
                    e += 2 * (int32_t)rad + 1;
                } else if (e > 2 * (int32_t)rad && rad + 1u < HARITA_R) {
                    e -= 2 * (int32_t)rad + 1;
                    rad++;
                }
            } while (g != g_son);
        } else {
            const uint8_t *const yeni = r->yeni_bin;
            do {
                const uint32_t sev = (uint32_t)yeni[rad] >> 3;
                uint16_t renk = palet[sev];
                const uint32_t fl = tab[rad].bayrak;
                if (fl != 0u) {
                    if (fl == 2u) {
                        renk = RENK_DIS_HALKA;
                    } else if (sev < HALKA_SEVIYE) {
                        renk = RENK_HALKA;
                    }
                }
                const uint32_t b = *g;
                if (b <= SEVIYE_MASKE) {
                    *fb = renk;
                }
                *g++ = (uint8_t)((b & 0xE0u) | sev);
                fb++;
                e += dd;
                dd += 2;
                if (e < 0) {
                    rad--;
                    e += 2 * (int32_t)rad + 1;
                } else if (e > 2 * (int32_t)rad && rad + 1u < HARITA_R) {
                    e -= 2 * (int32_t)rad + 1;
                    rad++;
                }
            } while (g != g_son);
            d0 += (int32_t)n * c0;
        }
        *butce -= n;
        r->sat_x = (int16_t)(x + (int32_t)n);
        r->sat_d0 = d0;
        r->sat_e = e;
        r->sat_rad = (uint16_t)rad;
        if (x + (int32_t)n > x_son) {
            r->sat_y++;
            r->sat_span_var = false;
        }
    }
    return true;
}

/* Etkin satırı bir sonraki evreye kadar ya da bütçe bitene kadar ilerletir.
   Dönüş: true = kama da bitti (satır tamam). */
static IDA_ACILMAZ bool hat_ilerle(ida_ekran_resim_t *r, uint32_t *butce)
{
    const ida_ekran_satir_t *s = &r->son_satir;
    const uint32_t n = s->n_samples;

    if (r->hat_faz == HAZ_TARA) {
        /* Kör mesafeden sonra tek geçiş: satır tepesi, TEMAS eşiğini geçen ilk örnek ve
           ardışık iki örneği anlamlı yankı eşiğini geçen en uzak yer. UZAK_ESIK_TABAN'ın
           altındaki örnek (çoğunluk) tek karşılaştırmayla geçilir. */
        const uint8_t *const d = s->data;
        const uint32_t esik = r->tara_esik;
        uint32_t i = r->tara_i;
        uint32_t tepe = r->tara_tepe;
        uint32_t ilk = r->tara_ilk;
        uint32_t uzak = r->tara_uzak;
        bool ardisik = r->tara_ardisik;
        while (i < n && *butce != 0u) {
            /* Blok kalan bütçeye göre küçülür: kalan 1 birimse 8 örnek taranır. Düşülen birim
               (taranan / 8, yukarı) bloğu ve dolayısıyla kalan bütçeyi aşmaz. */
            const uint32_t blok = *butce < TARA_BLOK ? *butce : TARA_BLOK;
            uint32_t son = i + TARA_ORNEK * blok;
            if (son > n) {
                son = n;
            }
            const uint32_t taranan = son - i;
            while (i < son) {
                if (i + 4u <= son) {
                    /* Dört örneğin hepsi < 64 ise (üst iki bit sıfır) tek sınamayla geçilir. */
                    uint32_t w;
                    memcpy(&w, d + i, sizeof w);
                    if ((w & 0xC0C0C0C0u) == 0u) {
                        ardisik = false;
                        i += 4u;
                        continue;
                    }
                }
                const uint32_t v = d[i];
                if (v < UZAK_ESIK_TABAN) {
                    ardisik = false;
                } else {
                    if (v > tepe) {
                        tepe = v;
                    }
                    if (ilk == n && v >= TEMAS_ESIK) {
                        ilk = i;
                    }
                    if (v >= esik) {
                        if (ardisik) {
                            uzak = i;
                        }
                        ardisik = true;
                    } else {
                        ardisik = false;
                    }
                }
                i++;
            }
            *butce -= (taranan + TARA_ORNEK - 1u) / TARA_ORNEK;
        }
        r->tara_i = (uint16_t)i;
        r->tara_tepe = (uint8_t)tepe;
        r->tara_ilk = (uint16_t)ilk;
        r->tara_uzak = (uint16_t)uzak;
        r->tara_ardisik = ardisik;
        if (i < n) {
            return false;
        }
        r->hat_faz = HAZ_TARA_SON;
    }

    if (r->hat_faz == HAZ_TARA_SON) {
        if (!butce_ayir(r, butce, TARA_BITIR_MALIYET)) {
            return false;
        }
        tarama_bitir(r);
    }

    if (r->hat_faz == HAZ_KUTULA) {
        /* Görüntü ölçeğine giren `goster_n` örnek HARITA_R kutuya iner; kutuda en büyük değer. */
        const uint8_t *const d = s->data;
        const uint32_t gn = r->goster_n;
        uint32_t p = r->kut_p;
        uint32_t k = r->kut_k;
        uint32_t acc = r->kut_acc;
        uint32_t b = *butce;
        while (p < HARITA_R && b != 0u) {
            const uint32_t acc_yeni = acc + gn;
            const uint32_t k_son = k + acc_yeni / HARITA_R; /* sabite bölme: çarpma + kaydırma */
            const uint32_t idx0 = k < gn ? k : (gn - 1u);
            uint32_t idx1 = k_son <= idx0 ? (idx0 + 1u) : k_son;
            if (idx1 > gn) {
                idx1 = gn;
            }
            /* Kutunun maliyeti (≤ KUTU_AZAMI_MALIYET) işten önce ayrılır; sığmıyorsa kutu
               sonraki çağrıya kalır ve durum (acc, k, p) ilerlemez. */
            if (!butce_ayir(r, &b, 1u + (idx1 - idx0) / 4u)) {
                break;
            }
            uint32_t tepe = d[idx0];
            for (uint32_t j = idx0 + 1u; j < idx1; j++) {
                if (d[j] > tepe) {
                    tepe = d[j];
                }
            }
            r->yeni_bin[p] = (uint8_t)tepe;
            p++;
            k = k_son;
            acc = acc_yeni % HARITA_R;
        }
        r->kut_p = (uint16_t)p;
        r->kut_k = k;
        r->kut_acc = acc;
        *butce = b;
        if (p < HARITA_R) {
            return false;
        }
        r->hat_faz = r->sat_karisim ? HAZ_KAYMA : HAZ_KAMA;
    }

    if (r->hat_faz == HAZ_KAYMA) {
        if (!butce_ayir(r, butce, KAYMA_ESLE_MALIYET)) {
            return false;
        }
        if (r->sat_yon > 0) {
            kayma_dugumleri(r, r->onceki_bin, r->yeni_bin);
        } else {
            kayma_dugumleri(r, r->yeni_bin, r->onceki_bin);
        }
        r->hat_faz = HAZ_DOLDUR;
    }

    if (r->hat_faz == HAZ_DOLDUR) {
        /* Kayma tablosu: düğümler arasında doğrusal, son düğümden sonra sabit; yakın alan
           (KAYMA_KOR_BIN'den küçük yarıçap) sıfır. Düğüm yoksa tablo sıfırdır. */
        uint32_t rad = r->kay_rad;
        uint32_t dg = r->kay_d;
        int32_t onceki_r = (int32_t)r->kay_onceki_r;
        int32_t onceki_sh = (int32_t)r->kay_onceki_sh;
        int32_t egim = r->kay_egim;
        const uint32_t dn = r->dugum_n;
        uint32_t b = *butce;
        while (rad < HARITA_R && b != 0u) {
            uint32_t son = rad + TABLO_KUTU;
            if (son > HARITA_R) {
                son = HARITA_R;
            }
            for (; rad < son; rad++) {
                while (dg < dn && rad >= r->dugum_r[dg]) {
                    onceki_r = (int32_t)r->dugum_r[dg];
                    onceki_sh = (int32_t)r->dugum_sh[dg];
                    dg++;
                    egim = kayma_egim(r, dg, onceki_r, onceki_sh);
                }
                int32_t v = 0;
                if (rad >= KAYMA_KOR_BIN) {
                    /* onceki_sh + round(egim · (rad − onceki_r) / 2^16); +64·2^16 kaydırma
                       öncesi değeri eksi olmaktan çıkarır (|kayma farkı| ≤ 32). */
                    const int32_t t = egim * ((int32_t)rad - onceki_r);
                    v = onceki_sh + (((t + 32768 + (64 << 16)) >> 16) - 64);
                }
                r->rad_tab[rad].kayma = (int8_t)v;
            }
            b--;
        }
        r->kay_rad = (uint16_t)rad;
        r->kay_d = (uint8_t)dg;
        r->kay_onceki_r = (uint16_t)onceki_r;
        r->kay_onceki_sh = (int16_t)onceki_sh;
        r->kay_egim = egim;
        *butce = b;
        if (rad < HARITA_R) {
            return false;
        }
        if (r->ters_adim != r->sat_adim_grad) {
            r->ters_adim = 0u;
            r->ters_rad = 0u;
            r->hat_faz = HAZ_TERS;
        } else {
            r->hat_faz = HAZ_KAMA;
        }
    }

    if (r->hat_faz == HAZ_TERS) {
        /* Kama genişliği d0 + d1 ≈ K · (rad + ½), K = 2·sin(adım/2) (Q15). Tablo yalnız açı
           adımı değişince yeniden kurulur. 2^31 / (K·(2·rad + 1)) = 2^30 / (K·(rad + ½)). */
        const uint32_t kk = (uint32_t)(2 * sin_q15((uint32_t)r->sat_adim_grad << 15));
        while (r->ters_rad < HARITA_R) {
            if (*butce == 0u) {
                return false;
            }
            uint32_t son = (uint32_t)r->ters_rad + TABLO_KUTU;
            if (son > HARITA_R) {
                son = HARITA_R;
            }
            for (uint32_t rad = r->ters_rad; rad < son; rad++) {
                const uint32_t payda = kk * (2u * rad + 1u);
                r->rad_tab[rad].ters = payda != 0u ? (0x80000000u / payda) : 0u;
            }
            r->ters_rad = (uint16_t)son;
            (*butce)--;
        }
        r->ters_adim = r->sat_adim_grad;
        r->hat_faz = HAZ_KAMA;
    }

    return kama_adim(r, butce);
}

static void hat_bitir(ida_ekran_resim_t *r)
{
    r->satir_aktif = false;
    r->cizilen++;
    for (uint32_t i = 0u; i < HARITA_R; i += 8u) { /* 168 = 21 × 8 */
        uint32_t w[2];
        memcpy(w, &r->yeni_bin[i], sizeof w);
        memcpy(&r->onceki_bin[i], w, sizeof w);
    }
    r->onceki_profil_var = true;
    r->cizgi_gerek = true;
}

/* ---- tam alan taramaları: gölge sıfırlama, yeniden boyama, VERI YOK temizliği ------------ */

static void golge_sil_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    uint32_t n = IDA_EKRAN_GOLGE_SAYI - r->golge_sil_i;
    const uint32_t birim = (n + GOLGE_SIL_BAYT - 1u) / GOLGE_SIL_BAYT;
    if (birim > *butce) {
        n = *butce * GOLGE_SIL_BAYT;
        *butce = 0u;
    } else {
        *butce -= birim;
    }
    /* 16 baytlık sabit bloklar (derleyici sözcük yazımına açar); son blok dizinin sonuna
       hizalanır, taşmaz. */
    uint8_t *const g = r->golge;
    uint32_t i = r->golge_sil_i;
    const uint32_t son = i + n;
    for (; i + 16u <= son; i += 16u) {
        memset(g + i, 0, 16u);
    }
    if (i < son) {
        memset(g + (son - 16u), 0, 16u); /* n ≥ 16 değilse bile son ≥ 16: dizi 88 629 bayt */
    }
    r->golge_sil_i = son;
    if (r->golge_sil_i >= IDA_EKRAN_GOLGE_SAYI) {
        r->golge_sil_aktif = false;
        r->golge_temiz = true;
    }
}

/* Harita dairesini gölgeden yeniden boyar (yukarıdan aşağı). Sahipli piksele (çizgi, işaret,
   etiket) dokunmaz; satır çizimiyle hangi sırada koşarsa koşsun sonuç aynıdır, çünkü her iki
   yol da ekrana gölgedeki güncel seviyenin rengini yazar. Geçiş kur_y ≥ kur_y_son ile sınırlı. */
static IDA_ACILMAZ bool kur_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    while (r->kur_y >= r->kur_y_son) {
        if (*butce == 0u) {
            return false;
        }
        const int32_t y = (int32_t)r->kur_y;
        const int32_t ay = y < 0 ? -y : y;
        const int32_t dx = (int32_t)r->disk_x[ay];
        if (!r->kur_span_var) {
            r->kur_x = (int16_t)(-dx);
            r->kur_d2 = (uint32_t)(dx * dx + y * y);
            r->kur_span_var = true;
        }
        int32_t x = (int32_t)r->kur_x;
        uint32_t n = (uint32_t)(dx - x + 1);
        const uint32_t birim = (n + 1u) / 2u;
        if (birim > *butce) {
            n = *butce * 2u;
            *butce = 0u;
        } else {
            *butce -= birim;
        }
        const uint8_t *g = &r->golge[r->golge_ofs[(uint32_t)(y + (int32_t)HARITA_R - 1)] +
                                     (uint32_t)(x + dx)];
        uint16_t *fb = &r->tampon[(uint32_t)((int32_t)MERKEZ_Y - y) * EKRAN_W +
                                  (uint32_t)((int32_t)MERKEZ_X + x)];
        uint32_t d2 = r->kur_d2;
        for (uint32_t i = 0u; i < n; i++) {
            const uint32_t b = *g;
            if (b <= SEVIYE_MASKE) {
                *fb = yanki_rengi(r, b, d2);
            }
            g++;
            fb++;
            d2 = (uint32_t)((int32_t)d2 + 2 * x + 1);
            x++;
        }
        r->kur_x = (int16_t)x;
        r->kur_d2 = d2;
        if (x > dx) {
            r->kur_y--;
            r->kur_span_var = false;
        }
    }
    return true;
}

/* B10: VERI YOK geçişinde harita dairesi, dış halka, çentikler ve 45° dış menzil etiketini
   içeren tüm orta alan (r ≤ 212 px, y ∈ [62, 414]) sabit arka plan rengiyle temizlenir. */
static IDA_ACILMAZ bool sil_adim(ida_ekran_resim_t *r, uint32_t *butce)
{
    const uint32_t r2_max = (uint32_t)TEMIZ_YARICAP * (uint32_t)TEMIZ_YARICAP;
    while (r->temiz_y <= TEMIZ_Y_SON) {
        if (*butce == 0u) {
            return false;
        }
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
        uint32_t n = (uint32_t)r->temiz_x_son - r->temiz_x + 1u;
        const uint32_t birim = (n + 3u) / 4u;
        if (birim > *butce) {
            n = *butce * 4u;
            *butce = 0u;
        } else {
            *butce -= birim;
        }
        uint16_t *fb = &r->tampon[(uint32_t)r->temiz_y * EKRAN_W + r->temiz_x];
        for (uint32_t i = 0u; i < n; i++) {
            fb[i] = RENK_ARKA;
        }
        r->temiz_x = (uint16_t)(r->temiz_x + n);
        if (r->temiz_x > r->temiz_x_son) {
            r->temiz_y++;
            r->temiz_span_var = false;
        }
    }
    return true;
}

/* ---- durum geçişleri -------------------------------------------------------------------- */

/* 2 s satır gelmedi. Bekleyen ve yarım kalan satırlar bırakılır (sayılır): temizlikten sonra
   eski yankı yeniden boyanamaz (#6). Gölge sıfırlanır, orta alan temizlenir, sonra VERI YOK
   yazılır. */
static void veri_yok_gir(ida_ekran_resim_t *r)
{
    r->veri_yok = true;
    aday_kapat(r);
    temaslari_sil(r);
    if (r->satir_aktif) {
        r->satir_aktif = false;
        r->atlanan++;
    }
    r->atlanan += r->kuyruk_adet;
    r->kuyruk_adet = 0u;
    r->kaplama_aktif = false;
    r->cizgi_gerek = false;
    r->cerceve_gerek = false;
    r->etiket_gerek = false;
    r->etiket_dis_gerek = false;
    r->kur_aktif = false;
    izleri_sifirla(r);
    r->isaret_var = false;
    r->onceki_profil_var = false;
    r->son_aci_var = false;
    r->son_yon = 0;
    r->son_adim_grad = 0u;
    r->aday_adim_grad = 0u;
    r->cihaz_mm = 0u;
    r->on_n = 0u;
    r->on_sp = 0u;
    r->onceki_tepe = 0u;
    r->olcek_mm = 0u;
    r->tur_uzak_mm = 0u;
    r->tur_grad = 0u;
    r->olcek_karar_bekliyor = false;
    r->olcek_ogrenildi = false;
    r->golge_sil_aktif = true;
    r->golge_sil_i = 0u;
    r->golge_temiz = false;
    r->sil_aktif = true;
    r->temiz_y = TEMIZ_Y_BAS;
    r->temiz_span_var = false;
    r->veri_yok_yazi_gerek = true;
    r->ust_bant_gerek = true;
    r->alt_bant_gerek = true;
    r->bant_tam = true; /* yarıda kesilen bant yazısı olabilir */
}

/* Veri geri geldi. Süren ekran temizliği beklenmez (#6): gölge sıfırlaması (kısa) biter, harita
   gölgeden yeniden boyanırken (önce VERI YOK yazısının kuşağı) yeni satırlar dönüşümlü
   çizilir. Yazı ayrı bir silme adımıyla değil yeniden boyamayla kalkar: o sırada çizilen satır
   pikselleri silinemez. */
static void veri_yok_cik(ida_ekran_resim_t *r)
{
    r->veri_yok = false;
    r->veri_yok_yazi_gerek = false;
    r->kaplama_aktif = false;
    r->sil_aktif = false;
    kur_baslat(r, r->veri_yok_yazili);
    r->veri_yok_yazili = false;
    r->cerceve_gerek = true;
    r->ust_bant_gerek = true;
    r->alt_bant_gerek = true;
    r->bant_tam = true;
}

/* Satır tarafındaki işler: süren kaplama, etkin satır, satır sonu kaplaması, çerçeve, bantlar,
   kuyruktan yeni satır. Dönüş: false = yapacak iş yok (bütçe harcanmadı). Bölünemeyen bir adım
   kalan bütçeye sığmadıysa (`ertelendi`) iş bekliyor demektir: true döner, kalan bütçe durur. */
static bool hat_adim(ida_ekran_resim_t *r, uint32_t *butce, uint64_t simdi_us)
{
    for (;;) {
        if (*butce == 0u || r->ertelendi || r->golge_sil_aktif) {
            return true;
        }
        if (r->kaplama_aktif) {
            if (kaplama_adim(r, butce)) {
                r->kaplama_aktif = false;
            }
            continue;
        }
        if (r->satir_aktif) {
            if (hat_ilerle(r, butce)) {
                hat_bitir(r);
            }
            continue;
        }
        if (r->cizgi_gerek) {
            if (butce_ayir(r, butce, KAPLAMA_KUR_MALIYET)) {
                kaplama_kur_satir_sonu(r);
            }
            continue;
        }
        /* Halkada satır birikiyorsa önce satır çizilir: çerçeve halka dolu değilken, bantlar
           ancak birikme yokken ya da BANT_AZAMI_BEKLEME_US'den uzun beklediyse çizilir (aç
           kalmaz). Böylece açılıştaki ve yeniden kurmadaki toplu yazı işi satır düşürmez. */
        if (r->cerceve_gerek && r->kuyruk_adet < IDA_EKRAN_KUYRUK) {
            if (butce_ayir(r, butce, KAPLAMA_KUR_MALIYET)) {
                kaplama_kur_cerceve(r);
            }
            continue;
        }
        const bool bant_gerek = r->ust_bant_gerek || r->alt_bant_gerek ||
                                ((r->etiket_gerek || r->etiket_dis_gerek) && r->olcek_mm != 0u);
        const uint64_t bant_gecen = simdi_us - r->son_bant_us;
        const bool bant_zamani =
            r->kuyruk_adet < 2u ? (!r->bant_yapildi || bant_gecen >= IDA_EKRAN_TAM_ARALIK_US)
                                : bant_gecen >= BANT_AZAMI_BEKLEME_US;
        if (bant_gerek && bant_zamani) {
            if (butce_ayir(r, butce, BANT_KUR_MALIYET)) {
                kaplama_kur_bantlar(r, simdi_us);
            }
            continue;
        }
        if (r->kuyruk_adet > 0u) {
            if (butce_ayir(r, butce, SATIR_BASLA_MALIYET)) {
                hat_basla(r);
            }
            continue;
        }
        return false;
    }
}

/* ---- genel arayüz ----------------------------------------------------------------------- */

void ida_ekran_resim_kur(ida_ekran_resim_t *r, uint16_t *tampon)
{
    memset(r, 0, sizeof *r);
    r->tampon = tampon;
    for (uint32_t i = 0u; i < 32u; i++) {
        r->palet32[i] = SONAR_PALET_32[i];
        r->iz_palet[0][i] = iz_rengi(SONAR_PALET_32[i], 1u);
        r->iz_palet[1][i] = iz_rengi(SONAR_PALET_32[i], 2u);
    }
    /* Gölge satır tablosu: satır y (yukarı artı) için yarı genişlik ve başlangıç ofseti.
       Toplam, IDA_EKRAN_GOLGE_SAYI'ya (x² + y² ≤ 168² − 1 kafes noktası sayısı) eşittir. */
    const uint32_t r2 = HARITA_R * HARITA_R - 1u;
    for (uint32_t a = 0u; a < HARITA_R; a++) {
        r->disk_x[a] = (uint8_t)isqrt32(r2 - a * a);
    }
    uint32_t ofs = 0u;
    for (uint32_t i = 0u; i < IDA_EKRAN_GOLGE_SATIR; i++) {
        const uint32_t a = i >= HARITA_R - 1u ? i - (HARITA_R - 1u) : (HARITA_R - 1u) - i;
        r->golge_ofs[i] = ofs;
        ofs += 2u * (uint32_t)r->disk_x[a] + 1u;
    }
    r->rad_tab[0].bayrak = 2u;
    r->rad_tab[1].bayrak = 1u;
    r->rad_tab[HALKA_1].bayrak = 1u;
    r->rad_tab[HALKA_2].bayrak = 1u;
    r->rad_tab[HALKA_3].bayrak = 1u;
    izleri_sifirla(r);
    for (uint32_t i = 0u; i < IDA_EKRAN_PIKSEL_SAYI; i++) {
        tampon[i] = RENK_ARKA;
    }
    /* İlk kurulum: boş harita (menzil halkaları) gölgeden boyanır, dış çerçeve çizilir. */
    r->golge_temiz = true;
    kur_baslat(r, false);
    r->cerceve_gerek = true;
    r->ust_bant_gerek = true;
    r->alt_bant_gerek = true;
    r->bant_tam = true;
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
    bool kopuk = false;
    if (r->kuyruk_adet >= IDA_EKRAN_KUYRUK) {
        kuyruk_ilerle(r); /* en eski satır düşer */
        r->atlanan++;
        /* Düşen satırın ardılı artık komşusuyla sürekli değil (#9). */
        if (r->kuyruk_adet > 0u) {
            r->kuyruk[r->kuyruk_bas].kopuk = 1u;
        } else {
            kopuk = true;
        }
    }
    ida_ekran_satir_t *s =
        &r->kuyruk[(uint32_t)(r->kuyruk_bas + r->kuyruk_adet) % IDA_EKRAN_KUYRUK];
    s->angle_grad = satir->angle_grad;
    s->n_samples = satir->n_samples;
    s->sample_period = satir->sample_period;
    s->kopuk = kopuk ? 1u : 0u;
    ornek_kopyala(s->data, satir->data, satir->n_samples);
    r->kuyruk_adet++;
    r->alinan++;
    r->son_satir_us = simdi_us;
    if (!r->zaman_basladi) {
        r->son_bant_us = simdi_us;
        r->zaman_basladi = true;
    }
    if (r->veri_yok) {
        veri_yok_cik(r);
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

/* Bir çağrının iş döngüsü: `*kalan` bitene, iş kalmayana ya da bölünemeyen bir adım kalan
   bütçeye sığmayana (`ertelendi`) kadar. Dönüş: 1 = bekleyen iş var, 0 = boşta. */
static uint32_t adim_dongu(ida_ekran_resim_t *r, uint32_t *kalan, uint64_t simdi_us)
{
    uint32_t butce = *kalan;
    uint32_t sonuc = 1u;
    while (butce != 0u && !r->ertelendi) {
        /* 1) Gölge sıfırlaması: kısa ve öncelikli (satırlar eski ölçekli gölgeye yazamaz). */
        if (r->golge_sil_aktif) {
            golge_sil_adim(r, &butce);
            continue;
        }
        /* 2) Veri yok: yeni satır başlatılmaz; temizlik, VERI YOK yazısı ve bantlar. */
        if (r->veri_yok) {
            if (r->kaplama_aktif) {
                if (kaplama_adim(r, &butce)) {
                    r->kaplama_aktif = false;
                }
                continue;
            }
            if (r->sil_aktif) {
                if (sil_adim(r, &butce)) {
                    r->sil_aktif = false;
                }
                continue;
            }
            if (r->veri_yok_yazi_gerek) {
                if (butce_ayir(r, &butce, KAPLAMA_KUR_MALIYET)) {
                    kaplama_kur_veri_yok(r);
                }
                continue;
            }
            if (r->ust_bant_gerek || r->alt_bant_gerek) {
                if (butce_ayir(r, &butce, BANT_KUR_MALIYET)) {
                    kaplama_kur_bantlar(r, simdi_us);
                }
                continue;
            }
            sonuc = 0u;
            break;
        }
        /* 3) Harita: yeniden boyama ile satır işi KUR_KOTA birimlik dilimlerle dönüşür;
              yeniden kurma sürerken gelen satırlar beklemez (#6, #8). Halkada satır
              birikiyorsa yeniden boyama sırasını çoğunlukla satırlara bırakır (her
              KUR_SIRA_ATLA dönüşte bir kez koşar; tamamen aç kalmaz). */
        if (r->kur_aktif && r->kur_sira && r->kuyruk_adet >= 2u) {
            r->kur_bekleme++;
            if (r->kur_bekleme < KUR_SIRA_ATLA) {
                r->kur_sira = false;
            } else {
                r->kur_bekleme = 0u;
            }
        }
        if (r->kur_aktif && r->kur_sira) {
            const uint32_t kota = butce < KUR_KOTA ? butce : KUR_KOTA;
            uint32_t b = kota;
            if (kur_adim(r, &b)) {
                if (r->kur_yazi_gecisi) {
                    kur_baslat(r, false);
                } else {
                    r->kur_aktif = false;
                }
            }
            butce -= kota - b;
            r->kur_sira = false;
            continue;
        }
        const uint32_t kota = (r->kur_aktif && butce > KUR_KOTA) ? KUR_KOTA : butce;
        uint32_t b = kota;
        const bool is_var = hat_adim(r, &b, simdi_us);
        const bool pay_tamdi = kota == butce;
        butce -= kota - b;
        if (r->ertelendi) {
            if (pay_tamdi) {
                break; /* adım çağrının kalan bütçesine sığmadı: sonraki çağrıya kalır */
            }
            /* Yalnız yeniden boyamayla dönüşümlü KUR_KOTA'lık pay yetmedi (pay bölünemeyen her
               adımdan büyük olduğu için bu turda iş yapıldı): sıra yeniden boyamaya geçer,
               satır işi sonraki payıyla sürer. */
            r->ertelendi = false;
        }
        if (r->kur_aktif) {
            r->kur_sira = true;
            continue;
        }
        if (!is_var && !r->golge_sil_aktif) {
            sonuc = 0u;
            break;
        }
    }
    *kalan = butce;
    return sonuc;
}

uint32_t ida_ekran_resim_adim(ida_ekran_resim_t *r, uint32_t butce_piksel, uint64_t simdi_us)
{
    if (!r->zaman_basladi) {
        r->son_satir_us = simdi_us;
        r->son_bant_us = simdi_us;
        r->zaman_basladi = true;
    }
    if (!r->veri_yok && simdi_us - r->son_satir_us > VERI_YOK_US) {
        veri_yok_gir(r);
    }

    const uint32_t atlanan_toplam = r->atlanan + r->durum.atlanan;
    if (atlanan_toplam != r->onceki_atlanan_toplam) {
        r->onceki_atlanan_toplam = atlanan_toplam;
        r->alt_bant_gerek = true;
    }

    uint32_t butce = butce_piksel;
    r->ertelendi = false;
    r->zorla = false;
    r->fazla = 0u;
    uint32_t sonuc = adim_dongu(r, &butce, simdi_us);
    if (r->ertelendi && butce == butce_piksel) {
        /* Çağrının bütün bütçesi sıradaki bölünemez adımdan küçük ve başka hiçbir iş
           yapılamadı (yalnız bütçe < IDA_EKRAN_ASGARI_BUTCE iken olabilir): çizim takılmasın
           diye o tek adım koşar; aşan kısım `fazla`da sayılır. */
        r->ertelendi = false;
        r->zorla = true;
        sonuc = adim_dongu(r, &butce, simdi_us);
        r->zorla = false;
    }
    r->harcanan_piksel += (butce_piksel - butce) + r->fazla;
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
