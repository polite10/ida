// Sonar haritası panelinin saf hesapları (DOM'suz; birim test edilebilir).
//
// Koordinat ve açı kuralları (sonar.ts, harita.ts, bicim.ts, katalog.ts):
// - Dünya çerçevesi NED: kuzey (+N, yukarı), doğu (+E, sağa), derinlik (+D, aşağı).
// - Araç pruva açısı (`pruvaRad`): kuzeyden (0 rad) saat yönünde doğuya (+π/2 rad) artar.
// - Ping360 demet açısı (`aci_grad`): [0, 399] grad (400 grad = 2π rad);
//   gövde pruvasından saat yönünde (sancağa) doğru artar (sonar.ts:162, 171-172).
// - Ping360 örnek menzili (A3 §3.4; sonar.ts:6, sonar-hesap.ts:22):
//     r_i = c · (2i + 1) · ornek_periyodu · 25 ns / 4
//   Son kutunun nominal menzili r_{n-1} = sonMenzilM olduğundan:
//     r_i = sonMenzilM · (2i + 1) / (2n - 1).
// - Eğik menzil düzeltmesi yapılmaz (yatay tarama düzlemi varsayımı).

export { ping360Menzil, type Ping360Ayari } from './sonar-hesap';

/** Varsayılan ızgara hücre kenarı (m). */
export const VARSAYILAN_HUCRE_BOYU_M = 0.25;
/** Varsayılan ızgara kenar uzunluğu (hücre): 480 × 0,25 m = 120 m × 120 m. */
export const VARSAYILAN_IZGARA_KENAR = 480;
/** Varsayılan konum halka tamponu kapasitesi (örnek). */
export const VARSAYILAN_KONUM_KAPASITESI = 256;
/** Varsayılan Ping1D taban derinliği izi kapasitesi (nokta). */
export const VARSAYILAN_TABAN_IZ_KAPASITESI = 4096;
/** Varsayılan Ping360 bekleme kuyruğu kapasitesi (satır; sabit bellek). */
export const VARSAYILAN_BEKLEME_KAPASITESI = 32;
/** Ping360 satırındaki azami örnek sayısı (A3 katalogu `yuk_ping360.ornekler`). */
export const PING360_AZAMI_ORNEK = 1200;
/** Sonar–konum zaman eşlemesi için üst yaş sınırı (0,5 s). */
export const AZAMI_ESLEME_YASI_NS = 500_000_000;
/** Konum aralığı henüz gözlenmediyse kullanılan başlangıç yaş sınırı (0,15 s). */
export const VARSAYILAN_ESLEME_YASI_NS = 150_000_000;
/** Gözlenen konum yayın aralığının kaç katının yaş sınırı olacağı. */
export const YAS_SINIRI_ARALIK_CARPANI = 3;
/** Bekleme kuyruğunda sonraki konum örneği gelmezse azami bekleme süresi (ms). */
export const VARSAYILAN_BEKLEME_SINIRI_MS = 120;

export type BirlestirmeModu = 'en_buyuk' | 'ortalama';

export interface IzgaraGeometri {
  /** Izgara merkezinin kuzey koordinatı (m). */
  merkezKuzey: number;
  /** Izgara merkezinin doğu koordinatı (m). */
  merkezDogu: number;
  /** Bir hücrenin kenar uzunluğu (m). */
  readonly hucreBoyuM: number;
  /** Kuzey–güney eksenindeki satır sayısı (satır 0 en kuzeydedir). */
  readonly satir: number;
  /** Batı–doğu eksenindeki sütun sayısı (sütun 0 en batıdadır). */
  readonly sutun: number;
}

export interface NedNokta {
  readonly kuzey: number;
  readonly dogu: number;
}

export interface IzgaraSinirlari {
  readonly kuzeyAlt: number;
  readonly kuzeyUst: number;
  readonly doguSol: number;
  readonly doguSag: number;
}

export interface KirliBolge {
  readonly degisen: number;
  readonly minSatir: number;
  readonly maxSatir: number;
  readonly minSutun: number;
  readonly maxSutun: number;
}

export interface KirliBolgeYazilabilir {
  degisen: number;
  minSatir: number;
  maxSatir: number;
  minSutun: number;
  maxSutun: number;
}

export interface KonumOrnegi {
  readonly t_ns: bigint;
  readonly kuzey: number;
  readonly dogu: number;
  readonly derinlik: number;
  readonly pruvaRad: number;
}

/** Önceden ayrılmış, yeniden kullanılan konum eşleme çıktısı (sıfır ayırma). */
export interface KonumCikti {
  t_ns: bigint;
  kuzey: number;
  dogu: number;
  derinlik: number;
  pruvaRad: number;
  farkNs: number;
}

export type Ping360SatirIsleyici = (
  poz: Readonly<KonumCikti>,
  aciGrad: number,
  sonMenzilM: number,
  ornekler: Uint8Array,
  ornekSayisi: number,
) => void;

const BOS_KIRLI: KirliBolge = {
  degisen: 0,
  minSatir: -1,
  maxSatir: -1,
  minSutun: -1,
  maxSutun: -1,
};

/** Ping360 açısını grad biriminden radyana çevirir (400 grad = 2π rad; sonar.ts:162). */
export function gradRadyana(aciGrad: number): number {
  return (aciGrad * 2 * Math.PI) / 400;
}

