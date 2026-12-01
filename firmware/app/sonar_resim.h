/*
 * sonar_resim.h — kart ekranındaki Ping360 sonar haritasının donanımsız çizimi
 * (W5-kart-ekran / W5-kart-ekran-2 / W5-kart-ekran-duzeltme).
 *
 * Bu modül yalnız gösterim içindir: hiçbir yere çıktı vermez, `ida_link` gönderim işlevi
 * çağırmaz ve `ida_in_t`/`ida_out_t` yapılarına yazmaz. Girdi `const ida_ping360_t` olarak
 * okunur; satırlar kendi küçük halkasına kopyalanır (ekranı besleyen hazırlık tamponu).
 *
 * Bağımsızlık: ISO C17, donanım ve HAL başlığı yoktur. `firmware/test/` altında bilgisayarda
 * sınanır; karta yalnız `IDA_DISPLAY=ON` iken bağlanır. Çizim artımlıdır: çağıran iş birimi
 * bütçesi verir, yarım kalan hazırlık/satır/kaplama sonraki çağrıda kaldığı yerden sürer.
 *
 * Çerçeve: gövde çerçevesi, pruva yukarı; yuvarlak 480 × 480 panel merkezi (240, 240).
 * Açı yönü web paneliyle aynıdır (`web/src/paneller/sonar.ts`): x = cx + r·sin(t),
 * y = cy − r·cos(t); bu, pruvadan saat yönünde artan açı demektir.
 * Kerteriz derecesi = gradyan × 360 / 400.
 *
 * Birimler: menzil mm, açı gradyan (0–399), zaman µs, genlik 0–255.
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

/* Harita gölgesi: harita dairesinin (x² + y² ≤ 168² − 1) her pikseli için bir bayt.
   Alt 5 bit yankı seviyesi (32 kademeli palet indisi), üst 3 bit pikselin ekrandaki sahibi
   (yankı, menzil etiketi, tarama çizgisi yuvası, temas işareti). Satır sayısı 2·168 − 1;
   piksel sayısı dairenin kafes noktası sayısıdır (`ida_ekran_resim_kur` aynı toplamı üretir). */
#define IDA_EKRAN_GOLGE_SATIR 335u
#define IDA_EKRAN_GOLGE_SAYI  88629u

/* Bölünemeyen en büyük hazırlık adımının iş birimi (satır başlangıcı, bant metinleri). Çağrı
   bütçesi bundan küçük değilse `ida_ekran_resim_adim` verilen bütçeyi hiçbir yolda aşmaz:
   kalan bütçeye sığmayan bölünemez adım o çağrıda başlatılmaz, sonraki çağrıya kalır. */
#define IDA_EKRAN_ASGARI_BUTCE 32u

/* Üst ve alt bantlarda gösterilen durum (main doldurur; modül yalnız okur). */
typedef struct {
    uint8_t  baglanti;   /* 0: oturum yok, 1: IDLE, 2: RUNNING                     */
    uint16_t satir_hz;   /* saniyedeki sonar satırı                                */
    uint32_t atlanan;    /* bağlantı katmanının sayabildiği atlanan satır (ek)      */
    bool     ping1d_var; /* Ping1D dip mesafesi geçerli mi                         */
    uint16_t ping1d_cm;  /* dip mesafesi, cm                                       */
} ida_ekran_durum_t;

