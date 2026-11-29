/*
 * sonar_resim.h — kart ekranındaki Ping360 sonar haritasının donanımsız çizimi (W5-kart-ekran).
 *
 * Bu modül yalnız gösterim içindir: hiçbir yere çıktı vermez, `ida_link` gönderim işlevi
 * çağırmaz ve `ida_in_t`/`ida_out_t` yapılarına yazmaz. Girdi `const ida_ping360_t` olarak
 * okunur; satırlar kendi küçük halkasına kopyalanır (ekranı besleyen hazırlık tamponu).
 *
 * Bağımsızlık: ISO C17, donanım ve HAL başlığı yoktur. `firmware/test/` altında bilgisayarda
 * sınanır; karta yalnız `IDA_DISPLAY=ON` iken bağlanır. Çizim artımlıdır: çağıran piksel
 * bütçesi verir, yarım kalan satır/kaplama sonraki çağrıda sürer.
 *
 * Çerçeve: gövde çerçevesi, pruva yukarı. Açı yönü web paneliyle aynıdır
 * (`web/src/paneller/sonar.ts`): x = cx + r·sin(t), y = cy − r·cos(t); bu, pruvadan saat
 * yönünde artan açı demektir. Kerteriz derecesi = gradyan × 360 / 400.
 */
#ifndef IDA_FW_SONAR_RESIM_H
#define IDA_FW_SONAR_RESIM_H

#include <stdbool.h>
#include <stdint.h>

#include "ida/port.h"