/**
 * A3 §3.4: Ping360 satırındaki `ornekIndis`. örneğin (0 ≤ i < nOrnek) nominal menzili (m).
 * `sonMenzilM`, `ping360Menzil` ile hesaplanan son kutunun (i = n − 1) menzilidir.
 */
export function ping360OrnekMenzili(ornekIndis: number, nOrnek: number, sonMenzilM: number): number {
  if (
    !Number.isInteger(nOrnek) ||
    nOrnek < 1 ||
    !Number.isInteger(ornekIndis) ||
    ornekIndis < 0 ||
    ornekIndis >= nOrnek ||
    !Number.isFinite(sonMenzilM) ||
    sonMenzilM <= 0
  ) {
    return Number.NaN;
  }
  return (sonMenzilM * (2 * ornekIndis + 1)) / (2 * nOrnek - 1);
}

/**
 * Bir Ping360 satırının `ornekIndis`. örneğinin NED düzlemindeki (kuzey, doğu) konumu (m).
 * Eğik menzil düzeltmesi yapılmaz; demet açısı pruvadan saat yönünde (sancağa) eklenir.
 */
export function ping360OrnekNed(
  aracKuzey: number,
  aracDogu: number,
  pruvaRad: number,
  aciGrad: number,
  ornekIndis: number,
  nOrnek: number,
  sonMenzilM: number,
): NedNokta {
  const r = ping360OrnekMenzili(ornekIndis, nOrnek, sonMenzilM);
  const azimut = pruvaRad + gradRadyana(aciGrad);
  return {
    kuzey: aracKuzey + r * Math.cos(azimut),
    dogu: aracDogu + r * Math.sin(azimut),
  };
}

/** Izgaranın NED düzlemindeki kenar sınırlarını (m) döndürür. */
export function izgaraSinirlari(g: Readonly<IzgaraGeometri>): IzgaraSinirlari {
  const yariDogu = (g.sutun * g.hucreBoyuM) / 2;
  const yariKuzey = (g.satir * g.hucreBoyuM) / 2;
  return {
    kuzeyAlt: g.merkezKuzey - yariKuzey,
    kuzeyUst: g.merkezKuzey + yariKuzey,
    doguSol: g.merkezDogu - yariDogu,
    doguSag: g.merkezDogu + yariDogu,
  };
}

/**
 * NED (kuzey, doğu) konumunu kuzey-yukarı ızgaradaki tek boyutlu hücre indisine çevirir.
 * Satır 0 en kuzey, sütun 0 en batıdır. Izgara dışındaysa ya da girdi sonlu değilse -1 döner.
 */
export function nedHucreIndisi(kuzey: number, dogu: number, g: Readonly<IzgaraGeometri>): number {
  if (
    !Number.isFinite(kuzey) ||
    !Number.isFinite(dogu) ||
    !Number.isFinite(g.merkezKuzey) ||
    !Number.isFinite(g.merkezDogu) ||
    !Number.isFinite(g.hucreBoyuM) ||
    g.hucreBoyuM <= 0 ||
    !Number.isInteger(g.satir) ||
    g.satir <= 0 ||
    !Number.isInteger(g.sutun) ||
    g.sutun <= 0
  ) {
    return -1;
  }
  const doguSol = g.merkezDogu - (g.sutun * g.hucreBoyuM) / 2;
  const kuzeyUst = g.merkezKuzey + (g.satir * g.hucreBoyuM) / 2;
  const sutun = Math.floor((dogu - doguSol) / g.hucreBoyuM);
  const satir = Math.floor((kuzeyUst - kuzey) / g.hucreBoyuM);
  if (sutun < 0 || sutun >= g.sutun || satir < 0 || satir >= g.satir) return -1;
  return satir * g.sutun + sutun;
}

/**
 * Görüntü eşiği ve kazancı (yalnız gösterim; ham birikimi değiştirmez).
 * Şiddet eşiğin altındaysa -1 (saydam) döner, aksi halde [0, 255] aralığında tamsayı.
 */
export function goruntuSiddeti(ham: number, esik: number, kazanc: number): number {
  if (!Number.isFinite(ham) || ham < esik) return -1;
  const olcekli = Math.round(ham * kazanc);
  if (olcekli <= 0) return 0;
  if (olcekli >= 255) return 255;
  return olcekli;
}

/** Ping1D taban derinliği = araç derinliği + dibe mesafe (m). Geçersiz girdide null. */
export function tabanDerinligi(aracDerinligiM: number, dibeMesafeM: number | null): number | null {
  if (dibeMesafeM === null || !Number.isFinite(aracDerinligiM) || !Number.isFinite(dibeMesafeM) || dibeMesafeM < 0) {
    return null;
  }
  return aracDerinligiM + dibeMesafeM;
}

/**
 * 0–255 şiddet → küçük uçlu RGBA (sonar.ts ile aynı 7 duraklı renk ölçeği).
 * Koyu laciverten su yeşili ve sarıya, tek yönlü artan parlaklık.
 */
export function sonarPaleti(): Uint32Array {
  const duraklar: readonly [number, readonly [number, number, number]][] = [
    [0, [5, 8, 12]],
    [0.12, [9, 28, 44]],
    [0.3, [14, 72, 96]],
    [0.5, [26, 132, 136]],
    [0.7, [120, 190, 120]],
    [0.86, [232, 214, 104]],
    [1, [255, 248, 222]],
  ];
  const lut = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let j = 0;
    while (j < duraklar.length - 2 && t > duraklar[j + 1]![0]) j++;
    const [t0, c0] = duraklar[j]!;
    const [t1, c1] = duraklar[j + 1]!;
    const f = (t - t0) / (t1 - t0);
    const r = Math.round(c0[0] + (c1[0] - c0[0]) * f);
    const g = Math.round(c0[1] + (c1[1] - c0[1]) * f);
    const b = Math.round(c0[2] + (c1[2] - c0[2]) * f);
    lut[i] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
  return lut;
}

