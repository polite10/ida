// Ping1D eko şeridi (echogram) saf hesapları (DOM'suz; birim test edilebilir).
//
// Bu modül yalnız gösterim hesaplarını içerir: eksen çentik adımı seçimi,
// histerezisli otomatik menzil penceresi, üç renk paleti (256 girişli RGB/RGBA),
// veri boşluğu ölçütü, menzil↔piksel dönüşümü ve sabit boyutlu ping geçmişi halkası.
// Hedef algılama, sınıflandırma ya da izleme içermez.

export type EkoPaletAdi = 'iskandil' | 'kehribar' | 'gri';
export type EkoOlcekKipi = 'menzil' | 'derinlik';
export type MenzilPencereSecenegi = 'oto' | 5 | 10 | 20 | 50;

export const ZAMAN_PENCERELERI_S = [30, 60, 120, 300] as const;
export type ZamanPenceresiS = (typeof ZAMAN_PENCERELERI_S)[number];

/** Otomatik menzil penceresinin seçebileceği "güzel" üst sınırlar (m). */
export const OTOMATIK_MENZIL_ADIMLARI = [2, 5, 10, 15, 20, 30, 50, 75, 100] as const;

/** Dikey eksen (metre) için varsayılan "güzel" çentik adımları (m). */
export const METRE_CENTIK_ADIMLARI = [0.5, 1, 2, 5, 10, 20, 25, 50] as const;

/** Yatay eksen (saniye) için "güzel" çentik adımları (s). */
export const ZAMAN_CENTIK_ADIMLARI = [5, 10, 15, 20, 30, 60, 120] as const;

/**
 * Taban izi düşük güven eşiği ([0, 1] ölçeğinde).
 * Bu eşiğin altındaki geçerli ölçümler şelale üstünde kesikli ve soluk çizilir.
 */
export const GUVEN_DUSUK_ESIGI = 0.5;

/**
 * A5 `ping1d` profilinin varsayılan otomatik menzil çarpanı (`sim/sonar/include/ida/sonar/ayarlar.hpp`).
 * `yuk_ping1d` profil pencere uzunluğunu taşımadığından (A3 1.1) profil menzil kestiriminde kullanılır.
 */
export const VARSAYILAN_OTO_MENZIL_CARPANI = 1.5;

/** İlk geçerli dibe mesafe gelmeden önce kullanılan varsayılan Ping1D profil menzili (m). */
export const VARSAYILAN_PROFIL_MENZIL_M = 5.0;

/** Ping1D profilindeki azami örnek sayısı (A3 katalogu `yuk_ping1d.profil`). */
export const PING1D_AZAMI_ORNEK = 200;

/** Veri boşluğu ölçütü varsayılanları. */
export const VERI_BOSLUGU_CARPAN = 4;
export const VERI_BOSLUGU_EN_AZ_MS = 1500;
export const VERI_BOSLUGU_EN_COK_MS = 6000;

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface VeriBosluguSonucu {
  readonly yok: boolean;
  readonly gecenS: number;
  readonly esikMs: number;
}

export const PALET_ADLARI: Readonly<Record<EkoPaletAdi, string>> = {
  iskandil: 'İskandil',
  kehribar: 'Kehribar',
  gri: 'Gri',
};

type Durak = readonly [number, readonly [number, number, number]];

const PALET_DURAKLARI: Readonly<Record<EkoPaletAdi, readonly Durak[]>> = {
  // Koyu lacivert → mavi → yeşil → sarı → kırmızı (klasik deniz iskandili)
  iskandil: [
    [0, [6, 12, 26]],
    [0.22, [14, 58, 148]],
    [0.48, [30, 168, 112]],
    [0.74, [238, 212, 52]],
    [1, [240, 56, 44]],
  ],
  // Siyah → kehribar → beyaz (tekdüze artan parlaklık)
  kehribar: [
    [0, [6, 5, 4]],
    [0.28, [84, 38, 6]],
    [0.58, [204, 118, 18]],
    [0.84, [248, 198, 86]],
    [1, [255, 252, 242]],
  ],
  // Siyah → gri → beyaz (tekdüze artan parlaklık)
  gri: [
    [0, [6, 8, 10]],
    [1, [255, 255, 255]],
  ],
};

