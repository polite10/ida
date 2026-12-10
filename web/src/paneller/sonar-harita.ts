// Panel 11 — Sonar haritası (yalnız gösterim; komut göndermez).
//
// Ping360 taramalı sonar satırlarını araç konumuna ve pruva açısına göre
// kuzey-yukarı sabit bellekli bir NED ızgarasında biriktirir; Ping1D tek ışınlı
// sonarın dibe mesafe ölçümünden iz boyunca taban derinliğini gösterir.
//
// Hedef algılama, sınıflandırma, izleme ya da eğik menzil düzeltmesi yapılmaz:
// yalnız ham sonar şiddeti konuma göre biriktirilir.
//
// Zaman eşlemesi:
// - `sonar/ping360` ve `sonar/ping1d`: başlıktaki `t_ns` (darbe gönderim anı; A3-K26).
// - `fizik/durum`: başlıktaki `t_ns` (ölçüm zamanı; A3-K26).
// - `kart/durum`: yükteki `kart_t_ns` (kestirimin ait olduğu ölçüm zamanı; grafik.ts ile aynı).

import { kayittanMi } from '../a3/cerceve';
import { YUKLER } from '../a3/katalog';
import { siraYeni } from '../a3/sira';
import { euler, sayi, simZamani, tamsayi } from '../ortak/bicim';
import { el, kanvasBoyutla, kart, okuma, renk, yaz } from '../ortak/dom';
import { panelBaslat } from '../ortak/kabuk';
import { kaynakIsareti } from '../ortak/kaynak';
import {
  derinlikPaleti,
  goruntuSiddeti,
  izgaraSinirlari,
  KonumTamponu,
  nedHucreIndisi,
  Ping360BeklemeKuyrugu,
  ping360Menzil,
  rgbaCss,
  SonarIzgara,
  sonarPaleti,
  tabanDerinligi,
  TabanDerinlikIzi,
  VARSAYILAN_HUCRE_BOYU_M,
  VARSAYILAN_IZGARA_KENAR,
  type BirlestirmeModu,
  type KirliBolge,
  type KirliBolgeYazilabilir,
  type KonumCikti,
} from './sonar-harita-hesap';

type KonumKaynagi = 'kestirim' | 'gercek';
type KanalKaynakDurumu = 'canli' | 'kayittan' | 'yok' | null;

interface YolNoktasi {
  readonly no: number;
  readonly n: number;
  readonly e: number;
  readonly d: number;
}

interface AracKonumu {
  readonly n: number;
  readonly e: number;
  readonly d: number;
  readonly yon: number;
}

/** `calistirma/durum.durum` = izleme (A3 Tablo 4.7a; katalogdan). */
const DURUM_IZLEME: number = (() => {
  const a = YUKLER.yuk_calistirma_durum.find((x) => x.ad === 'durum') as unknown as { degerler: Record<number, string> };
  const k = Object.entries(a.degerler).find(([, ad]) => ad === 'izleme');
  return k === undefined ? -1 : Number(k[0]);
})();

/**
 * Kayıttan izlemede `izleme_durumu` (`islem = "arandi"`) olayı dışında yedek geri sarma ölçütü:
 * kanal zamanı görülen en büyük kayıt zamanından bundan fazla geriye giderse harita sıfırlanır (0,5 s).
 */
const GERI_SARMA_ESIGI_NS = 500_000_000n;
/** Boş ızgara, ilk sonar satırında araç merkezden bu mesafeden uzaksa araca taşınır (m). */
const MERKEZ_KAYDIRMA_ESIGI_M = 20;

const SONAR_LUT = sonarPaleti();
const DERINLIK_LUT = derinlikPaleti();
/** Çizim döngüsünde dize ayırmamak için önceden hazırlanmış 256'lık Ping1D CSS renk tablosu. */
const DERINLIK_CSS: readonly string[] = Array.from(DERINLIK_LUT, (v) => rgbaCss(v));

function paletGradyani(lut: Uint32Array): string {
  const duraklar: string[] = [];
  for (let i = 0; i <= 8; i++) {
    const v = lut[Math.round((i / 8) * 255)]!;
    duraklar.push(`${rgbaCss(v)} ${(i / 8) * 100}%`);
  }
  return `linear-gradient(90deg, ${duraklar.join(',')})`;
}

function guzelAdim(hamMetre: number): number {
  if (!Number.isFinite(hamMetre) || hamMetre <= 0) return 1;
  const us = Math.pow(10, Math.floor(Math.log10(hamMetre)));
  const k = hamMetre / us;
  return (k < 1.5 ? 1 : k < 3.5 ? 2 : k < 7.5 ? 5 : 10) * us;
}

/** Sabit bellekli araç izi halka tamponu (döngüde dizi ayırmaz). */
class AracIzi {
  readonly kapasite: number;
  readonly kuzey: Float64Array;
  readonly dogu: Float64Array;
  private yaz = 0;
  private adet = 0;
  private sonN = Number.NaN;
  private sonE = Number.NaN;

  constructor(kapasite = 8192) {
    this.kapasite = kapasite;
    this.kuzey = new Float64Array(kapasite);
    this.dogu = new Float64Array(kapasite);
  }

  get boyut(): number {
    return this.adet;
  }

  temizle(): void {
    this.yaz = 0;
    this.adet = 0;
    this.sonN = Number.NaN;
    this.sonE = Number.NaN;
  }

  ekle(n: number, e: number, enAz = 0.05): boolean {
    if (!Number.isFinite(n) || !Number.isFinite(e)) return false;
    if (this.adet > 0) {
      const dn = n - this.sonN;
      const de = e - this.sonE;
      if (dn * dn + de * de < enAz * enAz) return false;
    }
    const k = this.yaz;
    this.kuzey[k] = n;
    this.dogu[k] = e;
    this.sonN = n;
    this.sonE = e;
    this.yaz = (k + 1) % this.kapasite;
    if (this.adet < this.kapasite) this.adet++;
    return true;
  }

  dizin(sira: number): number {
    if (this.adet < this.kapasite) return sira;
    return (this.yaz + sira) % this.kapasite;
  }
}

function lejantCizgiSvg(renkDegiskeni: string, kesik: boolean): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('width', '22');
  s.setAttribute('height', '10');
  s.setAttribute('viewBox', '0 0 22 10');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M1 5 H21');
  p.setAttribute('stroke', renk(renkDegiskeni));
  p.setAttribute('stroke-width', kesik ? '1.4' : '2');
  if (kesik) p.setAttribute('stroke-dasharray', '3 3');
  s.append(p);
  return s;
}

