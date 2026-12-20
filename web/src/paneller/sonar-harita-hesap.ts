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
import { aciSarPi, egikMenzilZemin } from './sonar-hesap';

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
/** İDA-0 varsayılan Ping360 gövde montaj konumu (m; `scenarios/ida0.toml`). */
export const VARSAYILAN_PING360_MONTAJ: readonly [number, number, number] = [0.12, 0.0, -0.20];
/** İDA-0 varsayılan Ping1D gövde montaj konumu (m; `scenarios/ida0.toml`). */
export const VARSAYILAN_PING1D_MONTAJ: readonly [number, number, number] = [-0.08, 0.08, 0.14];
/** Varsayılan haritalama menzil kesmesi (m). */
export const VARSAYILAN_HARITA_MENZIL_KESME_M = 22;

export type BirlestirmeModu = 'mozaik' | 'ortalama' | 'en_buyuk';

export type Kuaterniyon4 = readonly [number, number, number, number];
export type Vektor3 = readonly [number, number, number];

export interface SonarMontajlari {
  readonly ping360: readonly [number, number, number];
  readonly ping1d: readonly [number, number, number];
}

export interface SatirBiriktirSecenekleri {
  /** Ardışık satırlar arası açısal adım (grad; varsayılan 1). */
  readonly adimGrad?: number;
  /** Haritalama menzil kesmesi (m; <= 0 veya Infinity ise kesme yok). */
  readonly azamiMenzilM?: number;
  /** Eğik menzil düzeltmesi için taban yüksekliği h (m; > 0 ise zemin izdüşümü uygulanır). */
  readonly egikIrtifaM?: number;
  /** Gövdeden NED'e tam 3B yönelim kuaterniyonu `[w, x, y, z]`. */
  readonly q_nb?: Kuaterniyon4;
  /** Ping360 sensörünün gövde çerçevesindeki montaj ofseti `[x, y, z]` (m). */
  readonly montajKonum?: Vektor3;
}

export interface TaramaSeridi {
  readonly no: number;
  readonly derinlikM: number;
  readonly hatBoyuM: number;
  readonly hatAraligiM: number;
  readonly seritSayisi: number;
  readonly ilkRotaRad: number;
  /** Ardışık şeritler + yarım daire dönüşlerden oluşan NED iz polilini. */
  readonly noktalar: readonly NedNokta[];
}

export interface TaramaNoktasi {
  readonly no: number;
  readonly n: number;
  readonly e: number;
  readonly d: number;
  readonly sureS: number;
  readonly toleransM: number;
}

export interface GorevTaramaDesenleri {
  readonly seritler: readonly TaramaSeridi[];
  readonly noktalar: readonly TaramaNoktasi[];
}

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
  qw?: number;
  qx?: number;
  qy?: number;
  qz?: number;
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

/** Saf yön (pruva) açısından gövdeden NED'e birim kuaterniyon `[w, x, y, z]` üretir. */
export function yondenKuaterniyon(pruvaRad: number): [number, number, number, number] {
  const yari = pruvaRad * 0.5;
  return [Math.cos(yari), 0, 0, Math.sin(yari)];
}

/** Kuaterniyon `[w, x, y, z]` (gövdeden NED'e) ile gövde vektörünü NED'e döndürür. */
export function kuaterniyonDondur(q: Kuaterniyon4, v: Vektor3): [number, number, number] {
  const w = q[0];
  const x = q[1];
  const y = q[2];
  const z = q[3];
  const a = v[0];
  const b = v[1];
  const c = v[2];
  const tx = 2 * (y * c - z * b);
  const ty = 2 * (z * a - x * c);
  const tz = 2 * (x * b - y * a);
  return [a + w * tx + (y * tz - z * ty), b + w * ty + (z * tx - x * tz), c + w * tz + (x * ty - y * tx)];
}