/** Ping1D taban derinliği için renk ölçeği: sığ (açık camgöbeği) → orta (mavi) → derin (mor). */
export function derinlikPaleti(): Uint32Array {
  const duraklar: readonly [number, readonly [number, number, number]][] = [
    [0, [94, 234, 212]],
    [0.33, [56, 189, 248]],
    [0.67, [79, 118, 232]],
    [1, [168, 85, 247]],
  ];
  const lut = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let j = 0;
    while (j < duraklar.length - 2 && t > duraklar[j + 1]![0]) j++;
    const [t0, c0] = duraklar[j]!;
    const [t1, c1] = duraklar[j + 1]!;
    const f = (t - t0) / (t1 - t0);
    const r = Math.round(c0[0] + (c1[0] - c0[0]) * f);
    const g = Math.round(c0[1] + (c1[1] - c0[1]) * f);
    const b = Math.round(c0[2] + (c1[2] - c0[2]) * f);
    lut[i] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
  return lut;
}

/** Küçük uçlu RGBA 32-bit değerini CSS `rgb(...)` dizesine çevirir. */
export function rgbaCss(v: number): string {
  return `rgb(${v & 255},${(v >>> 8) & 255},${(v >>> 16) & 255})`;
}

/**
 * Sabit bellekli kuzey-yukarı sonar birikim ızgarası.
 * Hem en büyük (`enBuyuk`, `Uint8Array`) hem ortalama (`toplam`, `Float32Array` ve `adet`, `Uint16Array`)
 * birleştirmesini aynı anda tutar; döngü içinde yeni dizi ayırmaz.
 */
export class SonarIzgara {
  readonly geometri: IzgaraGeometri;
  readonly toplamHucre: number;
  readonly enBuyuk: Uint8Array;
  readonly toplam: Float32Array;
  readonly adet: Uint16Array;

  doluHucreSayisi = 0;
  eklenenSatir = 0;
  doluMinSatir = -1;
  doluMaxSatir = -1;
  doluMinSutun = -1;
  doluMaxSutun = -1;
  private readonly kirliCikti: KirliBolgeYazilabilir = {
    degisen: 0,
    minSatir: -1,
    maxSatir: -1,
    minSutun: -1,
    maxSutun: -1,
  };

  constructor(ayar: Partial<IzgaraGeometri> = {}) {
    const hucreBoyuM = ayar.hucreBoyuM ?? VARSAYILAN_HUCRE_BOYU_M;
    const satir = ayar.satir ?? VARSAYILAN_IZGARA_KENAR;
    const sutun = ayar.sutun ?? VARSAYILAN_IZGARA_KENAR;
    const merkezKuzey = ayar.merkezKuzey ?? 0;
    const merkezDogu = ayar.merkezDogu ?? 0;
    this.geometri = { merkezKuzey, merkezDogu, hucreBoyuM, satir, sutun };
    this.toplamHucre = satir * sutun;
    this.enBuyuk = new Uint8Array(this.toplamHucre);
    this.toplam = new Float32Array(this.toplamHucre);
    this.adet = new Uint16Array(this.toplamHucre);
  }

  /** Bütün hücreleri sıfırlar; ayrılmış dizileri yeniden kullanır. */
  temizle(): void {
    this.enBuyuk.fill(0);
    this.toplam.fill(0);
    this.adet.fill(0);
    this.doluHucreSayisi = 0;
    this.eklenenSatir = 0;
    this.doluMinSatir = -1;
    this.doluMaxSatir = -1;
    this.doluMinSutun = -1;
    this.doluMaxSutun = -1;
  }

  /** Izgara merkezini değiştirir ve mevcut birikimi temizler (yeni dizi ayırmaz). */
  merkezAyarla(merkezKuzey: number, merkezDogu: number): void {
    this.geometri.merkezKuzey = merkezKuzey;
    this.geometri.merkezDogu = merkezDogu;
    this.temizle();
  }

