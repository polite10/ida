// A3 ikili telemetri çerçevelerinin çözücüsü (A3 §3.1–3.4, A3-K18…K28).
//
// Bir WebSocket ikili iletisi bir ya da daha çok çerçeve taşır; her çerçeve
// 24 baytlık başlık ve `yuk_uzunlugu` bayt yükten oluşur. Yük alanları
// katalogdaki sırayla, doldurmasız ve küçük uçlu okunur.

import {
  BASLIK_BAYT,
  KANALLAR,
  YUKLER,
  type AlanTanimi,
  type KanalTanimi,
  type YokEtiketi,
  type YukAdi,
  type YukTipleri,
} from './katalog';

/** Başlık bayrak bitleri (A3-K28). */
export const BAYRAK = {
  KAYNAK_KAYIT: 1 << 0,
  OZET: 1 << 1,
  ONCESINDE_DUSME: 1 << 2,
  YER_GERCEGI: 1 << 3,
} as const;

/** `yuk_uzunlugu` üst sınırı (A3-K21). */
export const YUK_AZAMI_BAYT = 65536;

export interface CerceveBasligi {
  /** Kanalın zaman anlamına göre sim zamanı [ns] (A3-K26); kayıpsız. */
  readonly t_ns: bigint;
  readonly sira: number;
  readonly yuk_uzunlugu: number;
  readonly kanal_id: number;
  readonly kanal_surumu: number;
  readonly bayraklar: number;
}

export interface Cerceve<T = unknown> {
  readonly baslik: CerceveBasligi;
  readonly kanal: KanalTanimi;
  readonly yuk: T;
  /** A3-K24: değeri aralık ya da değer listesi dışında kalan, geçersiz UTF-8 taşıyan ya da `azami`'yi aşan alanların yolları. */
  readonly gecersiz: readonly string[];
  /** A3-K19: istemcinin bildiğinden küçük `kanal_surumu`'lu çerçevede yükte bulunmayan, "yok" sayılan alanlar. */
  readonly eksik: readonly string[];
}

/**
 * Çerçeve izleme kipinde kayıttan mı yayınlandı (`kaynak_kayit`; A3-K28, K112)? Kayıttan gelen değer
 * CANLI durum değildir: emniyet göstergeleri onu ayrı işaretler, canlı komutların etkinliği ona bakmaz.
 */
export function kayittanMi(c: Pick<Cerceve, 'baslik'>): boolean {
  return (c.baslik.bayraklar & BAYRAK.KAYNAK_KAYIT) !== 0;
}

/** İstemci tarafı sayaçlar (A3-K18, K24, K25). */
export interface CozucuSayaclari {
  ileti: number;
  cerceve: number;
  /** A3-K25: yük okuması `yuk_uzunlugu`'nu aşan ya da başlığı tutarsız çerçeve. */
  istemci_bozuk_cerceve: number;
  /** A3-K24: geçersiz gösterilen alan sayısı. */
  istemci_gecersiz_alan: number;
  /** A3-K18: bilinmeyen `kanal_id`, atlandı. */
  istemci_bilinmeyen_kanal: number;
  /** A3-K25: ileti sonunda 24 bayttan kısa kalan, atıldı. */
  istemci_kisa_kalan: number;
}

export function yeniSayaclar(): CozucuSayaclari {
  return {
    ileti: 0,
    cerceve: 0,
    istemci_bozuk_cerceve: 0,
    istemci_gecersiz_alan: 0,
    istemci_bilinmeyen_kanal: 0,
    istemci_kisa_kalan: 0,
  };
}

const KANAL_ID: ReadonlyMap<number, KanalTanimi> = new Map(KANALLAR.map((k) => [k.kanal_id, k as KanalTanimi]));
const KANAL_AD: ReadonlyMap<string, KanalTanimi> = new Map(KANALLAR.map((k) => [k.ad, k as KanalTanimi]));

