// Panel 4 — Sonar (W6-sonar-birlesik): Ping360 kutupsal tarama, birikimli
// taban haritası ve Ping1D profesyonel eko şeridi (echogram + A-kapsamı +
// renk çubuğu + okuma sütunu). Yalnız gösterim: hiçbir komut göndermez;
// hedef algılama, sınıflandırma ya da izleme yapmaz.
//
// Ping360 menzili A3 §3.4 formülüyle hesaplanır:
//   r_i = c · (2i + 1) · ornek_periyodu · 25 ns / 4,  c = ses_hizi_mps.
// Ping1D yükü (`yuk_ping1d`) profilin menzil penceresini taşımaz; eko şeridi
// profil menzilini A5 varsayılan otomatik menzil çarpanı (1,5× dibe mesafe)
// ile kestirir (`tahminiProfilMenzili`).

import { BAYRAK, kayittanMi } from '../a3/cerceve';
import { YUKLER } from '../a3/katalog';
import { saniye, sayi, simZamani, tamsayi } from '../ortak/bicim';
import { el, kanvasBoyutla, kart, renk, yaz } from '../ortak/dom';
import { panelBaslat } from '../ortak/kabuk';
import { kaynakIsareti } from '../ortak/kaynak';
import {
  degerdenPiksele,
  EkoGecmisHalkasi,
  eksenCentikAdimi,
  eksenCentikleri,
  ekoSiddetUygula,
  GUVEN_DUSUK_ESIGI,
  otomatikMenzilPenceresi,
  PALET_ADLARI,
  paletRgbaLut,
  paletRgbTablosu,
  pikseldenDegere,
  ping1dTabanGecerli,
  profilOrnekIndisi,
  satirBosMu,
  tahminiProfilMenzili,
  VARSAYILAN_PROFIL_MENZIL_M,
  veriBosluguOlcutu,
  zamanCentikAdimi,
  type EkoOlcekKipi,
  type EkoPaletAdi,
  type MenzilPencereSecenegi,
  type ZamanPenceresiS,
} from './sonar-eko-hesap';
import { kur as tabanHaritasiKur } from './sonar-harita';
import { menzilHalkalari, ping360Menzil } from './sonar-hesap';

const KUTUP_R = 400; // Ping360 kutupsal görüntü yarıçapı (piksel, iç arabellek)
const KUTUP_KENAR = KUTUP_R * 2;
const SELALE_GEN = 900; // Şelale iç tuval genişliği (sütun)
const SELALE_YUK = 256; // Şelale iç tuval yüksekliği (satır)
const GERI_SARMA_ESIGI_NS = 500_000_000n;

