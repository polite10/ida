/*
 * sonar_resim.h — kart ekranındaki Ping360 sonar haritasının donanımsız çizimi
 * (W5-kart-ekran / W5-kart-ekran-2).
 *
 * Bu modül yalnız gösterim içindir: hiçbir yere çıktı vermez, `ida_link` gönderim işlevi
 * çağırmaz ve `ida_in_t`/`ida_out_t` yapılarına yazmaz. Girdi `const ida_ping360_t` olarak
 * okunur; satırlar kendi küçük halkasına kopyalanır (ekranı besleyen hazırlık tamponu).
 *
 * Bağımsızlık: ISO C17, donanım ve HAL başlığı yoktur. `firmware/test/` altında bilgisayarda
 * sınanır; karta yalnız `IDA_DISPLAY=ON` iken bağlanır. Çizim artımlıdır: çağıran piksel
 * bütçesi verir, yarım kalan satır/kaplama sonraki çağrıda sürer.
 *
 * Çerçeve: gövde çerçevesi, pruva yukarı; yuvarlak 480 × 480 panel merkezi (240, 240).
 * Açı yönü web paneliyle aynıdır (`web/src/paneller/sonar.ts`): x = cx + r·sin(t),
 * y = cy − r·cos(t); bu, pruvadan saat yönünde artan açı demektir.
 * Kerteriz derecesi = gradyan × 360 / 400.
 */
#ifndef IDA_FW_SONAR_RESIM_H
#define IDA_FW_SONAR_RESIM_H

#include <stdbool.h>
#include <stdint.h>

#include "ida/port.h"