  /**
   * Bir Ping360 satırını ızgaraya biriktirir.
   * Bütün örnekleri sıfır olan satır (araç yüzeydeyken boş tarama) haritayı silmemek ve
   * ortalamayı seyreltmemek için atlanır; sualtı satırındaki sıfır kutular (gölgeler) katılır.
   * Sonuç önceden ayrılmış `hedef` nesnesine yazılır (satır başına geçici nesne üretilmez).
   */
  satirBiriktir(
    aracKuzey: number,
    aracDogu: number,
    pruvaRad: number,
    aciGrad: number,
    sonMenzilM: number,
    ornekler: Uint8Array,
    ornekSayisi = ornekler.length,
    hedef: KirliBolgeYazilabilir = this.kirliCikti,
  ): KirliBolge {
    const n = ornekSayisi < ornekler.length ? ornekSayisi : ornekler.length;
    if (
      n <= 0 ||
      !Number.isFinite(sonMenzilM) ||
      sonMenzilM <= 0 ||
      !Number.isFinite(aracKuzey) ||
      !Number.isFinite(aracDogu) ||
      !Number.isFinite(pruvaRad) ||
      !Number.isFinite(aciGrad)
    ) {
      hedef.degisen = 0;
      hedef.minSatir = -1;
      hedef.maxSatir = -1;
      hedef.minSutun = -1;
      hedef.maxSutun = -1;
      return BOS_KIRLI;
    }

    // Yüzeyde boş tarama: tümü sıfır satır hiçbir hücreyi değiştirmez.
    let bos = true;
    for (let i = 0; i < n; i++) {
      if (ornekler[i]! > 0) {
        bos = false;
        break;
      }
    }
    if (bos) {
      hedef.degisen = 0;
      hedef.minSatir = -1;
      hedef.maxSatir = -1;
      hedef.minSutun = -1;
      hedef.maxSutun = -1;
      return BOS_KIRLI;
    }

    const { merkezKuzey, merkezDogu, hucreBoyuM, satir, sutun } = this.geometri;
    const doguSol = merkezDogu - (sutun * hucreBoyuM) / 2;
    const kuzeyUst = merkezKuzey + (satir * hucreBoyuM) / 2;
    const tersHucre = 1 / hucreBoyuM;

    const azimut = pruvaRad + gradRadyana(aciGrad);
    const cosA = Math.cos(azimut);
    const sinA = Math.sin(azimut);
    const payda = 2 * n - 1;

    let degisen = 0;
    let minSatir = satir;
    let maxSatir = -1;
    let minSutun = sutun;
    let maxSutun = -1;

    for (let i = 0; i < n; i++) {
      const r = (sonMenzilM * (2 * i + 1)) / payda;
      const kuzey = aracKuzey + r * cosA;
      const dogu = aracDogu + r * sinA;
      const c = Math.floor((dogu - doguSol) * tersHucre);
      const rr = Math.floor((kuzeyUst - kuzey) * tersHucre);
      if (c < 0 || c >= sutun || rr < 0 || rr >= satir) continue;

      const idx = rr * sutun + c;
      const v = ornekler[i]!;
      const oncekiAdet = this.adet[idx]!;
      if (oncekiAdet === 0) this.doluHucreSayisi++;
      if (v > this.enBuyuk[idx]!) this.enBuyuk[idx] = v;
      if (oncekiAdet < 65535) {
        this.toplam[idx] = this.toplam[idx]! + v;
        this.adet[idx] = oncekiAdet + 1;
      } else {
        // Uint16 taşmasını önlemek için 65535'te doyur ve kayan ortalama ile güncelle.
        this.toplam[idx] = (this.toplam[idx]! / 65535) * 65534 + v;
      }

      degisen++;
      if (rr < minSatir) minSatir = rr;
      if (rr > maxSatir) maxSatir = rr;
      if (c < minSutun) minSutun = c;
      if (c > maxSutun) maxSutun = c;
    }

    if (degisen === 0) {
      hedef.degisen = 0;
      hedef.minSatir = -1;
      hedef.maxSatir = -1;
      hedef.minSutun = -1;
      hedef.maxSutun = -1;
      return BOS_KIRLI;
    }
    this.eklenenSatir++;
    if (this.doluMinSatir < 0 || minSatir < this.doluMinSatir) this.doluMinSatir = minSatir;
    if (maxSatir > this.doluMaxSatir) this.doluMaxSatir = maxSatir;
    if (this.doluMinSutun < 0 || minSutun < this.doluMinSutun) this.doluMinSutun = minSutun;
    if (maxSutun > this.doluMaxSutun) this.doluMaxSutun = maxSutun;

    hedef.degisen = degisen;
    hedef.minSatir = minSatir;
    hedef.maxSatir = maxSatir;
    hedef.minSutun = minSutun;
    hedef.maxSutun = maxSutun;
    return hedef;
  }

  /**
   * Seçilen birleştirme kipinde hücrenin ham şiddet değeri [0, 255].
   * Hücre hiç örnek almadıysa ya da indis geçersizse -1 döner.
   */
  hucreDegeri(indis: number, mod: BirlestirmeModu): number {
    if (indis < 0 || indis >= this.toplamHucre) return -1;
    const a = this.adet[indis]!;
    if (a === 0) return -1;
    if (mod === 'en_buyuk') return this.enBuyuk[indis]!;
    return this.toplam[indis]! / a;
  }

  /** Dolu hücrelerin NED düzlemindeki kaplama dikdörtgeni; boşsa null. */
  doluSinirlar(): IzgaraSinirlari | null {
    if (this.doluMinSatir < 0) return null;
    const { doguSol, kuzeyUst } = izgaraSinirlari(this.geometri);
    const h = this.geometri.hucreBoyuM;
    return {
      kuzeyUst: kuzeyUst - this.doluMinSatir * h,
      kuzeyAlt: kuzeyUst - (this.doluMaxSatir + 1) * h,
      doguSol: doguSol + this.doluMinSutun * h,
      doguSag: doguSol + (this.doluMaxSutun + 1) * h,
    };
  }
}

const ARALIK_PENCERE = 8;

/**
 * Zaman damgasına en yakın araç konum/yön örneğini ikili aramayla bulan sabit bellekli halka tampon.
 * Zamanlar başlangıca göre fark (`Float64Array`, ns) olarak saklanır: sıcak arama döngüsünde
 * `bigint` karşılaştırması ve geçici nesne ayırması yapılmaz.
 * Ayrıca gözlenen konum yayın aralığını (medyan) ve geçersiz kestirim penceresini izler.
 */
