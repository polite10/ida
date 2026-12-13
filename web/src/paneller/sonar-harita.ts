// Taban haritası bileşeni (Sonar sayfası içinde; yalnız gösterim, komut göndermez).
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

import type { A3Baglanti } from '../a3/baglanti';
import { BAYRAK, kayittanMi } from '../a3/cerceve';
import { YUKLER } from '../a3/katalog';
import { siraYeni } from '../a3/sira';
import { euler, sayi, simZamani, tamsayi } from '../ortak/bicim';
import { el, kanvasBoyutla, okuma, renk, yaz } from '../ortak/dom';
import { kaynakIsareti, type KaynakIsareti } from '../ortak/kaynak';
import {
  paletCssGradyan,
  paletRgbaLut,
  type EkoPaletAdi,
} from './sonar-eko-hesap';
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
  tabanDerinligi,
  TabanDerinlikIzi,
  VARSAYILAN_HUCRE_BOYU_M,
  VARSAYILAN_IZGARA_KENAR,
  type BirlestirmeModu,
  type KirliBolge,
  type KirliBolgeYazilabilir,
  type KonumCikti,
} from './sonar-harita-hesap';

export interface SonarHaritaBagimliliklari {
  baglanti: A3Baglanti;
  /** Kart başlığındaki sim zamanı · hücre sayısı not öğesi (opsiyonel). */
  baslikNot?: HTMLElement;
  /** Kart başlığındaki veri kaynağı rozeti (KAYITTAN / CANLI DEĞER YOK; opsiyonel). */
  kaynak?: KaynakIsareti;
  /** Başlangıç renk paleti (varsayılan: 'iskandil'). */
  palet?: EkoPaletAdi;
}

export interface SonarHaritaBileseni {
  /** Ping360 birikim katmanı ve lejant renk paletini günceller. */
  paletAyarla(ad: EkoPaletAdi): void;
  /** Dondur kipini açar/kapatır (akış arka planda birikmeyi sürdürür). */
  dondurAyarla(donduruldu: boolean): void;
  /** Tuvali yeniden çizim için kirli işaretler. */
  yenidenCiz(): void;
}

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
/** İlk açılışta ve temizleme/yeni çalıştırma sonrasında kısa kenarda gösterilecek genişlik (m). */
const VARSAYILAN_GORUNUR_GENISLIK_M = 70;
/** Yakınlaştırma sınırları: kısa kenarda görünür genişlik (m). */
const EN_YAKIN_GORUNUR_GENISLIK_M = 5;
const EN_UZAK_GORUNUR_GENISLIK_M = 150;

const DERINLIK_LUT = derinlikPaleti();
/** Çizim döngüsünde dize ayırmamak için önceden hazırlanmış 256'lık Ping1D CSS renk tablosu. */
const DERINLIK_CSS: readonly string[] = Array.from(DERINLIK_LUT, (v) => rgbaCss(v));