/** `calistirma/durum.durum` enum değerleri (A3 Tablo 4.7a; katalogdan). */
const DURUM_KODU = (ad: string): number => {
  const a = YUKLER.yuk_calistirma_durum.find((x) => x.ad === 'durum') as unknown as { degerler: Record<number, string> };
  const k = Object.entries(a.degerler).find(([, v]) => v === ad);
  return k === undefined ? -1 : Number(k[0]);
};
const DURUM_KOSUYOR = DURUM_KODU('kosuyor');
const DURUM_DURAKLATILDI = DURUM_KODU('duraklatildi');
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
  ({ baglanti: b, icerik }) => {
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
    let duraklamaBasMs: number | null = null;
    let simTNs = 0n;
    let simTS = 0;
    let simTAlindi = false;
    let sonRun: string | null = null;
    let sonIzleme = false;
    let izlemeMaxP360T: bigint | null = null;
    let izlemeMaxP1dT: bigint | null = null;

    let kartDerinlikM = Number.NaN;
    let fizikDerinlikM = Number.NaN;
    const etkinAracDerinlikM = (): number =>
      Number.isFinite(kartDerinlikM) ? kartDerinlikM : Number.isFinite(fizikDerinlikM) ? fizikDerinlikM : Number.NaN;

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
    let p360SonVeriMs: number | null = null;
    let p360SonSimNs: bigint | null = null;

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
      eslemAnahtar = '';
      p360SatirSayisi = 0;
      p360Dusen = 0;
      p360Gecersiz = 0;
      p360Hiz.temizle();
      p360SonVeriMs = null;
      p360SonSimNs = null;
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

    let olcekKipi: EkoOlcekKipi = 'menzil';
    let pencereSecenegi: MenzilPencereSecenegi = 'oto';
    let gorunenPencereM = VARSAYILAN_PROFIL_MENZIL_M;
    let zamanPenceresiS: ZamanPenceresiS = 60;
    let kazanc = 1.0;
    let esik = 0;
    let donduruldu = false;

    let sonProfilMenzilM = VARSAYILAN_PROFIL_MENZIL_M;
    let sonSutunNo = -1; // mutlak sütun numarası (Math.floor(tS / dtSutun))
    let sagKenarTS = 0; // şelalenin sağ kenarının sim zamanı (s)
    let sonPingTS = Number.NaN;
    let selaleTamKirli = true;
    let seritKirli = true;

    const p1dHiz = new HizIzleyici(256);
    let p1dSonVeriMs: number | null = null;
    let p1dSonSimNs: bigint | null = null;
    let p1dVeriYok = true;
    let p1dSonMesafeM: number | null = null;
    let p1dSonGuven = 0;
    let p1dSonGecerli = false;

    // İmleç ve son çizim yerleşimi (fare okuması için)
    let imlecKonum: { px: number; py: number } | null = null;
    const sonDuzen = { sol: 50, selaleGen: 200, plotUst: 12, plotYuk: 160, aSol: 260, aGen: 64 };

    function p1dBoslukEsigiS(): number {
      const aralikS = p1dHiz.medyanAralikMs() / 1000;
      return aralikS > 0 ? Math.max(0.6, Math.min(4.0, aralikS * 4)) : 1.0;
    }

    function p1dSutunuHazirla(idx: number): void {
      const n = gecmis.ornekSayisi[idx]!;
      const profilMenzil = gecmis.profilMenzilM[idx]!;
      const aracD = gecmis.aracDerinlikM[idx]!;
      const tabanOfset = idx * gecmis.azamiOrnek;
      const dOfset = olcekKipi === 'derinlik' && Number.isFinite(aracD) ? aracD : 0;

      for (let r = 0; r < SELALE_YUK; r++) {
        const yM = ((r + 0.5) / SELALE_YUK) * gorunenPencereM;
        const menzil = yM - dOfset;
        const oi = profilOrnekIndisi(menzil, profilMenzil, n);
        if (oi < 0) {
          sutunPiksel[r] = ZEMIN_U32;
          continue;
        }
        const siddet = ekoSiddetUygula(gecmis.profiller[tabanOfset + oi]!, esik, kazanc);
        sutunPiksel[r] = siddet < 0 ? ZEMIN_U32 : aktifLut[siddet]!;
      }
    }

    function sutunSil(sutunNo: number): void {
      const k = ((sutunNo % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
      selaleCtx.fillStyle = C.zemin;
      selaleCtx.fillRect(k, 0, 1, SELALE_YUK);
    }

    function sutunYaz(sutunNo: number): void {
      const k = ((sutunNo % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
      selaleCtx.putImageData(sutunGoruntu, k, 0);
    }

    /** Tüm şelale tuvalini sabit halka tamponundan yeniden oluşturur (ölçek/pencere/palet/eşik/kazanç değişimi). */
    function selaleTamYenidenCiz(): void {
      tamPiksel.fill(ZEMIN_U32);
      const dtSutun = zamanPenceresiS / SELALE_GEN;
      if (gecmis.boyut === 0) {
        sonSutunNo = -1;
        selaleCtx.putImageData(tamGoruntu, 0, 0);
        selaleTamKirli = false;
        return;
      }

      const hedefSagTS = Math.max(sagKenarTS, gecmis.zamanS[gecmis.sonDizin()]!);
      const sagSutun = Math.floor(hedefSagTS / dtSutun);
      const solSutun = sagSutun - SELALE_GEN + 1;
      const boslukEsigi = p1dBoslukEsigiS();

      let oncekiCol = -1;
      let oncekiT = Number.NaN;
      for (let sira = 0; sira < gecmis.boyut; sira++) {
        const idx = gecmis.dizin(sira);
        const t = gecmis.zamanS[idx]!;
        if (t > hedefSagTS + 1e-6) break;
        const col = Math.floor(t / dtSutun);
        if (col < solSutun) {
          oncekiCol = col;
          oncekiT = t;
          continue;
        }
        p1dSutunuHazirla(idx);
        const surekli = Number.isFinite(oncekiT) && t - oncekiT <= boslukEsigi && col > oncekiCol;
        const basCol = surekli ? Math.max(solSutun, oncekiCol + 1, col - 12) : col;
        for (let c = basCol; c <= col; c++) {
          const k = ((c % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
          for (let r = 0; r < SELALE_YUK; r++) {
            tamPiksel[r * SELALE_GEN + k] = sutunPiksel[r]!;
          }
        }
        oncekiCol = col;
        oncekiT = t;
      }

      sonSutunNo = sagSutun;
      sagKenarTS = hedefSagTS;
      selaleCtx.putImageData(tamGoruntu, 0, 0);
      selaleTamKirli = false;
    }

    /** Yeni gelen tek Ping1D satırını şelaleye kaydırmalı olarak işler (tam yeniden çizim yok). */
    function selaleArtirimliEkle(idx: number, tS: number): void {
      const dtSutun = zamanPenceresiS / SELALE_GEN;
      const yeniSutun = Math.floor(tS / dtSutun);

      if (sonSutunNo < 0 || yeniSutun < sonSutunNo || yeniSutun - sonSutunNo >= SELALE_GEN) {
        sagKenarTS = tS;
        selaleTamKirli = true;
        return;
      }

      const boslukEsigi = p1dBoslukEsigiS();
      const dtPing = Number.isFinite(sonPingTS) ? tS - sonPingTS : Number.POSITIVE_INFINITY;
      const surekli = dtPing >= 0 && dtPing <= boslukEsigi;

      p1dSutunuHazirla(idx);
      if (yeniSutun === sonSutunNo) {
        sutunYaz(yeniSutun);
      } else if (surekli) {
        const doldurBas = Math.max(sonSutunNo + 1, yeniSutun - 12);
        for (let c = sonSutunNo + 1; c < doldurBas; c++) sutunSil(c);
        for (let c = doldurBas; c <= yeniSutun; c++) sutunYaz(c);
      } else {
        for (let c = sonSutunNo + 1; c < yeniSutun; c++) sutunSil(c);
        sutunYaz(yeniSutun);
      }
      sonSutunNo = yeniSutun;
      sagKenarTS = tS;
    }

    function seritTemizle(): void {
      gecmis.temizle();
      tamPiksel.fill(ZEMIN_U32);
      selaleCtx.putImageData(tamGoruntu, 0, 0);
      sonSutunNo = -1;
      sagKenarTS = 0;
      sonPingTS = Number.NaN;
      sonProfilMenzilM = VARSAYILAN_PROFIL_MENZIL_M;
      if (pencereSecenegi === 'oto') gorunenPencereM = VARSAYILAN_PROFIL_MENZIL_M;
      p1dHiz.temizle();
      p1dSonVeriMs = null;
      p1dSonSimNs = null;
      p1dSonMesafeM = null;
      p1dSonGuven = 0;
      p1dSonGecerli = false;
      izlemeMaxP1dT = null;
      selaleTamKirli = false;
      seritKirli = true;
    }

    function p1dOkumalariSifirla(): void {
      yaz(p1dCip, '—');
      yaz(heroMesafeSayi, '—');
      heroMesafeSayi.classList.add('yok');
      yaz(heroTabanDeger, '—');
      heroTabanDeger.classList.add('yok');
      yaz(heroAracDerinlik, 'araç — m');
      guvenDolgu.style.width = '0%';
      yaz(guvenSayi, '—');
      guvenSayi.classList.add('yok');
      oPingHizi.ayarla('—');
    }

    function pencereGuncelle(): void {
      if (pencereSecenegi !== 'oto') {
        if (gorunenPencereM !== pencereSecenegi) {
          gorunenPencereM = pencereSecenegi;
          selaleTamKirli = true;
          seritKirli = true;
        }
        return;
      }
      const basTS = Math.max(0, sagKenarTS - zamanPenceresiS);
      const azami = gecmis.pencereAzamiM(basTS, olcekKipi);
      const yeni = otomatikMenzilPenceresi(azami, gorunenPencereM);
      if (yeni !== gorunenPencereM) {
        gorunenPencereM = yeni;
        selaleTamKirli = true;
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
      seritKirli = true;
    });

    zamanSec.addEventListener('change', () => {
      zamanPenceresiS = Number(zamanSec.value) as ZamanPenceresiS;
      pencereGuncelle();
      selaleTamKirli = true;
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
      donduruldu = !donduruldu;
      dondurBtn.setAttribute('aria-pressed', String(donduruldu));
      p1dDondurCip.hidden = !donduruldu;
      if (!donduruldu) {
        if (gecmis.boyut > 0) {
          sagKenarTS = Math.max(simTS, gecmis.zamanS[gecmis.sonDizin()]!);
        }
        pencereGuncelle();
        selaleTamKirli = true;
        seritKirli = true;
      }
    });

    // ---- Kanal abonelikleri ----
    b.abone('calistirma/durum', (c) => {
      simTNs = c.baslik.t_ns;
      simTS = saniye(c.baslik.t_ns);
      simTAlindi = true;

      const oncekiDurum = calismaDurum;
      calismaDurum = c.gecersiz.includes('durum') ? -1 : c.yuk.durum;
      if (calismaDurum === DURUM_DURAKLATILDI && oncekiDurum !== DURUM_DURAKLATILDI) {
        duraklamaBasMs = performance.now();
      } else if (calismaDurum !== DURUM_DURAKLATILDI && duraklamaBasMs !== null) {
        const duraklamaSure = performance.now() - duraklamaBasMs;
        duraklamaBasMs = null;
        if (p1dSonVeriMs !== null) p1dSonVeriMs += duraklamaSure;
        if (p360SonVeriMs !== null) p360SonVeriMs += duraklamaSure;
      }

      const izlemede = !kayittanMi(c) && calismaDurum === DURUM_IZLEME;
      if (izlemede !== sonIzleme) {
        sonIzleme = izlemede;
        kutupTemizle();
        seritTemizle();
        p360OkumalariSifirla();
        p1dOkumalariSifirla();
      }

      if (sonRun === null) {
        sonRun = c.yuk.run_id;
        return;
      }
      if (c.yuk.run_id !== sonRun) {
        sonRun = c.yuk.run_id;
        kutupTemizle();
        seritTemizle();
        p360OkumalariSifirla();
        p1dOkumalariSifirla();
      }
    });

    b.olaylar((o) => {
      if (o.kaynak_kayit || o.gecmisten) return;
      if (o.tur === 'izleme_durumu' && o.ayrinti !== null) {
        const islem = o.ayrinti['islem'];
        if (islem === 'arandi' || islem === 'basladi' || islem === 'bitti') {
          kutupTemizle();
          seritTemizle();
          p360OkumalariSifirla();
          p1dOkumalariSifirla();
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
          p360SonVeriMs = simdi;
          p360SonSimNs = c.baslik.t_ns;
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
          }
          if (izlemeMaxP1dT === null || c.baslik.t_ns > izlemeMaxP1dT) izlemeMaxP1dT = c.baslik.t_ns;
        }

        const y = c.yuk;
        const simdi = performance.now();
        const tS = saniye(c.baslik.t_ns);
        const tabanGecerli = ping1dTabanGecerli(y.mesafe_m, y.flags);
        const profilMenzil = tahminiProfilMenzili(tabanGecerli ? y.mesafe_m : null, sonProfilMenzilM);
        if (tabanGecerli) sonProfilMenzilM = profilMenzil;

        const aracD = etkinAracDerinlikM();
        const mesafeVal = tabanGecerli && y.mesafe_m !== null ? y.mesafe_m : Number.NaN;
        const guvenVal = Number.isFinite(y.guven) ? Math.max(0, Math.min(1, y.guven)) : 0;

        // Sabit halka tampona daima ekle (dondurulmuşken veri kaybolmasın).
        const idx = gecmis.ekle(tS, mesafeVal, guvenVal, aracD, profilMenzil, tabanGecerli, y.profil);

        if (tabanGecerli) {
          p1dSonVeriMs = simdi;
          p1dSonSimNs = c.baslik.t_ns;
          p1dHiz.ekle(simdi);
        }

        p1dSonMesafeM = tabanGecerli ? y.mesafe_m : null;
        p1dSonGuven = tabanGecerli ? guvenVal : 0;
        p1dSonGecerli = tabanGecerli;

        if (!donduruldu) {
          const oncekiPencere = gorunenPencereM;
          if (pencereSecenegi === 'oto') {
            const basTS = Math.max(0, tS - zamanPenceresiS);
            const azami = gecmis.pencereAzamiM(basTS, olcekKipi);
            gorunenPencereM = otomatikMenzilPenceresi(azami, gorunenPencereM);
          }
          if (gorunenPencereM !== oncekiPencere) {
            sagKenarTS = tS;
            selaleTamKirli = true;
          } else {
            selaleArtirimliEkle(idx, tS);
          }
          sonPingTS = tS;
          seritKirli = true;
        } else {
          sonPingTS = tS;
        }

        yaz(p1dCip, `${simZamani(c.baslik.t_ns)} · ${y.profil.length} örnek`);

        // Okuma sütunu anlık değerleri
        if (tabanGecerli && y.mesafe_m !== null) {
          yaz(heroMesafeSayi, sayi(y.mesafe_m, 2));
          heroMesafeSayi.classList.remove('yok');
          if (Number.isFinite(aracD)) {
            yaz(heroTabanDeger, sayi(aracD + y.mesafe_m, 2));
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
      const geriS = ((sol + selaleGen - px) / selaleGen) * zamanPenceresiS;
      const tHedefS = sagKenarTS - geriS;
      const yM = pikseldenDegere(py, 0, gorunenPencereM, plotUst, plotYuk);

      let siddetMetni = '—';
      if (gecmis.boyut > 0 && sonSutunNo >= 0) {
        const dtSutun = zamanPenceresiS / SELALE_GEN;
        const aramaFarki = Math.max(dtSutun * 2, p1dBoslukEsigiS() * 0.5);
        const idx = gecmis.enYakinDizin(tHedefS, aramaFarki);
        if (idx >= 0) {
          const aracD = gecmis.aracDerinlikM[idx]!;
          const menzil = olcekKipi === 'derinlik' && Number.isFinite(aracD) ? yM - aracD : yM;
          const oi = profilOrnekIndisi(menzil, gecmis.profilMenzilM[idx]!, gecmis.ornekSayisi[idx]!);
          if (oi >= 0) {
            siddetMetni = tamsayi(gecmis.profiller[idx * gecmis.azamiOrnek + oi]!);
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

      // Menzil halkaları
      const halkalar = menzilM > 0 ? menzilHalkalari(menzilM) : [];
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

        const rgbTablo = paletRgbTablosu(aktifPalet);
        const grad = ctx.createLinearGradient(0, barY + barYuk, 0, barY);
        for (let i = 0; i <= 16; i++) {
          const frac = i / 16;
          const c = rgbTablo[Math.round(frac * 255)]!;
          grad.addColorStop(frac, `rgb(${c.r},${c.g},${c.b})`);
        }
        ctx.fillStyle = grad;
        ctx.fillRect(barX, barY, barGen, barYuk);
        ctx.strokeStyle = C.izgaraGuclu;
        ctx.lineWidth = 1;
        ctx.strokeRect(barX + 0.5, barY + 0.5, barGen, barYuk);

        ctx.fillStyle = C.metin3;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (const v of [255, 128, 0]) {
          const by = barY + barYuk - (v / 255) * barYuk;
          ctx.fillText(String(v), barX + barGen + 4, by);
        }
      }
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

      // ---- 1. Şelale görüntüsü (halka sütun arabelleği, en yeni sağda) ----
      if (sonSutunNo >= 0) {
        const k = ((sonSutunNo % SELALE_GEN) + SELALE_GEN) % SELALE_GEN;
        const solParca = SELALE_GEN - (k + 1);
        const px = selaleGen / SELALE_GEN;
        ctx.imageSmoothingEnabled = false;
        if (solParca > 0) {
          ctx.drawImage(selaleKanvas, k + 1, 0, solParca, SELALE_YUK, sol, plotUst, solParca * px, plotYuk);
        }
        ctx.drawImage(selaleKanvas, 0, 0, k + 1, SELALE_YUK, sol + solParca * px, plotUst, (k + 1) * px, plotYuk);
      }

      // ---- 2. Yatay ve dikey kılavuz çizgileri + etiketli eksen çentikleri ----
      const metreAdim = eksenCentikAdimi(gorunenPencereM, plotYuk < 150 ? 4 : 5);
      const metreCentikleri = eksenCentikleri(0, gorunenPencereM, metreAdim);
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

      // Dikey eksen başlığı
      ctx.save();
      ctx.translate(12, plotUst + plotYuk / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.metin3;
      ctx.fillText(olcekKipi === 'derinlik' ? 'Derinlik (m)' : 'Menzil (m)', 0, 0);
      ctx.restore();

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

      // ---- 3. Derinlik kipinde araç derinliği çizgisi ----
      const solTS = sagKenarTS - zamanPenceresiS;
      const boslukEsigi = p1dBoslukEsigiS();

      ctx.save();
      ctx.beginPath();
      ctx.rect(sol, plotUst, selaleGen, plotYuk);
      ctx.clip();

      if (olcekKipi === 'derinlik' && gecmis.boyut > 0 && sonSutunNo >= 0) {
        ctx.strokeStyle = C.aracCizgi;
        ctx.lineWidth = 1.15;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        let basladi = false;
        let oncekiT = Number.NaN;
        let sonAracY = Number.NaN;
        for (let sira = 0; sira < gecmis.boyut; sira++) {
          const idx = gecmis.dizin(sira);
          const t = gecmis.zamanS[idx]!;
          if (t < solTS || t > sagKenarTS + 1e-6) continue;
          const d = gecmis.aracDerinlikM[idx]!;
          if (!Number.isFinite(d) || (Number.isFinite(oncekiT) && t - oncekiT > boslukEsigi)) {
            basladi = false;
          }
          if (!Number.isFinite(d)) continue;
          const px = sol + ((t - solTS) / zamanPenceresiS) * selaleGen;
          const py = degerdenPiksele(d, 0, gorunenPencereM, plotUst, plotYuk);
          if (!basladi) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
          basladi = true;
          oncekiT = t;
          sonAracY = py;
        }
        ctx.stroke();
        ctx.setLineDash([]);
        if (Number.isFinite(sonAracY) && sonAracY > plotUst + 8 && sonAracY < plotAlt - 6) {
          ctx.fillStyle = C.aracCizgi;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'bottom';
          ctx.fillText('araç', sol + selaleGen - 4, sonAracY - 2);
        }
      }

      // ---- 4. Taban izi (şelalenin üstüne bindirilir; düşük güvende kesikli/soluk) ----
      if (gecmis.boyut > 0 && sonSutunNo >= 0) {
        const tabanCiz = (dusukGuvenPass: boolean): void => {
          // Önce gölge (yüksek kontrast), sonra parlak taban çizgisi
          const turlar = dusukGuvenPass
            ? [{ stil: C.tabanDusuk, kalinlik: 1.4, kesik: [4, 4] as number[] }]
            : [
                { stil: C.tabanGolge, kalinlik: 3.0, kesik: [] as number[] },
                { stil: C.tabanIzi, kalinlik: 1.6, kesik: [] as number[] },
              ];
          for (const tur of turlar) {
            ctx.strokeStyle = tur.stil;
            ctx.lineWidth = tur.kalinlik;
            ctx.setLineDash(tur.kesik);
            ctx.beginPath();
            let basladi = false;
            let oncekiT = Number.NaN;
            for (let sira = 0; sira < gecmis.boyut; sira++) {
              const idx = gecmis.dizin(sira);
              const t = gecmis.zamanS[idx]!;
              if (t < solTS || t > sagKenarTS + 1e-6) continue;
              const gecerli = gecmis.gecerli[idx]! === 1;
              const m = gecmis.mesafeM[idx]!;
              const guv = gecmis.guven[idx]!;
              const dusuk = guv < GUVEN_DUSUK_ESIGI;
              const bosluk = Number.isFinite(oncekiT) && t - oncekiT > boslukEsigi;
              if (!gecerli || !Number.isFinite(m) || dusuk !== dusukGuvenPass || bosluk) {
                basladi = false;
                if (gecerli && Number.isFinite(m)) oncekiT = t;
                else oncekiT = Number.NaN;
                if (!gecerli || !Number.isFinite(m) || dusuk !== dusukGuvenPass) continue;
              }
              const aracD = gecmis.aracDerinlikM[idx]!;
              const yDeger = olcekKipi === 'derinlik' && Number.isFinite(aracD) ? aracD + m : m;
              const px = sol + ((t - solTS) / zamanPenceresiS) * selaleGen;
              const py = degerdenPiksele(yDeger, 0, gorunenPencereM, plotUst, plotYuk);
              if (!basladi) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
              basladi = true;
              oncekiT = t;
            }
            ctx.stroke();
          }
          ctx.setLineDash([]);
        };
        tabanCiz(false);
        tabanCiz(true);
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
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(ex, plotUst);
        ctx.lineTo(ex, plotAlt);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (gecmis.boyut > 0 && !p1dVeriYok) {
        const sonIdx = gecmis.sonDizin();
        const n = gecmis.ornekSayisi[sonIdx]!;
        const profilMenzil = gecmis.profilMenzilM[sonIdx]!;
        const aracD = gecmis.aracDerinlikM[sonIdx]!;
        const dOfset = olcekKipi === 'derinlik' && Number.isFinite(aracD) ? aracD : 0;
        const tabanOfset = sonIdx * gecmis.azamiOrnek;

        if (n > 0) {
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
            const ham = gecmis.profiller[tabanOfset + i]!;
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
            const ham = gecmis.profiller[tabanOfset + i]!;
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
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(aSol, ay);
            ctx.lineTo(aSol + aGen, ay);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // Taban tespiti yatay işareti
          if (p1dSonGecerli && p1dSonMesafeM !== null) {
            const tDeger = olcekKipi === 'derinlik' && Number.isFinite(aracD) ? aracD + p1dSonMesafeM : p1dSonMesafeM;
            const ty = degerdenPiksele(tDeger, 0, gorunenPencereM, plotUst, plotYuk);
            const dusuk = p1dSonGuven < GUVEN_DUSUK_ESIGI;
            ctx.strokeStyle = dusuk ? C.tabanDusuk : C.tabanIzi;
            ctx.lineWidth = 1.5;
            if (dusuk) ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(aSol, ty);
            ctx.lineTo(aSol + aGen, ty);
            ctx.stroke();
            ctx.setLineDash([]);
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

      // ---- 6. Dikey renk çubuğu (0 altta → 255 üstte; ham şiddet) ----
      const rgbTablo = paletRgbTablosu(aktifPalet);
      const grad = ctx.createLinearGradient(0, plotAlt, 0, plotUst);
      for (let i = 0; i <= 16; i++) {
        const frac = i / 16;
        const c = rgbTablo[Math.round(frac * 255)]!;
        grad.addColorStop(frac, `rgb(${c.r},${c.g},${c.b})`);
      }
      ctx.fillStyle = grad;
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

      const barEtiketler = plotYuk >= 150 ? [255, 192, 128, 64, 0] : [255, 128, 0];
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
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(xK, plotUst);
          ctx.lineTo(xK, plotAlt);
          ctx.moveTo(sol, yK);
          ctx.lineTo(aSol + aGen, yK);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    // ---- Veri boşluğu ("VERİ YOK · n s") ve hız güncellemesi ----
    function veriBosluguGuncelle(simdiMs: number): void {
      if (calismaDurum === DURUM_DURAKLATILDI) return;

      const etkinZaman = (sonMs: number | null, sonSim: bigint | null): number => {
        if (sonMs === null) return simdiMs;
        const duvarGecen = Math.max(0, simdiMs - sonMs);
        let simGecen = 0;
        if (calismaDurum === DURUM_KOSUYOR && simTAlindi && sonSim !== null && simTNs >= sonSim) {
          simGecen = Number(simTNs - sonSim) / 1e6;
        }
        return sonMs + Math.max(duvarGecen, simGecen);
      };

      // Ping1D veri boşluğu
      const p1dSimdi = etkinZaman(p1dSonVeriMs, p1dSonSimNs);
      const p1dBosluk = veriBosluguOlcutu(p1dSonVeriMs, p1dSimdi, p1dHiz.medyanAralikMs());
      if (p1dBosluk.yok !== p1dVeriYok) {
        p1dVeriYok = p1dBosluk.yok;
        seritKirli = true;
      }
      if (p1dBosluk.yok) {
        p1dVeriYokCip.hidden = false;
        const sn = Math.floor(p1dBosluk.gecenS);
        yaz(p1dVeriYokCip, p1dSonVeriMs !== null && sn >= 1 ? `VERİ YOK · ${sn} s` : 'VERİ YOK');
        p1dOkumaBlok.classList.add('veri-yok-soluk');
        oPingHizi.ayarla('—');
      } else {
        p1dVeriYokCip.hidden = true;
        p1dOkumaBlok.classList.remove('veri-yok-soluk');
        const hz = p1dHiz.hizHz(simdiMs);
        oPingHizi.ayarla(hz > 0 ? sayi(hz, 1) : '—');
      }

      // Ping360 veri boşluğu (AB-304 (c): veri yokken "Satır hızı" son değerde kalmaz, "—" olur)
      const p360Simdi = etkinZaman(p360SonVeriMs, p360SonSimNs);
      const p360Bosluk = veriBosluguOlcutu(p360SonVeriMs, p360Simdi, p360Hiz.medyanAralikMs());
      if (p360Bosluk.yok) {
        p360VeriYokCip.hidden = false;
        const sn = Math.floor(p360Bosluk.gecenS);
        const etiket = p360SonVeriMs !== null && sn >= 1 ? `VERİ YOK · ${sn} s` : 'VERİ YOK';
        yaz(p360VeriYokCip, etiket);
        p360OkumaBlok.classList.add('veri-yok-soluk');
        oSatirHizi.ayarla('—');
      } else {
        p360VeriYokCip.hidden = true;
        p360OkumaBlok.classList.remove('veri-yok-soluk');
        const hz = p360Hiz.hizHz(simdiMs);
        oSatirHizi.ayarla(hz > 0 ? sayi(hz, 1) : '—');
        oSatirHizi.kok.title = `toplam ${tamsayi(p360SatirSayisi)} satır`;
      }

      // Taban haritası rozeti: hem Ping360 hem Ping1D yoksa uyarı göster
      if (p360Bosluk.yok && p1dBosluk.yok) {
        haritaVeriYokCip.hidden = false;
        const sn = Math.floor(Math.min(p360Bosluk.gecenS, p1dBosluk.gecenS));
        yaz(haritaVeriYokCip, (p360SonVeriMs !== null || p1dSonVeriMs !== null) && sn >= 1 ? `VERİ YOK · ${sn} s` : 'VERİ YOK');
      } else {
        haritaVeriYokCip.hidden = true;
      }

      // Veri kesildiğinde sim zamanı ilerliyorsa şelale sağa boşluk kaydırsın
      if (
        !donduruldu &&
        calismaDurum === DURUM_KOSUYOR &&
        simTAlindi &&
        sonSutunNo >= 0 &&
        simTS > sagKenarTS + 0.05
      ) {
        const dtSutun = zamanPenceresiS / SELALE_GEN;
        const hedefSutun = Math.floor(simTS / dtSutun);
        if (hedefSutun > sonSutunNo) {
          const temizleSayi = Math.min(SELALE_GEN, hedefSutun - sonSutunNo);
          for (let i = 1; i <= temizleSayi; i++) sutunSil(sonSutunNo + i);
          sonSutunNo = hedefSutun;
          sagKenarTS = simTS;
          seritKirli = true;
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