export class KonumTamponu {
  readonly kapasite: number;
  private readonly zaman: BigInt64Array;
  private readonly goreceliNs: Float64Array;
  private readonly kuzey: Float64Array;
  private readonly dogu: Float64Array;
  private readonly derinlik: Float64Array;
  private readonly pruva: Float64Array;
  private readonly araliklar = new Float64Array(ARALIK_PENCERE);
  private readonly aralikSirali = new Float64Array(ARALIK_PENCERE);
  private yaz = 0;
  private adet = 0;
  private tabanVar = false;
  private tabanNs = 0n;
  private aralikYaz = 0;
  private aralikAdet = 0;
  private gecersizBasRel = Number.POSITIVE_INFINITY;
  private gecersizBitRel = Number.NEGATIVE_INFINITY;

  constructor(kapasite = VARSAYILAN_KONUM_KAPASITESI) {
    this.kapasite = Math.max(1, Math.floor(kapasite));
    this.zaman = new BigInt64Array(this.kapasite);
    this.goreceliNs = new Float64Array(this.kapasite);
    this.kuzey = new Float64Array(this.kapasite);
    this.dogu = new Float64Array(this.kapasite);
    this.derinlik = new Float64Array(this.kapasite);
    this.pruva = new Float64Array(this.kapasite);
  }

  get boyut(): number {
    return this.adet;
  }

  temizle(): void {
    this.yaz = 0;
    this.adet = 0;
    this.tabanVar = false;
    this.tabanNs = 0n;
    this.aralikYaz = 0;
    this.aralikAdet = 0;
    this.gecersizBasRel = Number.POSITIVE_INFINITY;
    this.gecersizBitRel = Number.NEGATIVE_INFINITY;
  }

  private fizikselIndis(mantiksal: number): number {
    const bas = this.adet < this.kapasite ? 0 : this.yaz;
    const p = bas + mantiksal;
    return p >= this.kapasite ? p - this.kapasite : p;
  }

  /**
   * Geçersiz kestirim başlangıcını veya devamını işaretler; tampona konum eklemez.
   * Geçersizlik penceresindeki zamanlar eski geçerli pozla eşlenmez.
   */
  gecersizIsaretle(t_ns: bigint): void {
    if (!this.tabanVar) {
      this.tabanNs = t_ns;
      this.tabanVar = true;
    }
    const rel = Number(t_ns - this.tabanNs);
    if (this.gecersizBitRel !== Number.POSITIVE_INFINITY) {
      this.gecersizBasRel = rel;
      this.gecersizBitRel = Number.POSITIVE_INFINITY;
    } else if (rel < this.gecersizBasRel) {
      this.gecersizBasRel = rel;
    }
  }

  /** Verilen zaman damgası geçersiz kestirim penceresinin içinde mi? */
  gecersizAraliktaMiNs(t_ns: bigint): boolean {
    if (!this.tabanVar || this.gecersizBasRel === Number.POSITIVE_INFINITY) return false;
    const rel = Number(t_ns - this.tabanNs);
    return rel >= this.gecersizBasRel && rel < this.gecersizBitRel;
  }

  /** Tampondaki en yeni geçerli konum örneği verilen `t_ns` anına ulaştı ya da geçti mi? */
  sonZamanGectiMi(t_ns: bigint): boolean {
    if (this.adet === 0 || !this.tabanVar) return false;
    const sonIdx = this.fizikselIndis(this.adet - 1);
    return this.goreceliNs[sonIdx]! >= Number(t_ns - this.tabanNs);
  }

  /** Son gözlenen konum örnekleri arasındaki medyan zaman aralığı (ns); henüz yoksa 0. */
  gozlenenAralikNs(): number {
    const n = this.aralikAdet;
    if (n === 0) return 0;
    const s = this.aralikSirali;
    for (let i = 0; i < n; i++) s[i] = this.araliklar[i]!;
    for (let i = 1; i < n; i++) {
      const v = s[i]!;
      let j = i - 1;
      while (j >= 0 && s[j]! > v) {
        s[j + 1] = s[j]!;
        j--;
      }
      s[j + 1] = v;
    }
    const orta = n >>> 1;
    if ((n & 1) === 1) return s[orta]!;
    return (s[orta - 1]! + s[orta]!) * 0.5;
  }

  /**
   * Konum akışının gözlenen aralığının `carpan` katı kadar yaş sınırı (ns); `ustSinirNs` (0,5 s) ile sınırlı.
   * Henüz aralık gözlenmediyse `VARSAYILAN_ESLEME_YASI_NS` ile sınırlı değer döner.
   */
  eslemeYasSiniriNs(carpan = YAS_SINIRI_ARALIK_CARPANI, ustSinirNs = AZAMI_ESLEME_YASI_NS): number {
    const aralik = this.gozlenenAralikNs();
    if (aralik <= 0) return Math.min(ustSinirNs, VARSAYILAN_ESLEME_YASI_NS);
    return Math.min(ustSinirNs, aralik * carpan);
  }