function paletUret(duraklar: readonly Durak[]): readonly Rgb[] {
  const tablo: Rgb[] = [];
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let j = 0;
    while (j < duraklar.length - 2 && t > duraklar[j + 1]![0]) j++;
    const [t0, c0] = duraklar[j]!;
    const [t1, c1] = duraklar[j + 1]!;
    const f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
    const r = Math.max(0, Math.min(255, Math.round(c0[0] + (c1[0] - c0[0]) * f)));
    const g = Math.max(0, Math.min(255, Math.round(c0[1] + (c1[1] - c0[1]) * f)));
    const b = Math.max(0, Math.min(255, Math.round(c0[2] + (c1[2] - c0[2]) * f)));
    tablo.push({ r, g, b });
  }
  return tablo;
}

const RGB_ONBELLEK: Readonly<Record<EkoPaletAdi, readonly Rgb[]>> = {
  iskandil: paletUret(PALET_DURAKLARI.iskandil),
  kehribar: paletUret(PALET_DURAKLARI.kehribar),
  gri: paletUret(PALET_DURAKLARI.gri),
};

function lutOlustur(tablo: readonly Rgb[]): Uint32Array {
  const lut = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = tablo[i]!;
    lut[i] = ((255 << 24) | (c.b << 16) | (c.g << 8) | c.r) >>> 0;
  }
  return lut;
}

const LUT_ONBELLEK: Readonly<Record<EkoPaletAdi, Uint32Array>> = {
  iskandil: lutOlustur(RGB_ONBELLEK.iskandil),
  kehribar: lutOlustur(RGB_ONBELLEK.kehribar),
  gri: lutOlustur(RGB_ONBELLEK.gri),
};

/** Seçilen paletin 256 girişli RGB tablosunu döndürür (önceden hazırlanmış; yeni dizi ayırmaz). */
export function paletRgbTablosu(ad: EkoPaletAdi): readonly Rgb[] {
  return RGB_ONBELLEK[ad];
}

/** Seçilen paletin 256 girişli küçük uçlu RGBA `Uint32Array` tablosunu döndürür. */
export function paletRgbaLut(ad: EkoPaletAdi): Uint32Array {
  return LUT_ONBELLEK[ad];
}

/** Göreli algılanan parlaklık (Rec. 709 katsayılarıyla; [0, 255]). */
export function paletParlaklik(c: Rgb): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** Seçilen palet için CSS doğrusal geçiş dizesi (varsayılan soldan sağa 0 → 255). */
export function paletCssGradyan(ad: EkoPaletAdi, yon = '90deg'): string {
  const tablo = RGB_ONBELLEK[ad];
  const duraklar: string[] = [];
  for (let i = 0; i <= 8; i++) {
    const c = tablo[Math.round((i / 8) * 255)]!;
    duraklar.push(`rgb(${c.r},${c.g},${c.b}) ${(i / 8) * 100}%`);
  }
  return `linear-gradient(${yon}, ${duraklar.join(',')})`;
}

/**
 * Verilen eksen aralığı için hedef çentik sayısına en yakın "güzel" çentik adımını seçer.
 * Varsayılan adaylar metre cinsinden `[0,5; 1; 2; 5; 10; 20; 25; 50]` değerleridir.
 */