export function kanalBul(adYaDaId: string | number): KanalTanimi | undefined {
  return typeof adYaDaId === 'number' ? KANAL_ID.get(adYaDaId) : KANAL_AD.get(adYaDaId);
}

/** "Yok" değerlerinin tamsayı karşılığı; NaN kayan noktalı alanlar içindir. */
export const YOK_TAMSAYI: Readonly<Record<Exclude<YokEtiketi, 'NaN'>, bigint>> = {
  INT64_MIN: -(1n << 63n),
  '2^64-1': (1n << 64n) - 1n,
  '0xFFFFFFFF': 0xffffffffn,
  '255': 255n,
  '-1': -1n,
  '0': 0n,
};

/** Okuma `son`'u aşınca atılan işaret (A3-K25). */
class TasmaHatasi {
  readonly tasma = true;
}
const TASMA = new TasmaHatasi();

const UTF8_KATI = new TextDecoder('utf-8', { fatal: true });
const UTF8_GEVSEK = new TextDecoder('utf-8');

class Okuyucu {
  konum: number;
  constructor(
    private readonly dv: DataView,
    baslangic: number,
    readonly son: number,
  ) {
    this.konum = baslangic;
  }
  private yer(n: number): number {
    const k = this.konum;
    if (k + n > this.son) throw TASMA;
    this.konum = k + n;
    return k;
  }
  kalan(): number {
    return this.son - this.konum;
  }
  /** Tamsayıyı ham (bigint) ve sayı olarak okur. */
  tamsayi(tip: string): { ham: bigint; sayi: number } {
    switch (tip) {
      case 'u8': {
        const v = this.dv.getUint8(this.yer(1));
        return { ham: BigInt(v), sayi: v };
      }
      case 'u16': {
        const v = this.dv.getUint16(this.yer(2), true);
        return { ham: BigInt(v), sayi: v };
      }
      case 'u32': {
        const v = this.dv.getUint32(this.yer(4), true);
        return { ham: BigInt(v), sayi: v };
      }
      case 'i32': {
        const v = this.dv.getInt32(this.yer(4), true);
        return { ham: BigInt(v), sayi: v };
      }
      case 'u64': {
        const v = this.dv.getBigUint64(this.yer(8), true);
        return { ham: v, sayi: Number.NaN }; // 64 bit: yalnız `ham` kullanılır
      }
      case 'i64': {
        const v = this.dv.getBigInt64(this.yer(8), true);
        return { ham: v, sayi: Number.NaN };
      }
      default:
        throw new Error('tamsayı değil: ' + tip);
    }
  }
  kayan(tip: string): number {
    return tip === 'f32' ? this.dv.getFloat32(this.yer(4), true) : this.dv.getFloat64(this.yer(8), true);
  }
  sayac(tip: 'u8' | 'u16' | 'u32'): number {
    return this.tamsayi(tip).sayi;
  }
  baytlar(n: number): Uint8Array {
    const k = this.yer(n);
    // Kopya: büyük iletinin arabelleğini tutmamak için.
    return new Uint8Array(this.dv.buffer.slice(this.dv.byteOffset + k, this.dv.byteOffset + k + n));
  }
}

interface OkumaDurumu {
  gecersiz: string[];
}

function tamsayiTipi(tip: string): boolean {
  return tip === 'u8' || tip === 'u16' || tip === 'u32' || tip === 'u64' || tip === 'i32' || tip === 'i64';
}