function derinlikGradyani(): string {
  const duraklar: string[] = [];
  for (let i = 0; i <= 8; i++) {
    const v = DERINLIK_LUT[Math.round((i / 8) * 255)]!;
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
  s.setAttribute('width', '18');
  s.setAttribute('height', '10');
  s.setAttribute('viewBox', '0 0 18 10');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M1 5 H17');
  p.setAttribute('stroke', renk(renkDegiskeni));
  p.setAttribute('stroke-width', kesik ? '1.3' : '2');
  if (kesik) p.setAttribute('stroke-dasharray', '3 3');
  s.append(p);
  return s;
}

/** Taban haritası bileşenini verilen kapsayıcı içine kurar. */
export function kur(kapsayici: HTMLElement, bagimliliklar: SonarHaritaBagimliliklari): SonarHaritaBileseni {
  const b = bagimliliklar.baglanti;
  const kaynak = bagimliliklar.kaynak ?? kaynakIsareti();
  const baslikNot = bagimliliklar.baslikNot;
  let aktifPalet: EkoPaletAdi = bagimliliklar.palet ?? 'iskandil';
  let sonarLut = paletRgbaLut(aktifPalet);

  kapsayici.classList.add('sifir', 'sh-bilesen');

  // ---- Sıkışık kart üst denetim çubuğu ----
  const btnKestirim = el(
    'button',
    { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'true', title: 'Konum kaynağı: kart kestirimi' },
    'Kestirim',
  );
  const btnGercek = el(
    'button',
    { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'false', title: 'Konum kaynağı: yer gerçeği (ideal)' },
    'Gerçek',
  );

  const btnEnBuyuk = el(
    'button',
    { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'true', title: 'Hücre birleştirme: en büyük şiddet' },
    'En büyük',
  );
  const btnOrtalama = el(
    'button',
    { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'false', title: 'Hücre birleştirme: ortalama şiddet' },
    'Ort.',
  );

  // Katmanlar açılır bölümü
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
  const yolIzlemeNot = el('span', { class: 'kart-not', hidden: true, style: 'margin-left:6px;font-size:10px' }, 'kayıttan izlemede kapalı');
  kYol.etiket.append(yolIzlemeNot);

  // Harita tanı okumaları (Katmanlar açılır menüsünün alt bloğunda yer kaplamadan erişilebilir)
  const oHucre = okuma('Dolu hücre');
  const oSatir = okuma('Ping360 satır');
  const oEslenmeyen = okuma('Eşlenemeyen');
  const oTaban = okuma('Taban der.', 'm');
  const oFark = okuma('Konum farkı', 'm');

  const katmanAcilir = el(
    'details',
    { class: 'sonar-acilir' },
    el('summary', { class: 'dugme sonar-kucuk' }, 'Katmanlar ▾'),
    el(
      'div',
      { class: 'sonar-acilir-menu yuzen' },
      el('span', { class: 'etiket' }, 'Görünür katmanlar'),
      el('div', { class: 'sh-katmanlar' }, kP360.etiket, kP1d.etiket, kArac.etiket, kYol.etiket),
      el('div', { class: 'okumalar sh-okumalar' }, oHucre.kok, oSatir.kok, oEslenmeyen.kok, oTaban.kok, oFark.kok),
      el(
        'div',
        { class: 'sh-notlar' },
        el('p', null, 'Eğik menzil düzeltilmedi.'),
        el('p', null, 'Kart kestirimiyle çizilen harita, kestirim hatası kadar kayar; yer gerçeği seçilirse ideal harita görülür.'),
      ),
    ),
  );

  // Görüntü açılır bölümü (eşik / kazanç kaydırıcıları)
  const esikGirdi = el('input', { type: 'range', min: '0', max: '200', step: '1', value: '0', 'aria-label': 'Harita şiddet eşiği' });
  const esikDeger = el('span', { class: 'sabit' }, '0');
  const kazancGirdi = el('input', { type: 'range', min: '0.5', max: '3', step: '0.1', value: '1', 'aria-label': 'Harita görüntü kazancı' });
  const kazancDeger = el('span', { class: 'sabit' }, '1,0×');
  const goruntuAcilir = el(
    'details',
    { class: 'sonar-acilir' },
    el('summary', { class: 'dugme sonar-kucuk' }, 'Görüntü ▾'),
    el(
      'div',
      { class: 'sonar-acilir-menu sonar-acilir-dar yuzen' },
      el('span', { class: 'etiket' }, 'Görüntü (yalnız görünüm)'),
      el('label', { class: 'sh-kaydirici' }, el('span', { class: 'sh-kaydirici-ust' }, el('span', null, 'Eşik'), esikDeger), esikGirdi),
      el('label', { class: 'sh-kaydirici' }, el('span', { class: 'sh-kaydirici-ust' }, el('span', null, 'Kazanç'), kazancDeger), kazancGirdi),
    ),
  );

  const sigdir = el('button', { class: 'dugme sonar-kucuk', type: 'button', title: 'Haritayı, yol noktalarını ve izi sığdır' }, 'Sığdır');
  const takip = el('button', { class: 'dugme sonar-kucuk', type: 'button', 'aria-pressed': 'true', title: 'Aracı ortada tut' }, 'Aracı izle');
  const temizle = el('button', { class: 'dugme sonar-kucuk', type: 'button', title: 'Biriken sonar haritasını ve izleri sil (yalnız bu pencerede)' }, 'Temizle');
  const pngIndir = el('button', { class: 'dugme sonar-kucuk', type: 'button', title: 'Harita tuvalini PNG olarak kaydet' }, 'PNG');

  const aracCubugu = el(
    'div',
    { class: 'sh-arac-cubugu' },
    el('div', { class: 'dugme-grubu' }, btnKestirim, btnGercek),
    el('div', { class: 'dugme-grubu' }, btnEnBuyuk, btnOrtalama),
    katmanAcilir,
    goruntuAcilir,
    sigdir,
    takip,
    temizle,
    pngIndir,
  );

  // Bir açılır menü açıldığında diğerini kapat; dışarı tıklanınca ikisini de kapat.
  katmanAcilir.addEventListener('toggle', () => {
    if (katmanAcilir.open) goruntuAcilir.open = false;
  });
  goruntuAcilir.addEventListener('toggle', () => {
    if (goruntuAcilir.open) katmanAcilir.open = false;
  });
  document.addEventListener('pointerdown', (e) => {
    const hedef = e.target as Node | null;
    if (katmanAcilir.open && hedef !== null && !katmanAcilir.contains(hedef)) katmanAcilir.open = false;
    if (goruntuAcilir.open && hedef !== null && !goruntuAcilir.contains(hedef)) goruntuAcilir.open = false;
  });

  // ---- Tuval ve minimal yüzen katmanlar ----
  const kanvas = el('canvas', { class: 'harita-kanvas', 'aria-label': 'Kuzey-yukarı taban birikim haritası' });
  const arti = el('button', { class: 'dugme sonar-kucuk', type: 'button', title: 'Yakınlaştır' }, '+');
  const eksi = el('button', { class: 'dugme sonar-kucuk', type: 'button', title: 'Uzaklaştır' }, '−');

  const p360BarEl = el('span', { class: 'renk-cubugu sh-kucuk-bar', style: `background:${paletCssGradyan(aktifPalet)}` });
  const p1dMinEl = el('span', { class: 'sabit' }, '—');
  const p1dMaxEl = el('span', { class: 'sabit' }, '—');
  const izLejantSvg = lejantCizgiSvg('--veri-kestirim', false);
  const izLejantMetin = el('span', null, 'kestirim');
  const yolLejantEl = el('div', { class: 'lejant-oge' }, lejantCizgiSvg('--veri-yol', true), 'yol');

  const lejant = el(
    'div',
    { class: 'harita-lejant yuzen sh-lejant-kompakt' },
    el('div', { class: 'sh-bar-satir' }, el('span', { class: 'sabit' }, '0'), p360BarEl, el('span', { class: 'sabit' }, '255')),
    el('div', { class: 'sh-bar-satir' }, p1dMinEl, el('span', { class: 'renk-cubugu sh-kucuk-bar', style: `background:${derinlikGradyani()}` }), p1dMaxEl),
    el('div', { class: 'sh-lejant-satir' }, el('div', { class: 'lejant-oge' }, izLejantSvg, izLejantMetin), yolLejantEl),
    el('div', { class: 'sh-egik-not' }, 'Eğik menzil düzeltilmedi'),
  );
  const imlec = el('div', { class: 'harita-imlec yuzen sabit sh-imlec-kompakt' }, 'K —  D —');

  const tuvalKok = el(
    'div',
    { class: 'harita-kok sh-tuval-kapsayici' },
    kanvas,
    el('div', { class: 'harita-ust sh-yakinlas' }, el('div', { class: 'dugme-grubu yuzen' }, arti, eksi)),
    lejant,
    imlec,
  );

  kapsayici.append(aracCubugu, tuvalKok);

  // ---- Kaynak işareti birleştirme ----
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

  // ---- Sabit bellekli birikim yapıları ----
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
  let donduruldu = false;

  let sonKestirimArac: AracKonumu | null = null;
  let sonGercekArac: AracKonumu | null = null;
  let yolNoktalari: YolNoktasi[] = [];
  let bagli = false;
  let senaryoIstekNo = 0;
  let sonRun: string | null = null;
  let sonIzleme = false;
  let aramaOzetTemizSayac = 0;
  let izlemeMaxDurumT: bigint | null = null;
  let izlemeMaxFizikT: bigint | null = null;
  let izlemeMaxKartT: bigint | null = null;
  let izlemeMaxP360T: bigint | null = null;
  let izlemeMaxP1dT: bigint | null = null;
  let simT = 0n;
  let simTAlindi = false;
  let sonMenzilM = 0;
  let gecersizSatir = 0;
  let sonPing1dMesafe: number | null = null;
  let sonPing1dGuven: number | null = null;
  let sonKestirimTaban: number | null = null;
  let sonGercekTaban: number | null = null;

  const gorunum = { n: 0, e: 0, olcek: 5 };
  let takipEt = true;
  let varsayilanOlcekBekliyor = true;
  let ilkMerkezBekliyor = true;
  let ilkCanliPlanSigdirildi = false;
  let ilkPlanSigdirBekliyor = false;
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
    zemin: renk('--sonar-zemin'),
    zeminIc: renk('--sonar-zemin-ic'),
    izgara: renk('--sonar-izgara'),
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

  function olcekSinirlari(genislik: number, yukseklik: number): { enAz: number; enCok: number; varsayilan: number } {
    const kisa = Math.min(genislik, yukseklik);
    const referans = Number.isFinite(kisa) && kisa >= 40 ? kisa : 350;
    return {
      enAz: referans / EN_UZAK_GORUNUR_GENISLIK_M,
      enCok: referans / EN_YAKIN_GORUNUR_GENISLIK_M,
      varsayilan: referans / VARSAYILAN_GORUNUR_GENISLIK_M,
    };
  }

  function varsayilanGorunumuSifirla(aracMerkezi: AracKonumu | null): void {
    const r = kanvas.getBoundingClientRect();
    if (r.width >= 40 && r.height >= 40) {
      gorunum.olcek = olcekSinirlari(r.width, r.height).varsayilan;
      varsayilanOlcekBekliyor = false;
    } else {
      varsayilanOlcekBekliyor = true;
    }
    if (aracMerkezi !== null) {
      gorunum.n = aracMerkezi.n;
      gorunum.e = aracMerkezi.e;
      ilkMerkezBekliyor = false;
    } else {
      gorunum.n = 0;
      gorunum.e = 0;
      ilkMerkezBekliyor = true;
    }
    kirli = true;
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
        izgaraPiksel[i] = g < 0 ? 0 : sonarLut[g]!;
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
        izgaraPiksel[idx] = g < 0 ? 0 : sonarLut[g]!;
      }
    }
    izgaraCtx.putImageData(izgaraGoruntu, 0, 0, c0, r0, c1 - c0 + 1, r1 - r0 + 1);
    kirliSifirla();
  }

  // ---- Görev yol noktaları (GET /senaryo/cozumlenmis) ----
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
      // İlk canlı görev planı geldiğinde tek seferlik "Sığdır" (plan + araç kadraja);
      // sonraki plan güncellemelerinde görünüme dokunulmaz.
      if (!izlemedeMi() && noktalar.length > 0 && !ilkCanliPlanSigdirildi) {
        ilkCanliPlanSigdirildi = true;
        takipEt = false;
        takip.setAttribute('aria-pressed', 'false');
        const r = kanvas.getBoundingClientRect();
        if (r.width >= 40 && r.height >= 40) {
          sigdirAyarla();
        } else {
          ilkPlanSigdirBekliyor = true;
        }
      }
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
          varsayilanGorunumuSifirla(null);
        }
      }
      void senaryoyuOku();
    } else {
      senaryoIstekNo++;
      aramaOzetTemizSayac = 0;
      sonIzleme = false;
      yolNoktalari = [];
      kirli = true;
    }
  });

  b.olaylar((o) => {
    if (!bagli || o.kaynak_kayit) return;
    if (o.tur === 'izleme_durumu' && !o.gecmisten && o.ayrinti !== null) {
      const islem = o.ayrinti['islem'];
      if (islem === 'arandi') {
        // Gerçek sunucuda arama özeti `arandi` olayından önce `BAYRAK.OZET` ile gelir;
        // temizlik o anda yapıldıysa burada yeniden temizleyip yeni özeti silme.
        if (aramaOzetTemizSayac > 0) {
          aramaOzetTemizSayac--;
        } else {
          haritayiTemizle(true);
        }
      } else if (islem === 'basladi' || islem === 'bitti') {
        aramaOzetTemizSayac = 0;
        ilkPlanSigdirBekliyor = false;
        haritayiTemizle(true);
        varsayilanGorunumuSifirla(null);
      }
      return;
    }
    if (o.tur !== 'senaryo_yuklendi') return;
    const acilisSirasi = b.bilgi.merhaba?.son_olay_sirasi;
    if (o.gecmisten && acilisSirasi !== undefined && !siraYeni(o.sira, acilisSirasi)) return;
    void senaryoyuOku();
  });

  // ---- Kanal abonelikleri ----
  b.abone('calistirma/durum', (c) => {
    simT = c.baslik.t_ns;
    simTAlindi = true;
    const izlemede = !kayittanMi(c) && !c.gecersiz.includes('durum') && c.yuk.durum === DURUM_IZLEME;
    if (izlemede !== sonIzleme) {
      aramaOzetTemizSayac = 0;
      ilkPlanSigdirBekliyor = false;
      sonIzleme = izlemede;
      haritayiTemizle(true);
      varsayilanGorunumuSifirla(null);
      izlemeGorunumuGuncelle();
    } else if (izlemede) {
      if ((c.baslik.bayraklar & BAYRAK.OZET) !== 0) {
        // Konuma gitme özetinin ilk çerçevesi (`izleme_surucu.cpp:434-441`, `cekirdek.cpp:4098-4116`):
        // yeni konumun fizik/kart/ping1d özetleri işlenmeden önce bir kez temizle.
        haritayiTemizle(true);
        aramaOzetTemizSayac++;
        izlemeMaxDurumT = c.baslik.t_ns;
      } else {
        izlemeMaxDurumT = geriSarmaDenetle(izlemeMaxDurumT, c.baslik.t_ns, true);
      }
    }
    if (sonRun === null) {
      sonRun = c.yuk.run_id;
      return;
    }
    if (c.yuk.run_id !== sonRun) {
      sonRun = c.yuk.run_id;
      haritayiTemizle(true);
      varsayilanGorunumuSifirla(null);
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
      if (mesafe === null || !Number.isFinite(mesafe) || mesafe < 0 || (c.yuk.flags & 1) === 0) return;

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
    yaz(izLejantMetin, yeni === 'kestirim' ? 'kestirim' : 'gerçek');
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
    const r = kanvas.getBoundingClientRect();
    const { enAz, enCok, varsayilan } = olcekSinirlari(r.width, r.height);
    if (!Number.isFinite(nMin)) {
      gorunum.n = 0;
      gorunum.e = 0;
      gorunum.olcek = varsayilan;
      varsayilanOlcekBekliyor = false;
      ilkMerkezBekliyor = false;
      kirli = true;
      return;
    }
    const kenar = 36;
    const g = Math.max(80, r.width - 2 * kenar);
    const y = Math.max(80, r.height - 2 * kenar);
    const hamOlcek = Math.min(g / Math.max(6, eMax - eMin), y / Math.max(6, nMax - nMin));
    gorunum.olcek = Math.max(enAz, Math.min(enCok, hamOlcek));
    gorunum.n = (nMin + nMax) / 2;
    gorunum.e = (eMin + eMax) / 2;
    varsayilanOlcekBekliyor = false;
    ilkMerkezBekliyor = false;
    ilkPlanSigdirBekliyor = false;
    kirli = true;
  }

  function yakinlas(carpan: number, px?: number, py?: number): void {
    const r = kanvas.getBoundingClientRect();
    const { enAz, enCok, varsayilan } = olcekSinirlari(r.width, r.height);
    if (varsayilanOlcekBekliyor && r.width >= 40 && r.height >= 40) {
      gorunum.olcek = varsayilan;
      varsayilanOlcekBekliyor = false;
    }
    const x = px ?? r.width / 2;
    const y = py ?? r.height / 2;
    const eOnce = gorunum.e + (x - r.width / 2) / gorunum.olcek;
    const nOnce = gorunum.n - (y - r.height / 2) / gorunum.olcek;
    gorunum.olcek = Math.max(enAz, Math.min(enCok, gorunum.olcek * carpan));
    gorunum.e = eOnce - (x - r.width / 2) / gorunum.olcek;
    gorunum.n = nOnce + (y - r.height / 2) / gorunum.olcek;
    varsayilanOlcekBekliyor = false;
    ilkPlanSigdirBekliyor = false;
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
    const mevcutArac = etkinArac();
    haritayiTemizle(false);
    varsayilanGorunumuSifirla(mevcutArac);
  });
  pngIndir.addEventListener('click', () => {
    ciz();
    const damga = simZamani(simT).replaceAll(':', '-').replaceAll('.', '_');
    const dosyaAdi = `taban-haritasi-${konumKaynagi}-${damga}.png`;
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
    const siddetMetni = deger >= 0 ? ` · ${sayi(deger, 0)}` : '';
    yaz(imlec, `K ${sayi(nn, 1)} D ${sayi(ee, 1)} m${siddetMetni}`);
    if (surukle) {
      if (takipEt && (Math.abs(e.clientX - surukle.x) > 3 || Math.abs(e.clientY - surukle.y) > 3)) {
        takipEt = false;
        takip.setAttribute('aria-pressed', 'false');
      }
      gorunum.e = surukle.e - (e.clientX - surukle.x) / gorunum.olcek;
      gorunum.n = surukle.n + (e.clientY - surukle.y) / gorunum.olcek;
      ilkMerkezBekliyor = false;
      ilkPlanSigdirBekliyor = false;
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
    if (ilkPlanSigdirBekliyor && G >= 40 && Y >= 40) {
      ilkPlanSigdirBekliyor = false;
      sigdirAyarla();
    }
    if (varsayilanOlcekBekliyor && G >= 40 && Y >= 40) {
      gorunum.olcek = olcekSinirlari(G, Y).varsayilan;
      varsayilanOlcekBekliyor = false;
    }
    ctx.setTransform(oran, 0, 0, oran, 0, 0);

    const arac = etkinArac();
    if (arac !== null && (takipEt || ilkMerkezBekliyor)) {
      gorunum.n = arac.n;
      gorunum.e = arac.e;
      ilkMerkezBekliyor = false;
    }

    const s = gorunum.olcek;
    const X = (e: number): number => G / 2 + (e - gorunum.e) * s;
    const Yy = (n: number): number => Y / 2 - (n - gorunum.n) * s;

    // Zemin
    const zemin = ctx.createRadialGradient(G / 2, Y / 2, 0, G / 2, Y / 2, Math.max(G, Y) * 0.75);
    zemin.addColorStop(0, C.zeminIc);
    zemin.addColorStop(1, C.zemin);
    ctx.fillStyle = zemin;
    ctx.fillRect(0, 0, G, Y);

    // Ping360 birikim katmanı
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
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, gen, yuk);
    }

    // NED ızgara çizgileri
    const adim = guzelAdim(80 / s);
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
    ctx.strokeStyle = C.izgara;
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
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = 'rgba(160, 180, 200, 0.5)';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    for (let e = Math.ceil(eSol / adim) * adim; e <= eSag; e += adim) {
      const x = X(e);
      if (x > 64 && x < G - 46) ctx.fillText(`D ${sayi(e, adim < 1 ? 1 : 0)}`, x + 3, 8);
    }
    ctx.textBaseline = 'bottom';
    for (let n = Math.ceil(nAlt / adim) * adim; n <= nUst; n += adim) {
      const yy = Yy(n);
      if (yy > 44 && yy < Y - 64) ctx.fillText(`K ${sayi(n, adim < 1 ? 1 : 0)}`, 6, yy - 2);
    }

    // Orijin
    ctx.strokeStyle = 'rgba(200, 215, 230, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(0) - 6, Yy(0));
    ctx.lineTo(X(0) + 6, Yy(0));
    ctx.moveTo(X(0), Yy(0) - 6);
    ctx.lineTo(X(0), Yy(0) + 6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(200, 215, 230, 0.45)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('O', X(0) + 4, Yy(0) + 3);

    // Görev yol noktaları (kayıttan izlemede gizlenir)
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
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(x, yy, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = C.yol;
        ctx.font = '600 9.5px ui-monospace, Menlo, Consolas, monospace';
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

      const noktaR = Math.max(2.2, Math.min(5, s * 0.22));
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
        ctx.lineWidth = 1.6;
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
        const boy = Math.max(13, Math.min(22, 0.55 * s));
        ctx.save();
        ctx.translate(x, yy);
        ctx.rotate(arac.yon);
        ctx.beginPath();
        ctx.moveTo(0, -boy * 0.62);
        ctx.lineTo(boy * 0.4, boy * 0.42);
        ctx.lineTo(0, boy * 0.22);
        ctx.lineTo(-boy * 0.4, boy * 0.42);
        ctx.closePath();
        ctx.fillStyle = izRengi;
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 5;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Ölçek çubuğu
    const olcekM = guzelAdim(80 / s);
    const olcekPx = olcekM * s;
    const ox = G - 10 - olcekPx - 40;
    const oy = Y - 38;
    if (ox > 110) {
      ctx.fillStyle = 'rgba(14,19,25,0.82)';
      ctx.fillRect(ox - 5, oy - 16, olcekPx + 10 + 36, 22);
      ctx.strokeStyle = C.metin;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ox, oy - 4);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + olcekPx, oy);
      ctx.lineTo(ox + olcekPx, oy - 4);
      ctx.stroke();
      ctx.fillStyle = C.metin;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText(`${sayi(olcekM, olcekM < 1 ? 1 : 0)} m`, ox + olcekPx + 5, oy + 3);
    }

    // Kuzey oku (sağ üst)
    const kx = G - 24;
    const ky = 24;
    if (kx > 90) {
      ctx.strokeStyle = 'rgba(200,215,230,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(kx, ky, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(kx, ky - 10);
      ctx.lineTo(kx + 4, ky + 3);
      ctx.lineTo(kx, ky + 1);
      ctx.lineTo(kx - 4, ky + 3);
      ctx.closePath();
      ctx.fillStyle = C.metin;
      ctx.fill();
      ctx.font = '700 9.5px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('K', kx, ky + 15);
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
        ? `${tamsayi(kuyruk.tasan)} taşma · ${sayi(yasSiniriMs, 0)} ms`
        : `sınır ${sayi(yasSiniriMs, 0)} ms`,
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
    if (baslikNot !== undefined) {
      yaz(
        baslikNot,
        simTAlindi
          ? `${simZamani(simT)} · ${tamsayi(iz.doluHucreSayisi)} hücre`
          : '—',
      );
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
    if (donduruldu || !kirli || t - sonCizim < 33) return;
    sonCizim = t;
    kirli = false;
    ciz();
  };
  requestAnimationFrame(dongu);
  new ResizeObserver(() => {
    kirli = true;
  }).observe(kanvas);

  return {
    paletAyarla(ad: EkoPaletAdi): void {
      if (aktifPalet === ad) return;
      aktifPalet = ad;
      sonarLut = paletRgbaLut(ad);
      p360BarEl.style.background = paletCssGradyan(ad);
      goruntuTamKirli = true;
      kirli = true;
    },
    dondurAyarla(dur: boolean): void {
      donduruldu = dur;
      if (!dur) kirli = true;
    },
    yenidenCiz(): void {
      kirli = true;
    },
  };
}
