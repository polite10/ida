// Panel 4 — Sonar (W6-sonar-birlesik): Ping360 kutupsal tarama, birikimli
// taban haritası ve Ping1D profesyonel eko şeridi (echogram + A-kapsamı +
// renk çubuğu + okuma sütunu). Yalnız gösterim: hiçbir komut göndermez;
// hedef algılama, sınıflandırma ya da izleme yapmaz.
//
// Ping360 menzili A3 §3.4 formülüyle hesaplanır:
//   r_i = c · (2i + 1) · ornek_periyodu · 25 ns / 4,  c = ses_hizi_mps.
// Ping1D yükü (`yuk_ping1d`) profilin tarama penceresini taşımaz; eko şeridi
// simülatörün otomatik menzil kuralını (`sim/sonar/src/sonar_kumesi.cpp:762-769, 866-885`)
// izleyerek her pingin penceresini önceki pingin sonucundan kestirir (`ping1dPencereIlerle`).

import { BAYRAK, kayittanMi } from '../a3/cerceve';
import { YUKLER } from '../a3/katalog';
import { saniye, sayi, simZamani, tamsayi } from '../ortak/bicim';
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
  zamanCentikAdimi,
  zamanSutunu,
  type EkoOlcekKipi,
  type EkoPaletAdi,
  type MenzilPencereSecenegi,
  type Ping1dRozetTuru,
  type ZamanPenceresiS,
} from './sonar-eko-hesap';
import { kur as tabanHaritasiKur } from './sonar-harita';
import { menzilHalkalari, ping360Menzil } from './sonar-hesap';

const KUTUP_R = 400; // Ping360 kutupsal görüntü yarıçapı (piksel, iç arabellek)
const KUTUP_KENAR = KUTUP_R * 2;
const SELALE_GEN = 900; // Şelale iç tuval genişliği (sütun)
const SELALE_YUK = 256; // Şelale iç tuval yüksekliği (satır)
const GERI_SARMA_ESIGI_NS = 500_000_000n;