#ifdef __cplusplus
extern "C" {
#endif

#define IDA_EKRAN_GENISLIK   480u
#define IDA_EKRAN_YUKSEKLIK  480u
#define IDA_EKRAN_PIKSEL_SAYI (IDA_EKRAN_GENISLIK * IDA_EKRAN_YUKSEKLIK)

/* Alt şeritte gösterilen durum (main doldurur; modül yalnız okur). */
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

#define IDA_EKRAN_KUYRUK 4u
#define IDA_EKRAN_TEMAS_AZAMI 4u
#define IDA_EKRAN_KAPLAMA_ADIM 20u
#define IDA_EKRAN_CIZGI_YEDEK 160u
#define IDA_EKRAN_TAM_ARALIK_US 250000u /* tam kaplama en çok ≈ 4 Hz (01 §2.12: 2–5 Hz) */

typedef enum {
    IDA_KAP_BOS = 0,
    IDA_KAP_DAIRE,
    IDA_KAP_YAZI,
    IDA_KAP_CAKTI,
    IDA_KAP_ISARET
} ida_kap_tur_t;

typedef struct {
    uint8_t     tur;
    uint16_t    a;
    uint16_t    b;
    uint16_t    c;
    const char *metin;
} ida_kap_adim_t;

typedef struct {
    uint16_t *tampon;
    uint16_t  palet[256];

    /* Hazırlık halkası: çekirdek çağrısı dönünce kopyalanan satırlar. */
    ida_ekran_satir_t kuyruk[IDA_EKRAN_KUYRUK];
    uint8_t kuyruk_bas;
    uint8_t kuyruk_adet;
    uint32_t alinan;
    uint32_t atlanan;   /* halka doluyken düşen satır (her düşen sayılır)     */
    uint32_t cizilen;   /* tamamı çizilen satır                               */
    uint32_t gecersiz;
    uint32_t harcanan_piksel; /* çizime harcanan bütçelenmiş piksel (ölçüm)    */

    /* Son çizilen satır; tarama çizgisi onun açısındadır. */
    ida_ekran_satir_t son_satir;
    uint16_t cizgi_aci;
    bool cizgi_var;

    /* Tarama çizgisinin ALTINDAKİ pikseller: silme, çizilen piksellerin aynısını geri koyar.
       Çizgi en uzun yarıçap + 1 pikseldir. */
    uint32_t cizgi_yer[IDA_EKRAN_CIZGI_YEDEK];
    uint16_t cizgi_renk[IDA_EKRAN_CIZGI_YEDEK];
    uint16_t cizgi_yedek_adet;

    /* Tam kaplama (halkalar, etiketler, yazılar) seyrek yenilenir; her satırdan sonra yalnız
       tarama çizgisi ve temas işareti çizilir. */
    bool     tam_yapildi;
    uint64_t son_tam_us;
    bool     temas_yazili;
    bool     veri_yok_yazili;

    /* Satır dilimi çizimi (artımlı). Çizilen satır `son_satir` kopyasından okunur; kuyruk
       yuvası çizim başlarken boşalır (dolu halkada satır eklemek onu ezemez). */
    bool     satir_aktif;
    uint16_t sat_p;
    uint16_t sat_a;
    uint16_t sat_alt;
    int32_t  sat_s;
    int32_t  sat_c;
    int32_t  sat_ds;
    int32_t  sat_dc;
    uint16_t sat_i;
    uint16_t sat_renk;
    uint16_t sat_n;
    uint16_t sat_sp;
    uint32_t sat_bas_q16;
    uint32_t sat_adim_q16;
    uint16_t sat_aci_grad;
    uint16_t son_aci;
    bool     son_aci_var;

    /* Kaplama (halkalar, yazılar, tarama çizgisi, temas) artımlı çizimi. */
    bool     kaplama_gerek;
    bool     kaplama_aktif;
    bool     durum_degisti;
    bool     cizgi_gerek;
    uint8_t kaplama_indis;
    uint8_t kaplama_sayi;
    bool    adim_basladi;
    ida_kap_adim_t kaplama[IDA_EKRAN_KAPLAMA_ADIM];
    const char *yazi_metin;
    uint16_t yazi_x;
    uint16_t yazi_y;
    uint8_t  yazi_olcek;
    uint8_t  yazi_sutun;
    uint8_t  yazi_satir;
    uint8_t  yazi_dx;
    uint8_t  yazi_dy;
    int16_t  sekil_x;      /* çizgi: uçtan imleç (işaretli)                        */
    int16_t  sekil_y;
    uint16_t cizgi_dx;     /* çizgi: |dx| ve |dy|; yön ayrı (tam Bresenham)        */
    uint16_t cizgi_dy;
    int8_t   cizgi_sx;
    int8_t   cizgi_sy;
    uint16_t cizgi_adim_kalan; /* yapısal güvence: en çok uzunluk kadar piksel      */
    int32_t  cizgi_hata;
    uint8_t  isaret_i;
    /* Temas işaretinin altındaki pikseller (silmede geri konur). */
    uint16_t isaret_yedek[13u * 13u];
    int16_t  isaret_x;
    int16_t  isaret_y;
    bool     isaret_var;

    /* Harita dolusu / veri yokluğu. */
    bool     harita_dolu;
    bool     veri_yok;
    bool     temizle_aktif;
    uint16_t temiz_x;
    uint16_t temiz_y;
    uint64_t son_satir_us;
    bool     zaman_basladi;
    uint32_t son_satir_menzil_mm;

    /* Temas eşiği izleme durumu. */
    uint32_t aci_toplam;
    uint16_t onceki_aci;
    bool     onceki_aci_var;
    ida_ekran_aday_t aday;
    ida_ekran_temas_t temas[IDA_EKRAN_TEMAS_AZAMI];

    /* Alt şerit ve temas yazıları (biçimlenmiş). */
    char alt[4][24];
    char temas_yazi[3][24];
    char etiket[4][12]; /* menzil halkası etiketleri */
    ida_ekran_durum_t durum;
    ida_ekran_durum_t onceki_durum;
} ida_ekran_resim_t;

/* Çerçeveyi kurar ve bütün ekranı siyaha boyar (bir kerelik; ana döngüden önce). */
void ida_ekran_resim_kur(ida_ekran_resim_t *r, uint16_t *tampon);

/* Geçerli satırı hazırlık halkasına kopyalar; halka doluysa en eski satır düşer ve sayılır.
   Geçersiz satır (n_samples 0/1200 üstü, angle_grad ≥ 400, sample_period 0) alınmaz. */
bool ida_ekran_resim_satir_ekle(ida_ekran_resim_t *r, const ida_ping360_t *satir,
                                uint64_t simdi_us);

/* Alt şerit durumunu günceller; değişiklik kaplamanın yenilenmesini ister. */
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