panelBaslat(
  'sonar-harita',
  ({ baglanti: b, icerik }) => {
    const kanvas = el('canvas', { class: 'harita-kanvas', 'aria-label': 'Kuzey-yukarı sonar birikim haritası' });
    const kok = el('div', { class: 'harita-kok' }, kanvas);
    icerik.append(kok);

    // ---- Üst sol denetim düğmeleri ----
    const arti = el('button', { class: 'dugme', type: 'button', title: 'Yakınlaştır' }, '+');
    const eksi = el('button', { class: 'dugme', type: 'button', title: 'Uzaklaştır' }, '−');
    const sigdir = el('button', { class: 'dugme', type: 'button', title: 'Haritayı, yol noktalarını ve izi sığdır' }, 'Sığdır');
    const takip = el('button', { class: 'dugme', type: 'button', 'aria-pressed': 'false', title: 'Aracı ortada tut' }, 'Aracı izle');
    const temizle = el('button', { class: 'dugme', type: 'button', title: 'Biriken sonar haritasını ve izleri sil (yalnız bu pencerede)' }, 'Haritayı temizle');
    const pngIndir = el('button', { class: 'dugme', type: 'button', title: 'Harita tuvalini PNG olarak kaydet' }, 'PNG indir');

    kok.append(
      el(
        'div',
        { class: 'harita-ust' },
        el('div', { class: 'dugme-grubu yuzen' }, arti, eksi),
        el('div', { class: 'yuzen', style: 'display:flex' }, sigdir),
        el('div', { class: 'yuzen', style: 'display:flex' }, takip),
        el('div', { class: 'yuzen', style: 'display:flex' }, temizle),
        el('div', { class: 'yuzen', style: 'display:flex' }, pngIndir),
      ),
    );

    // ---- Sağ yüzen denetim ve okuma kartı ----
    const kaynak = kaynakIsareti();
    let p360KaynakDurum: KanalKaynakDurumu = null;
    let p1dKaynakDurum: KanalKaynakDurumu = null;
    let fizikKaynakDurum: KanalKaynakDurumu = null;
    let kartKaynakDurum: KanalKaynakDurumu = null;
    const kaynakGuncelle = (): void => {
      const durumlar = [p360KaynakDurum, p1dKaynakDurum, fizikKaynakDurum, kartKaynakDurum];
      if (durumlar.includes('kayittan')) kaynak.kayittan();
      else if (durumlar.includes('canli')) kaynak.gizle();
      else if (durumlar.includes('yok')) kaynak.yok();
      izlemeGorunumuGuncelle();
    };

    const panelKart = kart('Sonar haritası', kaynak.cip);
    panelKart.kok.classList.add('sh-panel', 'yuzen');

    // Konum kaynağı (varsayılan: kart kestirimi)
    const btnKestirim = el('button', { class: 'dugme', type: 'button', 'aria-pressed': 'true' }, 'Kart kestirimi');
    const btnGercek = el('button', { class: 'dugme', type: 'button', 'aria-pressed': 'false' }, 'Yer gerçeği');
    const konumGrup = el('div', { class: 'sh-bolum' }, el('span', { class: 'etiket' }, 'Konum kaynağı'), el('div', { class: 'dugme-grubu sh-tam-grup' }, btnKestirim, btnGercek));

    // Birleştirme (varsayılan: en büyük)
    const btnEnBuyuk = el('button', { class: 'dugme', type: 'button', 'aria-pressed': 'true' }, 'En büyük');
    const btnOrtalama = el('button', { class: 'dugme', type: 'button', 'aria-pressed': 'false' }, 'Ortalama');
    const birlesGrup = el('div', { class: 'sh-bolum' }, el('span', { class: 'etiket' }, 'Birleştirme'), el('div', { class: 'dugme-grubu sh-tam-grup' }, btnEnBuyuk, btnOrtalama));

    // Eşik ve kazanç (yalnız görüntü)
    const esikGirdi = el('input', { type: 'range', min: '0', max: '200', step: '1', value: '0', 'aria-label': 'Şiddet eşiği' });
    const esikDeger = el('span', { class: 'sabit' }, '0');
    const kazancGirdi = el('input', { type: 'range', min: '0.5', max: '3', step: '0.1', value: '1', 'aria-label': 'Görüntü kazancı' });
    const kazancDeger = el('span', { class: 'sabit' }, '1,0×');
    const goruntuGrup = el(
      'div',
      { class: 'sh-bolum' },
      el('span', { class: 'etiket' }, 'Görüntü (yalnız görünüm)'),
      el('label', { class: 'sh-kaydirici' }, el('span', { class: 'sh-kaydirici-ust' }, el('span', null, 'Eşik'), esikDeger), esikGirdi),
      el('label', { class: 'sh-kaydirici' }, el('span', { class: 'sh-kaydirici-ust' }, el('span', null, 'Kazanç'), kazancDeger), kazancGirdi),
    );

    // Katman anahtarları
    const katmanKutusu = (ad: string, acik: boolean): { etiket: HTMLLabelElement; girdi: HTMLInputElement } => {
      const girdi = el('input', { type: 'checkbox', checked: acik });
      girdi.checked = acik;
      const etiket = el('label', { class: 'secim' }, girdi, el('span', null, ad));
      return { etiket, girdi };
    };
    const kP360 = katmanKutusu('Ping360 haritası', true);
    const kP1d = katmanKutusu('Ping1D taban derinliği', true);
    const kArac = katmanKutusu('Araç ve iz', true);
    const kYol = katmanKutusu('Görev yol noktaları', true);
    const yolIzlemeNot = el(
      'span',
      { class: 'kart-not', hidden: true, style: 'margin-left:6px;font-size:10.5px' },
      'kayıttan izlemede gösterilmez',
    );
    kYol.etiket.append(yolIzlemeNot);
    const katmanGrup = el(
      'div',
      { class: 'sh-bolum' },
      el('span', { class: 'etiket' }, 'Katmanlar'),
      el('div', { class: 'sh-katmanlar' }, kP360.etiket, kP1d.etiket, kArac.etiket, kYol.etiket),
    );

    // Okumalar
    const oHucre = okuma('Dolu hücre');
    const oSatir = okuma('Ping360 satır');
    const oEslenmeyen = okuma('Eşlenemeyen satır');
    const oTaban = okuma('Taban derinliği', 'm');
    const oFark = okuma('Konum farkı', 'm');
    const okumaGrup = el(
      'div',
      { class: 'okumalar sh-okumalar' },
      oHucre.kok,
      oSatir.kok,
      oEslenmeyen.kok,
      oTaban.kok,
      oFark.kok,
    );

    // İki zorunlu not
    const notlar = el(
      'div',
      { class: 'sh-notlar' },
      el('p', null, 'Eğik menzil düzeltilmedi.'),
      el('p', null, 'Kart kestirimiyle çizilen harita, kestirim hatası kadar kayar; yer gerçeği seçilirse ideal harita görülür.'),
    );

    panelKart.govde.append(konumGrup, birlesGrup, goruntuGrup, katmanGrup, okumaGrup, notlar);
    kok.append(panelKart.kok);

    // ---- Sol alt lejant ve sağ alt imleç okuması ----
    const p1dMinEl = el('span', { class: 'sabit' }, '—');
    const p1dMaxEl = el('span', { class: 'sabit' }, '—');
    const izLejantSvg = lejantCizgiSvg('--veri-kestirim', false);
    const izLejantMetin = el('span', null, 'araç izi (kart kestirimi)');
    const yolLejantEl = el('div', { class: 'lejant-oge' }, lejantCizgiSvg('--veri-yol', true), 'görev yol noktaları');
    const lejant = el(
      'div',
      { class: 'harita-lejant yuzen sh-lejant' },
      el(
        'div',
        { class: 'sh-lejant-bar' },
        el('span', { class: 'etiket' }, 'Ping360 şiddet'),
        el('div', { class: 'sh-bar-satir' }, el('span', { class: 'sabit' }, '0'), el('span', { class: 'renk-cubugu', style: `background:${paletGradyani(SONAR_LUT)}` }), el('span', { class: 'sabit' }, '255')),
      ),
      el(
        'div',
        { class: 'sh-lejant-bar' },
        el('span', { class: 'etiket' }, 'Ping1D taban derinliği'),
        el('div', { class: 'sh-bar-satir' }, p1dMinEl, el('span', { class: 'renk-cubugu', style: `background:${paletGradyani(DERINLIK_LUT)}` }), p1dMaxEl),
      ),
      el('div', { class: 'lejant-oge' }, izLejantSvg, izLejantMetin),
      yolLejantEl,
    );
    const imlec = el('div', { class: 'harita-imlec yuzen sabit' }, 'K —  D —');
    kok.append(lejant, imlec);

    // ---- Sabit bellekli birikim yapıları ----
    // İki konum kaynağı için ayrı sabit bellekli ızgara: kaynak değiştirilince birikmiş haritalar
    // anında karşılaştırılabilir (kestirim kayması ↔ ideal harita).
    const kestirimIzgara = new SonarIzgara({
      hucreBoyuM: VARSAYILAN_HUCRE_BOYU_M,
      satir: VARSAYILAN_IZGARA_KENAR,
      sutun: VARSAYILAN_IZGARA_KENAR,
    });
    const gercekIzgara = new SonarIzgara({
      hucreBoyuM: VARSAYILAN_HUCRE_BOYU_M,
      satir: VARSAYILAN_IZGARA_KENAR,
      sutun: VARSAYILAN_IZGARA_KENAR,
    });
    const kestirimKonum = new KonumTamponu();
    const gercekKonum = new KonumTamponu();
    const kestirimKuyruk = new Ping360BeklemeKuyrugu();
    const gercekKuyruk = new Ping360BeklemeKuyrugu();
    const kestirimTabanIz = new TabanDerinlikIzi();
    const gercekTabanIz = new TabanDerinlikIzi();
    const kestirimIz = new AracIzi();
    const gercekIz = new AracIzi();

    // Satır başına geçici nesne üretmemek için önceden ayrılmış çalışma alanları.
    const kirliCikti: KirliBolgeYazilabilir = { degisen: 0, minSatir: -1, maxSatir: -1, minSutun: -1, maxSutun: -1 };
    const ping1dPoz: KonumCikti = { t_ns: 0n, kuzey: 0, dogu: 0, derinlik: 0, pruvaRad: 0, farkNs: 0 };

    // Tek ekran dışı tuval: yalnız seçili kaynağın ızgarası çizilir.
    const izgaraKanvas = document.createElement('canvas');
    izgaraKanvas.width = VARSAYILAN_IZGARA_KENAR;
    izgaraKanvas.height = VARSAYILAN_IZGARA_KENAR;
    const izgaraCtx = izgaraKanvas.getContext('2d')!;
    const izgaraGoruntu = izgaraCtx.createImageData(VARSAYILAN_IZGARA_KENAR, VARSAYILAN_IZGARA_KENAR);
    const izgaraPiksel = new Uint32Array(izgaraGoruntu.data.buffer);
    izgaraPiksel.fill(0);
    izgaraCtx.putImageData(izgaraGoruntu, 0, 0);

    // ---- Durum ----
    let konumKaynagi: KonumKaynagi = 'kestirim';
    let birlestirme: BirlestirmeModu = 'en_buyuk';
    let esik = 0;
    let kazanc = 1.0;
    let gosterPing360 = true;
    let gosterPing1d = true;
    let gosterArac = true;
    let gosterYol = true;

    let sonKestirimArac: AracKonumu | null = null;
    let sonGercekArac: AracKonumu | null = null;
    let yolNoktalari: YolNoktasi[] = [];
    let bagli = false;
    let senaryoIstekNo = 0;
    let sonRun: string | null = null;
    let sonIzleme = false;
    let izlemeMaxDurumT: bigint | null = null;
    let izlemeMaxFizikT: bigint | null = null;
    let izlemeMaxKartT: bigint | null = null;
    let izlemeMaxP360T: bigint | null = null;
    let izlemeMaxP1dT: bigint | null = null;
    let simT = 0n;
    let sonMenzilM = 0;
    let gecersizSatir = 0;
    let sonPing1dMesafe: number | null = null;
    let sonPing1dGuven: number | null = null;
    let sonKestirimTaban: number | null = null;
    let sonGercekTaban: number | null = null;

    const gorunum = { n: 8, e: 8, olcek: 10 };
    let takipEt = false;
    let ilkSigdirma = true;
    let kirli = true;

    let goruntuTamKirli = true;
    let kirliMinSatir = VARSAYILAN_IZGARA_KENAR;
    let kirliMaxSatir = -1;
    let kirliMinSutun = VARSAYILAN_IZGARA_KENAR;
    let kirliMaxSutun = -1;

    const C = {
      gercek: renk('--veri-gercek'),
      kestirim: renk('--veri-kestirim'),
      yol: renk('--veri-yol'),
      metin: renk('--metin-2'),
    };

    const etkinIzgara = (): SonarIzgara => (konumKaynagi === 'kestirim' ? kestirimIzgara : gercekIzgara);
    const etkinKonum = (): KonumTamponu => (konumKaynagi === 'kestirim' ? kestirimKonum : gercekKonum);
    const etkinKuyruk = (): Ping360BeklemeKuyrugu => (konumKaynagi === 'kestirim' ? kestirimKuyruk : gercekKuyruk);
    const etkinTabanIzi = (): TabanDerinlikIzi => (konumKaynagi === 'kestirim' ? kestirimTabanIz : gercekTabanIz);
    const etkinAracIzi = (): AracIzi => (konumKaynagi === 'kestirim' ? kestirimIz : gercekIz);
    const etkinArac = (): AracKonumu | null => (konumKaynagi === 'kestirim' ? sonKestirimArac : sonGercekArac);

    const izlemedeMi = (): boolean =>
      sonIzleme ||
      p360KaynakDurum === 'kayittan' ||
      p1dKaynakDurum === 'kayittan' ||
      fizikKaynakDurum === 'kayittan' ||
      kartKaynakDurum === 'kayittan';

    function izlemeGorunumuGuncelle(): void {
      const izlemede = izlemedeMi();
      yolIzlemeNot.hidden = !izlemede;
      kYol.girdi.disabled = izlemede;
      yolLejantEl.hidden = izlemede;
    }

    function kirliBolgeEkle(k: KirliBolge): void {
      if (k.degisen === 0) return;
      if (k.minSatir < kirliMinSatir) kirliMinSatir = k.minSatir;
      if (k.maxSatir > kirliMaxSatir) kirliMaxSatir = k.maxSatir;
      if (k.minSutun < kirliMinSutun) kirliMinSutun = k.minSutun;
      if (k.maxSutun > kirliMaxSutun) kirliMaxSutun = k.maxSutun;
      kirli = true;
    }

    function kirliSifirla(): void {
      kirliMinSatir = VARSAYILAN_IZGARA_KENAR;
      kirliMaxSatir = -1;
      kirliMinSutun = VARSAYILAN_IZGARA_KENAR;
      kirliMaxSutun = -1;
    }

    function izlemeZamanlariniSifirla(): void {
      izlemeMaxDurumT = null;
      izlemeMaxFizikT = null;
      izlemeMaxKartT = null;
      izlemeMaxP360T = null;
      izlemeMaxP1dT = null;
    }

    function haritayiTemizle(konumlariDaSil: boolean): void {
      kestirimIzgara.merkezAyarla(0, 0);
      gercekIzgara.merkezAyarla(0, 0);
      kestirimTabanIz.temizle();
      gercekTabanIz.temizle();
      kestirimIz.temizle();
      gercekIz.temizle();
      kestirimKuyruk.temizle();
      gercekKuyruk.temizle();
      sonKestirimArac = null;
      sonGercekArac = null;
      if (konumlariDaSil) {
        kestirimKonum.temizle();
        gercekKonum.temizle();
        izlemeZamanlariniSifirla();
      }
      sonMenzilM = 0;
      gecersizSatir = 0;
      sonPing1dMesafe = null;
      sonPing1dGuven = null;
      sonKestirimTaban = null;
      sonGercekTaban = null;
      izgaraPiksel.fill(0);
      izgaraCtx.putImageData(izgaraGoruntu, 0, 0);
      goruntuTamKirli = true;
      kirliSifirla();
      kirli = true;
    }

    /**
     * Kayıttan izlemede yedek konuma-gitme (geri sarma) denetimi: kanal zamanı önceki en büyük
     * kayıt zamanından `GERI_SARMA_ESIGI_NS` kadar geriye gittiyse birikim ve kuyruklar sıfırlanır.
     */
    function geriSarmaDenetle(kanalMax: bigint | null, yeniT: bigint, kayittan: boolean): bigint | null {
      if (!kayittan && !sonIzleme) return null;
      if (kanalMax !== null && yeniT + GERI_SARMA_ESIGI_NS < kanalMax) {
        haritayiTemizle(true);
        return yeniT;
      }
      return kanalMax === null || yeniT > kanalMax ? yeniT : kanalMax;
    }

    function bosIzgaraMerkezle(izgara: SonarIzgara, kuzey: number, dogu: number, etkinMi: boolean): void {
      if (izgara.eklenenSatir > 0) return;
      const dn = kuzey - izgara.geometri.merkezKuzey;
      const de = dogu - izgara.geometri.merkezDogu;
      if (dn * dn + de * de > MERKEZ_KAYDIRMA_ESIGI_M * MERKEZ_KAYDIRMA_ESIGI_M) {
        izgara.merkezAyarla(Math.round(kuzey), Math.round(dogu));
        if (etkinMi) goruntuTamKirli = true;
      }
    }

    function kestirimSatirIsle(
      poz: Readonly<KonumCikti>,
      aciGrad: number,
      rMax: number,
      ornekler: Uint8Array,
      ornekSayisi: number,
    ): void {
      bosIzgaraMerkezle(kestirimIzgara, poz.kuzey, poz.dogu, konumKaynagi === 'kestirim');
      const bolge = kestirimIzgara.satirBiriktir(
        poz.kuzey,
        poz.dogu,
        poz.pruvaRad,
        aciGrad,
        rMax,
        ornekler,
        ornekSayisi,
        kirliCikti,
      );
      if (konumKaynagi === 'kestirim') kirliBolgeEkle(bolge);
    }

    function gercekSatirIsle(
      poz: Readonly<KonumCikti>,
      aciGrad: number,
      rMax: number,
      ornekler: Uint8Array,
      ornekSayisi: number,
    ): void {
      bosIzgaraMerkezle(gercekIzgara, poz.kuzey, poz.dogu, konumKaynagi === 'gercek');
      const bolge = gercekIzgara.satirBiriktir(
        poz.kuzey,
        poz.dogu,
        poz.pruvaRad,
        aciGrad,
        rMax,
        ornekler,
        ornekSayisi,
        kirliCikti,
      );
      if (konumKaynagi === 'gercek') kirliBolgeEkle(bolge);
    }

    function kuyruklariBosalt(simdiMs: number): void {
      if (kestirimKuyruk.boyut > 0) kestirimKuyruk.bosalt(kestirimKonum, simdiMs, kestirimSatirIsle);
      if (gercekKuyruk.boyut > 0) gercekKuyruk.bosalt(gercekKonum, simdiMs, gercekSatirIsle);
    }

    function izgaraGoruntusunuGuncelle(): void {
      const iz = etkinIzgara();
      const { satir, sutun } = iz.geometri;
      if (goruntuTamKirli) {
        for (let i = 0; i < iz.toplamHucre; i++) {
          const ham = iz.hucreDegeri(i, birlestirme);
          if (ham < 0) {
            izgaraPiksel[i] = 0;
            continue;
          }
          const g = goruntuSiddeti(ham, esik, kazanc);
          izgaraPiksel[i] = g < 0 ? 0 : SONAR_LUT[g]!;
        }
        izgaraCtx.putImageData(izgaraGoruntu, 0, 0);
        goruntuTamKirli = false;
        kirliSifirla();
        return;
      }
      if (kirliMaxSatir < kirliMinSatir || kirliMaxSutun < kirliMinSutun) return;
      const r0 = Math.max(0, kirliMinSatir);
      const r1 = Math.min(satir - 1, kirliMaxSatir);
      const c0 = Math.max(0, kirliMinSutun);
      const c1 = Math.min(sutun - 1, kirliMaxSutun);
      for (let r = r0; r <= r1; r++) {
        const taban = r * sutun;
        for (let c = c0; c <= c1; c++) {
          const idx = taban + c;
          const ham = iz.hucreDegeri(idx, birlestirme);
          if (ham < 0) {
            izgaraPiksel[idx] = 0;
            continue;
          }
          const g = goruntuSiddeti(ham, esik, kazanc);
          izgaraPiksel[idx] = g < 0 ? 0 : SONAR_LUT[g]!;
        }
      }
      izgaraCtx.putImageData(izgaraGoruntu, 0, 0, c0, r0, c1 - c0 + 1, r1 - r0 + 1);
      kirliSifirla();
    }

    // ---- Görev yol noktaları (harita.ts ile aynı kaynak: GET /senaryo/cozumlenmis) ----
    async function senaryoyuOku(): Promise<void> {
      const istekNo = ++senaryoIstekNo;
      try {
        const s = await b.http.cozumlenmisSenaryo();
        if (istekNo !== senaryoIstekNo) return;
        const gorev = s['gorev'] as { ogeler?: Record<string, unknown>[] } | undefined;
        const ogeler = Array.isArray(gorev?.ogeler) ? gorev.ogeler : [];
        const noktalar: YolNoktasi[] = [];
        ogeler.forEach((oge, i) => {
          const { north_m: n, east_m: e, depth, frame } = oge ?? {};
          const derinlik = typeof depth === 'number' && Number.isFinite(depth) ? depth : null;
          if (
            frame === 'LOCAL' &&
            derinlik !== null &&
            typeof n === 'number' &&
            Number.isFinite(n) &&
            typeof e === 'number' &&
            Number.isFinite(e)
          ) {
            noktalar.push({ no: i + 1, n, e, d: derinlik });
          }
        });
        yolNoktalari = noktalar;
        if (ilkSigdirma && !izlemedeMi() && yolNoktalari.length > 0) sigdirAyarla();
        kirli = true;
      } catch {
        if (istekNo !== senaryoIstekNo) return;
        yolNoktalari = [];
        kirli = true;
      }
    }

    b.durumDinle((bi) => {
      const yeniBagli = bi.durum === 'bagli';
      if (yeniBagli === bagli) return;
      bagli = yeniBagli;
      if (bagli) {
        if (bi.merhaba !== null) {
          const yeniRun = bi.merhaba.run_id ?? '';
          if (sonRun === null) {
            sonRun = yeniRun;
          } else if (yeniRun !== sonRun) {
            sonRun = yeniRun;
            haritayiTemizle(true);
            ilkSigdirma = true;
          }
        }
        void senaryoyuOku();
      } else {
        senaryoIstekNo++;
        yolNoktalari = [];
        kirli = true;
      }
    });

    b.olaylar((o) => {
      if (!bagli || o.kaynak_kayit) return;
      // Kayıttan izleme olayları (A3-K115; kayit-istek.ts): `arandi` hem geri hem ileri konuma gitmeyi bildirir.
      if (o.tur === 'izleme_durumu' && !o.gecmisten && o.ayrinti !== null) {
        const islem = o.ayrinti['islem'];
        if (islem === 'arandi' || islem === 'basladi' || islem === 'bitti') {
          haritayiTemizle(true);
          if (islem === 'basladi' || islem === 'bitti') ilkSigdirma = true;
        }
        return;
      }
      if (o.tur !== 'senaryo_yuklendi') return;
      const acilisSirasi = b.bilgi.merhaba?.son_olay_sirasi;
      if (o.gecmisten && acilisSirasi !== undefined && !siraYeni(o.sira, acilisSirasi)) return;
      ilkSigdirma = true;
      void senaryoyuOku();
    });

    // ---- Kanal abonelikleri ----
    b.abone('calistirma/durum', (c) => {
      simT = c.baslik.t_ns;
      const izlemede = !kayittanMi(c) && !c.gecersiz.includes('durum') && c.yuk.durum === DURUM_IZLEME;
      if (izlemede !== sonIzleme) {
        sonIzleme = izlemede;
        haritayiTemizle(true);
        ilkSigdirma = true;
        izlemeGorunumuGuncelle();
      } else if (izlemede) {
        izlemeMaxDurumT = geriSarmaDenetle(izlemeMaxDurumT, c.baslik.t_ns, true);
      }
      if (sonRun === null) {
        sonRun = c.yuk.run_id;
        return;
      }
      if (c.yuk.run_id !== sonRun) {
        sonRun = c.yuk.run_id;
        haritayiTemizle(true);
        ilkSigdirma = true;
        if (bagli && sonRun !== '') void senaryoyuOku();
      }
    });

    b.abone(
      'fizik/durum',
      (c) => {
        const kayittan = kayittanMi(c);
        const yeniDurum: KanalKaynakDurumu = kayittan ? 'kayittan' : 'canli';
        if (fizikKaynakDurum !== null && fizikKaynakDurum !== 'yok' && fizikKaynakDurum !== yeniDurum) {
          sonGercekArac = null;
        }
        fizikKaynakDurum = yeniDurum;
        kaynakGuncelle();
        izlemeMaxFizikT = geriSarmaDenetle(izlemeMaxFizikT, c.baslik.t_ns, kayittan);
        for (const g of c.yuk.govdeler) {
          if (g.tur !== 0) continue;
          const n = g.p_n[0];
          const e = g.p_n[1];
          const d = g.p_n[2];
          if (n === undefined || e === undefined || d === undefined) continue;
          const eu = euler(g.q_nb);
          const yon = eu?.yon ?? 0;
          sonGercekArac = { n, e, d, yon };
          gercekKonum.ekle(c.baslik.t_ns, n, e, d, yon);
          gercekIz.ekle(n, e, 0.05);
          if (gercekKuyruk.boyut > 0) gercekKuyruk.bosalt(gercekKonum, performance.now(), gercekSatirIsle);
          break;
        }
        kirli = true;
      },
      25,
      () => {
        fizikKaynakDurum = 'yok';
        kaynakGuncelle();
        haritayiTemizle(true);
      },
    );

    b.abone(
      'kart/durum',
      (c) => {
        const kayittan = kayittanMi(c);
        const yeniDurum: KanalKaynakDurumu = kayittan ? 'kayittan' : 'canli';
        if (kartKaynakDurum !== null && kartKaynakDurum !== 'yok' && kartKaynakDurum !== yeniDurum) {
          sonKestirimArac = null;
        }
        kartKaynakDurum = yeniDurum;
        kaynakGuncelle();
        const tNs = c.yuk.kart_t_ns >= 0n ? c.yuk.kart_t_ns : c.baslik.t_ns;
        izlemeMaxKartT = geriSarmaDenetle(izlemeMaxKartT, tNs, kayittan);

        // `kestirim_gecerli`: 0=hayir, 1=evet, 255=bilinmiyor (katalog.ts:173, durum.ts:211).
        // Geçersiz örnekler konum tamponuna girmez; geçersizlik sürerken gelen satırlar eski pozla işlenmez.
        const kestirimGecerli = !c.gecersiz.includes('kestirim_gecerli') && c.yuk.kestirim_gecerli === 1;
        const [n, e, dPn] = c.yuk.p_n;
        const eu = euler(c.yuk.q_nb);
        if (!kestirimGecerli || n == null || e == null || !Number.isFinite(n) || !Number.isFinite(e) || eu === null) {
          kestirimKonum.gecersizIsaretle(tNs);
          if (kestirimKuyruk.boyut > 0) kestirimKuyruk.bosalt(kestirimKonum, performance.now(), kestirimSatirIsle);
          if (sonKestirimArac !== null) {
            sonKestirimArac = null;
            kirli = true;
          }
          return;
        }
        const d = c.yuk.derinlik_m ?? dPn ?? Number.NaN;
        sonKestirimArac = { n, e, d, yon: eu.yon };
        kestirimKonum.ekle(tNs, n, e, d, eu.yon);
        kestirimIz.ekle(n, e, 0.05);
        if (kestirimKuyruk.boyut > 0) kestirimKuyruk.bosalt(kestirimKonum, performance.now(), kestirimSatirIsle);
        kirli = true;
      },
      25,
      () => {
        kartKaynakDurum = 'yok';
        kaynakGuncelle();
        haritayiTemizle(true);
      },
    );

    b.abone(
      'sonar/ping360',
      (c) => {
        const kayittan = kayittanMi(c);
        p360KaynakDurum = kayittan ? 'kayittan' : 'canli';
        kaynakGuncelle();
        const tTx = c.baslik.t_ns;
        izlemeMaxP360T = geriSarmaDenetle(izlemeMaxP360T, tTx, kayittan);
        const y = c.yuk;
        const n = y.ornekler.length;
        const rMax = n === y.n_ornek && !c.gecersiz.includes('aci_grad') ? ping360Menzil(y, c.gecersiz) : null;
        if (rMax === null) {
          gecersizSatir++;
          return;
        }
        sonMenzilM = rMax;
        const simdi = performance.now();
        // Satır geldiği anda eşlenmez: sabit boyutlu bekleme kuyruğuna girer;
        // sonraki konum örneği zaten gelmişse ya da bekleme sınırı dolmuşsa hemen işlenir.
        kestirimKuyruk.ekle(tTx, y.aci_grad, rMax, y.ornekler, simdi);
        gercekKuyruk.ekle(tTx, y.aci_grad, rMax, y.ornekler, simdi);
        kuyruklariBosalt(simdi);
      },
      undefined,
      () => {
        p360KaynakDurum = 'yok';
        kaynakGuncelle();
        haritayiTemizle(true);
      },
    );

    b.abone(
      'sonar/ping1d',
      (c) => {
        const kayittan = kayittanMi(c);
        p1dKaynakDurum = kayittan ? 'kayittan' : 'canli';
        kaynakGuncelle();
        const tTx = c.baslik.t_ns;
        izlemeMaxP1dT = geriSarmaDenetle(izlemeMaxP1dT, tTx, kayittan);
        const mesafe = c.yuk.mesafe_m;
        sonPing1dMesafe = mesafe;
        sonPing1dGuven = c.yuk.guven;
        if (mesafe === null || !Number.isFinite(mesafe) || mesafe < 0) return;

        if (kestirimKonum.enYakinYaz(tTx, kestirimKonum.eslemeYasSiniriNs(), ping1dPoz)) {
          const td = tabanDerinligi(ping1dPoz.derinlik, mesafe);
          if (td !== null) {
            kestirimTabanIz.ekle(ping1dPoz.kuzey, ping1dPoz.dogu, td, 0.25);
            sonKestirimTaban = td;
          }
        }
        if (gercekKonum.enYakinYaz(tTx, gercekKonum.eslemeYasSiniriNs(), ping1dPoz)) {
          const td = tabanDerinligi(ping1dPoz.derinlik, mesafe);
          if (td !== null) {
            gercekTabanIz.ekle(ping1dPoz.kuzey, ping1dPoz.dogu, td, 0.25);
            sonGercekTaban = td;
          }
        }
        kirli = true;
      },
      25,
      () => {
        p1dKaynakDurum = 'yok';
        kaynakGuncelle();
        haritayiTemizle(true);
      },
    );

    // ---- Denetim olayları ----
    function kaynakSec(yeni: KonumKaynagi): void {
      if (konumKaynagi === yeni) return;
      konumKaynagi = yeni;
      sonKestirimArac = null;
      sonGercekArac = null;
      btnKestirim.setAttribute('aria-pressed', String(yeni === 'kestirim'));
      btnGercek.setAttribute('aria-pressed', String(yeni === 'gercek'));
      const yolSvg = izLejantSvg.querySelector('path');
      if (yolSvg) yolSvg.setAttribute('stroke', yeni === 'kestirim' ? C.kestirim : C.gercek);
      yaz(izLejantMetin, yeni === 'kestirim' ? 'araç izi (kart kestirimi)' : 'araç izi (yer gerçeği)');
      goruntuTamKirli = true;
      kirli = true;
    }

    function birlestirmeSec(yeni: BirlestirmeModu): void {
      if (birlestirme === yeni) return;
      birlestirme = yeni;
      btnEnBuyuk.setAttribute('aria-pressed', String(yeni === 'en_buyuk'));
      btnOrtalama.setAttribute('aria-pressed', String(yeni === 'ortalama'));
      goruntuTamKirli = true;
      kirli = true;
    }

    btnKestirim.addEventListener('click', () => kaynakSec('kestirim'));
    btnGercek.addEventListener('click', () => kaynakSec('gercek'));
    btnEnBuyuk.addEventListener('click', () => birlestirmeSec('en_buyuk'));
    btnOrtalama.addEventListener('click', () => birlestirmeSec('ortalama'));

    esikGirdi.addEventListener('input', () => {
      esik = Number(esikGirdi.value);
      yaz(esikDeger, String(esik));
      goruntuTamKirli = true;
      kirli = true;
    });
    kazancGirdi.addEventListener('input', () => {
      kazanc = Number(kazancGirdi.value);
      yaz(kazancDeger, `${sayi(kazanc, 1)}×`);
      goruntuTamKirli = true;
      kirli = true;
    });

    kP360.girdi.addEventListener('change', () => {
      gosterPing360 = kP360.girdi.checked;
      kirli = true;
    });
    kP1d.girdi.addEventListener('change', () => {
      gosterPing1d = kP1d.girdi.checked;
      kirli = true;
    });
    kArac.girdi.addEventListener('change', () => {
      gosterArac = kArac.girdi.checked;
      kirli = true;
    });
    kYol.girdi.addEventListener('change', () => {
      gosterYol = kYol.girdi.checked;
      kirli = true;
    });

    // ---- Görünüm (yakınlaştırma, sürükleme, Sığdır, Aracı izle, PNG indir) ----
    function sigdirAyarla(): void {
      let nMin = Infinity;
      let nMax = -Infinity;
      let eMin = Infinity;
      let eMax = -Infinity;
      const genislet = (n: number, e: number): void => {
        if (!Number.isFinite(n) || !Number.isFinite(e)) return;
        if (n < nMin) nMin = n;
        if (n > nMax) nMax = n;
        if (e < eMin) eMin = e;
        if (e > eMax) eMax = e;
      };
      if (!izlemedeMi()) {
        for (const y of yolNoktalari) genislet(y.n, y.e);
      }
      const dolu = etkinIzgara().doluSinirlar();
      if (dolu !== null) {
        genislet(dolu.kuzeyAlt, dolu.doguSol);
        genislet(dolu.kuzeyUst, dolu.doguSag);
      }
      const arac = etkinArac();
      if (arac !== null) genislet(arac.n, arac.e);
      const iz = etkinAracIzi();
      for (let i = 0; i < iz.boyut; i += 20) {
        const d = iz.dizin(i);
        genislet(iz.kuzey[d]!, iz.dogu[d]!);
      }
      const taban = etkinTabanIzi();
      for (let i = 0; i < taban.boyut; i += 10) {
        const d = taban.dizin(i);
        genislet(taban.kuzey[d]!, taban.dogu[d]!);
      }
      if (!Number.isFinite(nMin)) {
        gorunum.n = 0;
        gorunum.e = 0;
        gorunum.olcek = 10;
        kirli = true;
        return;
      }
      const r = kanvas.getBoundingClientRect();
      const kenar = 60;
      const sagPay = r.width > 760 ? 290 : 0;
      const g = Math.max(120, r.width - 2 * kenar - sagPay);
      const y = Math.max(120, r.height - 2 * kenar);
      gorunum.olcek = Math.max(0.5, Math.min(200, Math.min(g / Math.max(6, eMax - eMin), y / Math.max(6, nMax - nMin))));
      gorunum.n = (nMin + nMax) / 2;
      gorunum.e = (eMin + eMax) / 2 + sagPay / 2 / gorunum.olcek;
      ilkSigdirma = false;
      kirli = true;
    }

    function yakinlas(carpan: number, px?: number, py?: number): void {
      const r = kanvas.getBoundingClientRect();
      const x = px ?? r.width / 2;
      const y = py ?? r.height / 2;
      const eOnce = gorunum.e + (x - r.width / 2) / gorunum.olcek;
      const nOnce = gorunum.n - (y - r.height / 2) / gorunum.olcek;
      gorunum.olcek = Math.max(0.2, Math.min(400, gorunum.olcek * carpan));
      gorunum.e = eOnce - (x - r.width / 2) / gorunum.olcek;
      gorunum.n = nOnce + (y - r.height / 2) / gorunum.olcek;
      kirli = true;
    }

    arti.addEventListener('click', () => yakinlas(1.4));
    eksi.addEventListener('click', () => yakinlas(1 / 1.4));
    sigdir.addEventListener('click', () => {
      takipEt = false;
      takip.setAttribute('aria-pressed', 'false');
      sigdirAyarla();
    });
    takip.addEventListener('click', () => {
      takipEt = !takipEt;
      takip.setAttribute('aria-pressed', String(takipEt));
      kirli = true;
    });
    temizle.addEventListener('click', () => {
      haritayiTemizle(false);
    });
    pngIndir.addEventListener('click', () => {
      ciz();
      const damga = simZamani(simT).replaceAll(':', '-').replaceAll('.', '_');
      const dosyaAdi = `sonar-harita-${konumKaynagi}-${damga}.png`;
      const indir = (href: string, iptalEt: boolean): void => {
        const a = document.createElement('a');
        a.href = href;
        a.download = dosyaAdi;
        document.body.append(a);
        a.click();
        a.remove();
        if (iptalEt) setTimeout(() => URL.revokeObjectURL(href), 1000);
      };
      kanvas.toBlob((blob) => {
        if (blob !== null) indir(URL.createObjectURL(blob), true);
        else indir(kanvas.toDataURL('image/png'), false);
      }, 'image/png');
    });

    kanvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = kanvas.getBoundingClientRect();
        yakinlas(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
      },
      { passive: false },
    );
    kanvas.addEventListener('dblclick', (e) => {
      const r = kanvas.getBoundingClientRect();
      yakinlas(1.8, e.clientX - r.left, e.clientY - r.top);
    });

    let surukle: { x: number; y: number; n: number; e: number } | null = null;
    kanvas.addEventListener('pointerdown', (e) => {
      kanvas.setPointerCapture(e.pointerId);
      surukle = { x: e.clientX, y: e.clientY, n: gorunum.n, e: gorunum.e };
      kanvas.classList.add('surukleniyor');
    });
    kanvas.addEventListener('pointermove', (e) => {
      const r = kanvas.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const ee = gorunum.e + (px - r.width / 2) / gorunum.olcek;
      const nn = gorunum.n - (py - r.height / 2) / gorunum.olcek;
      const iz = etkinIzgara();
      const indis = nedHucreIndisi(nn, ee, iz.geometri);
      const deger = indis >= 0 ? iz.hucreDegeri(indis, birlestirme) : -1;
      const siddetMetni = deger >= 0 ? `  · şiddet ${sayi(deger, 0)}` : '';
      yaz(imlec, `K ${sayi(nn, 2).padStart(7)}  D ${sayi(ee, 2).padStart(7)}  m${siddetMetni}`);
      if (surukle) {
        if (takipEt && (Math.abs(e.clientX - surukle.x) > 3 || Math.abs(e.clientY - surukle.y) > 3)) {
          takipEt = false;
          takip.setAttribute('aria-pressed', 'false');
        }
        gorunum.e = surukle.e - (e.clientX - surukle.x) / gorunum.olcek;
        gorunum.n = surukle.n + (e.clientY - surukle.y) / gorunum.olcek;
        kirli = true;
      }
    });
    const birak = (): void => {
      surukle = null;
      kanvas.classList.remove('surukleniyor');
    };
    kanvas.addEventListener('pointerup', birak);
    kanvas.addEventListener('pointercancel', birak);

    // ---- Çizim ----
    function ciz(): void {
      const { g, y, oran } = kanvasBoyutla(kanvas);
      const ctx = kanvas.getContext('2d');
      if (!ctx) return;
      const G = g / oran;
      const Y = y / oran;
      ctx.setTransform(oran, 0, 0, oran, 0, 0);

      const arac = etkinArac();
      if (takipEt && arac !== null) {
        gorunum.n = arac.n;
        gorunum.e = arac.e;
      }

      const s = gorunum.olcek;
      const X = (e: number): number => G / 2 + (e - gorunum.e) * s;
      const Yy = (n: number): number => Y / 2 - (n - gorunum.n) * s;

      // Zemin
      const zemin = ctx.createRadialGradient(G / 2, Y / 2, 0, G / 2, Y / 2, Math.max(G, Y) * 0.75);
      zemin.addColorStop(0, '#0b131b');
      zemin.addColorStop(1, '#070b10');
      ctx.fillStyle = zemin;
      ctx.fillRect(0, 0, G, Y);

      // Ping360 birikim katmanı (ızgara çizgilerinin altında, zemin üstünde)
      if (gosterPing360) {
        izgaraGoruntusunuGuncelle();
        const iz = etkinIzgara();
        const sinir = izgaraSinirlari(iz.geometri);
        const x0 = X(sinir.doguSol);
        const y0 = Yy(sinir.kuzeyUst);
        const gen = (sinir.doguSag - sinir.doguSol) * s;
        const yuk = (sinir.kuzeyUst - sinir.kuzeyAlt) * s;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(izgaraKanvas, x0, y0, gen, yuk);
        // Izgara kapsam çerçevesi
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.18)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x0 + 0.5, y0 + 0.5, gen, yuk);
      }

      // NED ızgara çizgileri
      const adim = guzelAdim(90 / s);
      const ince = adim / 5;
      const eSol = gorunum.e - G / 2 / s;
      const eSag = gorunum.e + G / 2 / s;
      const nAlt = gorunum.n - Y / 2 / s;
      const nUst = gorunum.n + Y / 2 / s;
      ctx.lineWidth = 1;
      if (ince * s > 14) {
        ctx.strokeStyle = 'rgba(140, 170, 200, 0.045)';
        ctx.beginPath();
        for (let e = Math.ceil(eSol / ince) * ince; e <= eSag; e += ince) {
          ctx.moveTo(Math.round(X(e)) + 0.5, 0);
          ctx.lineTo(Math.round(X(e)) + 0.5, Y);
        }
        for (let n = Math.ceil(nAlt / ince) * ince; n <= nUst; n += ince) {
          ctx.moveTo(0, Math.round(Yy(n)) + 0.5);
          ctx.lineTo(G, Math.round(Yy(n)) + 0.5);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(140, 170, 200, 0.12)';
      ctx.beginPath();
      for (let e = Math.ceil(eSol / adim) * adim; e <= eSag; e += adim) {
        ctx.moveTo(Math.round(X(e)) + 0.5, 0);
        ctx.lineTo(Math.round(X(e)) + 0.5, Y);
      }
      for (let n = Math.ceil(nAlt / adim) * adim; n <= nUst; n += adim) {
        ctx.moveTo(0, Math.round(Yy(n)) + 0.5);
        ctx.lineTo(G, Math.round(Yy(n)) + 0.5);
      }
      ctx.stroke();

      // Eksen etiketleri
      ctx.font = '10.5px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillStyle = 'rgba(160, 180, 200, 0.45)';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      for (let e = Math.ceil(eSol / adim) * adim; e <= eSag; e += adim) {
        const x = X(e);
        if (x > 40 && x < G - 40) ctx.fillText(`D ${sayi(e, adim < 1 ? 1 : 0)}`, x + 4, 56);
      }
      ctx.textBaseline = 'bottom';
      for (let n = Math.ceil(nAlt / adim) * adim; n <= nUst; n += adim) {
        const yy = Yy(n);
        if (yy > 70 && yy < Y - 20) ctx.fillText(`K ${sayi(n, adim < 1 ? 1 : 0)}`, 8, yy - 3);
      }

      // Orijin
      ctx.strokeStyle = 'rgba(200, 215, 230, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(X(0) - 7, Yy(0));
      ctx.lineTo(X(0) + 7, Yy(0));
      ctx.moveTo(X(0), Yy(0) - 7);
      ctx.lineTo(X(0), Yy(0) + 7);
      ctx.stroke();
      ctx.fillStyle = 'rgba(200, 215, 230, 0.45)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('O', X(0) + 5, Yy(0) + 4);

      // Görev yol noktaları (kayıttan izlemede gizlenir: yüklü senaryo kayda ait olmayabilir)
      if (gosterYol && !izlemedeMi() && yolNoktalari.length > 0) {
        ctx.strokeStyle = C.yol;
        ctx.globalAlpha = 0.55;
        ctx.setLineDash([2, 4]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        yolNoktalari.forEach((p, i) => (i === 0 ? ctx.moveTo(X(p.e), Yy(p.n)) : ctx.lineTo(X(p.e), Yy(p.n))));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        for (const p of yolNoktalari) {
          const x = X(p.e);
          const yy = Yy(p.n);
          ctx.fillStyle = '#0b1218';
          ctx.strokeStyle = C.yol;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(x, yy, 8.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = C.yol;
          ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(p.no), x, yy + 0.5);
        }
      }

      // Ping1D taban derinliği katmanı (iz boyunca renkli noktalar)
      const tabanIzi = etkinTabanIzi();
      if (gosterPing1d && tabanIzi.boyut > 0) {
        let dMin = tabanIzi.enAzDerinlik;
        let dMax = tabanIzi.enCokDerinlik;
        if (dMax - dMin < 1.0) {
          const orta = (dMin + dMax) / 2;
          dMin = Math.max(0, orta - 0.5);
          dMax = dMin + 1.0;
        }
        yaz(p1dMinEl, `${sayi(dMin, 1)} m`);
        yaz(p1dMaxEl, `${sayi(dMax, 1)} m`);

        const noktaR = Math.max(2.5, Math.min(5.5, s * 0.22));
        const payM = (noktaR + 2) / s;
        const eGorSol = eSol - payM;
        const eGorSag = eSag + payM;
        const nGorAlt = nAlt - payM;
        const nGorUst = nUst + payM;
        const enAzPx = Math.max(2, noktaR * 0.9);
        const enAzPxKare = enAzPx * enAzPx;
        const tersAralik = 255 / (dMax - dMin);
        const sonNokta = tabanIzi.boyut - 1;
        let sonPx = Number.NaN;
        let sonPy = Number.NaN;
        for (let i = 0; i <= sonNokta; i++) {
          const d = tabanIzi.dizin(i);
          const eNokta = tabanIzi.dogu[d]!;
          const nNokta = tabanIzi.kuzey[d]!;
          if (eNokta < eGorSol || eNokta > eGorSag || nNokta < nGorAlt || nNokta > nGorUst) continue;
          const px = X(eNokta);
          const py = Yy(nNokta);
          if (i < sonNokta && Number.isFinite(sonPx)) {
            const dx = px - sonPx;
            const dy = py - sonPy;
            if (dx * dx + dy * dy < enAzPxKare) continue;
          }
          sonPx = px;
          sonPy = py;
          const hamIndis = Math.round((tabanIzi.derinlik[d]! - dMin) * tersAralik);
          const renkIndis = hamIndis <= 0 ? 0 : hamIndis >= 255 ? 255 : hamIndis;
          ctx.fillStyle = DERINLIK_CSS[renkIndis]!;
          ctx.beginPath();
          ctx.arc(px, py, noktaR, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        yaz(p1dMinEl, '—');
        yaz(p1dMaxEl, '—');
      }

      // Araç izi ve simgesi
      if (gosterArac) {
        const iz = etkinAracIzi();
        const izRengi = konumKaynagi === 'kestirim' ? C.kestirim : C.gercek;
        if (iz.boyut >= 2) {
          ctx.strokeStyle = izRengi;
          ctx.lineWidth = 1.8;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.beginPath();
          const ilk = iz.dizin(0);
          ctx.moveTo(X(iz.dogu[ilk]!), Yy(iz.kuzey[ilk]!));
          for (let i = 1; i < iz.boyut; i++) {
            const d = iz.dizin(i);
            ctx.lineTo(X(iz.dogu[d]!), Yy(iz.kuzey[d]!));
          }
          ctx.stroke();
        }
        if (arac !== null) {
          const x = X(arac.e);
          const yy = Yy(arac.n);
          const boy = Math.max(15, 0.6 * s);
          ctx.save();
          ctx.translate(x, yy);
          ctx.rotate(arac.yon); // ekranda kuzey yukarı, doğu sağ: pruva açısı saat yönünde
          ctx.beginPath();
          ctx.moveTo(0, -boy * 0.62);
          ctx.lineTo(boy * 0.4, boy * 0.42);
          ctx.lineTo(0, boy * 0.22);
          ctx.lineTo(-boy * 0.4, boy * 0.42);
          ctx.closePath();
          ctx.fillStyle = izRengi;
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = 6;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(255,255,255,0.8)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Ölçek çubuğu
      const olcekM = guzelAdim(110 / s);
      const olcekPx = olcekM * s;
      const ox = G - 16 - olcekPx - 46;
      const oy = Y - 58;
      ctx.fillStyle = 'rgba(14,19,25,0.85)';
      ctx.fillRect(ox - 6, oy - 20, olcekPx + 12 + 40, 30);
      ctx.strokeStyle = C.metin;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ox, oy - 4);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + olcekPx, oy);
      ctx.lineTo(ox + olcekPx, oy - 4);
      ctx.stroke();
      ctx.fillStyle = C.metin;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText(`${sayi(olcekM, olcekM < 1 ? 1 : 0)} m`, ox + olcekPx + 6, oy + 4);

      // Kuzey oku
      const kx = G > 760 ? G - 314 : G - 34;
      const ky = 34;
      if (kx > 200) {
        ctx.strokeStyle = 'rgba(200,215,230,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(kx, ky, 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(kx, ky - 13);
        ctx.lineTo(kx + 5, ky + 4);
        ctx.lineTo(kx, ky + 1);
        ctx.lineTo(kx - 5, ky + 4);
        ctx.closePath();
        ctx.fillStyle = C.metin;
        ctx.fill();
        ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('K', kx, ky + 19);
      }
    }

    function bilgiGuncelle(): void {
      const iz = etkinIzgara();
      const kenarM = iz.geometri.sutun * iz.geometri.hucreBoyuM;
      oHucre.ayarla(
        tamsayi(iz.doluHucreSayisi),
        `${sayi(iz.geometri.hucreBoyuM, 2)} m · ${sayi(kenarM, 0)}×${sayi(kenarM, 0)} m`,
      );
      oSatir.ayarla(
        tamsayi(iz.eklenenSatir),
        gecersizSatir > 0
          ? `${tamsayi(gecersizSatir)} geçersiz`
          : sonMenzilM > 0
            ? `menzil ${sayi(sonMenzilM, 1)} m`
            : 'bekleniyor',
        gecersizSatir > 0 ? 'gecersiz-deger' : null,
      );
      const kuyruk = etkinKuyruk();
      const yasSiniriMs = etkinKonum().eslemeYasSiniriNs() / 1e6;
      oEslenmeyen.ayarla(
        tamsayi(kuyruk.eslenemeyen),
        kuyruk.tasan > 0
          ? `${tamsayi(kuyruk.tasan)} taşma · sınır ${sayi(yasSiniriMs, 0)} ms`
          : `yaş sınırı ${sayi(yasSiniriMs, 0)} ms`,
        kuyruk.eslenemeyen > 0 ? 'gecersiz-deger' : null,
      );
      const etkinTaban = konumKaynagi === 'kestirim' ? sonKestirimTaban : sonGercekTaban;
      oTaban.ayarla(
        sayi(etkinTaban, 2),
        sonPing1dMesafe !== null
          ? `dibe ${sayi(sonPing1dMesafe, 2)} m · %${sayi((sonPing1dGuven ?? 0) * 100, 0)}`
          : 'Ping1D yok',
      );
      if (sonKestirimArac !== null && sonGercekArac !== null) {
        const fark = Math.hypot(sonKestirimArac.n - sonGercekArac.n, sonKestirimArac.e - sonGercekArac.e);
        oFark.ayarla(sayi(fark, 2), 'kestirim − gerçek');
      } else {
        oFark.ayarla('—', 'kestirim − gerçek');
      }
    }

    let sonCizim = 0;
    let sonBilgi = 0;
    const dongu = (t: number): void => {
      requestAnimationFrame(dongu);
      if (kestirimKuyruk.boyut > 0 || gercekKuyruk.boyut > 0) {
        kuyruklariBosalt(performance.now());
      }
      if (document.hidden) return;
      if (t - sonBilgi > 250) {
        sonBilgi = t;
        bilgiGuncelle();
      }
      if (!kirli || t - sonCizim < 33) return;
      sonCizim = t;
      kirli = false;
      ciz();
    };
    requestAnimationFrame(dongu);
    new ResizeObserver(() => {
      kirli = true;
    }).observe(kanvas);
  },
  { icerikSinifi: 'tam sonar-harita-panel' },
);