// Çizim döngüsünde dizi ayırmamak için önceden ayrılmış sabitler.
const KESIK_YOK: number[] = [];
const KESIK_ARAC: number[] = [4, 3];
const KESIK_TABAN: number[] = [4, 4];
const KESIK_KISA: number[] = [3, 3];
const BAR_ETIKET_UZUN = [255, 192, 128, 64, 0] as const;
const BAR_ETIKET_KISA = [255, 128, 0] as const;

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

  /** Son `pencereMs` içindeki olay hızı (Hz); hiç yoksa 0. */
  hizHz(simdiMs: number, pencereMs = 2000): number {
    const sinir = simdiMs - pencereMs;
    let say = 0;
    for (let i = 0; i < this.adet; i++) {
      if (this.zamanlar[i]! >= sinir) say++;
    }
    return say / (pencereMs / 1000);
  }

  /** Gözlenen medyan aralık (ms); henüz yoksa 0. */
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

    // ---- Ortak rozetler ve kart başlıkları ----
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

    // ---- Kart 1: Ping360 kutupsal tarama ----
    const p360Cip = el('span', { class: 'kart-not sabit' }, '—');
    const p360Kart = kart('Ping360 · kutupsal tarama', p360Kaynak.cip, p360VeriYokCip, p360Cip);
    const p360Kanvas = el('canvas', { 'aria-label': 'Ping360 kutupsal tarama görüntüsü' });
    p360Kart.govde.classList.add('sifir', 'sonar-tuval');
    p360Kart.govde.append(p360Kanvas);

    // ---- Kart 2: Taban haritası (bileşen) ----
    const haritaCip = el('span', { class: 'kart-not sabit' }, '—');
    const haritaKart = kart('Taban haritası', haritaKaynak.cip, haritaVeriYokCip, haritaCip);
    let aktifPalet: EkoPaletAdi = 'iskandil';
    let aktifLut = paletRgbaLut(aktifPalet);
    const tabanHaritasi = tabanHaritasiKur(haritaKart.govde, {
      baglanti: b,
      baslikNot: haritaCip,
      kaynak: haritaKaynak,
      palet: aktifPalet,
    });

    // ---- Kart 3: Ping1D · eko şeridi ----
    const p1dCip = el('span', { class: 'kart-not sabit' }, '—');
    const p1dKart = kart('Ping1D · eko şeridi', p1dKaynak.cip, p1dVeriYokCip, p1dDondurCip, p1dCip);
    p1dKart.bas.title =
      'A3 sonar/ping1d kanalı tarama penceresini taşımaz; profil menzili önceki pingin sonucundan simülatörün otomatik menzil kuralıyla kestirilir.';

    // Eko şeridi görüntü denetimleri (yalnız görünümü etkiler)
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
      { class: 'sonar-secici', 'aria-label': 'Renk paleti', title: 'Sonar renk paleti' },
      el('option', { value: 'iskandil', selected: true }, PALET_ADLARI.iskandil),
      el('option', { value: 'kehribar' }, PALET_ADLARI.kehribar),
      el('option', { value: 'gri' }, PALET_ADLARI.gri),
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

    // ---- Kart 4: Okuma sütunu ----
    const okKart = kart('Okumalar', okKaynak.cip);
    okKart.kok.classList.add('sonar-okuma-kart');

    const heroMesafeSayi = el('span', { class: 'yok' }, '—');
    const heroTabanDeger = el('span', { class: 'yok' }, '—');
    const heroAracDerinlik = el('span', { class: 'sonar-alt-not sabit' }, 'araç — m');
    const guvenDolgu = el('div', { class: 'sonar-guven-dolgu' });
    const guvenSayi = el('span', { class: 'sabit yok' }, '—');

    const oPingHizi = kucukOkuma('Ping hızı', 'Hz');
    const oSesHizi = kucukOkuma('Ses hızı', 'm/s');
    oSesHizi.kok.title = 'Simülatörün nominal ortam ses hızı (sonar/ping360 kanalından)';
    const oFrekans = kucukOkuma('Frekans', 'kHz');
    oFrekans.kok.title = 'Ping360 darbe frekansı (yuk_ping1d frekans alanı taşımaz)';
    const oDarbe = kucukOkuma('Darbe', 'µs');
    oDarbe.kok.title = 'Ping360 darbe süresi (yuk_ping1d darbe alanı taşımaz)';

    const p1dOkumaBlok = el(
      'div',
      { class: 'sonar-p1d-blok' },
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
      el('div', { class: 'sonar-mini-izgara' }, oPingHizi.kok, oSesHizi.kok, oFrekans.kok, oDarbe.kok),
    );

    const oAci = kucukOkuma('Açı', '°');
    const oMenzil = kucukOkuma('Menzil', 'm');
    const oSatirHizi = kucukOkuma('Satır hızı', 'Hz');
    const oDusenGecersiz = kucukOkuma('Düşen / geç.');
    oDusenGecersiz.ayarla('0 / 0');

    const p360OkumaBlok = el(
      'div',
      { class: 'sonar-p360-blok' },
      el('span', { class: 'etiket sonar-blok-baslik' }, 'Ping360'),
      el('div', { class: 'sonar-mini-izgara' }, oAci.kok, oMenzil.kok, oSatirHizi.kok, oDusenGecersiz.kok),
    );

    okKart.govde.classList.add('sonar-okuma-govde');
    okKart.govde.append(p1dOkumaBlok, p360OkumaBlok);

    // ---- Ana yerleşim: üst iki eşit kare kart, alt tam genişlik eko şeridi + okuma sütunu ----
    icerik.append(
      el(
        'div',
        { class: 'sonar-duzen' },
        el('div', { class: 'sonar-ust' }, p360Kart.kok, haritaKart.kok),
        el('div', { class: 'sonar-alt' }, p1dKart.kok, okKart.kok),
      ),
    );

    // ---- Ortak çalıştırma / araç derinliği durumu ----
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
    const etkinAracDerinlikM = (): number =>
      Number.isFinite(kartDerinlikM) ? kartDerinlikM : Number.isFinite(fizikDerinlikM) ? fizikDerinlikM : Number.NaN;
    const derinlikleriSifirla = (): void => {
      kartDerinlikM = Number.NaN;
      fizikDerinlikM = Number.NaN;
    };

    // ---- Ping360 arabelleği ve durumu ----
    const kutup = document.createElement('canvas');
    kutup.width = kutup.height = KUTUP_KENAR;
    const kutupCtx = kutup.getContext('2d')!;
    const kutupGoruntu = kutupCtx.createImageData(KUTUP_KENAR, KUTUP_KENAR);
    const kutupPiksel = new Uint32Array(kutupGoruntu.data.buffer);
    const kutupHam = new Uint8Array(KUTUP_KENAR * KUTUP_KENAR);
    const kutupDaireMaske = new Uint8Array(KUTUP_KENAR * KUTUP_KENAR);
    for (let yy = 0; yy < KUTUP_KENAR; yy++) {
      for (let xx = 0; xx < KUTUP_KENAR; xx++) {
        const icinde = (xx - KUTUP_R) ** 2 + (yy - KUTUP_R) ** 2 <= KUTUP_R * KUTUP_R;
        const idx = yy * KUTUP_KENAR + xx;
        kutupDaireMaske[idx] = icinde ? 1 : 0;
        kutupPiksel[idx] = icinde ? aktifLut[0]! : 0;
      }
    }
    kutupCtx.putImageData(kutupGoruntu, 0, 0);

    let menzilM = 0;
    let sonAci: number | null = null;
    let kutupKirli = true;
    let eslem: Int16Array | null = null;
    let eslemAnahtar = '';
    let p360SatirSayisi = 0;
    let p360Dusen = 0;
    let p360Gecersiz = 0;
    const p360Hiz = new HizIzleyici(256);
    let p360BeklemeGecenMs = 0;
    let p360VeriGeldi = false;

    // Ping360 çizim önbellekleri (döngüde dizi/gradyan ayırmaz)
    let sonP360HalkaMenzil = -1;
    let sonP360Halkalar: readonly number[] = [];
    let p360BarGrad: CanvasGradient | null = null;
    let p360BarPalet: EkoPaletAdi | null = null;
    let p360BarY = -1;
    let p360BarYuk = -1;

    function kutupYenidenRenklendir(): void {
      for (let i = 0; i < kutupPiksel.length; i++) {
        kutupPiksel[i] = kutupDaireMaske[i]! === 1 ? aktifLut[kutupHam[i]!]! : 0;
      }
      kutupCtx.putImageData(kutupGoruntu, 0, 0);
      kutupKirli = true;
    }

    function kutupTemizle(): void {
      kutupHam.fill(0);
      for (let i = 0; i < kutupPiksel.length; i++) {
        kutupPiksel[i] = kutupDaireMaske[i]! === 1 ? aktifLut[0]! : 0;
      }
      kutupCtx.putImageData(kutupGoruntu, 0, 0);
      sonAci = null;
      menzilM = 0;
      sonP360HalkaMenzil = -1;
      sonP360Halkalar = [];
      eslemAnahtar = '';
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
      oDusenGecersiz.ayarla('0 / 0');
      oFrekans.ayarla('—');
      oDarbe.ayarla('—');
      oSesHizi.ayarla('—');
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

    // Sütun ↔ ping eşlemesi (şelale çizimi, taban izi ve imleç aynı haritayı kullanır).
    const sutunPingIndisi = new Int32Array(SELALE_GEN);
    const sutunPingNo = new Int32Array(SELALE_GEN);
    const sutunPingZamanS = new Float64Array(SELALE_GEN);
    sutunPingIndisi.fill(-1);
    sutunPingNo.fill(-1);

    // Çizim döngüsünde ayırmasız önbellekli yol tamponları ve gradyan/çentik önbellekleri.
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

    // Dondurulmuş anlık görüntü (fare hareketi ve palet/ölçek değişimi bu veriyi kullanır).
    let donukSagSutunNo = -1;
    let donukSagKenarTS = 0;
    let donukVeriYok = false;
    let donukSonIdx = -1;
    let donukSonMesafeM: number | null = null;
    let donukSonGuven = 0;
    let donukSonGecerli = false;

    let sonrakiProfilMenzilM = VARSAYILAN_PROFIL_MENZIL_M;
    let sagSutunNo = -1; // tek yönde ilerleyen sağ kenar mutlak sütun numarası
    let sagKenarTS = 0; // şelalenin sağ kenarının sim zamanı (s)
    let sonYazilanSutunNo = -1; // şelaleye yazılan son sıralı pingin mutlak sütun numarası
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

    // İmleç ve son çizim yerleşimi (fare okuması için)
    let imlecKonum: { px: number; py: number } | null = null;
    const sonDuzen = { sol: 54, selaleGen: 200, plotUst: 14, plotYuk: 160, aSol: 260, aGen: 64 };

    function p1dSutunuHazirla(kaynak: EkoGecmisHalkasi, idx: number): void {
      const n = kaynak.ornekSayisi[idx]!;
      const profilMenzil = kaynak.profilMenzilM[idx]!;
      const aracD = kaynak.aracDerinlikM[idx]!;
      // Derinlik kipinde poz (araç derinliği) yoksa o ping derinlik kipinde çizilmez.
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

    /** Tüm şelale tuvalini etkin halka tamponundan yeniden oluşturur (ölçek/pencere/palet/eşik/kazanç/çözme). */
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

    /** Yeni gelen tek Ping1D satırını şelaleye kaydırmalı işler; sağ kenar gerilemez, geç ping yalnız kendi sütununa yazılır. */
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

      // Sağ kenar ilerlediyse eski sağ kenar ile yazılacak aralığın başı arasındaki
      // sütunları temizle (halka tuvalde eski sarılmış veriler kalmasın).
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
    ): void {
      if (simNs !== null) {
        yaz(p1dCip, `${simZamani(simNs)} · ${profilBoy} örnek`);
      } else {
        yaz(p1dCip, '—');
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

    // ---- Denetim olayları ----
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
        gorunenPencereM = 0; // ilk seçimi taze hesapla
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
      aktifPalet = paletSec.value as EkoPaletAdi;
      aktifLut = paletRgbaLut(aktifPalet);
      kutupYenidenRenklendir();
      tabanHaritasi.paletAyarla(aktifPalet);
      selaleTamKirli = true;
      seritKirli = true;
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
        p1dOkumalariYaz(p1dSonSimNs, p1dSonProfilBoy, p1dSonGecerli, p1dSonMesafeM, p1dSonGuven, p1dSonAracD);
        veriBosluguGuncelle(performance.now());
        selaleTamKirli = true;
        izYolKirli = true;
        seritKirli = true;
      }
    });

    function tumunuTemizle(): void {
      kutupTemizle();
      seritTemizle();
      derinlikleriSifirla();
      p360OkumalariSifirla();
      p1dOkumalariSifirla();
    }

    b.durumDinle((bi) => {
      if (bi.durum !== 'bagli') {
        aramaOzetTemizSayac = 0;
        sonIzleme = false;
        izlemeOynuyor = false;
        sonIzlemeDurumTNs = null;
        derinlikleriSifirla();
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
          // Konuma gitme özetinin ilk çerçevesi (`izleme_surucu.cpp:434-441`, `cekirdek.cpp:4098-4116`):
          // fizik/kart/ping1d özetleri işlenmeden önce bir kez temizle.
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
      },
      25,
      () => {
        kartDerinlikM = Number.NaN;
      },
    );

    b.abone(
      'fizik/durum',
      (c) => {
        for (const g of c.yuk.govdeler) {
          if (g.tur !== 0) continue;
          const d = g.p_n[2];
          fizikDerinlikM = d !== undefined && Number.isFinite(d) ? d : Number.NaN;
          break;
        }
      },
      25,
      () => {
        fizikDerinlikM = Number.NaN;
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
          oDusenGecersiz.ayarla(`${tamsayi(p360Dusen)} / ${tamsayi(p360Gecersiz)}`, 'gecersiz-deger');
          p360Cip.title = `Son geçersiz satır: ${c.gecersiz.join(', ') || 'menzil hesaplanamadı'}`;
          return;
        }

        const simdi = performance.now();
        // Yüzeyde havada tümü sıfır ya da VALID=0 satırlar veri boşluğu sayacını sıfırlamaz.
        const gecerliVeDolu = (y.flags & 1) !== 0 && !satirBosMu(y.ornekler);
        if (gecerliVeDolu) {
          p360BeklemeGecenMs = 0;
          p360VeriGeldi = true;
          p360Hiz.ekle(simdi);
        }

        const periyot = y.ornek_periyodu * 25e-9;
        const anahtar = `${n}:${y.ornek_periyodu}:${y.ses_hizi_mps}`;
        if (anahtar !== eslemAnahtar) {
          if (Math.abs(rMax - menzilM) > 0.01) {
            kutupHam.fill(0);
            for (let i = 0; i < kutupPiksel.length; i++) {
              kutupPiksel[i] = kutupDaireMaske[i]! === 1 ? aktifLut[0]! : 0;
            }
            kutupCtx.putImageData(kutupGoruntu, 0, 0);
          }
          eslemAnahtar = anahtar;
          menzilM = rMax;
          eslem = new Int16Array(KUTUP_R);
          for (let p = 0; p < KUTUP_R; p++) {
            const r = ((p + 0.5) / KUTUP_R) * rMax;
            const i = ((4 * r) / (y.ses_hizi_mps * periyot) - 1) / 2;
            eslem[p] = Math.max(0, Math.min(n - 1, Math.round(i)));
          }
        }

        let adim = sonAci === null ? 1 : (y.aci_grad - sonAci + 400) % 400;
        if (adim === 0 || adim > 20) adim = 1;
        sonAci = y.aci_grad;
        const t0 = ((y.aci_grad - adim / 2) * 2 * Math.PI) / 400;
        const dt = (adim * 2 * Math.PI) / 400;
        let xmin = KUTUP_KENAR;
        let xmax = 0;
        let ymin = KUTUP_KENAR;
        let ymax = 0;
        for (let p = 0; p < KUTUP_R; p++) {
          const ham = y.ornekler[eslem![p]!]!;
          const v = aktifLut[ham]!;
          const alt = Math.max(1, Math.ceil(p * dt * 1.5));
          for (let a = 0; a <= alt; a++) {
            const t = t0 + (dt * a) / alt;
            const x = Math.round(KUTUP_R + p * Math.sin(t));
            const yy = Math.round(KUTUP_R - p * Math.cos(t));
            if (x < 0 || yy < 0 || x >= KUTUP_KENAR || yy >= KUTUP_KENAR) continue;
            const idx = yy * KUTUP_KENAR + x;
            if (kutupDaireMaske[idx]! === 0) continue;
            kutupHam[idx] = ham;
            kutupPiksel[idx] = v;
            if (x < xmin) xmin = x;
            if (x > xmax) xmax = x;
            if (yy < ymin) ymin = yy;
            if (yy > ymax) ymax = yy;
          }
        }
        if (xmax >= xmin) kutupCtx.putImageData(kutupGoruntu, 0, 0, xmin, ymin, xmax - xmin + 1, ymax - ymin + 1);
        kutupKirli = true;

        yaz(p360Cip, `${simZamani(c.baslik.t_ns)} · ${n} örnek`);
        oAci.ayarla(sayi((y.aci_grad * 360) / 400, 1));
        oMenzil.ayarla(sayi(rMax, 1));
        oFrekans.ayarla(tamsayi(y.frekans_khz));
        oDarbe.ayarla(tamsayi(y.darbe_suresi_us));
        oSesHizi.ayarla(tamsayi(y.ses_hizi_mps));
        oDusenGecersiz.ayarla(
          `${tamsayi(p360Dusen)} / ${tamsayi(p360Gecersiz)}`,
          p360Dusen > 0 || p360Gecersiz > 0 ? 'gecersiz-deger' : null,
        );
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
            derinlikleriSifirla();
          }
          if (izlemeMaxP1dT === null || c.baslik.t_ns > izlemeMaxP1dT) izlemeMaxP1dT = c.baslik.t_ns;
        }

        const y = c.yuk;
        const simdi = performance.now();
        const tS = saniye(c.baslik.t_ns);
        const tabanGecerli = ping1dTabanGecerli(y.mesafe_m, y.flags);
        const gecPing = Number.isFinite(sonPingTS) && tS < sonPingTS;

        // Simülatör kuralı (`sonar_kumesi.cpp:762-769, 866-885`): bu pingin profili ÖNCEKİ pingin
        // belirlediği pencereyle (ilk pingde 5,0 m) örneklenmiştir. Geç gelen ping güncel pencereyi ezmez.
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

        // Sabit halka tampona daima ekle (dondurulmuşken veri kaybolmasın).
        const idx = gecmis.ekle(tS, mesafeVal, guvenVal, aracD, profilMenzil, tabanGecerli, y.profil);

        // Profil alımı taban geçerliliğinden ayrı izlenir: profil geldiyse akış canlıdır.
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
            p1dOkumalariYaz(c.baslik.t_ns, y.profil.length, tabanGecerli, y.mesafe_m, guvenVal, aracD);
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

    // ---- Fare imleç okuması ----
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

    // ---- Ping360 çizimi ----
    function p360Ciz(): void {
      const { g, y, oran } = kanvasBoyutla(p360Kanvas);
      const ctx = p360Kanvas.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = C.zemin;
      ctx.fillRect(0, 0, g, y);
      ctx.setTransform(oran, 0, 0, oran, 0, 0);
      const G = g / oran;
      const Y = y / oran;
      if (G < 20 || Y < 20) return;

      // Kart içinde yatay/dikey ortalanmış, etiketleri kırpmayan en büyük kare.
      const yatayPay = 33;
      const dikeyPay = 21;
      const R = Math.max(36, Math.min(G / 2 - yatayPay, Y / 2 - dikeyPay));
      const cx = G / 2;
      const cy = Y / 2;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(kutup, cx - R, cy - R, 2 * R, 2 * R);

      // Kerteriz çizgileri ve dereceler
      ctx.strokeStyle = C.izgara;
      ctx.lineWidth = 1;
      ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillStyle = C.metin3;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let d = 0; d < 360; d += 30) {
        const t = (d * Math.PI) / 180;
        const sinT = Math.sin(t);
        const cosT = Math.cos(t);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + R * sinT, cy - R * cosT);
        ctx.stroke();
        ctx.fillText(d === 0 ? 'PRUVA' : `${d}°`, cx + (R + 17) * sinT, cy - (R + 11.5) * cosT);
      }

      // Menzil halkaları (menzil değişmedikçe önbellekten; döngüde dizi ayırmaz)
      if (menzilM !== sonP360HalkaMenzil) {
        sonP360HalkaMenzil = menzilM;
        sonP360Halkalar = menzilM > 0 ? menzilHalkalari(menzilM) : [];
      }
      const halkalar = sonP360Halkalar;
      if (menzilM > 0) {
        const k45 = Math.SQRT1_2;
        for (const r of halkalar) {
          const pr = (r / menzilM) * R;
          ctx.strokeStyle = 'rgba(160, 190, 210, 0.2)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, pr, 0, Math.PI * 2);
          ctx.stroke();
          const etiket = `${sayi(r, r < 1 ? 1 : 0)} m`;
          const icerde = pr > R * 0.92;
          const ex = icerde ? cx + pr * k45 - 4 : cx + pr * k45 + 3;
          const ey = icerde ? cy - pr * k45 + 6 : cy - pr * k45 - 1;
          ctx.textAlign = icerde ? 'right' : 'left';
          ctx.textBaseline = icerde ? 'top' : 'bottom';
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = C.zemin;
          ctx.strokeText(etiket, ex, ey);
          ctx.fillStyle = 'rgba(200, 215, 230, 0.78)';
          ctx.fillText(etiket, ex, ey);
        }
      }

      ctx.strokeStyle = C.izgaraGuclu;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      // Tarama çizgisi
      if (sonAci !== null) {
        const t = (sonAci * 2 * Math.PI) / 400;
        ctx.strokeStyle = C.vurgu;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + R * Math.sin(t), cy - R * Math.cos(t));
        ctx.stroke();
      }

      // Araç simgesi
      ctx.fillStyle = 'rgba(217, 225, 232, 0.9)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 7);
      ctx.lineTo(cx + 4.5, cy + 5);
      ctx.lineTo(cx - 4.5, cy + 5);
      ctx.closePath();
      ctx.fill();

      // Sol üst not
      ctx.fillStyle = C.metin3;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(G >= 420 ? 'gövde çerçevesi · pruva yukarı' : 'pruva yukarı', 10, 8);

      // Sol alt köşe: küçük ölçek / menzil notu
      const halkaAdim = halkalar.length > 0 ? halkalar[0]! : 0;
      const menzilMetin = menzilM > 0 ? `${sayi(menzilM, menzilM < 10 ? 1 : 0)} m` : '—';
      const halkaMetin = halkaAdim > 0 ? `${sayi(halkaAdim, halkaAdim < 1 ? 1 : 0)} m` : '—';
      let olcekM = halkaAdim;
      let olcekPx = olcekM > 0 && menzilM > 0 ? (olcekM / menzilM) * R : 0;
      if (olcekPx > 58) {
        olcekM = halkaAdim / 2;
        olcekPx = (olcekM / menzilM) * R;
      }
      if (olcekPx < 16 || olcekPx > 58) {
        olcekM = 0;
        olcekPx = 0;
      }
      const olcekMetin = olcekM > 0 ? `${sayi(olcekM, olcekM < 1 || olcekM % 1 !== 0 ? 1 : 0)} m` : '';
      const notGen = 112;
      const notYuk = olcekPx > 0 ? 48 : 34;
      const notX = 10;
      const notY = Y - 10 - notYuk;
      if (Y >= 120 && Math.hypot(notX + notGen - cx, notY - cy) > R + 22) {
        ctx.fillStyle = 'rgba(14, 19, 25, 0.78)';
        ctx.fillRect(notX, notY, notGen, notYuk);
        ctx.strokeStyle = C.izgara;
        ctx.lineWidth = 1;
        ctx.strokeRect(notX + 0.5, notY + 0.5, notGen, notYuk);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = C.metin3;
        ctx.fillText('MENZİL', notX + 7, notY + 6);
        ctx.textAlign = 'right';
        ctx.fillStyle = C.metin;
        ctx.fillText(menzilMetin, notX + notGen - 7, notY + 6);

        ctx.textAlign = 'left';
        ctx.fillStyle = C.metin3;
        ctx.fillText('HALKA', notX + 7, notY + 19);
        ctx.textAlign = 'right';
        ctx.fillStyle = C.metin2;
        ctx.fillText(halkaMetin, notX + notGen - 7, notY + 19);

        if (olcekPx > 0) {
          const sx = notX + 7;
          const sy = notY + notYuk - 8;
          ctx.strokeStyle = C.metin2;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(sx, sy - 3);
          ctx.lineTo(sx, sy);
          ctx.lineTo(sx + olcekPx, sy);
          ctx.lineTo(sx + olcekPx, sy - 3);
          ctx.stroke();
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = C.metin3;
          ctx.fillText(olcekMetin, sx + olcekPx + 5, sy + 2);
        }
      } else if (Y >= 100) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = C.metin3;
        ctx.fillText(menzilM > 0 ? `${menzilMetin} · halka ${halkaMetin}` : 'menzil —', 10, Y - 8);
      }

      // Sağ üst köşe: seçili palet renk çubuğu (eko şeridiyle aynı tablo)
      const barGen = 10;
      const barYuk = Math.max(72, Math.min(132, Math.round(Y * 0.36)));
      const barX = G - 44;
      const barY = 22;
      if (G >= 240 && Y >= 120 && Math.hypot(barX - 4 - cx, barY + barYuk - cy) > R + 20) {
        ctx.fillStyle = C.metin3;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText('ŞİDDET', G - 10, 8);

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

        ctx.fillStyle = C.metin3;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (const v of BAR_ETIKET_KISA) {
          const by = barY + barYuk - (v / 255) * barYuk;
          ctx.fillText(String(v), barX + barGen + 4, by);
        }
      }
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
          // Kısa boşluğu dolduran sütun: geçerli veride iz sürekliliğini korur, geçersizde kırar.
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

      // ---- 1. Şelale görüntüsü (halka sütun arabelleği, en yeni sağda) ----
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

      // ---- 2. Yatay ve dikey kılavuz çizgileri + etiketli eksen çentikleri ----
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

      // Dikey eksen (menzil / derinlik) kılavuzları ve etiketleri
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

      // Dikey eksen başlığı (A3 pencereyi taşımadığı için tahmini ölçek notu)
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

      // Yatay eksen (zaman) kılavuzları ve etiketleri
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

      // ---- 3 & 4. Önbellekli araç derinliği ve taban izi yolları (döngüde ayırma ve tekrarlı tarama yok) ----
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

      // Şelale çerçevesi
      ctx.strokeStyle = C.izgaraGuclu;
      ctx.lineWidth = 1;
      ctx.strokeRect(sol + 0.5, plotUst + 0.5, selaleGen, plotYuk);

      // ---- 5. A-kapsamı (son ping profili, sağ kenara bitişik, aynı dikey eksen) ----
      ctx.fillStyle = C.zemin;
      ctx.fillRect(aSol, plotUst, aGen, plotYuk);
      // Dikey eksen kılavuzları A-kapsamında da sürer
      for (const m of metreCentikleri) {
        if (m <= 0 || m >= gorunenPencereM) continue;
        const py = Math.round(degerdenPiksele(m, 0, gorunenPencereM, plotUst, plotYuk)) + 0.5;
        ctx.strokeStyle = C.izgara;
        ctx.beginPath();
        ctx.moveTo(aSol, py);
        ctx.lineTo(aSol + aGen, py);
        ctx.stroke();
      }
      // Orta şiddet (128) dikey kılavuzu
      const aOrtaX = Math.round(aSol + aGen * 0.5) + 0.5;
      ctx.strokeStyle = C.izgara;
      ctx.beginPath();
      ctx.moveTo(aOrtaX, plotUst);
      ctx.lineTo(aOrtaX, plotAlt);
      ctx.stroke();

      // Eşik dikey çizgisi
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

          // Dolgu + eğri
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
          ctx.fillStyle = C.akapsamDolgu;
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
          ctx.strokeStyle = C.akapsamCizgi;
          ctx.lineWidth = 1.25;
          ctx.stroke();

          // Derinlik kipinde araç çizgisi işareti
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

          // Taban tespiti yatay işareti (yalnız taban geçerliyse)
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
            // Sol kenarda küçük üçgen imi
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

      // ---- 6. Dikey renk çubuğu (0 altta → 255 üstte; ham şiddet; gradyan önbellekli) ----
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

      // ---- 7. Fare imleci çapraz çizgisi ----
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

      // (a) Akış bekleniyor mu: bağlı ve canlı koşuyor ya da kayıtta oynatılıyor.
      // Bağlantı koptuğunda, çalıştırma bittiğinde, durdurulduğunda ya da duraklatıldığında sayaçlar ilerlemez.
      const akisBekleniyor = akisBekleniyorMu(!bayat(), calismaDurum, izlemeOynuyor, DURUM_KOSUYOR, DURUM_IZLEME);
      if (akisBekleniyor) {
        p1dBeklemeGecenMs += dtMs;
        p360BeklemeGecenMs += dtMs;
      }

      // Ping1D: (a) akış beklentisi, (b) profil alımı, (c) taban geçerliliği ayrı değerlendirilir.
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

      // Ping360 veri boşluğu (AB-304 (c): veri yokken "Satır hızı" son değerde kalmaz, "—" olur)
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

      // Taban haritası rozeti: akış beklenirken hem Ping360 hem Ping1D yoksa uyarı göster
      if (akisBekleniyor && p360Bosluk.yok && p1dDurum.veriYok) {
        haritaVeriYokCip.hidden = false;
        const sn = Math.floor(Math.min(p360Bosluk.gecenS, p1dDurum.gecenS));
        yaz(haritaVeriYokCip, (p360VeriGeldi || p1dProfilGeldi) && sn >= 1 ? `VERİ YOK · ${sn} s` : 'VERİ YOK');
      } else {
        haritaVeriYokCip.hidden = true;
      }

      // Gerçek veri kesintisinde sim zamanı ilerliyorsa şelale sağa boşluk kaydırsın (sağ kenar tek yönde ilerler).
      // Kısa ping aralığı içinde sağ kenarı pingten önce ilerletmemek için kısa boşluk eşiği beklenir.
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
      if (t - sonBoslukKontrol >= 250) {
        sonBoslukKontrol = t;
        veriBosluguGuncelle(performance.now());
      }
      if (t - sonCizim < 40) return;
      sonCizim = t;
      if (kutupKirli) {
        kutupKirli = false;
        p360Ciz();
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
    boyutIzleyici.observe(p1dTuvalSar);
  },
  { icerikSinifi: 'sonar-sayfa' },
);