export function eksenCentikAdimi(
  aralik: number,
  hedefCentik = 5,
  adaylar: readonly number[] = METRE_CENTIK_ADIMLARI,
): number {
  if (!Number.isFinite(aralik) || aralik <= 0 || adaylar.length === 0) {
    return adaylar[0] ?? 1;
  }
  const hedef = Math.max(2, Math.min(12, hedefCentik));
  const ideal = aralik / hedef;
  let enIyi = adaylar[0]!;
  let enKucukSapma = Number.POSITIVE_INFINITY;
  for (const adim of adaylar) {
    if (!Number.isFinite(adim) || adim <= 0) continue;
    const adet = aralik / adim;
    // Çok seyrek (< 2) veya çok sık (> 12) adımları cezalandır.
    const ceza = adet < 2 ? 4 : adet > 10 ? 3 : 0;
    const sapma = Math.abs(Math.log(adim / ideal)) + ceza;
    if (sapma < enKucukSapma) {
      enKucukSapma = sapma;
      enIyi = adim;
    }
  }
  return enIyi;
}

/**
 * `[ustDeger, altDeger]` aralığında `adim` katları olan çentik değerlerini döndürür.
 * En çok `azamiAdet` çentik üretir (sınırlı çizim işi).
 */
export function eksenCentikleri(ustDeger: number, altDeger: number, adim: number, azamiAdet = 24): number[] {
  if (!Number.isFinite(ustDeger) || !Number.isFinite(altDeger) || !Number.isFinite(adim) || adim <= 0 || altDeger <= ustDeger) {
    return [];
  }
  const ilk = Math.ceil((ustDeger - 1e-9) / adim);
  const son = Math.floor((altDeger + 1e-9) / adim);
  const cikti: number[] = [];
  for (let k = ilk; k <= son && cikti.length < azamiAdet; k++) {
    const v = Math.round(k * adim * 1e6) / 1e6;
    if (v >= ustDeger - 1e-9 && v <= altDeger + 1e-9) cikti.push(v === 0 ? 0 : v);
  }
  return cikti;
}

/** Zaman penceresi (s) için yatay eksen çentik adımı (s). */
export function zamanCentikAdimi(pencereS: number): number {
  if (pencereS === 30) return 5;
  if (pencereS === 60) return 10;
  if (pencereS === 120) return 20;
  if (pencereS === 300) return 60;
  return eksenCentikAdimi(pencereS, 6, ZAMAN_CENTIK_ADIMLARI);
}

/**
 * Histerezisli otomatik menzil penceresi seçimi (m).
 *
 * - İlk seçimde (`mevcutPencereM <= 0`) `gozlenenAzamiM * payCarpani` değerini kapsayan
 *   en küçük "güzel" adımı seçer.
 * - Büyüme: `gozlenenAzamiM > mevcutPencereM * buyumeOrani` ise hemen bir üst uygun adıma geçer.
 * - Küçülme: yalnız `gozlenenAzamiM < birAltAdim * kuculmeOrani` koşulu sağlanırsa küçülür;
 *   aradaki ölü bantta pencere sabit kalarak sıçramayı önler.
 */
export function otomatikMenzilPenceresi(
  gozlenenAzamiM: number,
  mevcutPencereM: number,
  buyumeOrani = 0.88,
  kuculmeOrani = 0.72,
  payCarpani = 1.25,
): number {
  const adimlar = OTOMATIK_MENZIL_ADIMLARI;
  const enKucuk = adimlar[0]!;
  const enBuyuk = adimlar[adimlar.length - 1]!;

  const enKucukKapsayan = (hedefM: number): number => {
    for (const a of adimlar) {
      if (a >= hedefM) return a;
    }
    return enBuyuk;
  };

  if (!Number.isFinite(mevcutPencereM) || mevcutPencereM <= 0) {
    if (!Number.isFinite(gozlenenAzamiM) || gozlenenAzamiM <= 0) return VARSAYILAN_PROFIL_MENZIL_M;
    return enKucukKapsayan(gozlenenAzamiM * payCarpani);
  }

  if (!Number.isFinite(gozlenenAzamiM) || gozlenenAzamiM <= 0) {
    return mevcutPencereM;
  }

  // Yukarı genişleme: yankı alt kenara yaklaştıysa hemen büyüt.
  if (gozlenenAzamiM > mevcutPencereM * buyumeOrani) {
    return enKucukKapsayan(gozlenenAzamiM * payCarpani);
  }

  // Aşağı daralma: yalnız bir alt güzel adımın küçülme eşiğini belirgin biçimde altına indiyse.
  let birAlt = 0;
  for (const a of adimlar) {
    if (a < mevcutPencereM - 1e-9) birAlt = a;
    else break;
  }
  if (birAlt >= enKucuk && gozlenenAzamiM < birAlt * kuculmeOrani) {
    return enKucukKapsayan(gozlenenAzamiM * payCarpani);
  }

  return mevcutPencereM;
}

