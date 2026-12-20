// Panel 04 — Sonar: Gerçekçi su altı akustik görüntüleme sonarı (360° / ±75° FLS / 180°),
// canlı ses sinyali gelişi dalga biçimi (A-Scan), hidrografik taban haritalandırma mozaiği
// ve Ping1D dikey iskandil eko şeridi.
//
// K34/K35/K50: %100 YALNIZ GÖSTERİMDİR (salt okunur). Hiçbir komut göndermez; hedef
// algılama, sınıflandırma, otomatik izleme ya da kilitlenme yapmaz.
// K53: Tüm akustik görünümler mevcut Panel 04 (`sonar.html`) içinde yaşar.
//
// Ping360 menzili A3 §3.4 formülüyle hesaplanır:
//   r_i = c · (2i + 1) · ornek_periyodu · 25 ns / 4,  c = ses_hizi_mps.
// Akustik dB ölçeği simülatörle uyumludur: u8 ∈ [0, 255] ↔ [-95 dB, -15 dB].

import { BAYRAK, kayittanMi } from '../a3/cerceve';
import { YUKLER } from '../a3/katalog';
import { euler, isaretli, saniye, sayi, simZamani, tamsayi } from '../ortak/bicim';
import { el, kanvasBoyutla, kart, renk, yaz } from '../ortak/dom';
import { panelBaslat } from '../ortak/kabuk';
import { kaynakIsareti } from '../ortak/kaynak';
import {
  akisBekleniyorMu,
  akisVeriYokDurumu,
  degerdenPiksele,
  EkoGecmisHalkasi,
  eksenCentikAdimi,
  eksenCentikleri,
  ekoSiddetUygula,
  GUVEN_DUSUK_ESIGI,
  KayanAzami,
  KISA_BOSLUK_UST_SINIR_S,
  kisaBoslukEsigiS,
  otomatikMenzilPenceresi,
  PALET_ADLARI,
  paletRgbaLut,
  paletRgbTablosu,
  pikseldenDegere,
  pikseldenSutuna,
  ping1dAkisDurumu,
  ping1dPencereIlerle,
  ping1dTabanGecerli,
  PingAralikOrtalamasi,
  profilOrnekIndisi,
  sagKenarIlerlet,
  satirBosMu,
  selaleDoldurmaAraligi,
  sutunGeriS,
  sutunMerkezX,
  VARSAYILAN_PROFIL_MENZIL_M,
  VARSAYILAN_SONAR_PALETI,
  zamanCentikAdimi,
  zamanSutunu,
  type EkoOlcekKipi,
  type EkoPaletAdi,
  type MenzilPencereSecenegi,
  type Ping1dRozetTuru,
  type ZamanPenceresiS,
} from './sonar-eko-hesap';
import { kur as tabanHaritasiKur } from './sonar-harita';
import {
  aciSar2Pi,
  aciSarPi,
  aScanZamanCentikleri,
  dalgaCephesiFazi,
  egikMenzilZemin,
  ekrandanKutupsala,
  menzilHalkalari,
  PING360_ADIM_SAYISI,
  PING360_DB_MAX,
  PING360_DB_MIN,
  Ping360IsinTamponu,
  ping360Menzil,
  ping360SiddetLut,
  polarGeometriHesapla,
  PolarPikselTablosu,
  u8ToDb,
  ucusSuresiMs,
  zeminMenzildenEgik,
  type PolarGeometri,
  type SonarGorunumKipi,
  type SonarMenzilZoom,
  type SonarStabilizasyon,
} from './sonar-hesap';

const SELALE_GEN = 900;
const SELALE_YUK = 256;
const ASCAN_TEPE_N = 256;
const GERI_SARMA_ESIGI_NS = 500_000_000n;
const FLS_SIN75 = Math.sin((75 * Math.PI) / 180);

// Çizim döngüsünde dizi ayırmamak için önceden ayrılmış sabitler.
const KESIK_YOK: number[] = [];
const KESIK_ARAC: number[] = [4, 3];
const KESIK_TABAN: number[] = [4, 4];
const KESIK_KISA: number[] = [3, 3];
const KESIK_NADIR: number[] = [4, 4];
const BAR_ETIKET_UZUN = [255, 192, 128, 64, 0] as const;
const BAR_ETIKET_KISA = [255, 128, 0] as const;
const DB_ETIKETLER = [-15, -35, -55, -75, -95] as const;
const ASCAN_DB_ETIKET = [-15, -55, -95] as const;
const PALET_SIRASI: readonly EkoPaletAdi[] = ['kehribar', 'derin_siyan', 'termal', 'iskandil', 'gri'];

/** `calistirma/durum.durum` enum değerleri (A3 Tablo 4.7a; katalogdan). */
const DURUM_KODU = (ad: string): number => {
  const a = YUKLER.yuk_calistirma_durum.find((x) => x.ad === 'durum') as unknown as { degerler: Record<number, string> };
  const k = Object.entries(a.degerler).find(([, v]) => v === ad);
  return k === undefined ? -1 : Number(k[0]);
};
const DURUM_KOSUYOR = DURUM_KODU('kosuyor');
const DURUM_IZLEME = DURUM_KODU('izleme');

/** Sabit boyutlu hız ve medyan aralık izleyici (döngüde bellek ayırmaz). */
class HizIzleyici {
  private readonly zamanlar: Float64Array;
  private readonly araliklar = new Float64Array(16);
  private readonly sirali = new Float64Array(16);
  private yaz = 0;
  private adet = 0;
  private aYaz = 0;
  private aAdet = 0;
  private sonMs = Number.NaN;

  constructor(kapasite = 256) {
    this.zamanlar = new Float64Array(kapasite);
  }

  temizle(): void {
    this.yaz = 0;
    this.adet = 0;
    this.aYaz = 0;
    this.aAdet = 0;
    this.sonMs = Number.NaN;
  }

  ekle(simdiMs: number): void {
    if (Number.isFinite(this.sonMs)) {
      const dt = simdiMs - this.sonMs;
      if (dt > 0 && dt < 30_000) {
        this.araliklar[this.aYaz] = dt;
        this.aYaz = (this.aYaz + 1) % this.araliklar.length;
        if (this.aAdet < this.araliklar.length) this.aAdet++;
      }
    }
    this.sonMs = simdiMs;
    this.zamanlar[this.yaz] = simdiMs;
    this.yaz = (this.yaz + 1) % this.zamanlar.length;
    if (this.adet < this.zamanlar.length) this.adet++;
  }

  hizHz(simdiMs: number, pencereMs = 2000): number {
    const sinir = simdiMs - pencereMs;
    let say = 0;
    for (let i = 0; i < this.adet; i++) {
      if (this.zamanlar[i]! >= sinir) say++;
    }
    return say / (pencereMs / 1000);
  }

  medyanAralikMs(): number {
    const n = this.aAdet;
    if (n === 0) return 0;
    for (let i = 0; i < n; i++) this.sirali[i] = this.araliklar[i]!;
    for (let i = 1; i < n; i++) {
      const v = this.sirali[i]!;
      let j = i - 1;
      while (j >= 0 && this.sirali[j]! > v) {
        this.sirali[j + 1] = this.sirali[j]!;
        j--;
      }
      this.sirali[j + 1] = v;
    }
    const orta = n >>> 1;
    return (n & 1) === 1 ? this.sirali[orta]! : (this.sirali[orta - 1]! + this.sirali[orta]!) * 0.5;
  }
}

