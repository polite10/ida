/* Tarama yalnız seyir desenidir: sonar girdisi ve atış kontrol bağlantısı yoktur.
   A1 Tablo 3.6a; 02 §2.4. Sabit bellek, her çağrıda en çok bir bacak geçişi.
   Bütün hız/tolerans/yay seçimleri TAHMİNDİR, araçta ölçülmedi. */
#include "gorev/gorev_ic.h"
#include "mat/ida_math.h"

#define TARAMA_HIZ 0.25f        /* m/s; varsayılan sektör süresi/kapsama bilinmediğinden tahmin */
#define TARAMA_DONUS_HIZ 0.15f  /* m/s; yaylarda */
#define TARAMA_YON_HIZ 0.20f    /* rad/s; noktada tur */
#define TARAMA_YAN_IVME 0.10f   /* m/s²; v²/r sınırı */
#define TARAMA_KABUL 0.20f      /* m; dar hatlarda hat aralığının 1/5'iyle de sınırlı */
#define TARAMA_DER_BANT 0.20f   /* m */
#define TARAMA_YON_BANT 0.05f   /* rad; tam turun sonundaki yön toleransı */
#define TARAMA_YAKLASMA 1.0f    /* m; hat sonunda konum hedefiyle yavaş yaklaşma */
#define TARAMA_YAY_N 8u         /* yarım dairenin kiriş sayısı */

static float minf(float a, float b) { return (a < b) ? a : b; }
static float absf(float x) { return (x < 0.0f) ? -x : x; }
static float mesafe(const float a[2], const float b[2])
{
    const float n = a[0] - b[0];
    const float e = a[1] - b[1];
    return ida_karekok(n * n + e * e);
}

static bool derinlikte(const ida_gor_t *g, const ida_gor_oge_t *o, const ida_gor_girdi_t *gi)
{
    return (o->derinlik <= ida_prm_f32(gi->prm, IDA_PRM_gor_yuzey_d)) ? g->yuzeyde :
           (g->nav_derinlik_var && (absf(g->nav_derinlik - o->derinlik) <= TARAMA_DER_BANT));
}

static float donus_hizi(const ida_gor_oge_t *o)
{
    const float r = o->p[1] * 0.5f;
    return minf(minf(TARAMA_DONUS_HIZ, ida_karekok(TARAMA_YAN_IVME * r)),
                TARAMA_YON_HIZ * r);
}

/* Yatay tahmini süre: yaklaşma + hatlar + aradaki yarım daireler / hız; noktada
   hem istenen süre hem tam tur gerekir. Dikey süre/katsayı/pay çağıranda eklenir. */
float ida_gor_tarama_sure(const ida_gor_oge_t *o, float yaklasma)
{
    if (o->tur == (uint8_t)IDA_MI_SCAN_POINT) {
        const float tur = 2.0f * IDA_PI_F / TARAMA_YON_HIZ;
        return yaklasma / TARAMA_HIZ + ((o->p[0] > tur) ? o->p[0] : tur);
    }
    return yaklasma / TARAMA_HIZ + o->p[2] * o->p[0] / TARAMA_HIZ +
           (o->p[2] - 1.0f) * IDA_PI_F * o->p[1] * 0.5f / donus_hizi(o);
}

/* Desen yerel (u,v): u ilk rota, v onun sağı. Başlangıç A1'in başlangıç köşesi. */
static void nokta(const ida_gor_gorev_t *v, const ida_gor_oge_t *o, float u, float y, float ne[2])
{
    const float c = ida_cos(o->p[3]);
    const float s = ida_sin(o->p[3]);
    ne[0] = v->oge_hedef_ne[0] + c * u - s * y;
    ne[1] = v->oge_hedef_ne[1] + s * u + c * y;
}

/* Etkin hat sonu veya dönüşün sıradaki kiriş sonu (n = 1..8). Yarım daire
   hattın ötesine açılır ve sonraki hattın başlangıcında ters rotaya teğettir. */
static void hat_hedefi(const ida_gor_gorev_t *v, const ida_gor_oge_t *o, float ne[2])
{
    const ida_gor_tarama_t *s = &v->tarama;
    const bool cift = (s->hat % 2u) == 0u;
    float u = cift ? o->p[0] : 0.0f;
    float y = (float)s->hat * o->p[1];
    if (s->asama == 2u) {
        const float aci = IDA_PI_F * (float)s->yay / (float)TARAMA_YAY_N;
        const float r = 0.5f * o->p[1];
        u += (cift ? r : -r) * ida_sin(aci);
        y += r * (1.0f - ida_cos(aci));
    }
    nokta(v, o, u, y, ne);
}