/**
 * Veri boşluğu ölçütü: son geçerli pingten beri geçen süre, gözlenen ping aralığının
 * `carpan` katını (ve en az `enAzMs`, en çok `enCokMs`) aştıysa `yok = true` döner.
 */
export function veriBosluguOlcutu(
  sonVeriMs: number | null,
  simdiMs: number,
  gozlenenAralikMs = 0,
  carpan = VERI_BOSLUGU_CARPAN,
  enAzMs = VERI_BOSLUGU_EN_AZ_MS,
  enCokMs = VERI_BOSLUGU_EN_COK_MS,
): VeriBosluguSonucu {
  const hamEsik = Number.isFinite(gozlenenAralikMs) && gozlenenAralikMs > 0 ? gozlenenAralikMs * carpan : enAzMs;
  const esikMs = Math.max(enAzMs, Math.min(enCokMs, hamEsik));
  if (sonVeriMs === null || !Number.isFinite(sonVeriMs) || !Number.isFinite(simdiMs)) {
    return { yok: true, gecenS: 0, esikMs };
  }
  const gecenMs = Math.max(0, simdiMs - sonVeriMs);
  return {
    yok: gecenMs >= esikMs,
    gecenS: gecenMs / 1000,
    esikMs,
  };
}

/** Görüntü kazancı ve eşiği uygular (yalnız gösterim). Eşik altındaysa -1 (zemin), aksi [0, 255]. */
export function ekoSiddetUygula(ham: number, esik: number, kazanc: number): number {
  if (!Number.isFinite(ham) || ham < esik) return -1;
  const v = Math.round(ham * kazanc);
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return v;
}

/** Menzil veya derinlik değerini (m) dikey tuval pikseline çevirir (0 üstte, aşağı doğru artar). */
export function degerdenPiksele(
  degerM: number,
  ustM: number,
  altM: number,
  plotUstPx: number,
  plotYukPx: number,
): number {
  if (
    !Number.isFinite(degerM) ||
    !Number.isFinite(ustM) ||
    !Number.isFinite(altM) ||
    !Number.isFinite(plotUstPx) ||
    !Number.isFinite(plotYukPx) ||
    altM <= ustM ||
    plotYukPx <= 0
  ) {
    return Number.NaN;
  }
  return plotUstPx + ((degerM - ustM) / (altM - ustM)) * plotYukPx;
}

/** Dikey tuval pikselini menzil veya derinlik değerine (m) çevirir (`degerdenPiksele`'in tersi). */
export function pikseldenDegere(
  py: number,
  ustM: number,
  altM: number,
  plotUstPx: number,
  plotYukPx: number,
): number {
  if (
    !Number.isFinite(py) ||
    !Number.isFinite(ustM) ||
    !Number.isFinite(altM) ||
    !Number.isFinite(plotUstPx) ||
    !Number.isFinite(plotYukPx) ||
    altM <= ustM ||
    plotYukPx <= 0
  ) {
    return Number.NaN;
  }
  return ustM + ((py - plotUstPx) / plotYukPx) * (altM - ustM);
}

/**
 * Verilen menzilin (dönüştürücüye göre, m) `profil` dizisindeki örnek indisini döndürür.
 * Profil penceresi dışındaysa ya da girdiler geçersizse -1 döner.
 */