function cssRenkU32(css: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(css.trim());
  if (!m) return ((255 << 24) | (15 << 16) | (10 << 8) | 6) >>> 0;
  const r = parseInt(m[1]!, 16);
  const g = parseInt(m[2]!, 16);
  const b = parseInt(m[3]!, 16);
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

function zamanEtiketi(geriS: number): string {
  if (geriS <= 0) return 'şimdi';
  if (geriS >= 60 && geriS % 60 === 0) return `−${geriS / 60} dk`;
  return `−${geriS} s`;
}

function akustikVurgu(palet: EkoPaletAdi): {
  koniIc: string;
  koniDis: string;
  dalga: string;
  dalgaIz: string;
  zarfDolguUst: string;
  zarfDolguAlt: string;
  zarfCizgi: string;
  rfDalga: string;
  tepe: string;
  tx: string;
} {
  switch (palet) {
    case 'kehribar':
      return {
        koniIc: 'rgba(248, 198, 86, 0.16)',
        koniDis: 'rgba(248, 198, 86, 0.02)',
        dalga: 'rgba(255, 240, 190, 0.85)',
        dalgaIz: 'rgba(242, 174, 52, 0.28)',
        zarfDolguUst: 'rgba(242, 168, 48, 0.30)',
        zarfDolguAlt: 'rgba(86, 40, 10, 0.05)',
        zarfCizgi: 'rgba(255, 224, 146, 0.92)',
        rfDalga: 'rgba(252, 196, 84, 0.72)',
        tepe: 'rgba(255, 238, 186, 0.42)',
        tx: 'rgba(255, 244, 210, 0.92)',
      };
    case 'termal':
      return {
        koniIc: 'rgba(248, 160, 48, 0.16)',
        koniDis: 'rgba(206, 68, 56, 0.02)',
        dalga: 'rgba(255, 242, 195, 0.85)',
        dalgaIz: 'rgba(240, 120, 48, 0.28)',
        zarfDolguUst: 'rgba(235, 118, 56, 0.30)',
        zarfDolguAlt: 'rgba(88, 22, 74, 0.06)',
        zarfCizgi: 'rgba(255, 220, 140, 0.92)',
        rfDalga: 'rgba(248, 152, 66, 0.74)',
        tepe: 'rgba(254, 235, 178, 0.40)',
        tx: 'rgba(255, 242, 200, 0.92)',
      };
    case 'derin_siyan':
      return {
        koniIc: 'rgba(102, 214, 216, 0.15)',
        koniDis: 'rgba(22, 136, 158, 0.02)',
        dalga: 'rgba(216, 252, 252, 0.84)',
        dalgaIz: 'rgba(66, 192, 206, 0.26)',
        zarfDolguUst: 'rgba(54, 188, 202, 0.28)',
        zarfDolguAlt: 'rgba(10, 56, 82, 0.06)',
        zarfCizgi: 'rgba(182, 244, 244, 0.90)',
        rfDalga: 'rgba(104, 218, 222, 0.72)',
        tepe: 'rgba(206, 248, 248, 0.38)',
        tx: 'rgba(230, 252, 255, 0.92)',
      };
    case 'gri':
      return {
        koniIc: 'rgba(225, 228, 226, 0.13)',
        koniDis: 'rgba(180, 184, 182, 0.02)',
        dalga: 'rgba(252, 252, 248, 0.80)',
        dalgaIz: 'rgba(204, 208, 204, 0.24)',
        zarfDolguUst: 'rgba(206, 210, 206, 0.24)',
        zarfDolguAlt: 'rgba(60, 64, 66, 0.05)',
        zarfCizgi: 'rgba(244, 246, 242, 0.88)',
        rfDalga: 'rgba(210, 214, 210, 0.68)',
        tepe: 'rgba(242, 244, 240, 0.36)',
        tx: 'rgba(255, 255, 252, 0.90)',
      };
    default:
      return {
        koniIc: 'rgba(103, 232, 249, 0.14)',
        koniDis: 'rgba(30, 168, 112, 0.02)',
        dalga: 'rgba(226, 250, 255, 0.82)',
        dalgaIz: 'rgba(84, 204, 220, 0.26)',
        zarfDolguUst: 'rgba(66, 194, 168, 0.28)',
        zarfDolguAlt: 'rgba(14, 58, 128, 0.06)',
        zarfCizgi: 'rgba(176, 242, 250, 0.90)',
        rfDalga: 'rgba(103, 224, 216, 0.72)',
        tepe: 'rgba(238, 222, 112, 0.42)',
        tx: 'rgba(240, 250, 255, 0.90)',
      };
  }
}

function kucukOkuma(etiket: string, birim = ''): {
  kok: HTMLElement;
  degerEl: HTMLElement;
  ayarla(metin: string, sinif?: string | null): void;
} {
  const degerEl = el('span', { class: 'yok' }, '—');
  const birimEl = birim ? el('span', { class: 'birim' }, birim) : null;
  const kok = el(
    'div',
    { class: 'sonar-mini-okuma' },
    el('span', { class: 'etiket' }, etiket),
    el('div', { class: 'deger sabit' }, degerEl, birimEl),
  );
  return {
    kok,
    degerEl,
    ayarla(metin: string, sinif: string | null = null): void {
      yaz(degerEl, metin);
      degerEl.classList.toggle('yok', metin === '—');
      degerEl.classList.toggle('gecersiz-deger', sinif === 'gecersiz-deger');
    },
  };
}

function paletSecenekleri(secili: EkoPaletAdi): HTMLOptionElement[] {
  return PALET_SIRASI.map((ad) =>
    el('option', { value: ad, selected: ad === secili }, PALET_ADLARI[ad]),
  );
}

panelBaslat(
  'sonar',
  ({ baglanti: b, icerik, bayat }) => {
    // ---- Ortak tema renkleri ----
    const C = {
      zemin: renk('--sonar-zemin'),
      izgara: renk('--sonar-izgara'),
      izgaraGuclu: renk('--sonar-izgara-guclu'),
      tabanIzi: renk('--sonar-taban-izi'),
      tabanDusuk: renk('--sonar-taban-dusuk'),
      tabanGolge: renk('--sonar-taban-golge'),
      aracCizgi: renk('--sonar-arac-cizgi'),
      akapsamDolgu: renk('--sonar-akapsam-dolgu'),
      akapsamCizgi: renk('--sonar-akapsam-cizgi'),
      imlec: renk('--sonar-imlec'),
      esikCizgi: renk('--sonar-esik-cizgi'),
      metin: renk('--metin'),
      metin2: renk('--metin-2'),
      metin3: renk('--metin-3'),
      vurgu: renk('--vurgu'),
      iyi: renk('--iyi'),
      uyari: renk('--uyari'),
    };
    const ZEMIN_U32 = cssRenkU32(C.zemin);

    // ---- Ortak rozetler ----
    const p360Kaynak = kaynakIsareti();
    const haritaKaynak = kaynakIsareti();
    const p1dKaynak = kaynakIsareti();
    const okKaynak = kaynakIsareti();

    const p360VeriYokCip = el('span', { class: 'cip uyari sonar-rozet', hidden: true, role: 'status' }, 'VERİ YOK');
    const haritaVeriYokCip = el('span', { class: 'cip uyari sonar-rozet', hidden: true, role: 'status' }, 'VERİ YOK');
    const p1dVeriYokCip = el('span', { class: 'cip uyari sonar-rozet', hidden: true, role: 'status' }, 'VERİ YOK');
    const p1dDondurCip = el('span', { class: 'cip vurgu sonar-rozet', hidden: true, role: 'status' }, 'DONDURULDU');

    let p360KaynakDurum: 'canli' | 'kayittan' | 'yok' | null = null;
    let p1dKaynakDurum: 'canli' | 'kayittan' | 'yok' | null = null;
    const okKaynakGuncelle = (): void => {
      if (p360KaynakDurum === 'kayittan' || p1dKaynakDurum === 'kayittan') okKaynak.kayittan();
      else if (p360KaynakDurum === 'canli' || p1dKaynakDurum === 'canli') okKaynak.gizle();
      else if (p360KaynakDurum === 'yok' || p1dKaynakDurum === 'yok') okKaynak.yok();
    };

    // ---- Ortak akustik palet (varsayılan: Kehribar / Oculus) ----
    let aktifPalet: EkoPaletAdi = VARSAYILAN_SONAR_PALETI;
    let aktifLut = paletRgbaLut(aktifPalet);

    // ---- Kart 1: Ping360 · Akustik Görüntüleme Sonarı + Canlı A-Scan ----
    const p360Cip = el('span', { class: 'kart-not sabit' }, '—');
    const p360Kart = kart('Ping360 · Akustik Görüntüleme', p360Kaynak.cip, p360VeriYokCip, p360Cip);

    const btnKip360 = el('button', { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'true', title: '360° tam akustik tarama' }, '360°');
    const btnKipFls = el('button', { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'false', title: '±75° İleri Bakan Su Altı Yelpaze Sonarı (FLS)' }, '±75° FLS');
    const btnKip180 = el('button', { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'false', title: '180° ileri akustik yarım daire' }, '180°');

    const btnStabPruva = el('button', { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'true', title: 'Pruva-Yukarı (dönüş telafili)' }, 'Pruva ↑');
    const btnStabKuzey = el('button', { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'false', title: 'Kuzey-Yukarı (dünya sabitli)' }, 'Kuzey ↑');

    const zoomSec = el(
      'select',
      { class: 'sonar-secici', 'aria-label': 'Akustik gösterim menzili', title: 'Dijital gösterim menzili (zoom)' },
      el('option', { value: '10' }, '10 m'),
      el('option', { value: '15' }, '15 m'),
      el('option', { value: '25', selected: true }, '25 m'),
      el('option', { value: '0' }, 'Tam'),
    );

    const btnP360Egik = el(
      'button',
      {
        class: 'dugme sonar-kucuk',
        type: 'button',
        'aria-pressed': 'false',
        title: 'Ping1D irtifasıyla eğik menzili zemin izdüşümüne çevir (r_zemin = √(r²−h²))',
      },
      'Eğik düzelt',
    );

    const p360PaletSec = el(
      'select',
      { class: 'sonar-secici', 'aria-label': 'Akustik renk paleti', title: 'Denizcilik sonar renk paleti (tüm panellerle eşzamanlı)' },
      ...paletSecenekleri(aktifPalet),
    );

    // Ping360 bağımsız görüntü işleme açılır penceresi (Kazanç dB / Eşik / Kontrast γ)
    const p360KazancGirdi = el('input', { type: 'range', min: '-24', max: '30', step: '1', value: '0', 'aria-label': 'Ping360 akustik kazanç (dB)' });
    const p360KazancDeger = el('span', { class: 'sabit' }, '0 dB');
    const p360EsikGirdi = el('input', { type: 'range', min: '0', max: '180', step: '1', value: '0', 'aria-label': 'Ping360 gürültü eşiği' });
    const p360EsikDeger = el('span', { class: 'sabit' }, '0');
    const p360GammaGirdi = el('input', { type: 'range', min: '0.40', max: '2.20', step: '0.05', value: '0.90', 'aria-label': 'Ping360 kontrast (gamma)' });
    const p360GammaDeger = el('span', { class: 'sabit' }, '0,90');

    const p360GoruntuAcilir = el(
      'details',
      { class: 'sonar-acilir' },
      el('summary', { class: 'dugme sonar-kucuk' }, 'Görüntü ▾'),
      el(
        'div',
        { class: 'sonar-acilir-menu sonar-acilir-dar sonar-acilir-sag yuzen' },
        el('span', { class: 'etiket' }, 'Ping360 işleme (salt gösterim)'),
        el('label', { class: 'sh-kaydirici' }, el('span', { class: 'sh-kaydirici-ust' }, el('span', null, 'Kazanç'), p360KazancDeger), p360KazancGirdi),
        el('label', { class: 'sh-kaydirici' }, el('span', { class: 'sh-kaydirici-ust' }, el('span', null, 'Eşik'), p360EsikDeger), p360EsikGirdi),
        el('label', { class: 'sh-kaydirici' }, el('span', { class: 'sh-kaydirici-ust' }, el('span', null, 'Kontrast (γ)'), p360GammaDeger), p360GammaGirdi),
      ),
    );

    document.addEventListener('pointerdown', (e) => {
      const hedef = e.target as Node | null;
      if (p360GoruntuAcilir.open && hedef !== null && !p360GoruntuAcilir.contains(hedef)) {
        p360GoruntuAcilir.open = false;
      }
    });

    const p360AracCubugu = el(
      'div',
      { class: 'sonar-p360-arac' },
      el('div', { class: 'dugme-grubu' }, btnKip360, btnKipFls, btnKip180),
      el('div', { class: 'dugme-grubu' }, btnStabPruva, btnStabKuzey),
      zoomSec,
      btnP360Egik,
      p360PaletSec,
      p360GoruntuAcilir,
    );

    const p360Kanvas = el('canvas', { class: 'sonar-akustik-kanvas', 'aria-label': 'Ping360 su altı akustik görüntüleme sonarı' });
    const p360ImlecHud = el('div', { class: 'sonar-p360-hud yuzen sabit', hidden: true }, '');
    const p360TuvalSar = el('div', { class: 'sonar-tuval sonar-p360-tuval' }, p360Kanvas, p360ImlecHud);

    const aScanKanvas = el('canvas', { class: 'sonar-ascan-kanvas', 'aria-label': 'Canlı ses sinyali gelişi A-Scan dalga biçimi' });
    const aScanSar = el('div', { class: 'sonar-ascan-sar' }, aScanKanvas);

    p360Kart.govde.classList.add('sifir', 'sonar-p360-govde');
    p360Kart.govde.append(p360AracCubugu, p360TuvalSar, aScanSar);

    // ---- Kart 2: Hidrografik Taban Haritası Mozaiği ----
    const haritaCip = el('span', { class: 'kart-not sabit' }, '—');
    const haritaKart = kart('Taban Haritası · Hidrografik Mozaik', haritaKaynak.cip, haritaVeriYokCip, haritaCip);
    const tabanHaritasi = tabanHaritasiKur(haritaKart.govde, {
      baglanti: b,
      baslikNot: haritaCip,
      kaynak: haritaKaynak,
      palet: aktifPalet,
    });

    // ---- Kart 3: Ping1D · Dikey İskandil & Eko Şeridi ----
    const p1dCip = el('span', { class: 'kart-not sabit' }, '—');
    const p1dKart = kart('Ping1D · Dikey İskandil & Eko Şeridi', p1dKaynak.cip, p1dVeriYokCip, p1dDondurCip, p1dCip);
    p1dKart.bas.title =
      'A3 sonar/ping1d kanalı tarama penceresini taşımaz; profil menzili önceki pingin sonucundan simülatörün otomatik menzil kuralıyla kestirilir.';

    const btnMenzil = el('button', { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'true', title: 'Dikey eksen: dönüştürücüye göre menzil' }, 'Menzil');
    const btnDerinlik = el('button', { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'false', title: 'Dikey eksen: su yüzeyine göre derinlik (araç derinliği eklenir)' }, 'Derinlik');

    const pencereSec = el(
      'select',
      { class: 'sonar-secici', 'aria-label': 'Menzil penceresi', title: 'Dikey menzil penceresi' },
      el('option', { value: 'oto', selected: true }, 'Oto'),
      el('option', { value: '5' }, '5 m'),
      el('option', { value: '10' }, '10 m'),
      el('option', { value: '20' }, '20 m'),
      el('option', { value: '50' }, '50 m'),
    );
    const zamanSec = el(
      'select',
      { class: 'sonar-secici', 'aria-label': 'Zaman penceresi', title: 'Yatay zaman penceresi' },
      el('option', { value: '30' }, '30 s'),
      el('option', { value: '60', selected: true }, '60 s'),
      el('option', { value: '120' }, '2 dk'),
      el('option', { value: '300' }, '5 dk'),
    );
    const paletSec = el(
      'select',
      { class: 'sonar-secici', 'aria-label': 'Renk paleti', title: 'Sonar renk paleti (tüm panellerle eşzamanlı)' },
      ...paletSecenekleri(aktifPalet),
    );
    const kazancGirdi = el('input', { type: 'range', min: '0.5', max: '3', step: '0.1', value: '1', class: 'sonar-kaydirici', 'aria-label': 'Eko kazancı' });
    const kazancDeger = el('span', { class: 'sabit sonar-deger-not' }, '1,0×');
    const esikGirdi = el('input', { type: 'range', min: '0', max: '200', step: '1', value: '0', class: 'sonar-kaydirici', 'aria-label': 'Eko eşiği' });
    const esikDeger = el('span', { class: 'sabit sonar-deger-not' }, '0');
    const dondurBtn = el('button', { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'false', title: 'Akış sürerken eko şeridi görüntüsünü dondur' }, 'Dondur');
    const imlecEl = el('span', { class: 'sonar-imlec-okuma sabit' }, 'İmleç: —');

    const ekoDenetim = el(
      'div',
      { class: 'sonar-eko-denetim' },
      el('div', { class: 'dugme-grubu' }, btnMenzil, btnDerinlik),
      el('label', { class: 'sonar-denetim-oge' }, el('span', { class: 'etiket' }, 'Menzil'), pencereSec),
      el('label', { class: 'sonar-denetim-oge' }, el('span', { class: 'etiket' }, 'Süre'), zamanSec),
      el('label', { class: 'sonar-denetim-oge' }, el('span', { class: 'etiket' }, 'Palet'), paletSec),
      el('label', { class: 'sonar-denetim-oge' }, el('span', { class: 'etiket' }, 'Kazanç'), kazancGirdi, kazancDeger),
      el('label', { class: 'sonar-denetim-oge' }, el('span', { class: 'etiket' }, 'Eşik'), esikGirdi, esikDeger),
      dondurBtn,
      imlecEl,
    );

    const p1dKanvas = el('canvas', { class: 'sonar-eko-kanvas', 'aria-label': 'Ping1D eko şeridi, A-kapsamı ve renk ölçeği' });
    const p1dTuvalSar = el('div', { class: 'sonar-tuval' }, p1dKanvas);
    p1dKart.govde.classList.add('sifir', 'sonar-eko-govde');
    p1dKart.govde.append(ekoDenetim, p1dTuvalSar);

    // ---- Kart 4: Okuma sütunu (Ping1D ve Ping360 alanları doğru ayrılmış) ----
    const okKart = kart('Akustik Okumalar', okKaynak.cip);
    okKart.kok.classList.add('sonar-okuma-kart');

    const heroMesafeSayi = el('span', { class: 'yok' }, '—');
    const heroTabanDeger = el('span', { class: 'yok' }, '—');
    const heroAracDerinlik = el('span', { class: 'sonar-alt-not sabit' }, 'araç — m');
    const guvenDolgu = el('div', { class: 'sonar-guven-dolgu' });
    const guvenSayi = el('span', { class: 'sabit yok' }, '—');

    const oPingHizi = kucukOkuma('Ping hızı', 'Hz');
    const oP1dPencere = kucukOkuma('Tarama penc.', 'm');
    oP1dPencere.kok.title = 'Ping1D kestirilen otomatik tarama penceresi (m)';

    const p1dOkumaBlok = el(
      'div',
      { class: 'sonar-p1d-blok' },
      el('span', { class: 'etiket sonar-blok-baslik' }, 'Ping1D · Dikey İskandil'),
      el(
        'div',
        { class: 'sonar-hero' },
        el(
          'div',
          { class: 'sonar-hero-ana' },
          el('span', { class: 'etiket' }, 'Dibe mesafe'),
          el('div', { class: 'sonar-hero-deger sabit' }, heroMesafeSayi, el('span', { class: 'birim' }, 'm')),
        ),
        el(
          'div',
          { class: 'sonar-hero-yan' },
          el('span', { class: 'etiket' }, 'Taban derinliği'),
          el('div', { class: 'sonar-hero-alt sabit' }, heroTabanDeger, el('span', { class: 'birim' }, 'm')),
          heroAracDerinlik,
        ),
      ),
      el(
        'div',
        { class: 'sonar-guven-satir' },
        el('span', { class: 'etiket' }, 'Güven'),
        el('div', { class: 'sonar-guven-iz' }, guvenDolgu),
        guvenSayi,
      ),
      el('div', { class: 'sonar-mini-izgara' }, oPingHizi.kok, oP1dPencere.kok),
    );

    // Ping360 bloğu: Açı, Menzil, Frekans (750 kHz), Darbe (222 µs), Ses hızı, Satır hızı + Düşen/geçersiz
    const oAci = kucukOkuma('Açı', '°');
    const oMenzil = kucukOkuma('Menzil', 'm');
    const oFrekans = kucukOkuma('Frekans', 'kHz');
    oFrekans.kok.title = 'Ping360 akustik taşıyıcı frekansı (sonar/ping360)';
    const oDarbe = kucukOkuma('Darbe', 'µs');
    oDarbe.kok.title = 'Ping360 darbe süresi (sonar/ping360)';
    const oSesHizi = kucukOkuma('Ses hızı', 'm/s');
    oSesHizi.kok.title = 'Nominal su altı ses hızı (sonar/ping360)';
    const oSatirHizi = kucukOkuma('Satır hızı', 'Hz');
    const oDusenDeger = el('span', { class: 'sabit' }, '0 / 0');
    const oDusenSatir = el(
      'div',
      { class: 'sonar-dusen-satir' },
      el('span', { class: 'etiket' }, 'Düşen / geçersiz'),
      oDusenDeger,
    );

    const p360OkumaBlok = el(
      'div',
      { class: 'sonar-p360-blok' },
      el('span', { class: 'etiket sonar-blok-baslik' }, 'Ping360 · Akustik Tarama'),
      el(
        'div',
        { class: 'sonar-mini-izgara sonar-mini-izgara-3' },
        oAci.kok,
        oMenzil.kok,
        oFrekans.kok,
        oDarbe.kok,
        oSesHizi.kok,
        oSatirHizi.kok,
      ),
      oDusenSatir,
    );

    okKart.govde.classList.add('sonar-okuma-govde');
    okKart.govde.append(p1dOkumaBlok, p360OkumaBlok);

    // ---- Ana yerleşim: üst iki eşit kart, alt eko şeridi + okuma sütunu ----
    icerik.append(
      el(
        'div',
        { class: 'sonar-duzen' },
        el('div', { class: 'sonar-ust' }, p360Kart.kok, haritaKart.kok),
        el('div', { class: 'sonar-alt' }, p1dKart.kok, okKart.kok),
      ),
    );

    // ---- Ortak çalıştırma / araç derinliği & yönelimi durumu ----
    let calismaDurum = -1;
    let izlemeOynuyor = false;
    let sonIzlemeDurumTNs: bigint | null = null;
    let aramaOzetTemizSayac = 0;
    let simTS = 0;
    let simTAlindi = false;
    let sonRun: string | null = null;
    let sonIzleme = false;
    let izlemeMaxP360T: bigint | null = null;
    let izlemeMaxP1dT: bigint | null = null;
    let sonBoslukTickMs: number | null = null;

    let kartDerinlikM = Number.NaN;
    let fizikDerinlikM = Number.NaN;
    let kartPruvaRad = Number.NaN;
    let fizikPruvaRad = Number.NaN;

    const etkinAracDerinlikM = (): number =>
      Number.isFinite(kartDerinlikM) ? kartDerinlikM : Number.isFinite(fizikDerinlikM) ? fizikDerinlikM : Number.NaN;
    const etkinAracPruvaRad = (): number =>
      Number.isFinite(kartPruvaRad) ? kartPruvaRad : Number.isFinite(fizikPruvaRad) ? fizikPruvaRad : 0;
    const aracDurumunuSifirla = (): void => {
      kartDerinlikM = Number.NaN;
      fizikDerinlikM = Number.NaN;
      kartPruvaRad = Number.NaN;
      fizikPruvaRad = Number.NaN;
    };

    // ---- Ping360 dönüş telafili 400-ışınlık akustik tampon & işleme durumu ----
    const isinTamponu = new Ping360IsinTamponu();
    const polarTablo = new PolarPikselTablosu();
    const polarArabellek = document.createElement('canvas');
    let polarCtx = polarArabellek.getContext('2d')!;
    let polarGoruntu: ImageData | null = null;
    let polarPiksel = new Uint32Array(0);

    let gorunumKipi: SonarGorunumKipi = 'tam360';
    let stabilizasyon: SonarStabilizasyon = 'pruva';
    let menzilZoom: SonarMenzilZoom = 25;
    let p360EgikDuzelt = false;
    let p360KazancDb = 0;
    let p360EsikU8 = 0;
    let p360Gamma = 0.9;
    const p360SiddetLut = ping360SiddetLut(p360KazancDb, p360EsikU8, p360Gamma);

    let menzilM = 0;
    let p360SatirSayisi = 0;
    let p360Dusen = 0;
    let p360Gecersiz = 0;
    const p360Hiz = new HizIzleyici(256);
    let p360BeklemeGecenMs = 0;
    let p360VeriGeldi = false;
    let kutupKirli = true;

    // A-Scan tepe tutma ve imleç durumu
    const aScanTepe = new Float32Array(ASCAN_TEPE_N);
    let aScanSonCizimMs = performance.now();
    let aScanTasiyiciFaz = 0;
    let p360Imlec: { px: number; py: number } | null = null;
    let aScanImlec: { px: number; py: number } | null = null;
    let sonPolarGeo: PolarGeometri = polarGeometriHesapla(400, 300, 'tam360');
    const sonAScanDuzen = { sol: 44, gen: 200, ust: 16, yuk: 72 };

    // Gradyan ve menzil halkası önbellekleri
    let sonP360HalkaMenzil = -1;
    let sonP360Halkalar: readonly number[] = [];
    let p360BarGrad: CanvasGradient | null = null;
    let p360BarPalet: EkoPaletAdi | null = null;
    let p360BarY = -1;
    let p360BarYuk = -1;

    function etkinGosterimMenzilM(): number {
      if (menzilZoom > 0) return menzilZoom;
      return menzilM > 0 ? menzilM : 25;
    }

    function etkinNadirIrtifaM(): number {
      if (p1dSonGecerli && p1dSonMesafeM !== null && Number.isFinite(p1dSonMesafeM) && p1dSonMesafeM > 0.25) {
        return p1dSonMesafeM;
      }
      return 0;
    }

    function etkinDalgaSuresiMs(gosterimM: number, sesHizi: number): number {
      const medyan = p360Hiz.medyanAralikMs();
      const gercekUcus = ucusSuresiMs(gosterimM, sesHizi);
      const hedef = Math.max(medyan > 0 ? medyan * 0.95 : 90, gercekUcus * 3.8);
      return Math.max(65, Math.min(250, hedef));
    }

    function kutupTemizle(): void {
      isinTamponu.temizle();
      aScanTepe.fill(0);
      menzilM = 0;
      sonP360HalkaMenzil = -1;
      sonP360Halkalar = [];
      p360SatirSayisi = 0;
      p360Dusen = 0;
      p360Gecersiz = 0;
      p360Hiz.temizle();
      p360BeklemeGecenMs = 0;
      p360VeriGeldi = false;
      izlemeMaxP360T = null;
      kutupKirli = true;
    }

    function p360OkumalariSifirla(): void {
      yaz(p360Cip, '—');
      oAci.ayarla('—');
      oMenzil.ayarla('—');
      oSatirHizi.ayarla('—');
      oFrekans.ayarla('—');
      oDarbe.ayarla('—');
      oSesHizi.ayarla('—');
      yaz(oDusenDeger, '0 / 0');
      oDusenDeger.classList.remove('gecersiz-deger');
    }

    // ---- Ping1D eko şeridi durumu ve önceden ayrılmış tamponlar ----
    const gecmis = new EkoGecmisHalkasi(6400);
    const donukGecmis = new EkoGecmisHalkasi(6400);
    const menzilKayanAzami = new KayanAzami(6400);
    const derinlikKayanAzami = new KayanAzami(6400);

    const selaleKanvas = document.createElement('canvas');
    selaleKanvas.width = SELALE_GEN;
    selaleKanvas.height = SELALE_YUK;
    const selaleCtx = selaleKanvas.getContext('2d')!;
    const sutunGoruntu = selaleCtx.createImageData(1, SELALE_YUK);
    const sutunPiksel = new Uint32Array(sutunGoruntu.data.buffer);
    const tamGoruntu = selaleCtx.createImageData(SELALE_GEN, SELALE_YUK);
    const tamPiksel = new Uint32Array(tamGoruntu.data.buffer);
    tamPiksel.fill(ZEMIN_U32);
    selaleCtx.putImageData(tamGoruntu, 0, 0);

    const sutunPingIndisi = new Int32Array(SELALE_GEN);
    const sutunPingNo = new Int32Array(SELALE_GEN);
    const sutunPingZamanS = new Float64Array(SELALE_GEN);
    sutunPingIndisi.fill(-1);
    sutunPingNo.fill(-1);

    const aracX = new Float32Array(SELALE_GEN);
    const aracY = new Float32Array(SELALE_GEN);
    const aracBasla = new Uint8Array(SELALE_GEN);
    let aracN = 0;
    let sonAracYOnbellek = Number.NaN;
    const tyX = new Float32Array(SELALE_GEN);
    const tyY = new Float32Array(SELALE_GEN);
    const tyBasla = new Uint8Array(SELALE_GEN);
    let tyN = 0;
    const tdX = new Float32Array(SELALE_GEN);
    const tdY = new Float32Array(SELALE_GEN);
    const tdBasla = new Uint8Array(SELALE_GEN);
    let tdN = 0;
    let izYolKirli = true;
    let izYolSol = -1;
    let izYolGen = -1;
    let izYolUst = -1;
    let izYolYuk = -1;
    let izYolPencere = -1;
    let izYolKip: EkoOlcekKipi = 'menzil';

    let p1dBarGrad: CanvasGradient | null = null;
    let p1dBarPalet: EkoPaletAdi | null = null;
    let p1dBarUst = -1;
    let p1dBarAlt = -1;
    let sonCentikPencere = -1;
    let sonCentikHedef = -1;
    let metreAdimOnbellek = 1;
    let metreCentiklerOnbellek: readonly number[] = [];

    let olcekKipi: EkoOlcekKipi = 'menzil';
    let pencereSecenegi: MenzilPencereSecenegi = 'oto';
    let gorunenPencereM = VARSAYILAN_PROFIL_MENZIL_M;
    let zamanPenceresiS: ZamanPenceresiS = 60;
    let kazanc = 1.0;
    let esik = 0;
    let donduruldu = false;

    let donukSagSutunNo = -1;
    let donukSagKenarTS = 0;
    let donukVeriYok = false;
    let donukSonIdx = -1;
    let donukSonMesafeM: number | null = null;
    let donukSonGuven = 0;
    let donukSonGecerli = false;

    let sonrakiProfilMenzilM = VARSAYILAN_PROFIL_MENZIL_M;
    let sagSutunNo = -1;
    let sagKenarTS = 0;
    let sonYazilanSutunNo = -1;
    let sonPingTS = Number.NaN;
    const p1dSimAralik = new PingAralikOrtalamasi(16);
    const tamCizimAralik = new PingAralikOrtalamasi(16);
    let selaleTamKirli = true;
    let seritKirli = true;

    const p1dHiz = new HizIzleyici(256);
    let p1dBeklemeGecenMs = 0;
    let p1dProfilGeldi = false;
    let p1dRozetDurum: Ping1dRozetTuru = 'gizli';
    let p1dSonIdx = -1;
    let p1dSonSimNs: bigint | null = null;
    let p1dSonProfilBoy = 0;
    let p1dSonAracD = Number.NaN;
    let p1dSonMesafeM: number | null = null;
    let p1dSonGuven = 0;
    let p1dSonGecerli = false;

    let imlecKonum: { px: number; py: number } | null = null;
    const sonDuzen = { sol: 54, selaleGen: 200, plotUst: 14, plotYuk: 160, aSol: 260, aGen: 64 };

    function paletDegistir(yeni: EkoPaletAdi): void {
      if (aktifPalet === yeni) return;
      aktifPalet = yeni;
      aktifLut = paletRgbaLut(aktifPalet);
      p360PaletSec.value = yeni;
      paletSec.value = yeni;
      tabanHaritasi.paletAyarla(yeni);
      p360BarPalet = null;
      p1dBarPalet = null;
      kutupKirli = true;
      selaleTamKirli = true;
      seritKirli = true;
    }

    function p1dSutunuHazirla(kaynak: EkoGecmisHalkasi, idx: number): void {
      const n = kaynak.ornekSayisi[idx]!;
      const profilMenzil = kaynak.profilMenzilM[idx]!;
      const aracD = kaynak.aracDerinlikM[idx]!;
      if (olcekKipi === 'derinlik' && !Number.isFinite(aracD)) {
        sutunPiksel.fill(ZEMIN_U32);
        return;
      }
      const tabanOfset = idx * kaynak.azamiOrnek;
      const dOfset = olcekKipi === 'derinlik' ? aracD : 0;

      for (let r = 0; r < SELALE_YUK; r++) {
        const yM = ((r + 0.5) / SELALE_YUK) * gorunenPencereM;
        const menzil = yM - dOfset;
        const oi = profilOrnekIndisi(menzil, profilMenzil, n);
        if (oi < 0) {
          sutunPiksel[r] = ZEMIN_U32;
          continue;
        }
        const siddet = ekoSiddetUygula(kaynak.profiller[tabanOfset + oi]!, esik, kazanc);
        sutunPiksel[r] = siddet < 0 ? ZEMIN_U32 : aktifLut[siddet]!;
      }
    }

    function sutunSil(sutunNo: number): void {
      const k = ((sutunNo % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
      sutunPingIndisi[k] = -1;
      sutunPingNo[k] = sutunNo;
      selaleCtx.fillStyle = C.zemin;
      selaleCtx.fillRect(k, 0, 1, SELALE_YUK);
    }

    function sutunYaz(sutunNo: number, idx: number, tS: number): void {
      const k = ((sutunNo % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
      sutunPingIndisi[k] = idx;
      sutunPingNo[k] = sutunNo;
      sutunPingZamanS[k] = tS;
      selaleCtx.putImageData(sutunGoruntu, k, 0);
    }

    function kayanAzamileriYenidenKur(): void {
      menzilKayanAzami.temizle();
      derinlikKayanAzami.temizle();
      if (gecmis.boyut === 0) return;
      const basTS = Math.max(0, sagKenarTS - zamanPenceresiS);
      for (let sira = 0; sira < gecmis.boyut; sira++) {
        const idx = gecmis.dizin(sira);
        if (gecmis.gecerli[idx]! === 0) continue;
        const t = gecmis.zamanS[idx]!;
        if (t < basTS) continue;
        const m = gecmis.mesafeM[idx]!;
        if (!Number.isFinite(m) || m < 0) continue;
        menzilKayanAzami.ekle(t, m, basTS);
        const d = gecmis.aracDerinlikM[idx]!;
        if (Number.isFinite(d)) derinlikKayanAzami.ekle(t, d + m, basTS);
      }
    }

    function selaleTamYenidenCiz(): void {
      tamPiksel.fill(ZEMIN_U32);
      sutunPingIndisi.fill(-1);
      sutunPingNo.fill(-1);
      const kaynak = donduruldu ? donukGecmis : gecmis;
      if (kaynak.boyut === 0) {
        if (donduruldu) {
          donukSagSutunNo = -1;
        } else {
          sagSutunNo = -1;
          sonYazilanSutunNo = -1;
        }
        selaleCtx.putImageData(tamGoruntu, 0, 0);
        selaleTamKirli = false;
        izYolKirli = true;
        return;
      }

      const dtSutun = zamanPenceresiS / SELALE_GEN;
      const sonKayitIdx = donduruldu
        ? donukSonIdx >= 0
          ? donukSonIdx
          : kaynak.sonDizin()
        : p1dSonIdx >= 0
          ? p1dSonIdx
          : kaynak.sonDizin();
      const hedefSagTS = donduruldu
        ? Math.max(donukSagKenarTS, kaynak.zamanS[sonKayitIdx]!)
        : Math.max(sagKenarTS, kaynak.zamanS[sonKayitIdx]!);
      const sagSutun = zamanSutunu(hedefSagTS, zamanPenceresiS, SELALE_GEN);
      const solSutun = sagSutun - SELALE_GEN + 1;

      tamCizimAralik.temizle();
      let oncekiCol = -1;
      let oncekiT = Number.NaN;
      for (let sira = 0; sira < kaynak.boyut; sira++) {
        const idx = kaynak.dizin(sira);
        const t = kaynak.zamanS[idx]!;
        if (t > hedefSagTS + 1e-6) continue;
        const col = zamanSutunu(t, zamanPenceresiS, SELALE_GEN);
        if (col < 0 || col > sagSutun) continue;

        const ortAralikS = tamCizimAralik.ortalamaS();
        if (col >= solSutun) {
          const aralik = selaleDoldurmaAraligi(oncekiCol, oncekiT, col, t, ortAralikS, dtSutun, solSutun);
          p1dSutunuHazirla(kaynak, idx);
          for (let c = aralik.basSutunNo; c <= aralik.sonSutunNo; c++) {
            const k = ((c % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
            sutunPingIndisi[k] = idx;
            sutunPingNo[k] = c;
            sutunPingZamanS[k] = t;
            for (let r = 0; r < SELALE_YUK; r++) {
              tamPiksel[r * SELALE_GEN + k] = sutunPiksel[r]!;
            }
          }
        }
        if (!Number.isFinite(oncekiT)) {
          oncekiCol = col;
          oncekiT = t;
        } else if (t >= oncekiT) {
          if (t > oncekiT) tamCizimAralik.ekle(t - oncekiT);
          oncekiCol = col;
          oncekiT = t;
        }
      }

      if (donduruldu) {
        donukSagSutunNo = sagSutun;
      } else {
        sagSutunNo = sagSutun;
        sagKenarTS = hedefSagTS;
        sonYazilanSutunNo = oncekiCol;
      }
      selaleCtx.putImageData(tamGoruntu, 0, 0);
      selaleTamKirli = false;
      izYolKirli = true;
    }

    function selaleArtirimliEkle(
      idx: number,
      tS: number,
      oncekiPingTS: number,
      oncekiYazilanSutun: number,
      ortAralikS: number,
    ): void {
      const yeniSutun = zamanSutunu(tS, zamanPenceresiS, SELALE_GEN);
      if (yeniSutun < 0) return;

      const dtSutun = zamanPenceresiS / SELALE_GEN;

      if (sagSutunNo < 0) {
        sagSutunNo = yeniSutun;
        sagKenarTS = tS;
        sonYazilanSutunNo = yeniSutun;
        p1dSutunuHazirla(gecmis, idx);
        sutunYaz(yeniSutun, idx, tS);
        izYolKirli = true;
        return;
      }

      const eskiSagSutun = sagSutunNo;
      const adim = sagKenarIlerlet(eskiSagSutun, yeniSutun, SELALE_GEN);
      if (!adim.gorunur) return;

      if (adim.pencereAsti) {
        tamPiksel.fill(ZEMIN_U32);
        sutunPingIndisi.fill(-1);
        sutunPingNo.fill(-1);
        selaleCtx.putImageData(tamGoruntu, 0, 0);
        p1dSutunuHazirla(gecmis, idx);
        sutunYaz(yeniSutun, idx, tS);
        sagSutunNo = adim.yeniSagSutunNo;
        sagKenarTS = Math.max(sagKenarTS, tS);
        sonYazilanSutunNo = yeniSutun;
        izYolKirli = true;
        return;
      }

      const yeniSagSutun = adim.yeniSagSutunNo;
      const solSutun = yeniSagSutun - SELALE_GEN + 1;
      const aralik = selaleDoldurmaAraligi(
        oncekiYazilanSutun,
        oncekiPingTS,
        yeniSutun,
        tS,
        ortAralikS,
        dtSutun,
        solSutun,
      );

      if (yeniSagSutun > eskiSagSutun) {
        const silSon = Math.min(yeniSagSutun, aralik.basSutunNo - 1);
        for (let c = eskiSagSutun + 1; c <= silSon; c++) sutunSil(c);
      }

      p1dSutunuHazirla(gecmis, idx);
      for (let c = aralik.basSutunNo; c <= aralik.sonSutunNo; c++) {
        sutunYaz(c, idx, tS);
      }

      sagSutunNo = yeniSagSutun;
      sagKenarTS = Math.max(sagKenarTS, tS);
      if (!Number.isFinite(oncekiPingTS) || tS >= oncekiPingTS) {
        sonYazilanSutunNo = yeniSutun;
      }
      izYolKirli = true;
    }

    function seritTemizle(): void {
      gecmis.temizle();
      donukGecmis.temizle();
      menzilKayanAzami.temizle();
      derinlikKayanAzami.temizle();
      tamPiksel.fill(ZEMIN_U32);
      sutunPingIndisi.fill(-1);
      sutunPingNo.fill(-1);
      selaleCtx.putImageData(tamGoruntu, 0, 0);
      sagSutunNo = -1;
      sagKenarTS = 0;
      sonYazilanSutunNo = -1;
      donukSagSutunNo = -1;
      donukSagKenarTS = 0;
      donukSonIdx = -1;
      donukSonMesafeM = null;
      donukSonGuven = 0;
      donukSonGecerli = false;
      donukVeriYok = false;
      sonPingTS = Number.NaN;
      p1dSimAralik.temizle();
      sonrakiProfilMenzilM = VARSAYILAN_PROFIL_MENZIL_M;
      if (pencereSecenegi === 'oto') gorunenPencereM = VARSAYILAN_PROFIL_MENZIL_M;
      p1dHiz.temizle();
      p1dBeklemeGecenMs = 0;
      p1dProfilGeldi = false;
      p1dRozetDurum = 'gizli';
      p1dSonIdx = -1;
      p1dSonSimNs = null;
      p1dSonProfilBoy = 0;
      p1dSonAracD = Number.NaN;
      p1dSonMesafeM = null;
      p1dSonGuven = 0;
      p1dSonGecerli = false;
      izlemeMaxP1dT = null;
      selaleTamKirli = false;
      izYolKirli = true;
      seritKirli = true;
    }

    function p1dOkumalariYaz(
      simNs: bigint | null,
      profilBoy: number,
      tabanGecerli: boolean,
      mesafeM: number | null,
      guvenVal: number,
      aracD: number,
      profilPencereM?: number,
    ): void {
      if (simNs !== null) {
        yaz(p1dCip, `${simZamani(simNs)} · ${profilBoy} örnek`);
      } else {
        yaz(p1dCip, '—');
      }
      if (profilPencereM !== undefined && Number.isFinite(profilPencereM) && profilPencereM > 0) {
        oP1dPencere.ayarla(sayi(profilPencereM, 1));
      } else if (simNs === null) {
        oP1dPencere.ayarla('—');
      }
      if (tabanGecerli && mesafeM !== null) {
        yaz(heroMesafeSayi, sayi(mesafeM, 2));
        heroMesafeSayi.classList.remove('yok');
        if (Number.isFinite(aracD)) {
          yaz(heroTabanDeger, sayi(aracD + mesafeM, 2));
          heroTabanDeger.classList.remove('yok');
          yaz(heroAracDerinlik, `araç ${sayi(aracD, 2)} m`);
        } else {
          yaz(heroTabanDeger, '—');
          heroTabanDeger.classList.add('yok');
          yaz(heroAracDerinlik, 'araç — m');
        }
        const yuzde = Math.round(guvenVal * 100);
        guvenDolgu.style.width = `${yuzde}%`;
        guvenDolgu.style.background = guvenVal >= GUVEN_DUSUK_ESIGI ? C.iyi : C.uyari;
        yaz(guvenSayi, `${yuzde} %`);
        guvenSayi.classList.remove('yok');
      } else {
        yaz(heroMesafeSayi, '—');
        heroMesafeSayi.classList.add('yok');
        yaz(heroTabanDeger, '—');
        heroTabanDeger.classList.add('yok');
        yaz(heroAracDerinlik, Number.isFinite(aracD) ? `araç ${sayi(aracD, 2)} m` : 'araç — m');
        guvenDolgu.style.width = '0%';
        yaz(guvenSayi, '—');
        guvenSayi.classList.add('yok');
      }
    }

    function p1dOkumalariSifirla(): void {
      p1dOkumalariYaz(null, 0, false, null, 0, Number.NaN);
      oPingHizi.ayarla('—');
      oP1dPencere.ayarla('—');
    }

    function pencereGuncelle(): void {
      if (pencereSecenegi !== 'oto') {
        if (gorunenPencereM !== pencereSecenegi) {
          gorunenPencereM = pencereSecenegi;
          selaleTamKirli = true;
          izYolKirli = true;
          seritKirli = true;
        }
        return;
      }
      let azami: number;
      if (donduruldu) {
        const basTS = Math.max(0, donukSagKenarTS - zamanPenceresiS);
        azami = donukGecmis.pencereAzamiM(basTS, olcekKipi);
      } else {
        const basTS = Math.max(0, sagKenarTS - zamanPenceresiS);
        const kayan = olcekKipi === 'derinlik' ? derinlikKayanAzami : menzilKayanAzami;
        kayan.kirp(basTS);
        azami = kayan.azami();
      }
      const yeni = otomatikMenzilPenceresi(azami, gorunenPencereM);
      if (yeni !== gorunenPencereM) {
        gorunenPencereM = yeni;
        selaleTamKirli = true;
        izYolKirli = true;
        seritKirli = true;
      }
    }

    // ---- Ping360 denetim olayları ----
    function gorunumKipiSec(yeni: SonarGorunumKipi): void {
      if (gorunumKipi === yeni) return;
      gorunumKipi = yeni;
      btnKip360.setAttribute('aria-pressed', String(yeni === 'tam360'));
      btnKipFls.setAttribute('aria-pressed', String(yeni === 'fls150'));
      btnKip180.setAttribute('aria-pressed', String(yeni === 'ileri180'));
      // İleri FLS / 180° daima ileri-bakan (pruva yukarı) yelpazedir
      const kuzeyEtkin = yeni === 'tam360';
      btnStabKuzey.disabled = !kuzeyEtkin;
      if (!kuzeyEtkin && stabilizasyon === 'kuzey') {
        stabilizasyon = 'pruva';
        btnStabPruva.setAttribute('aria-pressed', 'true');
        btnStabKuzey.setAttribute('aria-pressed', 'false');
      }
      kutupKirli = true;
    }
    btnKip360.addEventListener('click', () => gorunumKipiSec('tam360'));
    btnKipFls.addEventListener('click', () => gorunumKipiSec('fls150'));
    btnKip180.addEventListener('click', () => gorunumKipiSec('ileri180'));

    function stabilizasyonSec(yeni: SonarStabilizasyon): void {
      if (yeni === 'kuzey' && gorunumKipi !== 'tam360') return;
      if (stabilizasyon === yeni) return;
      stabilizasyon = yeni;
      btnStabPruva.setAttribute('aria-pressed', String(yeni === 'pruva'));
      btnStabKuzey.setAttribute('aria-pressed', String(yeni === 'kuzey'));
      kutupKirli = true;
    }
    btnStabPruva.addEventListener('click', () => stabilizasyonSec('pruva'));
    btnStabKuzey.addEventListener('click', () => stabilizasyonSec('kuzey'));

    zoomSec.addEventListener('change', () => {
      menzilZoom = Number(zoomSec.value) as SonarMenzilZoom;
      sonP360HalkaMenzil = -1;
      aScanTepe.fill(0);
      kutupKirli = true;
    });

    btnP360Egik.addEventListener('click', () => {
      p360EgikDuzelt = !p360EgikDuzelt;
      btnP360Egik.setAttribute('aria-pressed', String(p360EgikDuzelt));
      kutupKirli = true;
    });

    p360PaletSec.addEventListener('change', () => {
      paletDegistir(p360PaletSec.value as EkoPaletAdi);
    });

    function p360LutTazele(): void {
      ping360SiddetLut(p360KazancDb, p360EsikU8, p360Gamma, p360SiddetLut);
      kutupKirli = true;
    }
    p360KazancGirdi.addEventListener('input', () => {
      p360KazancDb = Number(p360KazancGirdi.value);
      yaz(p360KazancDeger, `${isaretli(p360KazancDb, 0)} dB`);
      p360LutTazele();
    });
    p360EsikGirdi.addEventListener('input', () => {
      p360EsikU8 = Number(p360EsikGirdi.value);
      yaz(p360EsikDeger, String(p360EsikU8));
      p360LutTazele();
    });
    p360GammaGirdi.addEventListener('input', () => {
      p360Gamma = Number(p360GammaGirdi.value);
      yaz(p360GammaDeger, sayi(p360Gamma, 2));
      p360LutTazele();
    });

    // ---- Ping1D denetim olayları ----
    function olcekKipiSec(kip: EkoOlcekKipi): void {
      if (olcekKipi === kip) return;
      olcekKipi = kip;
      btnMenzil.setAttribute('aria-pressed', String(kip === 'menzil'));
      btnDerinlik.setAttribute('aria-pressed', String(kip === 'derinlik'));
      pencereGuncelle();
      selaleTamKirli = true;
      izYolKirli = true;
      seritKirli = true;
    }
    btnMenzil.addEventListener('click', () => olcekKipiSec('menzil'));
    btnDerinlik.addEventListener('click', () => olcekKipiSec('derinlik'));

    pencereSec.addEventListener('change', () => {
      const v = pencereSec.value;
      pencereSecenegi = v === 'oto' ? 'oto' : (Number(v) as 5 | 10 | 20 | 50);
      if (pencereSecenegi === 'oto') {
        gorunenPencereM = 0;
        pencereGuncelle();
      } else {
        gorunenPencereM = pencereSecenegi;
      }
      selaleTamKirli = true;
      izYolKirli = true;
      seritKirli = true;
    });

    zamanSec.addEventListener('change', () => {
      zamanPenceresiS = Number(zamanSec.value) as ZamanPenceresiS;
      kayanAzamileriYenidenKur();
      pencereGuncelle();
      selaleTamKirli = true;
      izYolKirli = true;
      seritKirli = true;
    });

    paletSec.addEventListener('change', () => {
      paletDegistir(paletSec.value as EkoPaletAdi);
    });

    kazancGirdi.addEventListener('input', () => {
      kazanc = Number(kazancGirdi.value);
      yaz(kazancDeger, `${sayi(kazanc, 1)}×`);
      selaleTamKirli = true;
      seritKirli = true;
    });

    esikGirdi.addEventListener('input', () => {
      esik = Number(esikGirdi.value);
      yaz(esikDeger, String(esik));
      selaleTamKirli = true;
      seritKirli = true;
    });

    dondurBtn.addEventListener('click', () => {
      if (!donduruldu) {
        if (selaleTamKirli) selaleTamYenidenCiz();
        donukGecmis.kopyala(gecmis);
        donukSagSutunNo = sagSutunNo;
        donukSagKenarTS = sagKenarTS;
        donukVeriYok = p1dRozetDurum === 'veri_yok';
        donukSonIdx = p1dSonIdx;
        donukSonMesafeM = p1dSonMesafeM;
        donukSonGuven = p1dSonGuven;
        donukSonGecerli = p1dSonGecerli;
        donduruldu = true;
        dondurBtn.setAttribute('aria-pressed', 'true');
        p1dDondurCip.hidden = false;
      } else {
        donduruldu = false;
        dondurBtn.setAttribute('aria-pressed', 'false');
        p1dDondurCip.hidden = true;
        if (gecmis.boyut > 0) {
          const sonIdx = p1dSonIdx >= 0 ? p1dSonIdx : gecmis.sonDizin();
          const sonT = gecmis.zamanS[sonIdx]!;
          const akis = akisBekleniyorMu(!bayat(), calismaDurum, izlemeOynuyor, DURUM_KOSUYOR, DURUM_IZLEME);
          const kisaEsik = kisaBoslukEsigiS(p1dSimAralik.ortalamaS(), zamanPenceresiS / SELALE_GEN);
          sagKenarTS = akis && simTAlindi && simTS - sonT > kisaEsik ? Math.max(simTS, sonT) : sonT;
        } else {
          sagKenarTS = 0;
        }
        kayanAzamileriYenidenKur();
        pencereGuncelle();
        p1dOkumalariYaz(
          p1dSonSimNs,
          p1dSonProfilBoy,
          p1dSonGecerli,
          p1dSonMesafeM,
          p1dSonGuven,
          p1dSonAracD,
          sonrakiProfilMenzilM,
        );
        veriBosluguGuncelle(performance.now());
        selaleTamKirli = true;
        izYolKirli = true;
        seritKirli = true;
      }
    });

    function tumunuTemizle(): void {
      kutupTemizle();
      seritTemizle();
      aracDurumunuSifirla();
      p360OkumalariSifirla();
      p1dOkumalariSifirla();
    }

    b.durumDinle((bi) => {
      if (bi.durum !== 'bagli') {
        aramaOzetTemizSayac = 0;
        sonIzleme = false;
        izlemeOynuyor = false;
        sonIzlemeDurumTNs = null;
        aracDurumunuSifirla();
        veriBosluguGuncelle(performance.now());
      }
    });

    // ---- Kanal abonelikleri ----
    b.abone('calistirma/durum', (c) => {
      simTS = saniye(c.baslik.t_ns);
      simTAlindi = true;

      calismaDurum = c.gecersiz.includes('durum') ? -1 : c.yuk.durum;

      const izlemede = !kayittanMi(c) && calismaDurum === DURUM_IZLEME;
      const ozet = (c.baslik.bayraklar & BAYRAK.OZET) !== 0;
      if (izlemede !== sonIzleme) {
        aramaOzetTemizSayac = 0;
        sonIzleme = izlemede;
        izlemeOynuyor = false;
        sonIzlemeDurumTNs = izlemede ? c.baslik.t_ns : null;
        tumunuTemizle();
      } else if (izlemede) {
        if (ozet) {
          tumunuTemizle();
          aramaOzetTemizSayac++;
          sonIzlemeDurumTNs = c.baslik.t_ns;
        } else {
          if (c.yuk.gerceklesen_carpan === 0) {
            izlemeOynuyor = false;
          } else if (sonIzlemeDurumTNs !== null && c.baslik.t_ns > sonIzlemeDurumTNs) {
            izlemeOynuyor = true;
          }
          sonIzlemeDurumTNs = c.baslik.t_ns;
        }
      } else {
        izlemeOynuyor = false;
        sonIzlemeDurumTNs = null;
      }

      if (sonRun === null) {
        sonRun = c.yuk.run_id;
      } else if (c.yuk.run_id !== sonRun) {
        sonRun = c.yuk.run_id;
        tumunuTemizle();
      }
      veriBosluguGuncelle(performance.now());
    });

    b.olaylar((o) => {
      if (o.kaynak_kayit || o.gecmisten) return;
      if (o.tur === 'izleme_durumu' && o.ayrinti !== null) {
        const islem = o.ayrinti['islem'];
        if (islem === 'oynuyor') {
          izlemeOynuyor = true;
          veriBosluguGuncelle(performance.now());
        } else if (islem === 'duraklatildi' || islem === 'kayit_sonu') {
          izlemeOynuyor = false;
          veriBosluguGuncelle(performance.now());
        } else if (islem === 'arandi') {
          if (aramaOzetTemizSayac > 0) {
            aramaOzetTemizSayac--;
          } else {
            tumunuTemizle();
          }
        } else if (islem === 'basladi' || islem === 'bitti') {
          aramaOzetTemizSayac = 0;
          izlemeOynuyor = false;
          sonIzlemeDurumTNs = null;
          tumunuTemizle();
          veriBosluguGuncelle(performance.now());
        }
      }
    });

    b.abone(
      'kart/durum',
      (c) => {
        const gecerli = !c.gecersiz.includes('kestirim_gecerli') && c.yuk.kestirim_gecerli === 1;
        const d = c.yuk.derinlik_m ?? c.yuk.p_n[2] ?? Number.NaN;
        kartDerinlikM = gecerli && Number.isFinite(d) ? d : Number.NaN;
        const eu = gecerli ? euler(c.yuk.q_nb) : null;
        if (eu !== null) {
          if (!Number.isFinite(kartPruvaRad) || Math.abs(aciSarPi(eu.yon - kartPruvaRad)) > 0.002) {
            kutupKirli = true;
          }
          kartPruvaRad = eu.yon;
        } else {
          kartPruvaRad = Number.NaN;
        }
      },
      25,
      () => {
        kartDerinlikM = Number.NaN;
        kartPruvaRad = Number.NaN;
      },
    );

    b.abone(
      'fizik/durum',
      (c) => {
        for (const g of c.yuk.govdeler) {
          if (g.tur !== 0) continue;
          const d = g.p_n[2];
          fizikDerinlikM = d !== undefined && Number.isFinite(d) ? d : Number.NaN;
          const eu = euler(g.q_nb);
          if (eu !== null) {
            if (!Number.isFinite(kartPruvaRad) && (!Number.isFinite(fizikPruvaRad) || Math.abs(aciSarPi(eu.yon - fizikPruvaRad)) > 0.002)) {
              kutupKirli = true;
            }
            fizikPruvaRad = eu.yon;
          }
          break;
        }
      },
      25,
      () => {
        fizikDerinlikM = Number.NaN;
        fizikPruvaRad = Number.NaN;
      },
    );

    b.abone(
      'sonar/ping360',
      (c) => {
        const kayittan = kayittanMi(c);
        p360Kaynak.cerceve(c);
        p360KaynakDurum = kayittan ? 'kayittan' : 'canli';
        okKaynakGuncelle();
        if (kayittan || sonIzleme) {
          if (izlemeMaxP360T !== null && c.baslik.t_ns + GERI_SARMA_ESIGI_NS < izlemeMaxP360T) {
            kutupTemizle();
          }
          if (izlemeMaxP360T === null || c.baslik.t_ns > izlemeMaxP360T) izlemeMaxP360T = c.baslik.t_ns;
        }

        const y = c.yuk;
        const n = y.ornekler.length;
        if (c.baslik.bayraklar & BAYRAK.ONCESINDE_DUSME) p360Dusen++;
        p360SatirSayisi++;

        const rMax = n === y.n_ornek && !c.gecersiz.includes('aci_grad') ? ping360Menzil(y, c.gecersiz) : null;
        if (rMax === null) {
          p360Gecersiz++;
          yaz(oDusenDeger, `${tamsayi(p360Dusen)} / ${tamsayi(p360Gecersiz)}`);
          oDusenDeger.classList.add('gecersiz-deger');
          p360Cip.title = `Son geçersiz satır: ${c.gecersiz.join(', ') || 'menzil hesaplanamadı'}`;
          return;
        }

        const simdi = performance.now();
        const gecerliVeDolu = (y.flags & 1) !== 0 && !satirBosMu(y.ornekler);
        if (gecerliVeDolu) {
          p360BeklemeGecenMs = 0;
          p360VeriGeldi = true;
          p360Hiz.ekle(simdi);
        }

        menzilM = rMax;
        isinTamponu.ekle({
          aci_grad: y.aci_grad,
          t_ns: c.baslik.t_ns,
          rMax,
          sesHizi: y.ses_hizi_mps,
          darbeUs: y.darbe_suresi_us,
          frekansKhz: y.frekans_khz,
          pruvaRad: etkinAracPruvaRad(),
          alimMs: simdi,
          ornekler: y.ornekler,
        });

        // A-Scan tepe tutma eğrisini yeni gelen ışınla güncelle
        const gosterimM = etkinGosterimMenzilM();
        const payda = Math.max(1, 2 * n - 1);
        for (let k = 0; k < ASCAN_TEPE_N; k++) {
          const r = ((k + 0.5) / ASCAN_TEPE_N) * gosterimM;
          if (r > rMax) continue;
          const bi = Math.max(0, Math.min(n - 1, Math.round(((payda * r) / rMax - 1) * 0.5)));
          const v = p360SiddetLut[y.ornekler[bi]!]! / 255;
          if (v > aScanTepe[k]!) aScanTepe[k] = v;
        }
        aScanTasiyiciFaz = (aScanTasiyiciFaz + 1.37) % (2 * Math.PI);
        kutupKirli = true;

        yaz(p360Cip, `${simZamani(c.baslik.t_ns)} · ${n} örnek`);
        oAci.ayarla(sayi((y.aci_grad * 360) / 400, 1));
        oMenzil.ayarla(sayi(rMax, 1));
        oFrekans.ayarla(tamsayi(y.frekans_khz));
        oDarbe.ayarla(tamsayi(y.darbe_suresi_us));
        oSesHizi.ayarla(tamsayi(y.ses_hizi_mps));
        yaz(oDusenDeger, `${tamsayi(p360Dusen)} / ${tamsayi(p360Gecersiz)}`);
        oDusenDeger.classList.toggle('gecersiz-deger', p360Dusen > 0 || p360Gecersiz > 0);
      },
      undefined,
      () => {
        p360Kaynak.yok();
        p360KaynakDurum = 'yok';
        okKaynakGuncelle();
        kutupTemizle();
        p360OkumalariSifirla();
      },
    );

    b.abone(
      'sonar/ping1d',
      (c) => {
        const kayittan = kayittanMi(c);
        p1dKaynak.cerceve(c);
        p1dKaynakDurum = kayittan ? 'kayittan' : 'canli';
        okKaynakGuncelle();

        if (kayittan || sonIzleme) {
          if (izlemeMaxP1dT !== null && c.baslik.t_ns + GERI_SARMA_ESIGI_NS < izlemeMaxP1dT) {
            seritTemizle();
            aracDurumunuSifirla();
          }
          if (izlemeMaxP1dT === null || c.baslik.t_ns > izlemeMaxP1dT) izlemeMaxP1dT = c.baslik.t_ns;
        }

        const y = c.yuk;
        const simdi = performance.now();
        const tS = saniye(c.baslik.t_ns);
        const tabanGecerli = ping1dTabanGecerli(y.mesafe_m, y.flags);
        const gecPing = Number.isFinite(sonPingTS) && tS < sonPingTS;

        let profilMenzil: number;
        if (gecPing) {
          let oncekiIdx = -1;
          for (let sira = gecmis.boyut - 1; sira >= 0; sira--) {
            const k = gecmis.dizin(sira);
            if (gecmis.zamanS[k]! < tS) {
              oncekiIdx = k;
              break;
            }
          }
          profilMenzil =
            oncekiIdx >= 0
              ? ping1dPencereIlerle(
                  gecmis.profilMenzilM[oncekiIdx]!,
                  gecmis.gecerli[oncekiIdx]! === 1,
                  Number.isFinite(gecmis.mesafeM[oncekiIdx]!) ? gecmis.mesafeM[oncekiIdx]! : null,
                ).sonrakiPencereM
              : VARSAYILAN_PROFIL_MENZIL_M;
        } else {
          const pencereAdimi = ping1dPencereIlerle(sonrakiProfilMenzilM, tabanGecerli, y.mesafe_m);
          profilMenzil = pencereAdimi.buPingPencereM;
          sonrakiProfilMenzilM = pencereAdimi.sonrakiPencereM;
        }

        const aracD = etkinAracDerinlikM();
        const mesafeVal = tabanGecerli && y.mesafe_m !== null ? y.mesafe_m : Number.NaN;
        const guvenVal = Number.isFinite(y.guven) ? Math.max(0, Math.min(1, y.guven)) : 0;

        const idx = gecmis.ekle(tS, mesafeVal, guvenVal, aracD, profilMenzil, tabanGecerli, y.profil);

        if (y.profil.length > 0) {
          p1dBeklemeGecenMs = 0;
          p1dProfilGeldi = true;
          p1dHiz.ekle(simdi);
        }

        const basTS = Math.max(0, Math.max(sagKenarTS, tS) - zamanPenceresiS);
        if (tabanGecerli && Number.isFinite(mesafeVal) && mesafeVal >= 0) {
          menzilKayanAzami.ekle(tS, mesafeVal, basTS);
          if (Number.isFinite(aracD)) derinlikKayanAzami.ekle(tS, aracD + mesafeVal, basTS);
        }

        const oncekiPingTS = sonPingTS;
        const oncekiYazilanSutun = sonYazilanSutunNo;
        const ortAralikS = p1dSimAralik.ortalamaS();
        if (!gecPing) {
          if (Number.isFinite(oncekiPingTS) && tS > oncekiPingTS) {
            p1dSimAralik.ekle(tS - oncekiPingTS);
          }
          sonPingTS = tS;
          p1dSonIdx = idx;
          p1dSonSimNs = c.baslik.t_ns;
          p1dSonProfilBoy = y.profil.length;
          p1dSonAracD = aracD;
          p1dSonMesafeM = tabanGecerli ? y.mesafe_m : null;
          p1dSonGuven = tabanGecerli ? guvenVal : 0;
          p1dSonGecerli = tabanGecerli;
          kutupKirli = true; // Nadir çemberi / eğik düzeltme güncellensin
        }

        if (!donduruldu) {
          const oncekiPencere = gorunenPencereM;
          if (pencereSecenegi === 'oto') {
            const kayan = olcekKipi === 'derinlik' ? derinlikKayanAzami : menzilKayanAzami;
            kayan.kirp(basTS);
            gorunenPencereM = otomatikMenzilPenceresi(kayan.azami(), gorunenPencereM);
          }
          if (gorunenPencereM !== oncekiPencere || selaleTamKirli) {
            sagKenarTS = Math.max(sagKenarTS, tS);
            selaleTamKirli = true;
            izYolKirli = true;
          } else {
            selaleArtirimliEkle(idx, tS, oncekiPingTS, oncekiYazilanSutun, ortAralikS);
          }
          seritKirli = true;
          if (!gecPing) {
            p1dOkumalariYaz(
              c.baslik.t_ns,
              y.profil.length,
              tabanGecerli,
              y.mesafe_m,
              guvenVal,
              aracD,
              profilMenzil,
            );
          }
          if (p1dRozetDurum === 'veri_yok' || (p1dRozetDurum === 'taban_yok') !== !p1dSonGecerli) {
            veriBosluguGuncelle(simdi);
          }
        }
      },
      25,
      () => {
        p1dKaynak.yok();
        p1dKaynakDurum = 'yok';
        okKaynakGuncelle();
        seritTemizle();
        p1dOkumalariSifirla();
      },
    );

    // ---- Ping360 & A-Scan fare imleç etkileşimi ----
    function p360ImlecGuncelle(): void {
      if (p360Imlec === null) {
        p360ImlecHud.hidden = true;
        return;
      }
      const k = ekrandanKutupsala(p360Imlec.px, p360Imlec.py, sonPolarGeo);
      if (!k.icinde) {
        p360ImlecHud.hidden = true;
        return;
      }
      const gosterimM = etkinGosterimMenzilM();
      const nadirH = etkinNadirIrtifaM();
      const rEkran = k.rNorm * gosterimM;
      const rEgik = p360EgikDuzelt && nadirH > 0 ? zeminMenzildenEgik(rEkran, nadirH) : rEkran;
      const rYatay = p360EgikDuzelt && nadirH > 0 ? rEkran : egikMenzilZemin(rEgik, nadirH);

      const kuzeyModu = stabilizasyon === 'kuzey' && gorunumKipi === 'tam360';
      const pruva = etkinAracPruvaRad();
      const dunyaAzimut = kuzeyModu ? aciSar2Pi(k.ekranAciRad) : aciSar2Pi(pruva + k.ekranAciRad);
      const detay = isinTamponu.ornekleDetay(dunyaAzimut, rEgik);
      const cSes = detay.sesHizi > 0 ? detay.sesHizi : 1481;
      const ucusMs = ucusSuresiMs(rEgik, cSes);

      const kerterizDeg = (k.ekranAciRad * 180) / Math.PI;
      const kerterizMetin = kuzeyModu
        ? `K ${sayi(((kerterizDeg % 360) + 360) % 360, 1)}°`
        : `Kert ${isaretli(kerterizDeg, 1)}°`;
      const menzilMetin =
        nadirH > 0
          ? `Eğik ${sayi(rEgik, 1)} m · Yatay ${sayi(rYatay, 1)} m`
          : `Menzil ${sayi(rEgik, 1)} m`;
      const yankiMetin = detay.dolu ? `${sayi(detay.db, 1)} dB` : 'taranmadı';
      yaz(p360ImlecHud, `${kerterizMetin} · ${menzilMetin} · ${sayi(ucusMs, 1)} ms · ${yankiMetin}`);
      p360ImlecHud.hidden = false;
    }

    p360Kanvas.addEventListener('pointermove', (e) => {
      const r = p360Kanvas.getBoundingClientRect();
      p360Imlec = { px: e.clientX - r.left, py: e.clientY - r.top };
      p360ImlecGuncelle();
      kutupKirli = true;
    });
    p360Kanvas.addEventListener('pointerleave', () => {
      p360Imlec = null;
      p360ImlecHud.hidden = true;
      kutupKirli = true;
    });

    aScanKanvas.addEventListener('pointermove', (e) => {
      const r = aScanKanvas.getBoundingClientRect();
      aScanImlec = { px: e.clientX - r.left, py: e.clientY - r.top };
      kutupKirli = true;
    });
    aScanKanvas.addEventListener('pointerleave', () => {
      aScanImlec = null;
      kutupKirli = true;
    });

    // ---- Ping1D fare imleç okuması ----
    function imlecMetniGuncelle(): void {
      if (imlecKonum === null) {
        yaz(imlecEl, 'İmleç: —');
        return;
      }
      const { px, py } = imlecKonum;
      const { sol, selaleGen, plotUst, plotYuk } = sonDuzen;
      if (px < sol || px > sol + selaleGen || py < plotUst || py > plotUst + plotYuk) {
        yaz(imlecEl, 'İmleç: —');
        return;
      }
      if (selaleTamKirli) selaleTamYenidenCiz();
      const aktifSagSutun = donduruldu ? donukSagSutunNo : sagSutunNo;
      const kaynak = donduruldu ? donukGecmis : gecmis;
      const yM = pikseldenDegere(py, 0, gorunenPencereM, plotUst, plotYuk);

      const col = pikseldenSutuna(px, aktifSagSutun, SELALE_GEN, sol, selaleGen);
      const geriS =
        col >= 0
          ? sutunGeriS(col, aktifSagSutun, zamanPenceresiS, SELALE_GEN)
          : ((sol + selaleGen - px) / selaleGen) * zamanPenceresiS;

      let siddetMetni = 'veri yok';
      if (col >= 0 && kaynak.boyut > 0) {
        const k = ((col % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
        const idx = sutunPingNo[k] === col ? sutunPingIndisi[k]! : -1;
        if (idx >= 0 && idx < kaynak.kapasite && Math.abs(kaynak.zamanS[idx]! - sutunPingZamanS[k]!) <= 1e-9) {
          const aracD = kaynak.aracDerinlikM[idx]!;
          if (olcekKipi === 'derinlik' && !Number.isFinite(aracD)) {
            siddetMetni = 'veri yok';
          } else {
            const menzil = olcekKipi === 'derinlik' ? yM - aracD : yM;
            const oi = profilOrnekIndisi(menzil, kaynak.profilMenzilM[idx]!, kaynak.ornekSayisi[idx]!);
            siddetMetni = oi >= 0 ? tamsayi(kaynak.profiller[idx * kaynak.azamiOrnek + oi]!) : '—';
          }
        }
      }
      const tMetin = geriS < 0.05 ? '0,0 s' : `−${sayi(geriS, 1)} s`;
      const eksenAd = olcekKipi === 'derinlik' ? 'derinlik' : 'menzil';
      yaz(imlecEl, `t = ${tMetin} · ${eksenAd} ${sayi(yM, 2)} m · şiddet ${siddetMetni}`);
    }

    p1dKanvas.addEventListener('pointermove', (e) => {
      const r = p1dKanvas.getBoundingClientRect();
      imlecKonum = { px: e.clientX - r.left, py: e.clientY - r.top };
      imlecMetniGuncelle();
      seritKirli = true;
    });
    p1dKanvas.addEventListener('pointerleave', () => {
      imlecKonum = null;
      yaz(imlecEl, 'İmleç: —');
      seritKirli = true;
    });

    // ---- Ping360 gerçekçi akustik görüntüleme çizimi (360° / ±75° FLS / 180°) ----
    function p360Ciz(simdiMs: number): void {
      const { g, y, oran } = kanvasBoyutla(p360Kanvas);
      const ctx = p360Kanvas.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = C.zemin;
      ctx.fillRect(0, 0, g, y);
      ctx.setTransform(oran, 0, 0, oran, 0, 0);
      const G = g / oran;
      const Y = y / oran;
      if (G < 30 || Y < 30) return;

      const geo = polarGeometriHesapla(G, Y, gorunumKipi);
      sonPolarGeo = geo;
      const { cx, cy, R } = geo;
      const gosterimM = etkinGosterimMenzilM();
      const nadirH = etkinNadirIrtifaM();
      const sonIsin = isinTamponu.sonIsin;
      const sesHizi = sonIsin.dolu && sonIsin.sesHizi > 0 ? sonIsin.sesHizi : 1481;
      const dalgaSuresi = etkinDalgaSuresiMs(gosterimM, sesHizi);
      const dalgaFazi = sonIsin.dolu ? dalgaCephesiFazi(simdiMs - sonIsin.alimMs, dalgaSuresi) : -1;
      const dalgaAktif = dalgaFazi >= 0;
      const dalgaMenzilM = dalgaAktif ? dalgaFazi * gosterimM : -1;
      const pruva = etkinAracPruvaRad();
      const kuzeyModu = stabilizasyon === 'kuzey' && gorunumKipi === 'tam360';
      const slotOfset = kuzeyModu ? 0 : (aciSar2Pi(pruva) * PING360_ADIM_SAYISI) / (2 * Math.PI);

      // 1. Önbellekli piksel → kutupsal tablosunu güncelle ve akustik görüntüyü oluştur
      const S = Math.max(180, Math.min(340, Math.round(R * 1.15)));
      const offW =
        gorunumKipi === 'tam360'
          ? S * 2
          : gorunumKipi === 'fls150'
            ? Math.round(S * 2 * FLS_SIN75) + 2
            : S * 2 + 2;
      const offH = gorunumKipi === 'tam360' ? S * 2 : S + 2;

      if (polarTablo.guncelle(offW, offH, gorunumKipi) || polarArabellek.width !== offW || polarArabellek.height !== offH) {
        polarArabellek.width = offW;
        polarArabellek.height = offH;
        polarCtx = polarArabellek.getContext('2d')!;
        polarGoruntu = polarCtx.createImageData(offW, offH);
        polarPiksel = new Uint32Array(polarGoruntu.data.buffer);
      }

      const tabanRenk = aktifLut[0]!;
      const taranmamisRenk = ZEMIN_U32;
      polarPiksel.fill(0);

      const etkinAdet = polarTablo.etkinAdet;
      const etkinPik = polarTablo.etkinPikseller;
      const pixR = polarTablo.pixRNorm;
      const pixAci = polarTablo.pixAciSlot;
      const pixDoku = polarTablo.pixDoku;
      const egikAcik = p360EgikDuzelt && nadirH > 0;
      const veriVar = isinTamponu.doluIsinSayisi > 0;

      for (let i = 0; i < etkinAdet; i++) {
        const pIdx = etkinPik[i]!;
        if (!veriVar) {
          polarPiksel[pIdx] = taranmamisRenk;
          continue;
        }
        const rEkran = pixR[i]! * gosterimM;
        const rEgik = egikAcik ? Math.hypot(rEkran, nadirH) : rEkran;
        const ham = isinTamponu.orneklePiksel(pixAci[i]! + slotOfset, rEgik, simdiMs, dalgaMenzilM, dalgaAktif);
        if (ham < 0) {
          polarPiksel[pIdx] = taranmamisRenk;
        } else if (ham <= 0.001) {
          // Saf akustik gölge: derin zifiri karanlık
          polarPiksel[pIdx] = tabanRenk;
        } else {
          // Doğal akustik geri-saçılım mikro-dokusu + kullanıcı kazanç/eşik/gamma LUT'u
          let mod = Math.round(ham * pixDoku[i]!);
          if (mod <= 0) mod = 0;
          else if (mod > 255) mod = 255;
          const islenmis = p360SiddetLut[mod]!;
          polarPiksel[pIdx] = aktifLut[islenmis]!;
        }
      }

      if (polarGoruntu !== null) {
        polarCtx.putImageData(polarGoruntu, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if (gorunumKipi === 'tam360') {
          const sr = polarTablo.R;
          ctx.drawImage(
            polarArabellek,
            polarTablo.cx - sr,
            polarTablo.cy - sr,
            sr * 2,
            sr * 2,
            cx - R,
            cy - R,
            R * 2,
            R * 2,
          );
        } else {
          const yariGenOran = gorunumKipi === 'fls150' ? FLS_SIN75 : 1;
          const sr = polarTablo.R;
          const sYariW = sr * yariGenOran;
          const dYariW = R * yariGenOran;
          ctx.drawImage(
            polarArabellek,
            polarTablo.cx - sYariW,
            polarTablo.cy - sr,
            sYariW * 2,
            sr,
            cx - dYariW,
            cy - R,
            dYariW * 2,
            R,
          );
        }
      }

      const vurgu = akustikVurgu(aktifPalet);
      const yayBas = gorunumKipi === 'tam360' ? 0 : geo.minAciRad - Math.PI * 0.5;
      const yaySon = gorunumKipi === 'tam360' ? Math.PI * 2 : geo.maxAciRad - Math.PI * 0.5;

      // 2. Aktif akustik darbe huzme konisi + dışa doğru yayılan yumuşak ses dalga cephesi (SERT RADAR İBRESİ YOK!)
      if (sonIsin.dolu && simdiMs - sonIsin.alimMs < 1800) {
        const sonEkranAci = kuzeyModu ? aciSarPi(sonIsin.dunyaAzimutRad) : aciSarPi(sonIsin.dunyaAzimutRad - pruva);
        const gorunur = gorunumKipi === 'tam360' || (sonEkranAci >= geo.minAciRad - 0.06 && sonEkranAci <= geo.maxAciRad + 0.06);
        if (gorunur) {
          const cAci = sonEkranAci - Math.PI * 0.5;
          const yariHuzme = 0.044; // ~2.5° gerçekçi akustik dönüştürücü huzme zarfı
          const koniGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, R);
          koniGrad.addColorStop(0, vurgu.koniIc);
          koniGrad.addColorStop(0.7, vurgu.koniDis);
          koniGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = koniGrad;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, R, cAci - yariHuzme, cAci + yariHuzme);
          ctx.closePath();
          ctx.fill();

          // Dışa doğru akan yumuşak akustik basınç dalga cephesi yayı
          if (dalgaAktif) {
            const dRPx = Math.max(4, dalgaFazi * R);
            const izKalinlik = Math.min(dRPx, Math.max(8, R * 0.09));
            const izGrad = ctx.createRadialGradient(cx, cy, Math.max(1, dRPx - izKalinlik), cx, cy, dRPx + 2);
            izGrad.addColorStop(0, 'rgba(0,0,0,0)');
            izGrad.addColorStop(0.72, vurgu.dalgaIz);
            izGrad.addColorStop(1, vurgu.dalga);
            ctx.fillStyle = izGrad;
            ctx.beginPath();
            ctx.arc(cx, cy, dRPx + 1.5, cAci - yariHuzme * 1.45, cAci + yariHuzme * 1.45);
            ctx.arc(cx, cy, Math.max(1, dRPx - izKalinlik), cAci + yariHuzme * 1.45, cAci - yariHuzme * 1.45, true);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = vurgu.dalga;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(cx, cy, dRPx, cAci - yariHuzme * 1.65, cAci + yariHuzme * 1.65);
            ctx.stroke();
          }
        }
      }

      // 3. Su Kolonu / Nadir sınırı (eğik düzeltme kapalıyken ince kesikli sınır)
      if (!p360EgikDuzelt && nadirH > 0.3 && nadirH < gosterimM) {
        const nadirPx = (nadirH / gosterimM) * R;
        ctx.save();
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.42)';
        ctx.lineWidth = 1;
        ctx.setLineDash(KESIK_NADIR);
        ctx.beginPath();
        ctx.arc(cx, cy, nadirPx, yayBas, yaySon);
        ctx.stroke();
        ctx.setLineDash(KESIK_YOK);
        if (nadirPx >= 26) {
          ctx.font = '9.5px ui-monospace, Menlo, Consolas, monospace';
          ctx.fillStyle = 'rgba(134, 232, 249, 0.72)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(`Su kolonu · ${sayi(nadirH, 1)} m`, cx, cy - nadirPx - 3);
        }
        ctx.restore();
      }

      // 4. Düşük opaklıklı hidrografik menzil yayları (sık hava radarı kolları YOK)
      if (gosterimM !== sonP360HalkaMenzil) {
        sonP360HalkaMenzil = gosterimM;
        sonP360Halkalar = menzilHalkalari(gosterimM);
      }
      const halkalar = sonP360Halkalar;
      ctx.font = '9.5px ui-monospace, Menlo, Consolas, monospace';
      for (const r of halkalar) {
        const pr = (r / gosterimM) * R;
        if (pr >= R - 1) continue;
        ctx.strokeStyle = 'rgba(215, 204, 184, 0.13)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, pr, yayBas, yaySon);
        ctx.stroke();

        const etiket = `${sayi(r, r < 1 ? 1 : 0)} m`;
        const eAci = gorunumKipi === 'tam360' ? Math.PI * 0.25 : geo.maxAciRad;
        const ex = cx + pr * Math.sin(eAci) + (gorunumKipi === 'tam360' ? 3 : 5);
        const ey = cy - pr * Math.cos(eAci) + (gorunumKipi === 'tam360' ? -2 : 3);
        ctx.textAlign = 'left';
        ctx.textBaseline = gorunumKipi === 'tam360' ? 'bottom' : 'middle';
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = C.zemin;
        ctx.strokeText(etiket, ex, ey);
        ctx.fillStyle = 'rgba(216, 210, 198, 0.68)';
        ctx.fillText(etiket, ex, ey);
      }

      // Sektör kenar sınırları ve dış çerçeve yayı
      ctx.strokeStyle = 'rgba(215, 204, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, yayBas, yaySon);
      if (gorunumKipi !== 'tam360') {
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + R * Math.sin(geo.minAciRad), cy - R * Math.cos(geo.minAciRad));
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + R * Math.sin(geo.maxAciRad), cy - R * Math.cos(geo.maxAciRad));
      }
      ctx.stroke();

      // Çok silik merkez pruva referans ekseni (yalnız ileri kipe yardımcı, radar kolu değil)
      if (gorunumKipi !== 'tam360') {
        ctx.strokeStyle = 'rgba(215, 204, 184, 0.08)';
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy - R);
        ctx.stroke();
        ctx.setLineDash(KESIK_YOK);
      }

      // Yalnız dış çember kenarında ince kerteriz çentikleri ve okunaklı etiketler
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '9.5px ui-monospace, Menlo, Consolas, monospace';
      if (gorunumKipi === 'tam360') {
        for (let d = 0; d < 360; d += 15) {
          const t = (d * Math.PI) / 180;
          const sinT = Math.sin(t);
          const cosT = Math.cos(t);
          const ana = d % 45 === 0;
          ctx.strokeStyle = ana ? 'rgba(215, 204, 184, 0.34)' : 'rgba(215, 204, 184, 0.14)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx + (R - (ana ? 5 : 3)) * sinT, cy - (R - (ana ? 5 : 3)) * cosT);
          ctx.lineTo(cx + R * sinT, cy - R * cosT);
          ctx.stroke();
          if (ana) {
            const etiket =
              d === 0
                ? kuzeyModu
                  ? 'K'
                  : 'PRUVA'
                : kuzeyModu
                  ? d === 90
                    ? 'D'
                    : d === 180
                      ? 'G'
                      : d === 270
                        ? 'B'
                        : `${d}°`
                  : d > 180
                    ? `${d - 360}°`
                    : `${d}°`;
            ctx.fillStyle = d === 0 ? C.metin : C.metin3;
            ctx.fillText(etiket, cx + (R + 14) * sinT, cy - (R + 10) * cosT);
          }
        }
      } else {
        const minDeg = Math.round((geo.minAciRad * 180) / Math.PI);
        const maxDeg = Math.round((geo.maxAciRad * 180) / Math.PI);
        for (let d = minDeg; d <= maxDeg; d += 15) {
          const t = (d * Math.PI) / 180;
          const sinT = Math.sin(t);
          const cosT = Math.cos(t);
          const ana = d % 30 === 0 || d === minDeg || d === maxDeg;
          ctx.strokeStyle = ana ? 'rgba(215, 204, 184, 0.34)' : 'rgba(215, 204, 184, 0.14)';
          ctx.beginPath();
          ctx.moveTo(cx + (R - (ana ? 5 : 3)) * sinT, cy - (R - (ana ? 5 : 3)) * cosT);
          ctx.lineTo(cx + R * sinT, cy - R * cosT);
          ctx.stroke();
          if (ana) {
            ctx.fillStyle = d === 0 ? C.metin : C.metin3;
            const etiket = d === 0 ? 'PRUVA 0°' : `${d > 0 ? '+' : ''}${d}°`;
            ctx.fillText(etiket, cx + (R + 14) * sinT, cy - (R + 10) * cosT);
          }
        }
      }

      // 5. Dönüştürücü / araç simgesi
      ctx.save();
      ctx.translate(cx, cy);
      if (kuzeyModu) ctx.rotate(pruva);
      ctx.fillStyle = 'rgba(236, 228, 212, 0.92)';
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(4, 4.5);
      ctx.lineTo(0, 2.2);
      ctx.lineTo(-4, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 6. Sol üst bilgi etiketi (kip, stabilizasyon, zemin izdüşümü)
      ctx.fillStyle = C.metin3;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '9.5px ui-monospace, Menlo, Consolas, monospace';
      const kipAd = gorunumKipi === 'tam360' ? '360°' : gorunumKipi === 'fls150' ? '±75° FLS' : '180°';
      const stabAd = kuzeyModu ? 'kuzey ↑' : 'pruva ↑';
      const egikAd = p360EgikDuzelt && nadirH > 0 ? ` · zemin (h=${sayi(nadirH, 1)}m)` : '';
      ctx.fillText(`${kipAd} · ${stabAd} · ${sayi(gosterimM, gosterimM < 10 ? 1 : 0)} m${egikAd}`, 10, 7);

      // 7. Sağda kalibreli -95 dB … -15 dB akustik renk çubuğu
      const barGen = 10;
      const barYuk = Math.max(82, Math.min(148, Math.round(Y * 0.56)));
      const barX = G - 48;
      const barY = Math.max(22, Math.round((Y - barYuk) * 0.5));
      if (G >= 240 && Y >= 110) {
        ctx.fillStyle = C.metin3;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText('dB', G - 10, barY - 4);

        if (p360BarGrad === null || p360BarPalet !== aktifPalet || p360BarY !== barY || p360BarYuk !== barYuk) {
          const rgbTablo = paletRgbTablosu(aktifPalet);
          const grad = ctx.createLinearGradient(0, barY + barYuk, 0, barY);
          for (let i = 0; i <= 16; i++) {
            const frac = i / 16;
            const c = rgbTablo[Math.round(frac * 255)]!;
            grad.addColorStop(frac, `rgb(${c.r},${c.g},${c.b})`);
          }
          p360BarGrad = grad;
          p360BarPalet = aktifPalet;
          p360BarY = barY;
          p360BarYuk = barYuk;
        }
        ctx.fillStyle = p360BarGrad;
        ctx.fillRect(barX, barY, barGen, barYuk);
        ctx.strokeStyle = C.izgaraGuclu;
        ctx.lineWidth = 1;
        ctx.strokeRect(barX + 0.5, barY + 0.5, barGen, barYuk);

        if (p360EsikU8 > 0) {
          const ey = Math.round(barY + barYuk - (p360EsikU8 / 255) * barYuk) + 0.5;
          ctx.strokeStyle = C.esikCizgi;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(barX - 2, ey);
          ctx.lineTo(barX + barGen + 2, ey);
          ctx.stroke();
        }

        ctx.fillStyle = C.metin3;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = '9px ui-monospace, Menlo, Consolas, monospace';
        for (const db of DB_ETIKETLER) {
          const frac = (db - PING360_DB_MIN) / (PING360_DB_MAX - PING360_DB_MIN);
          const by = barY + barYuk - frac * barYuk;
          ctx.fillText(String(db), barX + barGen + 4, by);
        }
      }

      // 8. İnteraktif fare nişangâhı
      if (p360Imlec !== null) {
        const k = ekrandanKutupsala(p360Imlec.px, p360Imlec.py, geo);
        if (k.icinde) {
          const { px, py } = p360Imlec;
          ctx.strokeStyle = 'rgba(245, 232, 198, 0.55)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px - 7, py);
          ctx.lineTo(px + 7, py);
          ctx.moveTo(px, py - 7);
          ctx.lineTo(px, py + 7);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(px, py, 3.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // ---- Canlı Ses Sinyali Gelişi / Akustik A-Scan Şeridi Çizimi ----
    function aScanCiz(simdiMs: number): void {
      const dtS = Math.max(0, Math.min(0.5, (simdiMs - aScanSonCizimMs) * 0.001));
      aScanSonCizimMs = simdiMs;
      if (dtS > 0) {
        const sonum = dtS * 0.24;
        for (let i = 0; i < ASCAN_TEPE_N; i++) {
          const v = aScanTepe[i]! - sonum;
          aScanTepe[i] = v > 0 ? v : 0;
        }
      }

      const { g, y, oran } = kanvasBoyutla(aScanKanvas);
      const ctx = aScanKanvas.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#05080c';
      ctx.fillRect(0, 0, g, y);
      ctx.setTransform(oran, 0, 0, oran, 0, 0);

      const G = g / oran;
      const Y = y / oran;
      if (G < 80 || Y < 40) return;

      const sol = 42;
      const sag = 12;
      const ust = 16;
      const alt = 18;
      const plotGen = Math.max(40, G - sol - sag);
      const plotYuk = Math.max(24, Y - ust - alt);
      const plotAlt = ust + plotYuk;

      sonAScanDuzen.sol = sol;
      sonAScanDuzen.gen = plotGen;
      sonAScanDuzen.ust = ust;
      sonAScanDuzen.yuk = plotYuk;

      const sonIsin = isinTamponu.sonIsin;
      const gosterimM = etkinGosterimMenzilM();
      const sesHizi = sonIsin.dolu && sonIsin.sesHizi > 0 ? sonIsin.sesHizi : 1481;
      const tMaxMs = ucusSuresiMs(gosterimM, sesHizi);
      const nadirH = etkinNadirIrtifaM();
      const vurgu = akustikVurgu(aktifPalet);

      // 1. Su kolonu (Nadir) gölge bölgesi
      if (nadirH > 0.25 && nadirH < gosterimM) {
        const nadirX = sol + (nadirH / gosterimM) * plotGen;
        ctx.fillStyle = 'rgba(103, 232, 249, 0.045)';
        ctx.fillRect(sol, ust, Math.max(0, nadirX - sol), plotYuk);
      }

      // 2. Yatay dB kılavuzları (-15, -35, -55, -75, -95 dB)
      ctx.font = '9px ui-monospace, Menlo, Consolas, monospace';
      ctx.lineWidth = 1;
      for (const db of DB_ETIKETLER) {
        const frac = (db - PING360_DB_MIN) / (PING360_DB_MAX - PING360_DB_MIN);
        const py = Math.round(plotAlt - frac * plotYuk) + 0.5;
        if (db > PING360_DB_MIN && db < PING360_DB_MAX) {
          ctx.strokeStyle = 'rgba(180, 195, 210, 0.08)';
          ctx.beginPath();
          ctx.moveTo(sol, py);
          ctx.lineTo(sol + plotGen, py);
          ctx.stroke();
        }
      }
      ctx.fillStyle = C.metin3;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const db of ASCAN_DB_ETIKET) {
        const frac = (db - PING360_DB_MIN) / (PING360_DB_MAX - PING360_DB_MIN);
        const py = plotAlt - frac * plotYuk;
        ctx.fillText(`${db}`, sol - 5, py);
      }

      // Eşik yatay çizgisi
      if (p360EsikU8 > 0) {
        const ey = Math.round(plotAlt - (p360EsikU8 / 255) * plotYuk) + 0.5;
        ctx.strokeStyle = C.esikCizgi;
        ctx.setLineDash(KESIK_KISA);
        ctx.beginPath();
        ctx.moveTo(sol, ey);
        ctx.lineTo(sol + plotGen, ey);
        ctx.stroke();
        ctx.setLineDash(KESIK_YOK);
      }

      // 3. Yatay eksen: Gidiş-Dönüş Uçuş Süresi (ms, altta) + Menzil (m, üst kılavuzda çakışmasız)
      const zamanCentikler = aScanZamanCentikleri(tMaxMs, plotGen < 360 ? 4 : 6);
      const aralikPx =
        zamanCentikler.length >= 2 ? ((zamanCentikler[1]! - zamanCentikler[0]!) / tMaxMs) * plotGen : plotGen;
      const tekSatirCift = aralikPx >= 78;
      ctx.textBaseline = 'top';
      for (let i = 0; i < zamanCentikler.length; i++) {
        const tMs = zamanCentikler[i]!;
        const x = sol + (tMs / tMaxMs) * plotGen;
        const xK = Math.round(x) + 0.5;
        if (tMs > 0 && tMs < tMaxMs) {
          ctx.strokeStyle = 'rgba(180, 195, 210, 0.08)';
          ctx.beginPath();
          ctx.moveTo(xK, ust);
          ctx.lineTo(xK, plotAlt);
          ctx.stroke();
        }
        ctx.strokeStyle = C.izgaraGuclu;
        ctx.beginPath();
        ctx.moveTo(xK, plotAlt);
        ctx.lineTo(xK, plotAlt + 3);
        ctx.stroke();

        const rM = (tMs * sesHizi) / 2000;
        const tMetin = tMs === 0 ? '0 ms' : `${sayi(tMs, tMs < 1 ? 1 : 0)} ms`;
        const rMetin = `${sayi(rM, rM < 10 ? 1 : 0)} m`;
        const altEtiket = tMs === 0 ? '0 ms' : tekSatirCift ? `${tMetin} · ${rMetin}` : tMetin;
        ctx.fillStyle = C.metin3;
        ctx.textAlign = i === 0 ? 'left' : x > sol + plotGen - 34 ? 'right' : 'center';
        ctx.fillText(altEtiket, x, plotAlt + 5);

        if (!tekSatirCift && tMs > 0 && x < sol + plotGen - 24) {
          ctx.fillStyle = 'rgba(175, 190, 205, 0.42)';
          ctx.textAlign = 'center';
          ctx.fillText(rMetin, x, ust + 2);
        }
      }

      // 4. Nadir / Su Kolonu dikey işareti
      if (nadirH > 0.25 && nadirH < gosterimM) {
        const nadirX = Math.round(sol + (nadirH / gosterimM) * plotGen) + 0.5;
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.52)';
        ctx.setLineDash(KESIK_NADIR);
        ctx.beginPath();
        ctx.moveTo(nadirX, ust);
        ctx.lineTo(nadirX, plotAlt);
        ctx.stroke();
        ctx.setLineDash(KESIK_YOK);
        ctx.fillStyle = 'rgba(134, 232, 249, 0.78)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`Nadir ${sayi(nadirH, 1)}m`, Math.min(sol + plotGen - 58, nadirX + 3), ust + 2);
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(sol, ust, plotGen, plotYuk);
      ctx.clip();

      // 5. TX Gönderim Darbesi (t = 0 ms, darbe_suresi_us)
      const darbeUs = sonIsin.dolu && sonIsin.darbeUs > 0 ? sonIsin.darbeUs : 100;
      const darbeMs = darbeUs / 1000;
      const darbePx = Math.max(4, Math.min(18, (darbeMs / tMaxMs) * plotGen * 3.5));
      const txGrad = ctx.createLinearGradient(sol, ust, sol + darbePx, ust);
      txGrad.addColorStop(0, vurgu.tx);
      txGrad.addColorStop(1, 'rgba(255, 220, 140, 0)');
      ctx.fillStyle = txGrad;
      ctx.fillRect(sol, ust + 2, darbePx, plotYuk - 2);

      // 6. Sönümlenen Tepe Tutma (Peak Hold) eğrisi
      if (sonIsin.dolu) {
        ctx.beginPath();
        for (let k = 0; k < ASCAN_TEPE_N; k++) {
          const x = sol + ((k + 0.5) / ASCAN_TEPE_N) * plotGen;
          const py = plotAlt - aScanTepe[k]! * (plotYuk - 2);
          if (k === 0) ctx.moveTo(x, py);
          else ctx.lineTo(x, py);
        }
        ctx.strokeStyle = vurgu.tepe;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // 7. Modüle Akustik Taşıyıcı Dalga Biçimi (RF/Zarf) + pürüzsüz dB Zarf Dolgusu
      if (sonIsin.dolu && sonIsin.ornekSayisi > 0 && sonIsin.rMax > 0) {
        const n = sonIsin.ornekSayisi;
        const rMaxS = sonIsin.rMax;
        const payda = Math.max(1, 2 * n - 1);
        const adimSayisi = Math.min(Math.round(plotGen), 480);

        // Zarf dolgusu
        const dolguGrad = ctx.createLinearGradient(0, ust, 0, plotAlt);
        dolguGrad.addColorStop(0, vurgu.zarfDolguUst);
        dolguGrad.addColorStop(1, vurgu.zarfDolguAlt);
        ctx.beginPath();
        ctx.moveTo(sol, plotAlt);
        for (let s = 0; s <= adimSayisi; s++) {
          const frac = s / adimSayisi;
          const r = frac * gosterimM;
          let amp = 0;
          if (r <= rMaxS) {
            const bF = ((payda * r) / rMaxS - 1) * 0.5;
            const b0 = Math.max(0, Math.min(n - 1, bF | 0));
            const b1 = Math.min(n - 1, b0 + 1);
            const f = Math.max(0, Math.min(1, bF - b0));
            const ham = sonIsin.ornekler[b0]! * (1 - f) + sonIsin.ornekler[b1]! * f;
            amp = ham <= 0.001 ? 0 : p360SiddetLut[Math.round(ham)]! / 255;
          }
          const x = sol + frac * plotGen;
          const py = plotAlt - amp * (plotYuk - 3);
          ctx.lineTo(x, py);
        }
        ctx.lineTo(sol + plotGen, plotAlt);
        ctx.closePath();
        ctx.fillStyle = dolguGrad;
        ctx.fill();

        // Yüksek frekanslı modüle akustik taşıyıcı paketi (RF salınımı)
        ctx.beginPath();
        const rfN = Math.min(Math.round(plotGen * 1.5), 720);
        for (let s = 0; s <= rfN; s++) {
          const frac = s / rfN;
          const r = frac * gosterimM;
          let amp = 0;
          if (r <= rMaxS) {
            const bF = ((payda * r) / rMaxS - 1) * 0.5;
            const b0 = Math.max(0, Math.min(n - 1, bF | 0));
            const b1 = Math.min(n - 1, b0 + 1);
            const f = Math.max(0, Math.min(1, bF - b0));
            const ham = sonIsin.ornekler[b0]! * (1 - f) + sonIsin.ornekler[b1]! * f;
            amp = ham <= 0.001 ? 0 : p360SiddetLut[Math.round(ham)]! / 255;
          }
          const x = sol + frac * plotGen;
          const envH = amp * (plotYuk - 4);
          // Akustik gölgeler (amp == 0) düz -95 dB tabanına oturur; yankı paketleri salınır
          const tasiyici = amp > 0.015 ? Math.sin(s * 0.85 + aScanTasiyiciFaz) : 0;
          const py = plotAlt - envH * (0.52 + 0.44 * tasiyici);
          if (s === 0) ctx.moveTo(x, py);
          else ctx.lineTo(x, py);
        }
        ctx.strokeStyle = vurgu.rfDalga;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Üst zarf çizgisi
        ctx.beginPath();
        for (let s = 0; s <= adimSayisi; s++) {
          const frac = s / adimSayisi;
          const r = frac * gosterimM;
          let amp = 0;
          if (r <= rMaxS) {
            const bF = ((payda * r) / rMaxS - 1) * 0.5;
            const b0 = Math.max(0, Math.min(n - 1, bF | 0));
            const b1 = Math.min(n - 1, b0 + 1);
            const f = Math.max(0, Math.min(1, bF - b0));
            const ham = sonIsin.ornekler[b0]! * (1 - f) + sonIsin.ornekler[b1]! * f;
            amp = ham <= 0.001 ? 0 : p360SiddetLut[Math.round(ham)]! / 255;
          }
          const x = sol + frac * plotGen;
          const py = plotAlt - amp * (plotYuk - 3);
          if (s === 0) ctx.moveTo(x, py);
          else ctx.lineTo(x, py);
        }
        ctx.strokeStyle = vurgu.zarfCizgi;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // 8. Gerçek zamanlı ilerleyen ses dalgası cephesi imleci (görüntüleme tuvaliyle senkron!)
        const dalgaSuresi = etkinDalgaSuresiMs(gosterimM, sesHizi);
        const faz = dalgaCephesiFazi(simdiMs - sonIsin.alimMs, dalgaSuresi);
        if (faz >= 0) {
          const wx = sol + faz * plotGen;
          const izGen = Math.min(wx - sol, 28);
          if (izGen > 1) {
            const wGrad = ctx.createLinearGradient(wx - izGen, 0, wx, 0);
            wGrad.addColorStop(0, 'rgba(0,0,0,0)');
            wGrad.addColorStop(1, vurgu.dalgaIz);
            ctx.fillStyle = wGrad;
            ctx.fillRect(wx - izGen, ust, izGen, plotYuk);
          }
          ctx.strokeStyle = vurgu.dalga;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(wx, ust);
          ctx.lineTo(wx, plotAlt);
          ctx.stroke();
        }
      }

      // İmleç dikey çizgisi (fare A-Scan üstündeyse)
      let imlecNot = '';
      if (aScanImlec !== null) {
        const { px, py } = aScanImlec;
        if (px >= sol && px <= sol + plotGen && py >= ust && py <= plotAlt) {
          const frac = (px - sol) / plotGen;
          const rM = frac * gosterimM;
          const tMs = frac * tMaxMs;
          let dbMetin = '—';
          if (sonIsin.dolu && sonIsin.ornekSayisi > 0 && sonIsin.rMax > 0 && rM <= sonIsin.rMax) {
            const payda = Math.max(1, 2 * sonIsin.ornekSayisi - 1);
            const bi = Math.max(0, Math.min(sonIsin.ornekSayisi - 1, Math.round(((payda * rM) / sonIsin.rMax - 1) * 0.5)));
            dbMetin = `${sayi(u8ToDb(sonIsin.ornekler[bi]!), 1)} dB`;
          }
          imlecNot = `t = ${sayi(tMs, 1)} ms · ${sayi(rM, 1)} m · ${dbMetin}`;
          ctx.strokeStyle = C.imlec;
          ctx.setLineDash(KESIK_KISA);
          ctx.beginPath();
          ctx.moveTo(Math.round(px) + 0.5, ust);
          ctx.lineTo(Math.round(px) + 0.5, plotAlt);
          ctx.stroke();
          ctx.setLineDash(KESIK_YOK);
        }
      }
      ctx.restore();

      // Çerçeve
      ctx.strokeStyle = C.izgaraGuclu;
      ctx.lineWidth = 1;
      ctx.strokeRect(sol + 0.5, ust + 0.5, plotGen, plotYuk);

      // Üst başlık şeridi
      ctx.font = '9.5px ui-monospace, Menlo, Consolas, monospace';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = C.metin2;
      ctx.fillText('SES SİNYALİ GELİŞİ · A-SCAN', sol, 3);

      ctx.textAlign = 'right';
      ctx.fillStyle = imlecNot ? C.metin : C.metin3;
      if (imlecNot) {
        ctx.fillText(imlecNot, sol + plotGen, 3);
      } else if (sonIsin.dolu) {
        const aciDeg = (sonIsin.aci_grad * 360) / 400;
        ctx.fillText(
          `TX ${tamsayi(sonIsin.darbeUs)} µs · Işın ${sayi(aciDeg, 1)}° · ${tamsayi(sonIsin.frekansKhz)} kHz`,
          sol + plotGen,
          3,
        );
      } else {
        ctx.fillText('sinyal bekleniyor', sol + plotGen, 3);
      }

      // TX etiketi
      ctx.fillStyle = vurgu.tx;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '8.5px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText('TX', sol + 2, ust + 2);
    }

    /** Önbellekli araç ve taban izi yol tamponlarını tek sütun geçişinde (≤ SELALE_GEN) günceller. */
    function izYolleriniGuncelle(sol: number, selaleGen: number, plotUst: number, plotYuk: number): void {
      aracN = 0;
      sonAracYOnbellek = Number.NaN;
      tyN = 0;
      tdN = 0;
      izYolSol = sol;
      izYolGen = selaleGen;
      izYolUst = plotUst;
      izYolYuk = plotYuk;
      izYolPencere = gorunenPencereM;
      izYolKip = olcekKipi;
      izYolKirli = false;

      const kaynak = donduruldu ? donukGecmis : gecmis;
      const aktifSagSutun = donduruldu ? donukSagSutunNo : sagSutunNo;
      if (kaynak.boyut === 0 || aktifSagSutun < 0) return;

      const solSutun = aktifSagSutun - SELALE_GEN + 1;

      let aracOncekiT = Number.NaN;
      let aracDevam = false;
      let tyOncekiT = Number.NaN;
      let tyDevam = false;
      let tdOncekiT = Number.NaN;
      let tdDevam = false;

      for (let col = solSutun; col <= aktifSagSutun; col++) {
        const k = ((col % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
        if (sutunPingNo[k] !== col) {
          aracDevam = false;
          tyDevam = false;
          tdDevam = false;
          continue;
        }
        const idx = sutunPingIndisi[k]!;
        if (idx < 0 || idx >= kaynak.kapasite) {
          aracDevam = false;
          tyDevam = false;
          tdDevam = false;
          continue;
        }
        const t = kaynak.zamanS[idx]!;
        if (Math.abs(t - sutunPingZamanS[k]!) > 1e-9) {
          aracDevam = false;
          tyDevam = false;
          tdDevam = false;
          continue;
        }

        const pingCol = zamanSutunu(t, zamanPenceresiS, SELALE_GEN);
        const aracD = kaynak.aracDerinlikM[idx]!;
        const aracGecerli = Number.isFinite(aracD);
        const m = kaynak.mesafeM[idx]!;
        const tabanOk =
          kaynak.gecerli[idx]! === 1 &&
          Number.isFinite(m) &&
          (olcekKipi === 'menzil' || aracGecerli);

        if (col !== pingCol) {
          if (olcekKipi === 'derinlik' && !aracGecerli) {
            aracDevam = false;
            aracOncekiT = Number.NaN;
          }
          if (!tabanOk) {
            tyDevam = false;
            tdDevam = false;
            tyOncekiT = Number.NaN;
            tdOncekiT = Number.NaN;
          }
          continue;
        }

        const px = sutunMerkezX(pingCol, aktifSagSutun, SELALE_GEN, sol, selaleGen);

        if (olcekKipi === 'derinlik') {
          if (aracGecerli) {
            const bosluk = Number.isFinite(aracOncekiT) && t - aracOncekiT > KISA_BOSLUK_UST_SINIR_S;
            const pyA = degerdenPiksele(aracD, 0, gorunenPencereM, plotUst, plotYuk);
            if (aracN < SELALE_GEN) {
              aracX[aracN] = px;
              aracY[aracN] = pyA;
              aracBasla[aracN] = !aracDevam || bosluk ? 1 : 0;
              aracN++;
            }
            aracDevam = true;
            aracOncekiT = t;
            sonAracYOnbellek = pyA;
          } else {
            aracDevam = false;
            aracOncekiT = Number.NaN;
          }
        }

        if (!tabanOk) {
          tyDevam = false;
          tdDevam = false;
          tyOncekiT = Number.NaN;
          tdOncekiT = Number.NaN;
          continue;
        }

        const yDeger = olcekKipi === 'derinlik' ? aracD + m : m;
        const pyT = degerdenPiksele(yDeger, 0, gorunenPencereM, plotUst, plotYuk);
        const dusuk = kaynak.guven[idx]! < GUVEN_DUSUK_ESIGI;
        if (dusuk) {
          tyDevam = false;
          const bosluk = Number.isFinite(tdOncekiT) && t - tdOncekiT > KISA_BOSLUK_UST_SINIR_S;
          if (tdN < SELALE_GEN) {
            tdX[tdN] = px;
            tdY[tdN] = pyT;
            tdBasla[tdN] = !tdDevam || bosluk ? 1 : 0;
            tdN++;
          }
          tdDevam = true;
          tdOncekiT = t;
        } else {
          tdDevam = false;
          const bosluk = Number.isFinite(tyOncekiT) && t - tyOncekiT > KISA_BOSLUK_UST_SINIR_S;
          if (tyN < SELALE_GEN) {
            tyX[tyN] = px;
            tyY[tyN] = pyT;
            tyBasla[tyN] = !tyDevam || bosluk ? 1 : 0;
            tyN++;
          }
          tyDevam = true;
          tyOncekiT = t;
        }
      }
    }

    function yolCiz(
      ctx: CanvasRenderingContext2D,
      xs: Float32Array,
      ys: Float32Array,
      basla: Uint8Array,
      adet: number,
    ): void {
      if (adet <= 0) return;
      ctx.beginPath();
      for (let i = 0; i < adet; i++) {
        const x = xs[i]!;
        const y = ys[i]!;
        const yeni = basla[i]! === 1;
        const tekNokta = yeni && (i + 1 >= adet || basla[i + 1]! === 1);
        if (tekNokta) {
          ctx.moveTo(x - 2, y);
          ctx.lineTo(x + 2, y);
        } else if (yeni) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    // ---- Ping1D profesyonel eko şeridi çizimi ----
    function p1dCiz(): void {
      if (selaleTamKirli) selaleTamYenidenCiz();

      const { g, y, oran } = kanvasBoyutla(p1dKanvas);
      const ctx = p1dKanvas.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = C.zemin;
      ctx.fillRect(0, 0, g, y);
      ctx.setTransform(oran, 0, 0, oran, 0, 0);

      const G = g / oran;
      const Y = y / oran;
      const sol = 54;
      const plotUst = 14;
      const plotAltBosluk = 22;
      const barGen = 12;
      const barEtiketGen = 30;
      const aGen = Math.max(54, Math.min(82, Math.round(G * 0.085)));
      const aBosluk = 6;
      const barBosluk = 8;
      const sagKenar = barGen + barEtiketGen + barBosluk + aGen + aBosluk + 6;
      const selaleGen = Math.max(80, G - sol - sagKenar);
      const plotYuk = Math.max(48, Y - plotUst - plotAltBosluk);
      const plotAlt = plotUst + plotYuk;
      const aSol = sol + selaleGen + aBosluk;
      const barSol = aSol + aGen + barBosluk;

      sonDuzen.sol = sol;
      sonDuzen.selaleGen = selaleGen;
      sonDuzen.plotUst = plotUst;
      sonDuzen.plotYuk = plotYuk;
      sonDuzen.aSol = aSol;
      sonDuzen.aGen = aGen;

      const aktifSagSutun = donduruldu ? donukSagSutunNo : sagSutunNo;
      const kaynak = donduruldu ? donukGecmis : gecmis;

      if (aktifSagSutun >= 0) {
        const k = ((aktifSagSutun % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
        const solParca = SELALE_GEN - (k + 1);
        const px = selaleGen / SELALE_GEN;
        ctx.imageSmoothingEnabled = false;
        if (solParca > 0) {
          ctx.drawImage(selaleKanvas, k + 1, 0, solParca, SELALE_YUK, sol, plotUst, solParca * px, plotYuk);
        }
        ctx.drawImage(selaleKanvas, 0, 0, k + 1, SELALE_YUK, sol + solParca * px, plotUst, (k + 1) * px, plotYuk);
      }

      const hedefCentik = plotYuk < 150 ? 4 : 5;
      if (gorunenPencereM !== sonCentikPencere || hedefCentik !== sonCentikHedef) {
        sonCentikPencere = gorunenPencereM;
        sonCentikHedef = hedefCentik;
        metreAdimOnbellek = eksenCentikAdimi(gorunenPencereM, hedefCentik);
        metreCentiklerOnbellek = eksenCentikleri(0, gorunenPencereM, metreAdimOnbellek);
      }
      const metreAdim = metreAdimOnbellek;
      const metreCentikleri = metreCentiklerOnbellek;
      const tAdim = zamanCentikAdimi(zamanPenceresiS);

      ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
      ctx.lineWidth = 1;

      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const m of metreCentikleri) {
        const py = degerdenPiksele(m, 0, gorunenPencereM, plotUst, plotYuk);
        const pyKeskin = Math.round(py) + 0.5;
        if (m > 0 && m < gorunenPencereM) {
          ctx.strokeStyle = C.izgara;
          ctx.beginPath();
          ctx.moveTo(sol, pyKeskin);
          ctx.lineTo(sol + selaleGen, pyKeskin);
          ctx.stroke();
        }
        ctx.strokeStyle = C.izgaraGuclu;
        ctx.beginPath();
        ctx.moveTo(sol - 4, pyKeskin);
        ctx.lineTo(sol, pyKeskin);
        ctx.stroke();
        ctx.fillStyle = C.metin2;
        const basamak = metreAdim < 1 ? 1 : 0;
        ctx.fillText(`${sayi(m, basamak)}`, sol - 7, py);
      }

      ctx.save();
      ctx.translate(11, plotUst + plotYuk / 2);
      ctx.rotate(-Math.PI / 2);
      if (plotYuk < 165) ctx.font = '9px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.metin3;
      ctx.fillText(
        olcekKipi === 'derinlik' ? 'Derinlik (m) (tahmini ölçek)' : 'Menzil (m) (tahmini ölçek)',
        0,
        0,
      );
      ctx.restore();
      ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';

      ctx.textBaseline = 'top';
      for (let geri = 0; geri <= zamanPenceresiS; geri += tAdim) {
        const x = sol + ((zamanPenceresiS - geri) / zamanPenceresiS) * selaleGen;
        const xKeskin = Math.round(x) + 0.5;
        if (geri > 0 && geri < zamanPenceresiS) {
          ctx.strokeStyle = C.izgara;
          ctx.beginPath();
          ctx.moveTo(xKeskin, plotUst);
          ctx.lineTo(xKeskin, plotAlt);
          ctx.stroke();
        }
        ctx.strokeStyle = C.izgaraGuclu;
        ctx.beginPath();
        ctx.moveTo(xKeskin, plotAlt);
        ctx.lineTo(xKeskin, plotAlt + 4);
        ctx.stroke();
        ctx.fillStyle = C.metin3;
        ctx.textAlign = geri === 0 ? 'right' : geri >= zamanPenceresiS ? 'left' : 'center';
        ctx.fillText(zamanEtiketi(geri), x, plotAlt + 6);
      }

      if (
        izYolKirli ||
        izYolSol !== sol ||
        izYolGen !== selaleGen ||
        izYolUst !== plotUst ||
        izYolYuk !== plotYuk ||
        izYolPencere !== gorunenPencereM ||
        izYolKip !== olcekKipi
      ) {
        izYolleriniGuncelle(sol, selaleGen, plotUst, plotYuk);
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(sol, plotUst, selaleGen, plotYuk);
      ctx.clip();

      if (olcekKipi === 'derinlik' && aracN > 0) {
        ctx.strokeStyle = C.aracCizgi;
        ctx.lineWidth = 1.15;
        ctx.setLineDash(KESIK_ARAC);
        yolCiz(ctx, aracX, aracY, aracBasla, aracN);
        ctx.setLineDash(KESIK_YOK);
        if (Number.isFinite(sonAracYOnbellek) && sonAracYOnbellek > plotUst + 8 && sonAracYOnbellek < plotAlt - 6) {
          ctx.fillStyle = C.aracCizgi;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'bottom';
          ctx.fillText('araç', sol + selaleGen - 4, sonAracYOnbellek - 2);
        }
      }

      if (tyN > 0) {
        ctx.setLineDash(KESIK_YOK);
        ctx.strokeStyle = C.tabanGolge;
        ctx.lineWidth = 3.0;
        yolCiz(ctx, tyX, tyY, tyBasla, tyN);
        ctx.strokeStyle = C.tabanIzi;
        ctx.lineWidth = 1.6;
        yolCiz(ctx, tyX, tyY, tyBasla, tyN);
      }
      if (tdN > 0) {
        ctx.strokeStyle = C.tabanDusuk;
        ctx.lineWidth = 1.4;
        ctx.setLineDash(KESIK_TABAN);
        yolCiz(ctx, tdX, tdY, tdBasla, tdN);
        ctx.setLineDash(KESIK_YOK);
      }
      ctx.restore();

      ctx.strokeStyle = C.izgaraGuclu;
      ctx.lineWidth = 1;
      ctx.strokeRect(sol + 0.5, plotUst + 0.5, selaleGen, plotYuk);

      // A-kapsamı
      ctx.fillStyle = C.zemin;
      ctx.fillRect(aSol, plotUst, aGen, plotYuk);
      for (const m of metreCentikleri) {
        if (m <= 0 || m >= gorunenPencereM) continue;
        const py = Math.round(degerdenPiksele(m, 0, gorunenPencereM, plotUst, plotYuk)) + 0.5;
        ctx.strokeStyle = C.izgara;
        ctx.beginPath();
        ctx.moveTo(aSol, py);
        ctx.lineTo(aSol + aGen, py);
        ctx.stroke();
      }
      const aOrtaX = Math.round(aSol + aGen * 0.5) + 0.5;
      ctx.strokeStyle = C.izgara;
      ctx.beginPath();
      ctx.moveTo(aOrtaX, plotUst);
      ctx.lineTo(aOrtaX, plotAlt);
      ctx.stroke();

      if (esik > 0) {
        const ex = Math.round(aSol + (Math.min(255, esik * kazanc) / 255) * aGen) + 0.5;
        ctx.strokeStyle = C.esikCizgi;
        ctx.setLineDash(KESIK_KISA);
        ctx.beginPath();
        ctx.moveTo(ex, plotUst);
        ctx.lineTo(ex, plotAlt);
        ctx.stroke();
        ctx.setLineDash(KESIK_YOK);
      }

      const akapsamGoster = donduruldu ? !donukVeriYok : p1dRozetDurum !== 'veri_yok';
      const seciliSonIdx = donduruldu ? donukSonIdx : p1dSonIdx;
      const sonIdx = seciliSonIdx >= 0 ? seciliSonIdx : kaynak.sonDizin();
      const vurgu = akustikVurgu(aktifPalet);
      if (kaynak.boyut > 0 && sonIdx >= 0 && akapsamGoster) {
        const n = kaynak.ornekSayisi[sonIdx]!;
        const profilMenzil = kaynak.profilMenzilM[sonIdx]!;
        const aracD = kaynak.aracDerinlikM[sonIdx]!;
        const derinlikPozOk = olcekKipi === 'menzil' || Number.isFinite(aracD);
        const dOfset = olcekKipi === 'derinlik' ? aracD : 0;
        const tabanOfset = sonIdx * kaynak.azamiOrnek;

        if (n > 0 && derinlikPozOk) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(aSol, plotUst, aGen, plotYuk);
          ctx.clip();

          ctx.beginPath();
          let ilkPy = plotUst;
          let sonPy = plotUst;
          for (let i = 0; i < n; i++) {
            const rM = ((i + 0.5) / n) * profilMenzil + dOfset;
            const py = degerdenPiksele(rM, 0, gorunenPencereM, plotUst, plotYuk);
            const ham = kaynak.profiller[tabanOfset + i]!;
            const siddet = ekoSiddetUygula(ham, esik, kazanc);
            const px = aSol + ((siddet < 0 ? 0 : siddet) / 255) * (aGen - 2);
            if (i === 0) {
              ilkPy = py;
              ctx.moveTo(aSol, ilkPy);
              ctx.lineTo(px, py);
            } else {
              ctx.lineTo(px, py);
            }
            sonPy = py;
          }
          ctx.lineTo(aSol, sonPy);
          ctx.closePath();
          ctx.fillStyle = vurgu.zarfDolguUst;
          ctx.fill();

          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const rM = ((i + 0.5) / n) * profilMenzil + dOfset;
            const py = degerdenPiksele(rM, 0, gorunenPencereM, plotUst, plotYuk);
            const ham = kaynak.profiller[tabanOfset + i]!;
            const siddet = ekoSiddetUygula(ham, esik, kazanc);
            const px = aSol + ((siddet < 0 ? 0 : siddet) / 255) * (aGen - 2);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = vurgu.zarfCizgi;
          ctx.lineWidth = 1.25;
          ctx.stroke();

          if (olcekKipi === 'derinlik' && Number.isFinite(aracD)) {
            const ay = degerdenPiksele(aracD, 0, gorunenPencereM, plotUst, plotYuk);
            ctx.strokeStyle = C.aracCizgi;
            ctx.lineWidth = 1;
            ctx.setLineDash(KESIK_KISA);
            ctx.beginPath();
            ctx.moveTo(aSol, ay);
            ctx.lineTo(aSol + aGen, ay);
            ctx.stroke();
            ctx.setLineDash(KESIK_YOK);
          }

          const sonGecerli = donduruldu ? donukSonGecerli : p1dSonGecerli;
          const sonMesafe = donduruldu ? donukSonMesafeM : p1dSonMesafeM;
          const sonGuv = donduruldu ? donukSonGuven : p1dSonGuven;
          if (sonGecerli && sonMesafe !== null) {
            const tDeger = olcekKipi === 'derinlik' ? aracD + sonMesafe : sonMesafe;
            const ty = degerdenPiksele(tDeger, 0, gorunenPencereM, plotUst, plotYuk);
            const dusuk = sonGuv < GUVEN_DUSUK_ESIGI;
            ctx.strokeStyle = dusuk ? C.tabanDusuk : C.tabanIzi;
            ctx.lineWidth = 1.5;
            if (dusuk) ctx.setLineDash(KESIK_KISA);
            ctx.beginPath();
            ctx.moveTo(aSol, ty);
            ctx.lineTo(aSol + aGen, ty);
            ctx.stroke();
            ctx.setLineDash(KESIK_YOK);
            ctx.fillStyle = dusuk ? C.tabanDusuk : C.tabanIzi;
            ctx.beginPath();
            ctx.moveTo(aSol, ty);
            ctx.lineTo(aSol + 5, ty - 3);
            ctx.lineTo(aSol + 5, ty + 3);
            ctx.closePath();
            ctx.fill();
          }

          ctx.restore();
        }
      }

      ctx.strokeStyle = C.izgaraGuclu;
      ctx.lineWidth = 1;
      ctx.strokeRect(aSol + 0.5, plotUst + 0.5, aGen, plotYuk);
      ctx.fillStyle = C.metin3;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('A-KAPSAMI', aSol + aGen / 2, plotUst - 2);
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillText('0', aSol, plotAlt + 6);
      ctx.textAlign = 'right';
      ctx.fillText('255', aSol + aGen, plotAlt + 6);

      if (p1dBarGrad === null || p1dBarPalet !== aktifPalet || p1dBarUst !== plotUst || p1dBarAlt !== plotAlt) {
        const rgbTablo = paletRgbTablosu(aktifPalet);
        const grad = ctx.createLinearGradient(0, plotAlt, 0, plotUst);
        for (let i = 0; i <= 16; i++) {
          const frac = i / 16;
          const c = rgbTablo[Math.round(frac * 255)]!;
          grad.addColorStop(frac, `rgb(${c.r},${c.g},${c.b})`);
        }
        p1dBarGrad = grad;
        p1dBarPalet = aktifPalet;
        p1dBarUst = plotUst;
        p1dBarAlt = plotAlt;
      }
      ctx.fillStyle = p1dBarGrad;
      ctx.fillRect(barSol, plotUst, barGen, plotYuk);
      ctx.strokeStyle = C.izgaraGuclu;
      ctx.strokeRect(barSol + 0.5, plotUst + 0.5, barGen, plotYuk);

      if (esik > 0) {
        const ey = Math.round(plotAlt - (esik / 255) * plotYuk) + 0.5;
        ctx.strokeStyle = C.esikCizgi;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(barSol - 2, ey);
        ctx.lineTo(barSol + barGen + 2, ey);
        ctx.stroke();
      }

      const barEtiketler = plotYuk >= 150 ? BAR_ETIKET_UZUN : BAR_ETIKET_KISA;
      ctx.fillStyle = C.metin3;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (const v of barEtiketler) {
        const by = plotAlt - (v / 255) * plotYuk;
        ctx.fillText(String(v), barSol + barGen + 4, by);
      }

      if (imlecKonum !== null) {
        const { px, py } = imlecKonum;
        if (px >= sol && px <= sol + selaleGen && py >= plotUst && py <= plotAlt) {
          const xK = Math.round(px) + 0.5;
          const yK = Math.round(py) + 0.5;
          ctx.strokeStyle = C.imlec;
          ctx.lineWidth = 1;
          ctx.setLineDash(KESIK_KISA);
          ctx.beginPath();
          ctx.moveTo(xK, plotUst);
          ctx.lineTo(xK, plotAlt);
          ctx.moveTo(sol, yK);
          ctx.lineTo(aSol + aGen, yK);
          ctx.stroke();
          ctx.setLineDash(KESIK_YOK);
        }
      }
    }

    // ---- Veri boşluğu ("VERİ YOK · n s" / "TABAN YOK") ve hız güncellemesi ----
    function veriBosluguGuncelle(simdiMs: number): void {
      const dtMs = sonBoslukTickMs === null ? 0 : Math.max(0, Math.min(2000, simdiMs - sonBoslukTickMs));
      sonBoslukTickMs = simdiMs;

      const akisBekleniyor = akisBekleniyorMu(!bayat(), calismaDurum, izlemeOynuyor, DURUM_KOSUYOR, DURUM_IZLEME);
      if (akisBekleniyor) {
        p1dBeklemeGecenMs += dtMs;
        p360BeklemeGecenMs += dtMs;
      }

      const p1dDurum = ping1dAkisDurumu({
        akisBekleniyor,
        beklemeGecenMs: p1dBeklemeGecenMs,
        gozlenenAralikMs: p1dHiz.medyanAralikMs(),
        profilGeldi: p1dProfilGeldi,
        tabanGecerli: p1dSonGecerli,
      });
      if (p1dDurum.rozet !== p1dRozetDurum) {
        p1dRozetDurum = p1dDurum.rozet;
        if (!donduruldu) seritKirli = true;
      }

      if (!donduruldu) {
        if (p1dDurum.rozet === 'veri_yok') {
          p1dVeriYokCip.hidden = false;
          const sn = Math.floor(p1dDurum.gecenS);
          yaz(p1dVeriYokCip, p1dProfilGeldi && sn >= 1 ? `VERİ YOK · ${sn} s` : 'VERİ YOK');
          p1dOkumaBlok.classList.add('veri-yok-soluk');
          oPingHizi.ayarla('—');
        } else if (p1dDurum.rozet === 'taban_yok') {
          p1dVeriYokCip.hidden = false;
          yaz(p1dVeriYokCip, 'TABAN YOK');
          p1dOkumaBlok.classList.remove('veri-yok-soluk');
          const hz = p1dHiz.hizHz(simdiMs);
          oPingHizi.ayarla(hz > 0 ? sayi(hz, 1) : '—');
        } else {
          p1dVeriYokCip.hidden = true;
          p1dOkumaBlok.classList.remove('veri-yok-soluk');
          if (akisBekleniyor) {
            const hz = p1dHiz.hizHz(simdiMs);
            oPingHizi.ayarla(hz > 0 ? sayi(hz, 1) : '—');
          } else {
            oPingHizi.ayarla('—');
          }
        }
      }

      const p360Bosluk = akisVeriYokDurumu(akisBekleniyor, p360BeklemeGecenMs, p360Hiz.medyanAralikMs());
      if (p360Bosluk.yok) {
        p360VeriYokCip.hidden = false;
        const sn = Math.floor(p360Bosluk.gecenS);
        yaz(p360VeriYokCip, p360VeriGeldi && sn >= 1 ? `VERİ YOK · ${sn} s` : 'VERİ YOK');
        p360OkumaBlok.classList.add('veri-yok-soluk');
        oSatirHizi.ayarla('—');
      } else {
        p360VeriYokCip.hidden = true;
        p360OkumaBlok.classList.remove('veri-yok-soluk');
        if (akisBekleniyor) {
          const hz = p360Hiz.hizHz(simdiMs);
          oSatirHizi.ayarla(hz > 0 ? sayi(hz, 1) : '—');
          oSatirHizi.kok.title = `toplam ${tamsayi(p360SatirSayisi)} satır`;
        } else {
          oSatirHizi.ayarla('—');
        }
      }

      if (akisBekleniyor && p360Bosluk.yok && p1dDurum.veriYok) {
        haritaVeriYokCip.hidden = false;
        const sn = Math.floor(Math.min(p360Bosluk.gecenS, p1dDurum.gecenS));
        yaz(haritaVeriYokCip, (p360VeriGeldi || p1dProfilGeldi) && sn >= 1 ? `VERİ YOK · ${sn} s` : 'VERİ YOK');
      } else {
        haritaVeriYokCip.hidden = true;
      }

      if (!donduruldu && akisBekleniyor && simTAlindi && sagSutunNo >= 0 && simTS > sagKenarTS + 0.05) {
        const kisaEsik = kisaBoslukEsigiS(p1dSimAralik.ortalamaS(), zamanPenceresiS / SELALE_GEN);
        if (!Number.isFinite(sonPingTS) || simTS - sonPingTS > kisaEsik) {
          const hedefSutun = zamanSutunu(simTS, zamanPenceresiS, SELALE_GEN);
          const adim = sagKenarIlerlet(sagSutunNo, hedefSutun, SELALE_GEN);
          if (!adim.gecGeldi && adim.yeniSagSutunNo > sagSutunNo) {
            const temizleSayi = Math.min(SELALE_GEN, adim.yeniSagSutunNo - sagSutunNo);
            for (let i = 1; i <= temizleSayi; i++) sutunSil(sagSutunNo + i);
            sagSutunNo = adim.yeniSagSutunNo;
            sagKenarTS = Math.max(sagKenarTS, simTS);
            izYolKirli = true;
            seritKirli = true;
          }
        }
      }
    }

    // ---- Ana çizim döngüsü ----
    let sonCizim = 0;
    let sonBoslukKontrol = 0;
    const dongu = (t: number): void => {
      requestAnimationFrame(dongu);
      if (document.hidden) return;
      const simdi = performance.now();
      if (t - sonBoslukKontrol >= 250) {
        sonBoslukKontrol = t;
        veriBosluguGuncelle(simdi);
      }
      if (t - sonCizim < 33) return;
      sonCizim = t;

      // Aktif akustik darbe dalga cephesi yayılırken veya tepe tutma sönümlenirken pürüzsüz çiz
      const dalgaSuruyor = isinTamponu.sonIsin.dolu && simdi - isinTamponu.sonIsin.alimMs < 400;
      if (kutupKirli || dalgaSuruyor) {
        kutupKirli = false;
        p360Ciz(simdi);
        aScanCiz(simdi);
        if (p360Imlec !== null) p360ImlecGuncelle();
      }
      if (seritKirli) {
        seritKirli = false;
        p1dCiz();
        if (imlecKonum !== null) imlecMetniGuncelle();
      }
    };
    requestAnimationFrame(dongu);

    const boyutIzleyici = new ResizeObserver(() => {
      kutupKirli = true;
      seritKirli = true;
      tabanHaritasi.yenidenCiz();
    });
    boyutIzleyici.observe(icerik);
    boyutIzleyici.observe(p360Kart.govde);
    boyutIzleyici.observe(p360TuvalSar);
    boyutIzleyici.observe(aScanSar);
    boyutIzleyici.observe(p1dTuvalSar);
  },
  { icerikSinifi: 'sonar-sayfa' },
);