function skalerOku(o: Okuyucu, alan: AlanTanimi, yol: string, d: OkumaDurumu): number | bigint | null {
  if (tamsayiTipi(alan.tip)) {
    const { ham, sayi } = o.tamsayi(alan.tip);
    if (alan.yok !== undefined && alan.yok !== 'NaN' && ham === YOK_TAMSAYI[alan.yok]) return null;
    const altmisDort = alan.tip === 'u64' || alan.tip === 'i64';
    if (alan.degerler !== undefined && (altmisDort || !Object.prototype.hasOwnProperty.call(alan.degerler, sayi))) d.gecersiz.push(yol);
    else if (alan.aralik !== undefined && (ham < BigInt(alan.aralik[0]) || ham > BigInt(alan.aralik[1]))) d.gecersiz.push(yol);
    // 64 bit alanlar kayıpsız bigint olarak döner; Number'a çevrilmez.
    return altmisDort ? ham : sayi;
  }
  const v = o.kayan(alan.tip);
  if (Number.isNaN(v) && alan.yok === 'NaN') return null;
  if (!Number.isFinite(v)) d.gecersiz.push(yol);
  else if (alan.aralik !== undefined && (v < alan.aralik[0] || v > alan.aralik[1])) d.gecersiz.push(yol);
  return v;
}

function alanOku(o: Okuyucu, alan: AlanTanimi, yol: string, d: OkumaDurumu): unknown {
  switch (alan.tip) {
    case 'metin': {
      const n = o.sayac(alan.sayac ?? 'u16');
      const b = o.baytlar(n);
      if (alan.azami !== undefined && n > alan.azami) d.gecersiz.push(yol);
      try {
        return UTF8_KATI.decode(b);
      } catch {
        d.gecersiz.push(yol);
        return UTF8_GEVSEK.decode(b);
      }
    }
    case 'bayt_dizisi': {
      const n = o.sayac(alan.sayac ?? 'u16');
      if (alan.azami !== undefined && n > alan.azami) d.gecersiz.push(yol);
      return o.baytlar(n);
    }
    case 'dizi': {
      const n = o.sayac(alan.sayac ?? 'u16');
      if (alan.azami !== undefined && n > alan.azami) d.gecersiz.push(yol);
      const ogeler: Record<string, unknown>[] = [];
      for (let i = 0; i < n; i++) {
        const nesne: Record<string, unknown> = {};
        for (const alt of alan.oge ?? []) nesne[alt.ad] = alanOku(o, alt, `${yol}[${i}].${alt.ad}`, d);
        ogeler.push(nesne);
      }
      return ogeler;
    }
    default: {
      if (alan.adet !== undefined) {
        const dizi: (number | bigint | null)[] = [];
        for (let i = 0; i < alan.adet; i++) dizi.push(skalerOku(o, alan, `${yol}[${i}]`, d));
        return dizi;
      }
      return skalerOku(o, alan, yol, d);
    }
  }
}

export interface YukSonucu<T> {
  yuk: T;
  gecersiz: string[];
  eksik: string[];
}

/**
 * A3-K14, K19: 1. sürümden sonra bir yükün SONUNA eklenen alanlar. Anahtar `kanal_surumu`,
 * değer o sürümde eklenen İLK alanın adıdır; o alandan sonraki girişin alanına (yoksa yükün
 * sonuna) kadar olan alanlar o sürümle gelmiştir. Tabloda olmayan yükün bütün alanları
 * 1. sürümündür.
 *
 * Katalog (`a3-kanallar.json`) alan başına giriş sürümü taşımadığı için tablo elle tutulur;
 * kaynağı sözleşmenin sürüm notlarıdır:
 *   - `yuk_kart_durum` 2: `gorev_durumu`, `gorev_ogesi` (A3 1.0.4, W5-K73).
 * Bir kanalın `kanal_surumu` katalogda artıp tablo güncellenmezse derleme (aşağıdaki tip
 * denetimi) ve modül yüklemesi (`yukSurumleriniKur`) hata verir.
 */
const SURUM_EKLERI = {
  yuk_kart_durum: { 2: 'gorev_durumu' },
} as const satisfies { readonly [Y in YukAdi]?: Readonly<Record<number, keyof YukTipleri[Y] & string>> };