  ekle(t_ns: bigint, kuzey: number, dogu: number, derinlik: number, pruvaRad: number): void {
    if (!Number.isFinite(kuzey) || !Number.isFinite(dogu) || !Number.isFinite(pruvaRad)) return;
    if (!this.tabanVar) {
      this.tabanNs = t_ns;
      this.tabanVar = true;
    }
    const rel = Number(t_ns - this.tabanNs);
    const gecersizlikKapandi = this.gecersizBitRel === Number.POSITIVE_INFINITY && rel >= this.gecersizBasRel;
    if (gecersizlikKapandi) {
      this.gecersizBitRel = rel;
    }

    if (this.adet === 0) {
      this.zaman[0] = t_ns;
      this.goreceliNs[0] = rel;
      this.kuzey[0] = kuzey;
      this.dogu[0] = dogu;
      this.derinlik[0] = derinlik;
      this.pruva[0] = pruvaRad;
      this.yaz = this.kapasite > 1 ? 1 : 0;
      this.adet = 1;
      return;
    }

    const sonIdx = this.fizikselIndis(this.adet - 1);
    const sonRel = this.goreceliNs[sonIdx]!;
    if (rel >= sonRel) {
      const dt = rel - sonRel;
      // Geçersizlik boşluğunun süresi normal konum yayın aralığını şişirmesin.
      if (!gecersizlikKapandi && dt > 0) {
        this.araliklar[this.aralikYaz] = dt;
        this.aralikYaz = (this.aralikYaz + 1) % ARALIK_PENCERE;
        if (this.aralikAdet < ARALIK_PENCERE) this.aralikAdet++;
      }
      const k = this.yaz;
      this.zaman[k] = t_ns;
      this.goreceliNs[k] = rel;
      this.kuzey[k] = kuzey;
      this.dogu[k] = dogu;
      this.derinlik[k] = derinlik;
      this.pruva[k] = pruvaRad;
      this.yaz = k + 1 >= this.kapasite ? 0 : k + 1;
      if (this.adet < this.kapasite) this.adet++;
      return;
    }

    // İstisnai sıra dışı örnek: azalmayan sıralamayı koru ki ikili arama bozulmasın.
    const ilkIdx = this.fizikselIndis(0);
    if (this.adet === this.kapasite && rel < this.goreceliNs[ilkIdx]!) return;
    if (this.adet < this.kapasite) {
      this.yaz = this.yaz + 1 >= this.kapasite ? 0 : this.yaz + 1;
      this.adet++;
    } else {
      this.yaz = this.yaz + 1 >= this.kapasite ? 0 : this.yaz + 1;
    }
    let m = this.adet - 1;
    while (m > 0) {
      const onceki = this.fizikselIndis(m - 1);
      if (this.goreceliNs[onceki]! <= rel) break;
      const simdiki = this.fizikselIndis(m);
      this.zaman[simdiki] = this.zaman[onceki]!;
      this.goreceliNs[simdiki] = this.goreceliNs[onceki]!;
      this.kuzey[simdiki] = this.kuzey[onceki]!;
      this.dogu[simdiki] = this.dogu[onceki]!;
      this.derinlik[simdiki] = this.derinlik[onceki]!;
      this.pruva[simdiki] = this.pruva[onceki]!;
      m--;
    }
    const hedef = this.fizikselIndis(m);
    this.zaman[hedef] = t_ns;
    this.goreceliNs[hedef] = rel;
    this.kuzey[hedef] = kuzey;
    this.dogu[hedef] = dogu;
    this.derinlik[hedef] = derinlik;
    this.pruva[hedef] = pruvaRad;
  }

  /** Sıcak arama yolu: `Float64Array` üzerinde ikili arama (sıfır `bigint`, sıfır ayırma). */
  private enYakinIndis(rel: number, azamiFarkNs: number): number {
    const n = this.adet;
    if (n === 0) return -1;
    if (rel >= this.gecersizBasRel && rel < this.gecersizBitRel) return -1;

    const cap = this.kapasite;
    const bas = n < cap ? 0 : this.yaz;
    const ilkIdx = bas;
    const sonP = bas + n - 1;
    const sonIdx = sonP >= cap ? sonP - cap : sonP;
    const tIlk = this.goreceliNs[ilkIdx]!;
    const tSon = this.goreceliNs[sonIdx]!;

    let oncekiIdx = -1;
    let sonrakiIdx = -1;
    if (rel < tIlk) {
      sonrakiIdx = ilkIdx;
      for (let m = 1; m < n; m++) {
        const p = bas + m;
        const ix = p >= cap ? p - cap : p;
        if (this.goreceliNs[ix]! === tIlk) sonrakiIdx = ix;
        else break;
      }
    } else if (rel >= tSon) {
      oncekiIdx = sonIdx;
    } else {
      let lo = 0;
      let hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        const pm = bas + mid;
        const midIdx = pm >= cap ? pm - cap : pm;
        if (this.goreceliNs[midIdx]! <= rel) lo = mid + 1;
        else hi = mid;
      }
      const pO = bas + lo - 1;
      oncekiIdx = pO >= cap ? pO - cap : pO;
      const pS = bas + lo;
      sonrakiIdx = pS >= cap ? pS - cap : pS;
    }

    // Geçersiz kestirim penceresinin öbür tarafındaki örneğe atlanmaz.
    if (this.gecersizBasRel !== Number.POSITIVE_INFINITY && this.gecersizBasRel < this.gecersizBitRel) {
      if (oncekiIdx >= 0 && this.goreceliNs[oncekiIdx]! < this.gecersizBasRel && rel >= this.gecersizBitRel) {
        oncekiIdx = -1;
      }
      if (sonrakiIdx >= 0 && this.goreceliNs[sonrakiIdx]! >= this.gecersizBitRel && rel < this.gecersizBasRel) {
        sonrakiIdx = -1;
      }
    }