#ifdef __cplusplus
extern "C" {
#endif

#define IDA_EKRAN_GENISLIK    480u
#define IDA_EKRAN_YUKSEKLIK   480u
#define IDA_EKRAN_PIKSEL_SAYI (IDA_EKRAN_GENISLIK * IDA_EKRAN_YUKSEKLIK)
#define IDA_EKRAN_HARITA_R    168u

/* Üst ve alt bantlarda gösterilen durum (main doldurur; modül yalnız okur). */
typedef struct {
    uint8_t  baglanti;   /* 0: oturum yok, 1: IDLE, 2: RUNNING                     */
    uint16_t satir_hz;   /* saniyedeki sonar satırı                                */
    uint32_t atlanan;    /* bağlantı katmanının sayabildiği atlanan satır (ek)      */
    bool     ping1d_var; /* Ping1D dip mesafesi geçerli mi                         */
    uint16_t ping1d_cm;  /* dip mesafesi, cm                                       */
} ida_ekran_durum_t;

/* Sonar satırının çizim için kopyası (yalnız gereken alanlar; 1 206 B). */
typedef struct {
    uint16_t angle_grad;
    uint16_t n_samples;
    uint16_t sample_period;
    uint8_t  data[IDA_PING360_MAX_SAMPLES];
} ida_ekran_satir_t;

typedef struct {
    bool     var;
    uint16_t kerteriz_derece; /* pruvadan saat yönünde 0–359 */
    uint32_t menzil_mm;
    uint32_t son_aci_toplam;
} ida_ekran_temas_t;

typedef struct {
    bool     var;
    bool     duvar;   /* aday sınırlı gradyandan uzun: düz duvar sayıldı */
    uint16_t bas;
    uint16_t son;
    uint32_t menzil_mm;
    uint16_t satir;
} ida_ekran_aday_t;

#define IDA_EKRAN_KUYRUK        4u
#define IDA_EKRAN_TEMAS_AZAMI   4u
#define IDA_EKRAN_KAPLAMA_ADIM  24u
#define IDA_EKRAN_CIZGI_YEDEK   172u
#define IDA_EKRAN_IZ_ADET       3u    /* güncel tarama çizgisi + geride 2 sönen iz çizgisi */
#define IDA_EKRAN_ISARET_YEDEK  448u
#define IDA_EKRAN_TAM_ARALIK_US 250000u /* bant yenilemesi en çok ≈ 4 Hz (01 §2.12: 2–5 Hz) */

typedef enum {
    IDA_KAP_BOS = 0,
    IDA_KAP_DAIRE,
    IDA_KAP_DIKDORTGEN,
    IDA_KAP_YAZI,
    IDA_KAP_IZ_GERI,
    IDA_KAP_IZ_SOL,
    IDA_KAP_CIZGI_CIZ,
    IDA_KAP_ISARET_GERI,
    IDA_KAP_ISARET_TAZELE,
    IDA_KAP_ISARET_CIZ
} ida_kap_tur_t;

typedef struct {
    uint8_t     tur;
    uint8_t     bayrak; /* YAZI/DIKDORTGEN: bit0 = temas/çizgi koruma veya saydam */
    uint16_t    a;
    uint16_t    b;
    uint16_t    c;
    uint16_t    d;
    uint16_t    renk;
    const char *metin;
} ida_kap_adim_t;

typedef struct {
    uint16_t *tampon;
    uint16_t  palet[256];

    /* Hazırlık halkası: çekirdek çağrısı dönünce kopyalanan satırlar. */
    ida_ekran_satir_t kuyruk[IDA_EKRAN_KUYRUK];
    uint8_t  kuyruk_bas;
    uint8_t  kuyruk_adet;
    uint32_t alinan;
    uint32_t atlanan;          /* halka doluyken düşen satır (her düşen sayılır)     */
    uint32_t cizilen;          /* tamamı çizilen satır                               */
    uint32_t gecersiz;
    uint32_t harcanan_piksel;  /* çizime harcanan bütçelenmiş piksel (ölçüm)         */

    /* Son çizilen satır, indirgenmiş profiller (açısal ara değerleme için) ve renk tablosu. */
    ida_ekran_satir_t son_satir;
    uint16_t bin_renk[IDA_EKRAN_HARITA_R];
    uint8_t  onceki_bin[IDA_EKRAN_HARITA_R];
    uint8_t  yeni_bin[IDA_EKRAN_HARITA_R];
    int8_t   sat_kayma[IDA_EKRAN_HARITA_R];
    bool     onceki_profil_var;
    bool     sat_karisim;
    int8_t   son_yon;          /* 0: yok, +1: saat yönü, -1: saat yönünün tersi      */
    int8_t   sat_yon;
    uint16_t son_adim_grad;

    /* Tarama çizgisi ve gerisindeki 2 sönen iz çizgisinin piksel yedeği (3 yuva). */
    uint16_t cizgi_aci;
    bool     cizgi_var;
    uint32_t iz_yer[IDA_EKRAN_IZ_ADET][IDA_EKRAN_CIZGI_YEDEK];
    uint16_t iz_renk[IDA_EKRAN_IZ_ADET][IDA_EKRAN_CIZGI_YEDEK];
    uint16_t iz_adet[IDA_EKRAN_IZ_ADET];
    uint8_t  iz_kademe[IDA_EKRAN_IZ_ADET]; /* 0: parlak çizgi, 1: %50 iz, 2: %25 iz */
    uint8_t  iz_son_slot;
    uint8_t  iz_aktif_slot;
    uint16_t iz_adim_i;

    /* Satır dilimi (kama) tarama çizgisi rasterleştirici durumu (artımlı, boşluksuz). */
    bool     satir_aktif;
    int32_t  sat_s0;
    int32_t  sat_c0;
    int32_t  sat_s1;
    int32_t  sat_c1;
    int32_t  sat_d0;
    int32_t  sat_d1;
    int16_t  sat_y;
    int16_t  sat_y_son;
    int16_t  sat_x;
    int16_t  sat_x_son;
    int16_t  sat_bb_x0;
    int16_t  sat_bb_y0;
    int16_t  sat_bb_x1;
    int16_t  sat_bb_y1;
    uint32_t sat_d2;
    uint32_t sat_r2;
    uint32_t sat_rp1_2;
    uint16_t sat_rad;
    bool     sat_span_var;
    uint16_t sat_bas_grad;
    uint16_t sat_adim_grad;
    uint16_t son_aci;
    bool     son_aci_var;

    /* Seçici kaplama ve yenileme bayrakları (yalnız değişen / üstünden geçilen alan). */
    bool     kaplama_aktif;
    bool     cerceve_gerek;
    bool     etiket_gerek;
    bool     etiket_dis_gerek;
    bool     ust_bant_gerek;
    bool     alt_bant_gerek;
    bool     bant_yapildi;
    bool     cizgi_gerek;
    bool     veri_yok_yazi_gerek;
    bool     veri_yok_sil_gerek;
    bool     veri_yok_yazili;
    uint64_t son_bant_us;
    uint8_t  kaplama_indis;
    uint8_t  kaplama_sayi;
    bool     adim_basladi;
    ida_kap_adim_t kaplama[IDA_EKRAN_KAPLAMA_ADIM];

    /* Yazı, dikdörtgen ve Bresenham çizgi artımlı durumu. */
    const char *yazi_metin;
    uint16_t yazi_x;
    uint16_t yazi_y;
    uint16_t yazi_renk;
    uint8_t  yazi_olcek;
    bool     yazi_saydam;
    uint8_t  yazi_sutun;
    uint8_t  yazi_satir;
    uint8_t  yazi_dx;
    uint8_t  yazi_dy;
    uint16_t dik_x;
    uint16_t dik_y;
    int16_t  sekil_x;
    int16_t  sekil_y;
    uint16_t cizgi_dx;
    uint16_t cizgi_dy;
    int8_t   cizgi_sx;
    int8_t   cizgi_sy;
    uint16_t cizgi_adim_kalan; /* yapısal güvence: en çok uzunluk kadar piksel */
    int32_t  cizgi_hata;

    /* Temas işareti (küçük halka + kerteriz/menzil etiketi) ve altındaki piksel yedeği. */
    uint32_t isaret_yer[IDA_EKRAN_ISARET_YEDEK];
    uint16_t isaret_renk[IDA_EKRAN_ISARET_YEDEK];
    uint8_t  isaret_tur[IDA_EKRAN_ISARET_YEDEK];
    uint16_t isaret_adet;
    uint16_t isaret_i;
    int16_t  isaret_x;
    int16_t  isaret_y;
    int16_t  isaret_tag_x;
    int16_t  isaret_tag_y;
    int16_t  isaret_bb_x0;
    int16_t  isaret_bb_y0;
    int16_t  isaret_bb_x1;
    int16_t  isaret_bb_y1;
    uint16_t isaret_kerteriz;
    uint32_t isaret_menzil_mm;
    bool     isaret_var;
    uint8_t  isaret_faz;   /* 0: halka, 1: metin, 2: gölge */
    uint8_t  isaret_harf;
    uint8_t  isaret_sutun;
    uint8_t  isaret_satir;

    /* Harita dolusu / veri yokluğu ve temizleme taraması (B10). */
    bool     harita_dolu;
    bool     veri_yok;
    bool     temizle_aktif;
    uint16_t temiz_y;
    uint16_t temiz_x;
    uint16_t temiz_x_son;
    bool     temiz_span_var;
    uint64_t son_satir_us;
    bool     zaman_basladi;
    uint32_t son_satir_menzil_mm;
    uint32_t onceki_menzil_mm;
    uint32_t onceki_atlanan_toplam;

    /* Temas eşiği izleme durumu. */
    uint32_t aci_toplam;
    uint16_t onceki_aci;
    bool     onceki_aci_var;
    ida_ekran_aday_t  aday;
    ida_ekran_temas_t temas[IDA_EKRAN_TEMAS_AZAMI];

    /* Biçimlenmiş üst/alt bant, temas etiketi ve menzil halkası etiketleri. */
    char ust_yazi[2][24];
    char alt_yazi[2][24];
    char temas_yazi[20];
    char etiket[4][12];
    ida_ekran_durum_t durum;
} ida_ekran_resim_t;

/* Çerçeveyi kurar ve bütün ekranı koyu lacivert arka plana boyar (bir kerelik; ana döngüden önce). */
void ida_ekran_resim_kur(ida_ekran_resim_t *r, uint16_t *tampon);

/* Geçerli satırı hazırlık halkasına kopyalar; halka doluysa en eski satır düşer ve sayılır.
   Geçersiz satır (n_samples 0/1200 üstü, angle_grad ≥ 400, sample_period 0) alınmaz. */
bool ida_ekran_resim_satir_ekle(ida_ekran_resim_t *r, const ida_ping360_t *satir,
                                uint64_t simdi_us);

/* Üst ve alt bant durumunu günceller; değişiklik yalnız ilgili bandın yenilenmesini ister. */
void ida_ekran_resim_durum(ida_ekran_resim_t *r, const ida_ekran_durum_t *d);

/* Artımlı çizim: en çok `butce_piksel` piksel işler. Dönüş: 1 = bekleyen iş var, 0 = boşta. */
uint32_t ida_ekran_resim_adim(ida_ekran_resim_t *r, uint32_t butce_piksel, uint64_t simdi_us);

/* Gösterilen en yakın temas; yoksa false. */
bool ida_ekran_resim_temas(const ida_ekran_resim_t *r, uint16_t *kerteriz_derece,
                           uint32_t *menzil_mm);

uint32_t ida_ekran_resim_alinan(const ida_ekran_resim_t *r);
uint32_t ida_ekran_resim_atlanan(const ida_ekran_resim_t *r);

/* Menzil = n_samples × sample_period × 25 ns × c / 2; c = 1500 m/s (mm). */
uint32_t ida_ekran_menzil_mm(uint16_t n_samples, uint16_t sample_period);
/* Gradyan -> pruvadan saat yönünde derece (0–359). */
uint16_t ida_ekran_kerteriz(uint16_t angle_grad);

#ifdef __cplusplus
}
#endif

#endif /* IDA_FW_SONAR_RESIM_H */