/** Katalogda `kanal_surumu` 1 olmayan kanalların yükleri: hepsi `SURUM_EKLERI`'nde bulunmalı. */
type SurumluYuk<K = (typeof KANALLAR)[number]> = K extends { readonly kanal_surumu: 1 }
  ? never
  : K extends { readonly yuk: infer Y }
    ? Y
    : never;
SURUM_EKLERI satisfies Readonly<Record<SurumluYuk, unknown>>;

interface YukSurumleri {
  /** İstemcinin bildiği (katalogdaki) `kanal_surumu`. */
  readonly bilinen: number;
  /** Alan sırasıyla: alanın yüke eklendiği `kanal_surumu` (azalmayan dizi). */
  readonly giris: readonly number[];
}

function yukSurumleriniKur(): ReadonlyMap<YukAdi, YukSurumleri> {
  const m = new Map<YukAdi, YukSurumleri>();
  const ekler = SURUM_EKLERI as Readonly<Record<string, Readonly<Record<number, string>> | undefined>>;
  for (const yukAdi of Object.keys(YUKLER) as YukAdi[]) {
    const ek = ekler[yukAdi] ?? {};
    let surum = 1;
    const giris = (YUKLER[yukAdi] as readonly AlanTanimi[]).map((alan, i) => {
      if (i > 0 && ek[surum + 1] === alan.ad) surum++;
      return surum;
    });
    // Tablodaki her giriş sırayla bir alana denk gelmeli (ad yanlışsa ya da sıra bozuksa gelmez).
    if (Object.keys(ek).length !== surum - 1) throw new Error(`SURUM_EKLERI.${yukAdi}: katalogdaki alan sırasıyla uyuşmuyor`);
    m.set(yukAdi, { bilinen: surum, giris });
  }
  for (const k of KANALLAR) {
    const bilinen = m.get(k.yuk)!.bilinen;
    if (bilinen !== k.kanal_surumu) {
      throw new Error(`${k.ad}: katalogda kanal_surumu ${k.kanal_surumu}, SURUM_EKLERI ${bilinen} sürüm tanımlıyor (A3-K14)`);
    }
  }
  return m;
}

const YUK_SURUMLERI = yukSurumleriniKur();

/** Yükte bulunmayan (A3-K19) alanın yer tutucusu: "yok" değeri varsa `null`, yoksa tipin boş değeri. */
function eksikDeger(alan: AlanTanimi): unknown {
  switch (alan.tip) {
    case 'metin':
      return '';
    case 'bayt_dizisi':
      return new Uint8Array(0);
    case 'dizi':
      return [];
    default: {
      const tek = alan.yok !== undefined ? null : alan.tip === 'u64' || alan.tip === 'i64' ? 0n : 0;
      return alan.adet !== undefined ? Array.from({ length: alan.adet }, () => tek) : tek;
    }
  }
}

/**
 * Bir yükü çözer; `surum` çerçevenin `kanal_surumu`'dur (verilmezse istemcinin bildiği sürüm).
 *
 * - `surum` < 1 ise ya da `surum`'de bulunması gereken bir alan `uzunluk`'a sığmıyorsa `null`
 *   döner (bozuk; A3-K25). Kanal sürümleri 1'den başlar ve küçük sürüm yalnız yükün SONUNA alan
 *   ekler (A3-K14): her sürüm kendinden önceki sürümlerin bütün alanlarını taşır.
 * - `surum` istemcinin bildiğinden büyükse bilinen alanlardan sonraki baytlar yok sayılır (A3-K19).
 * - `surum` istemcinin bildiğinden küçükse o sürümden sonra eklenen alanlar yükten okunmaz, "yok"
 *   sayılır (A3-K19): adları `eksik`'te döner, değerleri "yok" değeri tanımlı alanda `null`,
 *   tanımsız alanda tipin boş değeridir (0, '', boş dizi). `eksik`'teki alanın değeri veri değildir.
 */