function gecerliVektor3(x: unknown): [number, number, number] | null {
  if (!Array.isArray(x) || x.length !== 3) return null;
  const a = Number(x[0]);
  const b = Number(x[1]);
  const c = Number(x[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return null;
  return [a, b, c];
}

/**
 * `GET /api/v1/senaryo/cozumlenmis` çıktısından `ping360_0.montaj.konum` ve
 * `ping1d0.montaj.konum` ofsetlerini okur; eksikse İDA-0 varsayılanlarına düşer.
 */
export function senaryodanSonarMontajlari(senaryo: Record<string, unknown> | null | undefined): SonarMontajlari {
  let ping360: [number, number, number] = [...VARSAYILAN_PING360_MONTAJ];
  let ping1d: [number, number, number] = [...VARSAYILAN_PING1D_MONTAJ];
  const arac = senaryo?.['arac'] as { sensorler?: Record<string, Record<string, unknown>> } | undefined;
  const sensorler = arac?.sensorler;
  if (sensorler !== null && sensorler !== undefined && typeof sensorler === 'object') {
    const p360Dogrudan = gecerliVektor3(
      (sensorler['ping360_0']?.['montaj'] as { konum?: unknown } | undefined)?.konum,
    );
    if (p360Dogrudan !== null) {
      ping360 = p360Dogrudan;
    } else {
      for (const s of Object.values(sensorler)) {
        if (s?.['tur'] === 'ping360') {
          const k = gecerliVektor3((s['montaj'] as { konum?: unknown } | undefined)?.konum);
          if (k !== null) {
            ping360 = k;
            break;
          }
        }
      }
    }
    const p1dDogrudan = gecerliVektor3(
      (sensorler['ping1d0']?.['montaj'] as { konum?: unknown } | undefined)?.konum,
    );
    if (p1dDogrudan !== null) {
      ping1d = p1dDogrudan;
    } else {
      for (const s of Object.values(sensorler)) {
        if (s?.['tur'] === 'ping1d') {
          const k = gecerliVektor3((s['montaj'] as { konum?: unknown } | undefined)?.konum);
          if (k !== null) {
            ping1d = k;
            break;
          }
        }
      }
    }
  }
  return { ping360, ping1d };
}

/**
 * Tam 6-DoF yönelim (`q_nb`) ile Ping360 demetinin NED birim yön vektörünü döndürür.
 * Gövde çerçevesinde tarama düzlemi x–y'dir: `0 grad` = `+x` (pruva), `100 grad` = `+y` (sancak).
 */
export function ping360Isin3bYonu(q_nb: Kuaterniyon4, aciGrad: number): [number, number, number] {
  const theta = gradRadyana(aciGrad);
  return kuaterniyonDondur(q_nb, [Math.cos(theta), Math.sin(theta), 0]);
}

/**
 * Tam 6-DoF yönelim, sensör montaj ofseti ve isteğe bağlı eğik menzil düzeltmesiyle
 * bir Ping360 örneğinin NED `(kuzey, dogu)` konumunu hesaplar.
 * Eğik menzil düzeltmesi açıkken `rEgikM <= egikIrtifaM` (su kolonu) ise `null` döner.
 */
export function ping360OrnekNed3b(
  aracKuzey: number,
  aracDogu: number,
  q_nb: Kuaterniyon4,
  montajKonum: Vektor3,
  aciGrad: number,
  rEgikM: number,
  egikIrtifaM = 0,
): NedNokta | null {
  if (!Number.isFinite(rEgikM) || rEgikM < 0) return null;
  const [mN, mE] = kuaterniyonDondur(q_nb, montajKonum);
  const sensN = aracKuzey + mN;
  const sensE = aracDogu + mE;
  const [dN, dE] = ping360Isin3bYonu(q_nb, aciGrad);

  if (Number.isFinite(egikIrtifaM) && egikIrtifaM > 0) {
    if (rEgikM <= egikIrtifaM) return null;
    const rZemin = egikMenzilZemin(rEgikM, egikIrtifaM);
    const yatayBoy = Math.hypot(dN, dE);
    if (yatayBoy < 1e-6) return null;
    return {
      kuzey: sensN + rZemin * (dN / yatayBoy),
      dogu: sensE + rZemin * (dE / yatayBoy),
    };
  }
  return {
    kuzey: sensN + rEgikM * dN,
    dogu: sensE + rEgikM * dE,
  };
}

/**
 * Tam 6-DoF yönelim ve Ping1D montaj ofsetiyle (+z eksenli dikey ışın) taban temas
 * noktasının NED `(kuzey, dogu, derinlik)` koordinatını hesaplar.
 */
export function ping1dTabanNoktasi3b(
  aracKuzey: number,
  aracDogu: number,
  aracDerinlikM: number,
  q_nb: Kuaterniyon4,
  montajKonum: Vektor3,
  dibeMesafeM: number | null,
): { kuzey: number; dogu: number; derinlik: number } | null {
  if (
    dibeMesafeM === null ||
    !Number.isFinite(aracKuzey) ||
    !Number.isFinite(aracDogu) ||
    !Number.isFinite(aracDerinlikM) ||
    !Number.isFinite(dibeMesafeM) ||
    dibeMesafeM < 0
  ) {
    return null;
  }
  const [mN, mE, mD] = kuaterniyonDondur(q_nb, montajKonum);
  const [bN, bE, bD] = kuaterniyonDondur(q_nb, [0, 0, 1]);
  return {
    kuzey: aracKuzey + mN + dibeMesafeM * bN,
    dogu: aracDogu + mE + dibeMesafeM * bE,
    derinlik: aracDerinlikM + mD + dibeMesafeM * bD,
  };
}

/**
 * `/senaryo/cozumlenmis` görev öğelerinden `SCAN_LINES` şerit geometrisini ve `SCAN_POINT`
 * nokta taramalarını çıkarır (`core/src/gorev/gorev_tarama.c:52-75` ile birebir aynı geometri).
 */
export function gorevTaramaDesenleri(ogeler: readonly Record<string, unknown>[]): GorevTaramaDesenleri {
  const seritler: TaramaSeridi[] = [];
  const noktalar: TaramaNoktasi[] = [];
  const YAY_KIRIS = 10;

  for (let i = 0; i < ogeler.length; i++) {
    const oge = ogeler[i];
    if (!oge || oge['frame'] !== 'LOCAL') continue;
    const tur = oge['item_type'];
    const n0 = Number(oge['north_m']);
    const e0 = Number(oge['east_m']);
    const d0 = Number(oge['depth']);
    const p = Array.isArray(oge['p']) ? oge['p'] : [];
    if (!Number.isFinite(n0) || !Number.isFinite(e0) || !Number.isFinite(d0)) continue;

    if (tur === 'SCAN_LINES') {
      const hatBoyu = Number(p[0]);
      const hatAraligi = Number(p[1]);
      const hatSayisi = Math.round(Number(p[2]));
      const ilkRota = Number(p[3] ?? 0);
      if (
        !Number.isFinite(hatBoyu) ||
        hatBoyu <= 0 ||
        !Number.isFinite(hatAraligi) ||
        hatAraligi <= 0 ||
        !Number.isFinite(hatSayisi) ||
        hatSayisi < 1 ||
        hatSayisi > 64 ||
        !Number.isFinite(ilkRota)
      ) {
        continue;
      }
      const c = Math.cos(ilkRota);
      const s = Math.sin(ilkRota);
      const cevir = (u: number, y: number): NedNokta => ({
        kuzey: n0 + c * u - s * y,
        dogu: e0 + s * u + c * y,
      });
      const iz: NedNokta[] = [];
      for (let h = 0; h < hatSayisi; h++) {
        const cift = (h & 1) === 0;
        const y = h * hatAraligi;
        const uBas = cift ? 0 : hatBoyu;
        const uSon = cift ? hatBoyu : 0;
        if (h === 0) iz.push(cevir(uBas, y));
        iz.push(cevir(uSon, y));
        if (h + 1 < hatSayisi) {
          const r = 0.5 * hatAraligi;
          for (let k = 1; k <= YAY_KIRIS; k++) {
            const aci = (Math.PI * k) / YAY_KIRIS;
            const uYay = uSon + (cift ? r : -r) * Math.sin(aci);
            const yYay = y + r * (1 - Math.cos(aci));
            iz.push(cevir(uYay, yYay));
          }
        }
      }
      seritler.push({
        no: i + 1,
        derinlikM: d0,
        hatBoyuM: hatBoyu,
        hatAraligiM: hatAraligi,
        seritSayisi: hatSayisi,
        ilkRotaRad: ilkRota,
        noktalar: iz,
      });
    } else if (tur === 'SCAN_POINT') {
      const sureS = Number(p[0] ?? 0);
      const toleransM = Number(p[1] ?? 0.8);
      noktalar.push({
        no: i + 1,
        n: n0,
        e: e0,
        d: d0,
        sureS: Number.isFinite(sureS) && sureS >= 0 ? sureS : 0,
        toleransM: Number.isFinite(toleransM) && toleransM > 0 ? toleransM : 0.8,
      });
    }
  }
  return { seritler, noktalar };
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
 * Menzil-ağırlıklı akustik mozaik (`mozaikDeger`/`mozaikAgirlik`), en büyük (`enBuyuk`)
 * ve ortalama (`toplam`/`adet`) katmanlarını aynı anda tutar; döngü içinde yeni dizi ayırmaz.
 */
export class SonarIzgara {
  readonly geometri: IzgaraGeometri;
  readonly toplamHucre: number;
  readonly enBuyuk: Uint8Array;
  readonly toplam: Float32Array;
  readonly adet: Uint16Array;
  readonly mozaikDeger: Float32Array;
  readonly mozaikAgirlik: Float32Array;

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
    this.mozaikDeger = new Float32Array(this.toplamHucre);
    this.mozaikAgirlik = new Float32Array(this.toplamHucre);
  }

  /** Bütün hücreleri sıfırlar; ayrılmış dizileri yeniden kullanır. */
  temizle(): void {
    this.enBuyuk.fill(0);
    this.toplam.fill(0);
    this.adet.fill(0);
    this.mozaikDeger.fill(0);
    this.mozaikAgirlik.fill(0);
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
   * Bir Ping360 satırını demet ayak izi yayılımı (beam-footprint splatting),
   * isteğe bağlı 6-DoF yönelim / montaj ofseti, haritalama menzil kesmesi ve
   * eğik menzil düzeltmesiyle ızgaraya biriktirir.
   *
   * Bütün örnekleri sıfır olan satır (araç yüzeydeyken boş tarama) haritayı silmemek ve
   * ortalamayı seyreltmemek için atlanır; sualtı satırındaki sıfır kutular (gölgeler) katılır.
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
    secenekler?: SatirBiriktirSecenekleri,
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

    const adimGrad =
      secenekler?.adimGrad !== undefined && Number.isFinite(secenekler.adimGrad) && secenekler.adimGrad >= 1
        ? Math.min(20, secenekler.adimGrad)
        : 1;
    const dTheta = (adimGrad * 2 * Math.PI) / 400;
    const azamiMenzil =
      secenekler?.azamiMenzilM !== undefined && Number.isFinite(secenekler.azamiMenzilM) && secenekler.azamiMenzilM > 0
        ? secenekler.azamiMenzilM
        : Number.POSITIVE_INFINITY;
    const egikH =
      secenekler?.egikIrtifaM !== undefined && Number.isFinite(secenekler.egikIrtifaM) && secenekler.egikIrtifaM > 0
        ? secenekler.egikIrtifaM
        : 0;

    // 6-DoF yönelim ve sensör montaj ofseti (verilmediyse 2B pruva ve sıfır ofset)
    let sensN = aracKuzey;
    let sensE = aracDogu;
    let dirN: number;
    let dirE: number;
    let tanN: number;
    let tanE: number;

    const q = secenekler?.q_nb;
    const montaj = secenekler?.montajKonum;
    if (q !== undefined) {
      if (montaj !== undefined) {
        const [mN, mE] = kuaterniyonDondur(q, montaj);
        sensN += mN;
        sensE += mE;
      }
      const theta = gradRadyana(aciGrad);
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const [dN, dE] = kuaterniyonDondur(q, [cosT, sinT, 0]);
      const [tN, tE] = kuaterniyonDondur(q, [-sinT, cosT, 0]);
      if (egikH > 0) {
        const yBoy = Math.hypot(dN, dE);
        if (yBoy < 1e-6) {
          hedef.degisen = 0;
          hedef.minSatir = -1;
          hedef.maxSatir = -1;
          hedef.minSutun = -1;
          hedef.maxSutun = -1;
          return BOS_KIRLI;
        }
        dirN = dN / yBoy;
        dirE = dE / yBoy;
        tanN = -dirE;
        tanE = dirN;
      } else {
        dirN = dN;
        dirE = dE;
        tanN = tN;
        tanE = tE;
      }
    } else {
      if (montaj !== undefined) {
        const cosP = Math.cos(pruvaRad);
        const sinP = Math.sin(pruvaRad);
        sensN += cosP * montaj[0] - sinP * montaj[1];
        sensE += sinP * montaj[0] + cosP * montaj[1];
      }
      const azimut = pruvaRad + gradRadyana(aciGrad);
      dirN = Math.cos(azimut);
      dirE = Math.sin(azimut);
      tanN = -dirE;
      tanE = dirN;
    }

    const payda = 2 * n - 1;
    const yayEsik = hucreBoyuM * 0.45;
    const yayAdim = hucreBoyuM * 0.55;

    let degisen = 0;
    let minSatir = satir;
    let maxSatir = -1;
    let minSutun = sutun;
    let maxSutun = -1;

    for (let i = 0; i < n; i++) {
      const rEgik = (sonMenzilM * (2 * i + 1)) / payda;
      if (rEgik > azamiMenzil) break;

      let rYatay = rEgik;
      if (egikH > 0) {
        if (rEgik <= egikH) continue; // su kolonu (nadir) haritaya yazılmaz
        rYatay = Math.sqrt(rEgik * rEgik - egikH * egikH);
      }

      const v = ornekler[i]!;
      const wMenzil = 1 / (rEgik * rEgik + 4.0);
      const merkezKuzeyB = sensN + rYatay * dirN;
      const merkezDoguB = sensE + rYatay * dirE;
      const wArc = rYatay * dTheta;

      // Demet ayak izi yayılımı: uzak menzilde açısal yay boyunca kapsanan hücrelere yay
      const nYay = wArc <= yayEsik ? 1 : Math.min(21, Math.ceil(wArc / yayAdim) | 1);
      let oncekiYayIdx = -1;

      for (let k = 0; k < nYay; k++) {
        let kuzey = merkezKuzeyB;
        let dogu = merkezDoguB;
        if (nYay > 1) {
          const s = k / (nYay - 1) - 0.5; // [-0.5, +0.5]
          const yOfset = s * wArc;
          kuzey += yOfset * tanN;
          dogu += yOfset * tanE;
        }
        const c = Math.floor((dogu - doguSol) * tersHucre);
        const rr = Math.floor((kuzeyUst - kuzey) * tersHucre);
        if (c < 0 || c >= sutun || rr < 0 || rr >= satir) continue;

        const idx = rr * sutun + c;
        if (idx === oncekiYayIdx) continue;
        oncekiYayIdx = idx;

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

        // Menzil-ağırlıklı akustik mozaik (EMA):
        // Yakın yüksek çözünürlüklü geçişler kaya sırtlarını keskinleştirir,
        // uzak bulanık geçişler yakından ölçülmüş gölge/kaya detayını bozmaz,
        // çoklu geçişte benek gürültüsü temizlenir ve akustik gölgeler korunur.
        const oncekiW = this.mozaikAgirlik[idx]!;
        if (oncekiW <= 0) {
          this.mozaikDeger[idx] = v;
          this.mozaikAgirlik[idx] = wMenzil;
        } else {
          const etkinW = wMenzil >= oncekiW * 0.2 ? Math.min(oncekiW, wMenzil * 5.0) : oncekiW;
          const yeniW = etkinW + wMenzil;
          const alfa = wMenzil / yeniW;
          this.mozaikDeger[idx] = this.mozaikDeger[idx]! * (1 - alfa) + v * alfa;
          this.mozaikAgirlik[idx] = yeniW > 1.5 ? 1.5 : yeniW;
        }

        degisen++;
        if (rr < minSatir) minSatir = rr;
        if (rr > maxSatir) maxSatir = rr;
        if (c < minSutun) minSutun = c;
        if (c > maxSutun) maxSutun = c;
      }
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
    if (mod === 'mozaik') return this.mozaikDeger[indis]!;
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
  private readonly qw: Float32Array;
  private readonly qx: Float32Array;
  private readonly qy: Float32Array;
  private readonly qz: Float32Array;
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
    this.qw = new Float32Array(this.kapasite);
    this.qx = new Float32Array(this.kapasite);
    this.qy = new Float32Array(this.kapasite);
    this.qz = new Float32Array(this.kapasite);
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

  ekle(
    t_ns: bigint,
    kuzey: number,
    dogu: number,
    derinlik: number,
    pruvaRad: number,
    q_nb?: readonly (number | null)[],
  ): void {
    if (!Number.isFinite(kuzey) || !Number.isFinite(dogu) || !Number.isFinite(pruvaRad)) return;
    let w: number;
    let x: number;
    let y: number;
    let z: number;
    if (
      q_nb !== undefined &&
      q_nb.length === 4 &&
      q_nb[0] != null &&
      q_nb[1] != null &&
      q_nb[2] != null &&
      q_nb[3] != null &&
      Number.isFinite(q_nb[0]) &&
      Number.isFinite(q_nb[1]) &&
      Number.isFinite(q_nb[2]) &&
      Number.isFinite(q_nb[3])
    ) {
      const boy = Math.hypot(q_nb[0], q_nb[1], q_nb[2], q_nb[3]);
      if (boy > 1e-6) {
        w = q_nb[0] / boy;
        x = q_nb[1] / boy;
        y = q_nb[2] / boy;
        z = q_nb[3] / boy;
      } else {
        const qy = yondenKuaterniyon(pruvaRad);
        w = qy[0];
        x = qy[1];
        y = qy[2];
        z = qy[3];
      }
    } else {
      const qy = yondenKuaterniyon(pruvaRad);
      w = qy[0];
      x = qy[1];
      y = qy[2];
      z = qy[3];
    }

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
      this.qw[0] = w;
      this.qx[0] = x;
      this.qy[0] = y;
      this.qz[0] = z;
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
      this.qw[k] = w;
      this.qx[k] = x;
      this.qy[k] = y;
      this.qz[k] = z;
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
      this.qw[simdiki] = this.qw[onceki]!;
      this.qx[simdiki] = this.qx[onceki]!;
      this.qy[simdiki] = this.qy[onceki]!;
      this.qz[simdiki] = this.qz[onceki]!;
      m--;
    }
    const hedef = this.fizikselIndis(m);
    this.zaman[hedef] = t_ns;
    this.goreceliNs[hedef] = rel;
    this.kuzey[hedef] = kuzey;
    this.dogu[hedef] = dogu;
    this.derinlik[hedef] = derinlik;
    this.pruva[hedef] = pruvaRad;
    this.qw[hedef] = w;
    this.qx[hedef] = x;
    this.qy[hedef] = y;
    this.qz[hedef] = z;
  }

  private komsulariBul(rel: number): { oncekiIdx: number; sonrakiIdx: number } {
    const n = this.adet;
    if (n === 0 || (rel >= this.gecersizBasRel && rel < this.gecersizBitRel)) {
      return { oncekiIdx: -1, sonrakiIdx: -1 };
    }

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
    return { oncekiIdx, sonrakiIdx };
  }

  /** Sıcak arama yolu: `Float64Array` üzerinde ikili arama (sıfır `bigint`). */
  private enYakinIndis(rel: number, azamiFarkNs: number): number {
    const { oncekiIdx, sonrakiIdx } = this.komsulariBul(rel);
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
   * Eşleşme yoksa ya da `azamiFarkNs` aşılırsa `false` döner.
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
    cikti.qw = this.qw[idx]!;
    cikti.qx = this.qx[idx]!;
    cikti.qy = this.qy[idx]!;
    cikti.qz = this.qz[idx]!;
    cikti.farkNs = Math.abs(this.goreceliNs[idx]! - rel);
    return true;
  }

  /**
   * Verilen `t_ns` anı için komşu iki konum örneği arasında doğrusal konum, en kısa yay
   * pruva ve kuaterniyon (nlerp) ara değerlemesi yapar; tek komşu varsa en yakına düşer.
   */
  araDegerleYaz(t_ns: bigint, azamiFarkNs: number, cikti: KonumCikti): boolean {
    if (this.adet === 0 || !this.tabanVar) return false;
    const rel = Number(t_ns - this.tabanNs);
    const { oncekiIdx, sonrakiIdx } = this.komsulariBul(rel);

    if (oncekiIdx >= 0 && sonrakiIdx >= 0) {
      const t0 = this.goreceliNs[oncekiIdx]!;
      const t1 = this.goreceliNs[sonrakiIdx]!;
      const f0 = Math.abs(rel - t0);
      const f1 = Math.abs(t1 - rel);
      const enYakinFark = f0 < f1 ? f0 : f1;
      if (enYakinFark > azamiFarkNs) return false;

      const dt = t1 - t0;
      if (dt > 0 && dt <= Math.max(azamiFarkNs * 2, 1)) {
        const u = Math.max(0, Math.min(1, (rel - t0) / dt));
        cikti.t_ns = t_ns;
        cikti.kuzey = this.kuzey[oncekiIdx]! + (this.kuzey[sonrakiIdx]! - this.kuzey[oncekiIdx]!) * u;
        cikti.dogu = this.dogu[oncekiIdx]! + (this.dogu[sonrakiIdx]! - this.dogu[oncekiIdx]!) * u;
        cikti.derinlik = this.derinlik[oncekiIdx]! + (this.derinlik[sonrakiIdx]! - this.derinlik[oncekiIdx]!) * u;
        const p0 = this.pruva[oncekiIdx]!;
        const p1 = this.pruva[sonrakiIdx]!;
        cikti.pruvaRad = aciSarPi(p0 + aciSarPi(p1 - p0) * u);

        // Kuaterniyon en kısa yarımküre nlerp
        const w0 = this.qw[oncekiIdx]!;
        const x0 = this.qx[oncekiIdx]!;
        const y0 = this.qy[oncekiIdx]!;
        const z0 = this.qz[oncekiIdx]!;
        let w1 = this.qw[sonrakiIdx]!;
        let x1 = this.qx[sonrakiIdx]!;
        let y1 = this.qy[sonrakiIdx]!;
        let z1 = this.qz[sonrakiIdx]!;
        if (w0 * w1 + x0 * x1 + y0 * y1 + z0 * z1 < 0) {
          w1 = -w1;
          x1 = -x1;
          y1 = -y1;
          z1 = -z1;
        }
        const qw = w0 + (w1 - w0) * u;
        const qx = x0 + (x1 - x0) * u;
        const qy = y0 + (y1 - y0) * u;
        const qz = z0 + (z1 - z0) * u;
        const boy = Math.hypot(qw, qx, qy, qz);
        if (boy > 1e-6) {
          cikti.qw = qw / boy;
          cikti.qx = qx / boy;
          cikti.qy = qy / boy;
          cikti.qz = qz / boy;
        } else {
          cikti.qw = w0;
          cikti.qx = x0;
          cikti.qy = y0;
          cikti.qz = z0;
        }
        cikti.farkNs = enYakinFark;
        return true;
      }
    }
    return this.enYakinYaz(t_ns, azamiFarkNs, cikti);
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
   * `araDegerle = true` ise iki komşu konum arasında doğrusal konum + açı + kuaterniyon ara değerlemesi yapılır.
   */
  bosalt(konum: KonumTamponu, simdiMs: number, isleyici: Ping360SatirIsleyici, araDegerle = false): number {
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
      const eslendi = araDegerle
        ? konum.araDegerleYaz(tSatir, yasSiniri, this.pozCikti)
        : konum.enYakinYaz(tSatir, yasSiniri, this.pozCikti);
      if (eslendi) {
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