export function profilOrnekIndisi(menzilM: number, profilMenzilM: number, ornekSayisi: number): number {
  if (
    !Number.isFinite(menzilM) ||
    !Number.isFinite(profilMenzilM) ||
    profilMenzilM <= 0 ||
    !Number.isInteger(ornekSayisi) ||
    ornekSayisi <= 0 ||
    menzilM < 0 ||
    menzilM >= profilMenzilM
  ) {
    return -1;
  }
  const idx = Math.floor((menzilM / profilMenzilM) * ornekSayisi);
  return idx >= ornekSayisi ? ornekSayisi - 1 : idx;
}

/**
 * `yuk_ping1d` profil pencere uzunluğunu taşımadığından, geçerli dibe mesafeden
 * A5 varsayılan otomatik menzil çarpanı (`1,5×`) ile profil menzilini (m) kestirir.
 */
export function tahminiProfilMenzili(
  mesafeM: number | null,
  oncekiMenzilM: number,
  carpan = VARSAYILAN_OTO_MENZIL_CARPANI,
): number {
  if (mesafeM !== null && Number.isFinite(mesafeM) && mesafeM > 0 && Number.isFinite(carpan) && carpan > 0) {
    return Math.max(0.5, Math.min(100, mesafeM * carpan));
  }
  if (Number.isFinite(oncekiMenzilM) && oncekiMenzilM > 0) {
    return Math.max(0.5, Math.min(100, oncekiMenzilM));
  }
  return VARSAYILAN_PROFIL_MENZIL_M;
}

/** Ping1D taban tespitinin çizime geçerli sayılıp sayılmayacağı (bit0 = geçerli, mesafe sonlu ve ≥ 0). */
export function ping1dTabanGecerli(mesafeM: number | null, flags: number): boolean {
  return mesafeM !== null && Number.isFinite(mesafeM) && mesafeM >= 0 && (flags & 1) !== 0;
}

/** Tüm örnekleri sıfır ya da boş olan sonar satırı (ör. yüzeyde havada tarama). */
export function satirBosMu(ornekler: Uint8Array): boolean {
  for (let i = 0; i < ornekler.length; i++) {
    if (ornekler[i]! > 0) return false;
  }
  return true;
}

/**
 * Sabit bellekli Ping1D geçmiş halka tamponu (döngüde bellek ayırmaz).
 * En fazla 5 dakikalık (300 s) akışı 20 Hz'de saklamak üzere varsayılan kapasite 6 400 pingdir.
 */
export class EkoGecmisHalkasi {
  readonly kapasite: number;
  readonly azamiOrnek: number;
  readonly zamanS: Float64Array;
  readonly mesafeM: Float32Array;
  readonly guven: Float32Array;
  readonly aracDerinlikM: Float32Array;
  readonly profilMenzilM: Float32Array;
  readonly gecerli: Uint8Array;
  readonly ornekSayisi: Uint16Array;
  readonly profiller: Uint8Array;

  private yaz = 0;
  private adet = 0;

  constructor(kapasite = 6400, azamiOrnek = PING1D_AZAMI_ORNEK) {
    this.kapasite = Math.max(1, Math.floor(kapasite));
    this.azamiOrnek = Math.max(1, Math.floor(azamiOrnek));
    this.zamanS = new Float64Array(this.kapasite);
    this.mesafeM = new Float32Array(this.kapasite);
    this.guven = new Float32Array(this.kapasite);
    this.aracDerinlikM = new Float32Array(this.kapasite);
    this.profilMenzilM = new Float32Array(this.kapasite);
    this.gecerli = new Uint8Array(this.kapasite);
    this.ornekSayisi = new Uint16Array(this.kapasite);
    this.profiller = new Uint8Array(this.kapasite * this.azamiOrnek);
  }

  get boyut(): number {
    return this.adet;
  }

  temizle(): void {
    this.yaz = 0;
    this.adet = 0;
  }