export function yukCoz<Y extends YukAdi>(
  yukAdi: Y,
  dv: DataView,
  baslangic: number,
  uzunluk: number,
  surum: number = YUK_SURUMLERI.get(yukAdi)!.bilinen,
): YukSonucu<YukTipleri[Y]> | null {
  if (surum < 1) return null;
  const { giris } = YUK_SURUMLERI.get(yukAdi)!;
  const o = new Okuyucu(dv, baslangic, baslangic + uzunluk);
  const d: OkumaDurumu = { gecersiz: [] };
  const eksik: string[] = [];
  const nesne: Record<string, unknown> = {};
  try {
    (YUKLER[yukAdi] as readonly AlanTanimi[]).forEach((alan, i) => {
      if (giris[i]! > surum) {
        nesne[alan.ad] = eksikDeger(alan);
        eksik.push(alan.ad);
      } else nesne[alan.ad] = alanOku(o, alan, alan.ad, d);
    });
  } catch (h) {
    if (h === TASMA) return null;
    throw h;
  }
  return { yuk: nesne as unknown as YukTipleri[Y], gecersiz: d.gecersiz, eksik };
}

export function baslikOku(dv: DataView, k: number): CerceveBasligi {
  return {
    t_ns: dv.getBigInt64(k, true),
    sira: dv.getUint32(k + 8, true),
    yuk_uzunlugu: dv.getUint32(k + 12, true),
    kanal_id: dv.getUint16(k + 16, true),
    kanal_surumu: dv.getUint16(k + 18, true),
    bayraklar: dv.getUint16(k + 20, true),
  };
}

/**
 * Durumlu çözücü: iletileri çerçevelere ayırır, yükleri çözer ve
 * istemci sayaçlarını tutar.
 */
export class Cozucu {
  readonly sayaclar: CozucuSayaclari = yeniSayaclar();

  ileti(veri: ArrayBuffer | Uint8Array): Cerceve[] {
    const u8 = veri instanceof Uint8Array ? veri : new Uint8Array(veri);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const s = this.sayaclar;
    const cikti: Cerceve[] = [];
    s.ileti++;
    let p = 0;
    const uzunluk = u8.byteLength;
    while (p < uzunluk) {
      if (uzunluk - p < BASLIK_BAYT) {
        // A3-K25: ileti sonunda 24 bayttan kısa kalan atılır.
        s.istemci_kisa_kalan++;
        break;
      }
      const baslik = baslikOku(dv, p);
      const yukBas = p + BASLIK_BAYT;
      const yukSon = yukBas + baslik.yuk_uzunlugu;
      if (yukSon > uzunluk) {
        // Uzunluk iletinin dışına taşıyor: sonraki çerçevenin yeri bilinemez.
        s.istemci_bozuk_cerceve++;
        break;
      }
      p = yukSon;
      if (baslik.yuk_uzunlugu > YUK_AZAMI_BAYT) {
        s.istemci_bozuk_cerceve++;
        continue;
      }
      const kanal = KANAL_ID.get(baslik.kanal_id);
      if (kanal === undefined) {
        // A3-K18: bilinmeyen kanal `yuk_uzunlugu` kadar atlanır.
        s.istemci_bilinmeyen_kanal++;
        continue;
      }
      const sonuc = yukCoz(kanal.yuk, dv, yukBas, baslik.yuk_uzunlugu, baslik.kanal_surumu);
      if (sonuc === null) {
        s.istemci_bozuk_cerceve++;
        continue;
      }
      if (baslik.t_ns < 0n) sonuc.gecersiz.push('baslik.t_ns');
      s.istemci_gecersiz_alan += sonuc.gecersiz.length;
      s.cerceve++;
      cikti.push({ baslik, kanal, yuk: sonuc.yuk, gecersiz: sonuc.gecersiz, eksik: sonuc.eksik });
    }
    return cikti;
  }
}