static bool hatlar(ida_gor_t *g, const ida_gor_oge_t *o, const ida_gor_girdi_t *gi)
{
    ida_gor_gorev_t *v = &g->gv;
    ida_gor_tarama_t *s = &v->tarama;
    ida_gor_hedef_t *h = &v->hedef;
    const float tol = minf(TARAMA_KABUL, o->p[1] * ((s->asama == 2u) ? 0.05f : 0.2f));
    float hedef[2];
    hat_hedefi(v, o, hedef); /* duraklama hedefi ortak h'yi değiştirmiş olabilir */
    if (s->asama == 0u) {
        h->yatay = (uint8_t)IDA_GOR_HY_TUT;
        h->hedef_ne[0] = v->oge_hedef_ne[0];
        h->hedef_ne[1] = v->oge_hedef_ne[1];
        h->hiz = TARAMA_HIZ;
        h->yon = o->p[3];
        if ((mesafe(g->nav_ne, h->hedef_ne) > tol) || !derinlikte(g, o, gi)) {
            return false;
        }
        s->asama = 1u;
        s->bas_ne[0] = v->oge_hedef_ne[0];
        s->bas_ne[1] = v->oge_hedef_ne[1];
        h->kusak++;
    } else if ((mesafe(g->nav_ne, hedef) <= tol) && derinlikte(g, o, gi)) {
        s->bas_ne[0] = hedef[0];
        s->bas_ne[1] = hedef[1];
        if (s->asama == 1u) {
            if ((uint32_t)s->hat + 1u >= (uint32_t)o->p[2]) {
                return true;
            }
            s->asama = 2u;
            s->yay = 1u;
        } else if (s->yay < TARAMA_YAY_N) {
            s->yay++;
        } else {
            s->hat++;
            s->asama = 1u;
        }
        h->kusak++; /* ILOS integrali bacak sınırında yeniden kurulur */
    } else {
        /* etkin bacak sürer */
    }
    h->yatay = (uint8_t)IDA_GOR_HY_YOL;
    h->bas_ne[0] = s->bas_ne[0];
    h->bas_ne[1] = s->bas_ne[1];
    hat_hedefi(v, o, h->hedef_ne);
    h->hiz = (s->asama == 2u) ? donus_hizi(o) : TARAMA_HIZ;
    h->yon = ida_atan2(h->hedef_ne[1] - h->bas_ne[1], h->hedef_ne[0] - h->bas_ne[0]);
    /* ILOS doğrusu hedefin ötesine uzanır. Hat sonunda ve yay kirişlerinde konum
       hedefi kullanılır ki hedef kaçırılırsa araç yeniden yaklaşabilsin. */
    if ((s->asama == 2u) || (mesafe(g->nav_ne, h->hedef_ne) <= TARAMA_YAKLASMA)) {
        h->yatay = (uint8_t)IDA_GOR_HY_TUT;
    }
    return false;
}

static bool noktada(ida_gor_t *g, const ida_gor_oge_t *o, const ida_gor_girdi_t *gi)
{
    ida_gor_gorev_t *v = &g->gv;
    ida_gor_tarama_t *s = &v->tarama;
    ida_gor_hedef_t *h = &v->hedef;
    h->yatay = (uint8_t)IDA_GOR_HY_TUT;
    h->hedef_ne[0] = v->oge_hedef_ne[0];
    h->hedef_ne[1] = v->oge_hedef_ne[1];
    h->hiz = TARAMA_HIZ;
    const bool icinde = (mesafe(g->nav_ne, h->hedef_ne) <= o->p[1]) &&
                        derinlikte(g, o, gi) && g->nav_yon_var;
    if (!icinde) {
        v->bant_say = false;
    } else {
        if (v->bant_say && (gi->t_olcum_ns > v->bant_bas_ns)) {
            const int64_t dt_ns = gi->t_olcum_ns - v->bant_bas_ns;
            /* Uzun örneksiz boşlukta tur varsayılmaz (açı sarımı belirsizdir). */
            if (dt_ns <= INT64_C(100000000)) {
                const float dt = (float)dt_ns * 1.0e-9f;
                const float hiz = minf(TARAMA_YON_HIZ, 2.0f * IDA_PI_F / o->p[0]);
                s->tur_ref = minf(2.0f * IDA_PI_F, s->tur_ref + hiz * dt);
                s->tur_olculen += ida_aci_sar(g->nav_yon - s->son_yon);
                v->hold_birikim_ns += dt_ns;
            }
        }
        s->son_yon = g->nav_yon;
        v->bant_say = true;
        v->bant_bas_ns = gi->t_olcum_ns;
    }
    h->yon = ida_aci_sar(v->oge_yon + s->tur_ref);
    return icinde && ((float)v->hold_birikim_ns * 1.0e-9f >= o->p[0]) &&
           (s->tur_ref >= 2.0f * IDA_PI_F) &&
           (s->tur_olculen >= 2.0f * IDA_PI_F - TARAMA_YON_BANT) &&
           (absf(ida_aci_sar(g->nav_yon - h->yon)) <= TARAMA_YON_BANT);
}

bool ida_gor_tarama_yurut(ida_gor_t *g, const ida_gor_girdi_t *gi)
{
    const ida_gor_oge_t *o = &g->gv.oge[g->mission_item];
    return (o->tur == (uint8_t)IDA_MI_SCAN_LINES) ? hatlar(g, o, gi) : noktada(g, o, gi);
}