  /** En eskiden en yeniye `sira`. kaydın fiziksel dizini (`0 <= sira < boyut`). */
  dizin(sira: number): number {
    if (this.adet < this.kapasite) return sira;
    const p = this.yaz + sira;
    return p >= this.kapasite ? p - this.kapasite : p;
  }

  /** En son eklenen kaydın fiziksel dizini; boşsa -1. */
  sonDizin(): number {
    if (this.adet === 0) return -1;
    return this.dizin(this.adet - 1);
  }

  /** Yeni ping kaydı ekler ve yazıldığı fiziksel dizini döndürür (sıfır ayırma). */
  ekle(
    tS: number,
    mesafeM: number,
    guven: number,
    aracDerinlikM: number,
    profilMenzilM: number,
    gecerli: boolean,
    profil: Uint8Array,
  ): number {
    const k = this.yaz;
    this.zamanS[k] = tS;
    this.mesafeM[k] = mesafeM;
    this.guven[k] = guven;
    this.aracDerinlikM[k] = aracDerinlikM;
    this.profilMenzilM[k] = profilMenzilM;
    this.gecerli[k] = gecerli ? 1 : 0;
    const n = profil.length < this.azamiOrnek ? profil.length : this.azamiOrnek;
    this.ornekSayisi[k] = n;
    const ofset = k * this.azamiOrnek;
    for (let i = 0; i < n; i++) {
      this.profiller[ofset + i] = profil[i]!;
    }
    this.yaz = k + 1 >= this.kapasite ? 0 : k + 1;
    if (this.adet < this.kapasite) this.adet++;
    return k;
  }

  /** `tS` anına en yakın kaydın fiziksel dizinini ikili aramayla bulur; `azamiFarkS` aşılırsa -1. */
  enYakinDizin(tS: number, azamiFarkS: number): number {
    const n = this.adet;
    if (n === 0 || !Number.isFinite(tS) || !Number.isFinite(azamiFarkS) || azamiFarkS < 0) return -1;
    const ilkIdx = this.dizin(0);
    const sonIdx = this.dizin(n - 1);
    const tIlk = this.zamanS[ilkIdx]!;
    const tSon = this.zamanS[sonIdx]!;
    if (tS <= tIlk) return tIlk - tS <= azamiFarkS ? ilkIdx : -1;
    if (tS >= tSon) return tS - tSon <= azamiFarkS ? sonIdx : -1;

    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const midIdx = this.dizin(mid);
      if (this.zamanS[midIdx]! <= tS) lo = mid + 1;
      else hi = mid;
    }
    const oncekiIdx = this.dizin(lo - 1);
    const sonrakiIdx = this.dizin(lo);
    const fO = Math.abs(tS - this.zamanS[oncekiIdx]!);
    const fS = Math.abs(this.zamanS[sonrakiIdx]! - tS);
    const secilen = fS <= fO ? sonrakiIdx : oncekiIdx;
    const fark = fS <= fO ? fS : fO;
    return fark <= azamiFarkS ? secilen : -1;
  }

  /**
   * `baslangicTS` ve sonrasındaki geçerli kayıtlarda görülen en büyük menzil ya da taban derinliği (m).
   * Geçerli kayıt yoksa 0 döner.
   */
  pencereAzamiM(baslangicTS: number, kip: EkoOlcekKipi): number {
    let azami = 0;
    for (let i = this.adet - 1; i >= 0; i--) {
      const idx = this.dizin(i);
      if (this.zamanS[idx]! < baslangicTS) break;
      if (this.gecerli[idx]! === 0) continue;
      const m = this.mesafeM[idx]!;
      if (!Number.isFinite(m) || m < 0) continue;
      if (kip === 'derinlik') {
        const d = this.aracDerinlikM[idx]!;
        const td = Number.isFinite(d) ? d + m : m;
        if (td > azami) azami = td;
      } else if (m > azami) {
        azami = m;
      }
    }
    return azami;
  }
}