    let secilen = -1;
    let enKucukFark = Number.POSITIVE_INFINITY;
    if (oncekiIdx >= 0) {
      secilen = oncekiIdx;
      enKucukFark = Math.abs(rel - this.goreceliNs[oncekiIdx]!);
    }
    if (sonrakiIdx >= 0) {
      const f = Math.abs(this.goreceliNs[sonrakiIdx]! - rel);
      // Eşit uzaklıkta daha yeni (daha büyük zamanlı) örnek yeğlenir.
      if (secilen < 0 || f <= enKucukFark) {
        secilen = sonrakiIdx;
        enKucukFark = f;
      }
    }
    if (secilen < 0 || enKucukFark > azamiFarkNs) return -1;
    return secilen;
  }

  /**
   * Verilen `t_ns` zaman damgasına en yakın örneği önceden ayrılmış `cikti` nesnesine yazar.
   * Eşleşme yoksa ya da `azamiFarkNs` aşılırsa `false` döner (sıfır geçici nesne).
   */
  enYakinYaz(t_ns: bigint, azamiFarkNs: number, cikti: KonumCikti): boolean {
    if (this.adet === 0 || !this.tabanVar) return false;
    const rel = Number(t_ns - this.tabanNs);
    const idx = this.enYakinIndis(rel, azamiFarkNs);
    if (idx < 0) return false;
    cikti.t_ns = this.zaman[idx]!;
    cikti.kuzey = this.kuzey[idx]!;
    cikti.dogu = this.dogu[idx]!;
    cikti.derinlik = this.derinlik[idx]!;
    cikti.pruvaRad = this.pruva[idx]!;
    cikti.farkNs = Math.abs(this.goreceliNs[idx]! - rel);
    return true;
  }

  /**
   * Verilen `t_ns` zaman damgasına en yakın örneği döndürür.
   * Eşit uzaklıkta daha yeni (daha büyük zamanlı) örnek yeğlenir.
   * `azamiFarkNs` verildiyse ve en yakın örnek bundan uzaksa `null` döner.
   */
  enYakin(t_ns: bigint, azamiFarkNs?: bigint): KonumOrnegi | null {
    if (this.adet === 0 || !this.tabanVar) return null;
    const sinir = azamiFarkNs === undefined ? Number.POSITIVE_INFINITY : Number(azamiFarkNs);
    const rel = Number(t_ns - this.tabanNs);
    const idx = this.enYakinIndis(rel, sinir);
    if (idx < 0) return null;
    return {
      t_ns: this.zaman[idx]!,
      kuzey: this.kuzey[idx]!,
      dogu: this.dogu[idx]!,
      derinlik: this.derinlik[idx]!,
      pruvaRad: this.pruva[idx]!,
    };
  }
}

/**
 * Ping360 satırları için sabit bellekli bekleme kuyruğu.
 * Satır geldiği anda eşlenmez: satır zamanından sonraki ilk konum örneği gelince
 * (ya da `beklemeSiniriMs` dolunca) önceki ve sonraki konumdan zamanca en yakın olan seçilir.
 * Yaş sınırı dışındaki satırlar ile kuyruk taşmasından düşen en eski satırlar `eslenemeyen` sayacına yazılır.
 */
export class Ping360BeklemeKuyrugu {
  readonly kapasite: number;
  readonly azamiOrnek: number;
  readonly beklemeSiniriMs: number;
  private readonly zamanNs: BigInt64Array;
  private readonly varisMs: Float64Array;
  private readonly aciGrad: Uint16Array;
  private readonly sonMenzilM: Float64Array;
  private readonly ornekSayisi: Uint16Array;
  private readonly veri: Uint8Array[];
  private readonly pozCikti: KonumCikti = {
    t_ns: 0n,
    kuzey: 0,
    dogu: 0,
    derinlik: 0,
    pruvaRad: 0,
    farkNs: 0,
  };
  private bas = 0;
  private adet = 0;
  eslenemeyen = 0;
  tasan = 0;

  constructor(
    kapasite = VARSAYILAN_BEKLEME_KAPASITESI,
    azamiOrnek = PING360_AZAMI_ORNEK,
    beklemeSiniriMs = VARSAYILAN_BEKLEME_SINIRI_MS,
  ) {
    this.kapasite = Math.max(1, Math.floor(kapasite));
    this.azamiOrnek = Math.max(1, Math.floor(azamiOrnek));
    this.beklemeSiniriMs = Math.max(0, beklemeSiniriMs);
    this.zamanNs = new BigInt64Array(this.kapasite);
    this.varisMs = new Float64Array(this.kapasite);
    this.aciGrad = new Uint16Array(this.kapasite);
    this.sonMenzilM = new Float64Array(this.kapasite);
    this.ornekSayisi = new Uint16Array(this.kapasite);
    this.veri = Array.from({ length: this.kapasite }, () => new Uint8Array(this.azamiOrnek));
  }

  get boyut(): number {
    return this.adet;
  }

  temizle(): void {
    this.bas = 0;
    this.adet = 0;
    this.eslenemeyen = 0;
    this.tasan = 0;
  }