/* Sonar satırının çizim için kopyası (yalnız gereken alanlar). */
typedef struct {
    uint16_t angle_grad;
    uint16_t n_samples;
    uint16_t sample_period;
    uint8_t  kopuk; /* 1: bu satırdan hemen önceki satır(lar) halkadan düştü (süreklilik yok) */
    uint8_t  dolgu; /* `data` 8. bayttan başlar: sözcük hizalı blok kopyası                    */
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

/* Yarıçap kutusu başına kama tablosu: tek gösterici üzerinden okunur (iç döngü). */
typedef struct {
    uint32_t ters;   /* 2^30 / (kama genişliği · (rad + ½)): bölmesiz açısal oran          */
    int8_t   kayma;  /* ardışık iki satır arasındaki radyal hizalama (piksel)             */
    uint8_t  bayrak; /* 0: düz, 1: menzil halkası, 2: merkez                              */
} ida_ekran_rad_t;

#define IDA_EKRAN_KUYRUK        4u
#define IDA_EKRAN_TEMAS_AZAMI   4u
#define IDA_EKRAN_KAPLAMA_ADIM  24u
#define IDA_EKRAN_IZ_ADET       3u    /* güncel tarama çizgisi + geride 2 sönen iz çizgisi */
#define IDA_EKRAN_KAYMA_TEPE    4u
#define IDA_EKRAN_TAM_ARALIK_US 250000u /* bant yenilemesi en çok ≈ 4 Hz (01 §2.12: 2–5 Hz) */

typedef enum {
    IDA_KAP_BOS = 0,
    IDA_KAP_HALKA,      /* harita dışı çerçeve halkası (yarıçap bandı [a, a + 1))        */
    IDA_KAP_DIKDORTGEN,
    IDA_KAP_YAZI,
    IDA_KAP_IZ_GERI,    /* en eski iz yuvasını bırakır (altındaki güncel yankı görünür)  */
    IDA_KAP_IZ_SOL,     /* iz yuvasını bir kademe soldurur                               */
    IDA_KAP_CIZGI_CIZ,  /* güncel tarama çizgisini boş yuvaya çizer                      */
    IDA_KAP_ISARET_GERI,
    IDA_KAP_ISARET_CIZ
} ida_kap_tur_t;

typedef struct {
    uint8_t     tur;
    uint8_t     bayrak; /* YAZI/DIKDORTGEN: bit0 = harita içi, etiket sahipliğiyle; İZ: yuva */
    uint16_t    a;
    uint16_t    b;
    uint16_t    c;
    uint16_t    d;
    uint16_t    renk;
    uint32_t    maske;  /* YAZI: çizilecek karakter hücreleri (bit i = i. karakter)       */
    const char *metin;
} ida_kap_adim_t;

typedef struct {
    uint16_t *tampon;
    uint16_t  palet32[32];
    uint16_t  iz_palet[2][32]; /* sönen iz kademeleri (%50, %25) için palet karışımı */

    /* Hazırlık halkası: çekirdek çağrısı dönünce kopyalanan satırlar. */
    ida_ekran_satir_t kuyruk[IDA_EKRAN_KUYRUK];
    uint8_t  kuyruk_bas;
    uint8_t  kuyruk_adet;
    uint32_t alinan;
    uint32_t atlanan;          /* halkadan düşen ya da zaman aşımında bırakılan satır     */
    uint32_t cizilen;          /* tamamı çizilen satır                                    */
    uint32_t gecersiz;
    uint32_t harcanan_piksel;  /* harcanan iş birimi (ölçüm; ad dış arayüz için korundu)  */
    uint32_t fazla;            /* süren çağrıda bütçenin üstünde yapılan iş (yalnız bütçe <
                                  IDA_EKRAN_ASGARI_BUTCE iken; `harcanan_piksel`e eklenir)   */
    bool     ertelendi;        /* süren çağrıda bölünemeyen bir adım bütçeye sığmadı       */
    bool     zorla;            /* çağrının bütün bütçesi adımdan küçük: adım yine de koşar  */

    /* Çizilmekte olan / son çizilen satır ve hazırlık durumu (kaldığı yerden sürer). */
    ida_ekran_satir_t son_satir;
    bool     satir_aktif;      /* satır halkadan alındı; hazırlığı ya da kaması sürüyor   */
    uint8_t  hat_faz;
    uint16_t tara_i;
    uint16_t tara_kor;
    uint16_t tara_ilk;         /* kör mesafeden sonra TEMAS eşiğini geçen ilk örnek (yoksa n) */
    uint16_t tara_uzak;        /* ardışık iki örneği anlamlı yankı eşiğini geçen en uzak yer (yoksa n) */
    uint8_t  tara_tepe;
    uint8_t  tara_esik;
    bool     tara_ardisik;
    uint8_t  onceki_tepe;      /* önceki satırın tepesi: anlamlı yankı eşiğini belirler   */
    uint16_t on_n;             /* menzil/kör mesafe/gösterilen örnek önbelleğinin anahtarı */
    uint16_t on_sp;
    uint16_t goster_n;         /* görüntü ölçeğine giren örnek sayısı (1 … n_samples)     */
    uint16_t kut_p;
    uint32_t kut_k;
    uint32_t kut_acc;
    uint8_t  onceki_bin[IDA_EKRAN_HARITA_R];
    uint8_t  yeni_bin[IDA_EKRAN_HARITA_R];
    uint16_t dugum_r[IDA_EKRAN_KAYMA_TEPE];
    int16_t  dugum_sh[IDA_EKRAN_KAYMA_TEPE];
    uint8_t  dugum_n;
    uint8_t  kay_d;
    uint16_t kay_rad;
    uint16_t kay_onceki_r;
    int16_t  kay_onceki_sh;
    int32_t  kay_egim;         /* süren düğüm aralığının Q16 eğimi                        */
    ida_ekran_rad_t rad_tab[IDA_EKRAN_HARITA_R];
    uint16_t ters_adim;        /* `ters` sütununun kurulduğu açı adımı (0: kurulmadı)     */
    uint16_t ters_rad;
    bool     onceki_profil_var;
    bool     sat_karisim;
    bool     sat_ters;         /* satır saat yönünün tersine tarandı                      */
    int8_t   son_yon;          /* 0: yok, +1: saat yönü, -1: saat yönünün tersi           */
    int8_t   sat_yon;
    uint16_t son_adim_grad;
    uint16_t aday_adim_grad;   /* büyüyen adımın ikinci kez görülmesi beklenir (#9)       */
    uint32_t onceki_bag_atlanan;

    /* Kama (iki satır arasındaki açı dilimi) yatay kesit rasterleştirici durumu. */
    int32_t  sat_s0;
    int32_t  sat_c0;
    int32_t  sat_s1;
    int32_t  sat_c1;
    int32_t  sat_d0;
    int16_t  sat_y;
    int16_t  sat_y_son;
    int16_t  sat_x;
    int16_t  sat_x_son;
    int32_t  sat_e;            /* x² + y² − rad² (0 … 2·rad)                              */
    uint16_t sat_rad;
    uint16_t sat_ipucu_rad;    /* önceki kesitin ilk pikselinin yarıçapı                  */
    bool     sat_ipucu_var;
    bool     sat_span_var;
    uint16_t sat_adim_grad;
    uint16_t son_aci;
    bool     son_aci_var;

    /* Görüntü ölçeği (otomatik; 1-2-5 basamakları ve cihaz menzili). */
    uint32_t cihaz_mm;         /* gelen satırın cihaz menzili                             */
    uint32_t olcek_mm;         /* haritanın dış halkasına karşılık gelen menzil (0: yok)  */
    uint32_t tur_uzak_mm;      /* süren turda anlamlı yankının en uzak menzili            */
    uint16_t tur_grad;         /* süren turda taranan açı toplamı                         */
    bool     olcek_karar_bekliyor;
    bool     olcek_ogrenildi;

    /* Harita gölgesi ve yeniden kurma taramaları. */
    uint8_t  disk_x[IDA_EKRAN_HARITA_R];        /* |y| satırında dairenin yarı genişliği  */
    uint32_t golge_ofs[IDA_EKRAN_GOLGE_SATIR];
    bool     golge_temiz;      /* gölge sıfır ve hiçbir pikselin sahibi yok. Sıfırlama bitince
                                  kurulur; gölgeye yazan her yol (kama, sahipli piksel, çizgi)
                                  yazarken düşürür                                         */
    bool     golge_sil_aktif;
    uint32_t golge_sil_i;
    bool     kur_aktif;        /* harita gölgeden yeniden boyanıyor (satırlarla dönüşümlü) */
    bool     kur_sira;
    uint8_t  kur_bekleme;
    bool     kur_span_var;
    int16_t  kur_y;
    int16_t  kur_y_son;
    bool     kur_yazi_gecisi;  /* süren geçiş yalnız VERI YOK yazısının kuşağı; ardından tam geçiş */
    int16_t  kur_x;
    uint32_t kur_d2;

    /* Tarama çizgisi ve gerisindeki 2 sönen iz: yuva başına uç nokta ve kademe. */
    bool     cizgi_gerek;
    bool     iz_var[IDA_EKRAN_IZ_ADET];
    uint8_t  iz_kademe[IDA_EKRAN_IZ_ADET]; /* 0: parlak çizgi, 1: %50 iz, 2: %25 iz */
    int16_t  iz_dx[IDA_EKRAN_IZ_ADET];
    int16_t  iz_dy[IDA_EKRAN_IZ_ADET];
    uint16_t iz_adim_i;

    /* Seçici kaplama ve yenileme bayrakları (yalnız değişen alan). */
    bool     kaplama_aktif;
    bool     cerceve_gerek;
    bool     etiket_gerek;
    bool     etiket_dis_gerek;
    bool     ust_bant_gerek;
    bool     alt_bant_gerek;
    bool     bant_tam;         /* bantların ekrandaki hâli bilinmiyor: bütün hücreler çizilir */
    bool     bant_yapildi;
    bool     veri_yok_yazi_gerek;
    bool     veri_yok_yazili;
    uint64_t son_bant_us;
    uint8_t  kaplama_indis;
    uint8_t  kaplama_sayi;
    bool     adim_basladi;
    ida_kap_adim_t kaplama[IDA_EKRAN_KAPLAMA_ADIM];

    /* Yazı, dikdörtgen, halka ve Bresenham çizgi artımlı durumu. */
    const char *yazi_metin;
    uint32_t yazi_maske;
    uint16_t yazi_x;
    uint16_t yazi_y;
    uint16_t yazi_renk;
    uint8_t  yazi_olcek;
    bool     yazi_sahipli;
    uint8_t  yazi_harf;
    uint8_t  yazi_sutun;
    uint8_t  yazi_satir;
    uint8_t  yazi_dx;
    uint8_t  yazi_dy;
    uint16_t dik_x;
    uint16_t dik_y;
    int16_t  sekil_x;
    int16_t  sekil_y;
    int16_t  halka_x_son;
    uint8_t  halka_taraf;
    bool     halka_span_var;
    uint16_t cizgi_dx;
    uint16_t cizgi_dy;
    int8_t   cizgi_sx;
    int8_t   cizgi_sy;
    uint16_t cizgi_adim_kalan; /* yapısal güvence: en çok uzunluk kadar piksel */
    int32_t  cizgi_hata;

    /* Temas işareti (küçük halka + kerteriz/menzil etiketi); pikselleri gölgede sahiplidir. */
    int16_t  isaret_x;
    int16_t  isaret_y;
    int16_t  isaret_tag_x;
    int16_t  isaret_tag_y;
    uint16_t isaret_kerteriz;
    uint32_t isaret_menzil_mm;
    uint32_t isaret_hedef_menzil_mm;
    bool     isaret_var;
    uint8_t  isaret_faz;   /* 0: yazı gölgesi, 1: yazı, 2: halka */
    uint8_t  isaret_harf;
    uint8_t  isaret_sutun;
    uint8_t  isaret_satir;
    uint16_t isaret_i;

    /* Veri yokluğu ve ekran temizleme taraması (B10). */
    bool     veri_yok;
    bool     sil_aktif;
    uint16_t temiz_y;
    uint16_t temiz_x;
    uint16_t temiz_x_son;
    bool     temiz_span_var;
    uint64_t son_satir_us;
    bool     zaman_basladi;
    uint32_t onceki_atlanan_toplam;

    /* Temas eşiği izleme durumu. */
    uint32_t aci_toplam;
    uint16_t onceki_aci;
    bool     onceki_aci_var;
    ida_ekran_aday_t  aday;
    ida_ekran_temas_t temas[IDA_EKRAN_TEMAS_AZAMI];

    /* Biçimlenmiş üst/alt bant (ekrandaki ve yeni), temas etiketi ve menzil halkası etiketleri. */
    char ust_yazi[2][24];
    char alt_yazi[2][24];
    char bant_yeni[24];
    uint16_t bant_renk[4];
    char temas_yazi[20];
    char etiket[4][12];
    ida_ekran_durum_t durum;

    uint8_t golge[IDA_EKRAN_GOLGE_SAYI];
} ida_ekran_resim_t;

/* Çerçeveyi kurar ve bütün ekranı koyu lacivert arka plana boyar (bir kerelik; ana döngüden önce). */
void ida_ekran_resim_kur(ida_ekran_resim_t *r, uint16_t *tampon);

/* Geçerli satırı hazırlık halkasına kopyalar; halka doluysa en eski satır düşer ve sayılır.
   Geçersiz satır (n_samples 0/1200 üstü, angle_grad ≥ 400, sample_period 0) alınmaz. */
bool ida_ekran_resim_satir_ekle(ida_ekran_resim_t *r, const ida_ping360_t *satir,
                                uint64_t simdi_us);

/* Üst ve alt bant durumunu günceller; değişiklik yalnız ilgili bandın yenilenmesini ister. */
void ida_ekran_resim_durum(ida_ekran_resim_t *r, const ida_ekran_durum_t *d);

/* Artımlı çizim: en çok `butce_piksel` iş birimi harcar (bir birim: bir harita pikseli ya da
   onunla aynı mertebede sabit sınırlı hazırlık işi; ayrıntı sonar_resim.c başında).
   Bütçe ≥ IDA_EKRAN_ASGARI_BUTCE ise yapılan iş bütçeyi hiçbir yolda aşmaz: kalan bütçeye
   sığmayan bölünemez adım başlatılmaz ve çağrı kalan bütçeyi harcamadan döner (dönüş 1).
   Bütçe bundan küçükse çizim yine ilerler: çağrının bütün bütçesi sıradaki bölünemez adımdan
   küçükse o tek adım koşar (çağrı başına en çok IDA_EKRAN_ASGARI_BUTCE birim).
   Dönüş: 1 = bekleyen iş var, 0 = boşta. Sıfır bütçeyle çağrı iş yapmaz. */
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