  /** Kuyruğa yeni Ping360 satırı ekler; kuyruk doluysa en eski satır düşer ve `eslenemeyen` artar. */
  ekle(t_ns: bigint, aciGrad: number, sonMenzilM: number, ornekler: Uint8Array, simdiMs: number): void {
    if (this.adet === this.kapasite) {
      this.bas = this.bas + 1 >= this.kapasite ? 0 : this.bas + 1;
      this.adet--;
      this.eslenemeyen++;
      this.tasan++;
    }
    const p = this.bas + this.adet;
    const k = p >= this.kapasite ? p - this.kapasite : p;
    const n = ornekler.length < this.azamiOrnek ? ornekler.length : this.azamiOrnek;
    const hedef = this.veri[k]!;
    if (ornekler.length === n) {
      hedef.set(ornekler, 0);
    } else {
      for (let i = 0; i < n; i++) hedef[i] = ornekler[i]!;
    }
    this.zamanNs[k] = t_ns;
    this.varisMs[k] = simdiMs;
    this.aciGrad[k] = aciGrad;
    this.sonMenzilM[k] = sonMenzilM;
    this.ornekSayisi[k] = n;
    this.adet++;
  }

  /**
   * Eşlenmeye hazır (sonraki konum örneği ulaşmış, geçersiz aralıkta ya da bekleme sınırı dolmuş)
   * satırları sırayla işler. Yaş sınırı dışındakiler işlenmez ve `eslenemeyen` sayacında sayılır.
   */
  bosalt(konum: KonumTamponu, simdiMs: number, isleyici: Ping360SatirIsleyici): number {
    let islenen = 0;
    while (this.adet > 0) {
      const idx = this.bas;
      const tSatir = this.zamanNs[idx]!;
      const gecersizde = konum.gecersizAraliktaMiNs(tSatir);
      const sonrakiGeldi = konum.sonZamanGectiMi(tSatir);
      const sureDoldu = simdiMs - this.varisMs[idx]! >= this.beklemeSiniriMs;
      if (!gecersizde && !sonrakiGeldi && !sureDoldu) break;

      this.bas = idx + 1 >= this.kapasite ? 0 : idx + 1;
      this.adet--;

      if (gecersizde) {
        this.eslenemeyen++;
        continue;
      }
      const yasSiniri = konum.eslemeYasSiniriNs();
      if (konum.enYakinYaz(tSatir, yasSiniri, this.pozCikti)) {
        isleyici(this.pozCikti, this.aciGrad[idx]!, this.sonMenzilM[idx]!, this.veri[idx]!, this.ornekSayisi[idx]!);
        islenen++;
      } else {
        this.eslenemeyen++;
      }
    }
    return islenen;
  }
}

/**
 * Ping1D taban derinliği izi için sabit bellekli halka tampon.
 * Her nokta (kuzey, doğu, tabanDerinlikM) üçlüsünü saklar; döngüde yeni dizi ayırmaz.
 */
export class TabanDerinlikIzi {
  readonly kapasite: number;
  readonly kuzey: Float64Array;
  readonly dogu: Float64Array;
  readonly derinlik: Float32Array;
  private yaz = 0;
  private adet = 0;
  private sonKuzey = Number.NaN;
  private sonDogu = Number.NaN;
  enAzDerinlik = Number.POSITIVE_INFINITY;
  enCokDerinlik = Number.NEGATIVE_INFINITY;

  constructor(kapasite = VARSAYILAN_TABAN_IZ_KAPASITESI) {
    this.kapasite = Math.max(1, Math.floor(kapasite));
    this.kuzey = new Float64Array(this.kapasite);
    this.dogu = new Float64Array(this.kapasite);
    this.derinlik = new Float32Array(this.kapasite);
  }

  get boyut(): number {
    return this.adet;
  }

  temizle(): void {
    this.yaz = 0;
    this.adet = 0;
    this.sonKuzey = Number.NaN;
    this.sonDogu = Number.NaN;
    this.enAzDerinlik = Number.POSITIVE_INFINITY;
    this.enCokDerinlik = Number.NEGATIVE_INFINITY;
  }

  /** Önceki noktadan en az `enAzAdimM` uzaktaysa (ya da ilk noktaysa) ekler. */
  ekle(kuzey: number, dogu: number, tabanDerinlikM: number, enAzAdimM = 0.25): boolean {
    if (!Number.isFinite(kuzey) || !Number.isFinite(dogu) || !Number.isFinite(tabanDerinlikM)) return false;
    if (this.adet > 0) {
      const dn = kuzey - this.sonKuzey;
      const de = dogu - this.sonDogu;
      if (dn * dn + de * de < enAzAdimM * enAzAdimM) return false;
    }
    const k = this.yaz;
    this.kuzey[k] = kuzey;
    this.dogu[k] = dogu;
    this.derinlik[k] = tabanDerinlikM;
    this.sonKuzey = kuzey;
    this.sonDogu = dogu;
    this.yaz = (k + 1) % this.kapasite;
    if (this.adet < this.kapasite) this.adet++;
    if (tabanDerinlikM < this.enAzDerinlik) this.enAzDerinlik = tabanDerinlikM;
    if (tabanDerinlikM > this.enCokDerinlik) this.enCokDerinlik = tabanDerinlikM;
    return true;
  }

  /** En eskiden en yeniye `sira`. örneğin iç dizinini döndürür (`0 <= sira < boyut`). */
  dizin(sira: number): number {
    if (this.adet < this.kapasite) return sira;
    return (this.yaz + sira) % this.kapasite;
  }
}
