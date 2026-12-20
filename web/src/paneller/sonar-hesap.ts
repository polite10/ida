// Sonar panelinin saf akustik ve kutupsal/FLS hesapları (DOM'suz; birim test edilebilir).
//
// Yalnız gösterim: hiçbir komut göndermez; hedef algılama, sınıflandırma ya da izleme yapmaz.
// Ping360 menzili A3 §3.4 formülüyle hesaplanır:
//   r_i = c · (2i + 1) · ornek_periyodu · 25 ns / 4
// Akustik dB ölçeği simülatörle uyumludur (`sim/sonar/src/sonar_kumesi.cpp:54-55`):
//   u8 ∈ [0, 255] ↔ [-95 dB, -15 dB].

export interface Ping360Ayari {
  n_ornek: number;
  ornek_periyodu: number;
  ses_hizi_mps: number;
}

/** Ping360 menzil hesabına giren alanlar; biri geçersizse satır menzile alınmaz. */
export const MENZIL_ALANLARI = ['n_ornek', 'ornek_periyodu', 'ses_hizi_mps', 'ornekler'] as const;

/** Ping360 tam daire açısal adım sayısı (400 grad = 360°). */
export const PING360_ADIM_SAYISI = 400;

/** Ping360 satırındaki azami örnek sayısı (A3 katalogu `yuk_ping360.ornekler`). */
export const PING360_AZAMI_ORNEK_TAM = 1200;

/** Ping360 kalibreli akustik dinamik aralık uçları (dB; `sonar_kumesi.cpp:54-55`). */
export const PING360_DB_MIN = -95;
export const PING360_DB_MAX = -15;

export type SonarGorunumKipi = 'tam360' | 'fls150' | 'ileri180';
export type SonarStabilizasyon = 'pruva' | 'kuzey';
export type SonarMenzilZoom = 10 | 15 | 25 | 0; // 0 = Tam (~rMax)

/**
 * A3 §3.4: son kutunun nominal menzili r = c · (2(n − 1) + 1) · periyot · 25 ns / 4 (m).
 * Çözücünün geçersiz işaretlediği, sonlu olmayan ya da pozitif olmayan girdide null:
 * böyle bir satır menzile ve çizime alınmaz (A3-K24).
 */
export function ping360Menzil(y: Ping360Ayari, gecersiz: readonly string[] = []): number | null {
  if (MENZIL_ALANLARI.some((a) => gecersiz.includes(a))) return null;
  const { n_ornek: n, ornek_periyodu: p, ses_hizi_mps: c } = y;
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(p) || p <= 0) return null;
  if (!Number.isFinite(c) || c <= 0) return null;
  const r = (c * (2 * (n - 1) + 1) * p * 25e-9) / 4;
  return Number.isFinite(r) && r > 0 ? r : null;
}

/** Halka sayısının üst sınırı: veriden bağımsız, çizim işi sınırlı. */
export const AZAMI_HALKA = 12;

/** Menzil halkalarının yarıçapları (m): 1-2-5 adımlı, en çok AZAMI_HALKA. */
export function menzilHalkalari(menzilM: number): number[] {
  if (!Number.isFinite(menzilM) || menzilM <= 0) return [];
  const ham = menzilM / 6;
  const us = Math.pow(10, Math.floor(Math.log10(ham)));
  const k = ham / us;
  const adim = (k < 1.5 ? 1 : k < 3.5 ? 2 : k < 7.5 ? 5 : 10) * us;
  const out: number[] = [];
  for (let i = 1; i <= AZAMI_HALKA && i * adim <= menzilM * (1 + 1e-9); i++) out.push(i * adim);
  return out;
}

/** Açıyı `[0, 2π)` aralığına sarar. */
export function aciSar2Pi(rad: number): number {
  const ikiPi = 2 * Math.PI;
  const r = rad % ikiPi;
  return r < 0 ? r + ikiPi : r;
}

/** Açıyı `(-π, π]` aralığına sarar. */
export function aciSarPi(rad: number): number {
  const ikiPi = 2 * Math.PI;
  let r = (rad + Math.PI) % ikiPi;
  if (r < 0) r += ikiPi;
  r -= Math.PI;
  return r === -Math.PI ? Math.PI : r;
}

/** Ham `u8` [0, 255] sonar örneğini kalibreli dB değerine [-95, -15] çevirir. */
export function u8ToDb(u8: number): number {
  if (!Number.isFinite(u8)) return PING360_DB_MIN;
  const clamped = u8 <= 0 ? 0 : u8 >= 255 ? 255 : u8;
  return PING360_DB_MIN + (clamped / 255) * (PING360_DB_MAX - PING360_DB_MIN);
}

/** Kalibreli dB değerini [-95, -15] ham `u8` [0, 255] ölçeğine çevirir. */
export function dbToU8(db: number): number {
  if (!Number.isFinite(db)) return 0;
  const f = (db - PING360_DB_MIN) / (PING360_DB_MAX - PING360_DB_MIN);
  if (f <= 0) return 0;
  if (f >= 1) return 255;
  return Math.round(f * 255);
}

/** Gidiş-dönüş akustik uçuş süresi (ms): `t_ms = 2000 · r / c`. */
export function ucusSuresiMs(menzilM: number, sesHiziMps: number): number {
  if (!Number.isFinite(menzilM) || menzilM < 0 || !Number.isFinite(sesHiziMps) || sesHiziMps <= 0) return 0;
  return (2000 * menzilM) / sesHiziMps;
}

/** Gidiş-dönüş akustik uçuş süresinden (ms) menzile (m): `r = t_ms · c / 2000`. */
export function menzilUcusSuresinden(sureMs: number, sesHiziMps: number): number {
  if (!Number.isFinite(sureMs) || sureMs < 0 || !Number.isFinite(sesHiziMps) || sesHiziMps <= 0) return 0;
  return (sureMs * sesHiziMps) / 2000;
}

/** Eğik menzil düzeltmesi: `r_zemin = √(max(0, r² − h²))`. */
export function egikMenzilZemin(egikR: number, irtifaM: number): number {
  if (!Number.isFinite(egikR) || egikR <= 0) return 0;
  if (!Number.isFinite(irtifaM) || irtifaM <= 0) return egikR;
  const fark = egikR * egikR - irtifaM * irtifaM;
  return fark > 0 ? Math.sqrt(fark) : 0;
}

/** Ters eğik menzil dönüşümü: zemin yatay menzilinden eğik menzile `r_egik = √(r_zemin² + h²)`. */
export function zeminMenzildenEgik(zeminR: number, irtifaM: number): number {
  if (!Number.isFinite(zeminR) || zeminR < 0) return 0;
  if (!Number.isFinite(irtifaM) || irtifaM <= 0) return zeminR;
  return Math.hypot(zeminR, irtifaM);
}

/**
 * Ping360 bağımsız görüntü işleme: kazanç (dB), eşik (u8) ve kontrast (gamma).
 * Ham `u8 == 0` akustik gölgeleri hiçbir zaman yukarı çekilmez (daima 0 kalır).
 */
export function ping360GoruntuSiddeti(hamU8: number, kazancDb: number, esikU8: number, gamma: number): number {
  if (!Number.isFinite(hamU8) || hamU8 <= 0) return 0;
  const esik = Number.isFinite(esikU8) ? Math.max(0, Math.min(254, esikU8)) : 0;
  if (hamU8 < esik) return 0;
  const gDb = Number.isFinite(kazancDb) ? kazancDb : 0;
  const gam = Number.isFinite(gamma) && gamma > 0.05 ? gamma : 1.0;

  const db = u8ToDb(hamU8) + gDb;
  const esikDb = u8ToDb(esik);
  const aralik = Math.max(8, PING360_DB_MAX - esikDb);
  const norm = (db - esikDb) / aralik;
  if (norm <= 0) return 0;
  if (norm >= 1) return 255;
  const curved = Math.pow(norm, gam);
  const out = Math.round(curved * 255);
  return out <= 0 ? 0 : out >= 255 ? 255 : out;
}

/** Ping360 görüntü işleme için 256 girişli hızlı LUT üretir (çizim döngüsünde `Math.pow` yok). */
export function ping360SiddetLut(
  kazancDb: number,
  esikU8: number,
  gamma: number,
  hedef: Uint8Array = new Uint8Array(256),
): Uint8Array {
  hedef[0] = 0;
  for (let i = 1; i < 256; i++) {
    hedef[i] = ping360GoruntuSiddeti(i, kazancDb, esikU8, gamma);
  }
  return hedef;
}

/**
 * Akustik darbe dalga cephesi fazı `[0, 1]`.
 * Darbe süresi dolduktan (ya da geçersiz girdide) sonra `-1` döner.
 */
export function dalgaCephesiFazi(gecenMs: number, dalgaSuresiMs: number): number {
  if (!Number.isFinite(gecenMs) || !Number.isFinite(dalgaSuresiMs) || dalgaSuresiMs <= 0) return -1;
  if (gecenMs < 0 || gecenMs > dalgaSuresiMs) return -1;
  return gecenMs / dalgaSuresiMs;
}

/**
 * Yumuşak akustik fosfor / kalıcılık sönümleme katsayısı `[taban, 1]`.
 * Yeni ışınlar 1,0 parlaklığındadır; eski ışınlar yüksek tabanla canlılığını korur.
 */
export function kalicilikCarpani(yasS: number, tauS = 35, taban = 0.5): number {
  if (!Number.isFinite(yasS) || yasS <= 0) return 1;
  const t = Number.isFinite(tauS) && tauS > 0 ? tauS : 35;
  const b = Number.isFinite(taban) ? Math.max(0.1, Math.min(1, taban)) : 0.5;
  return b + (1 - b) * Math.exp(-yasS / t);
}

/** A-Scan yatay zaman ekseni (ms) için "güzel" çentik listesi üretir. */
export function aScanZamanCentikleri(azamiSureMs: number, hedefAdet = 6): number[] {
  if (!Number.isFinite(azamiSureMs) || azamiSureMs <= 0) return [];
  const adaylar = [0.5, 1, 2, 5, 10, 15, 20, 25, 50];
  const ideal = azamiSureMs / Math.max(2, hedefAdet);
  let adim = adaylar[0]!;
  let enKucuk = Infinity;
  for (const a of adaylar) {
    const fark = Math.abs(Math.log(a / ideal));
    if (fark < enKucuk) {
      enKucuk = fark;
      adim = a;
    }
  }
  const out: number[] = [];
  for (let v = 0; v <= azamiSureMs + 1e-6 && out.length < 24; v += adim) {
    out.push(Math.round(v * 1000) / 1000);
  }
  return out;
}

/** 400-ışınlık tampona yazılacak tek Ping360 satırı girdisi. */
export interface Ping360IsinGirdisi {
  readonly aci_grad: number;
  readonly t_ns: bigint;
  readonly rMax: number;
  readonly sesHizi: number;
  readonly darbeUs: number;
  readonly frekansKhz: number;
  readonly pruvaRad: number;
  readonly alimMs: number;
  readonly ornekler: Uint8Array;
}

/** En son gelen ham Ping360 ışını (A-Scan ve dalga cephesi animasyonu için). */
export interface SonPing360Isini {
  dolu: boolean;
  aci_grad: number;
  t_ns: bigint;
  rMax: number;
  sesHizi: number;
  darbeUs: number;
  frekansKhz: number;
  pruvaRad: number;
  dunyaAzimutRad: number;
  alimMs: number;
  ornekSayisi: number;
  readonly ornekler: Uint8Array;
}

/** İmleç okuması için nokta örnekleme sonucu. */
export interface IsinOrnekDetay {
  readonly dolu: boolean;
  readonly hamU8: number;
  readonly db: number;
  readonly rMax: number;
  readonly sesHizi: number;
  readonly tNs: bigint;
}

function slotSar(s: number): number {
  const m = s % PING360_ADIM_SAYISI;
  return m < 0 ? m + PING360_ADIM_SAYISI : m;
}

/**
 * Dönüş telafili 400 ışınlık akustik halka tamponu (sabit bellek, döngüde ayırma yok).
 *
 * Her gelen Ping360 ışını, o anki `pruvaRad` ile dünya azimut yuvasına yerleştirilir.
 * Böylece araç dönerken Pruva-Yukarı ve Kuzey-Yukarı kiplerinde eski ışınlar kesik
 * pasta dilimleri oluşturmadan pürüzsüz döner; çift doğrusal (radyal + açısal)
 * örnekleme ve dalga cephesi geçişi desteklenir.
 */
export class Ping360IsinTamponu {
  readonly kapasite = PING360_ADIM_SAYISI;
  readonly azamiOrnek = PING360_AZAMI_ORNEK_TAM;

  readonly dolu = new Uint8Array(PING360_ADIM_SAYISI);
  readonly aciGrad = new Uint16Array(PING360_ADIM_SAYISI);
  readonly tNs = new BigInt64Array(PING360_ADIM_SAYISI);
  readonly rMax = new Float32Array(PING360_ADIM_SAYISI);
  readonly sesHizi = new Float32Array(PING360_ADIM_SAYISI);
  readonly darbeUs = new Uint16Array(PING360_ADIM_SAYISI);
  readonly frekansKhz = new Uint16Array(PING360_ADIM_SAYISI);
  readonly pruvaRad = new Float32Array(PING360_ADIM_SAYISI);
  readonly dunyaAzimutRad = new Float32Array(PING360_ADIM_SAYISI);
  readonly alimMs = new Float64Array(PING360_ADIM_SAYISI);
  readonly ornekSayisi = new Uint16Array(PING360_ADIM_SAYISI);
  readonly ornekler = new Uint8Array(PING360_ADIM_SAYISI * PING360_AZAMI_ORNEK_TAM);

  readonly sonIsin: SonPing360Isini = {
    dolu: false,
    aci_grad: 0,
    t_ns: 0n,
    rMax: 0,
    sesHizi: 1481,
    darbeUs: 0,
    frekansKhz: 750,
    pruvaRad: 0,
    dunyaAzimutRad: 0,
    alimMs: 0,
    ornekSayisi: 0,
    ornekler: new Uint8Array(PING360_AZAMI_ORNEK_TAM),
  };

  // Dalga cephesi önündeki kutularda önceki tarama yankısını korumak için yedek satır
  private readonly oncekiHedefOrnekler = new Uint8Array(PING360_AZAMI_ORNEK_TAM);
  private oncekiHedefVar = false;
  private oncekiHedefRMax = 0;
  private oncekiHedefN = 0;
  private sonSlot = -1;
  private sonAdim = 1;
  private doluSayac = 0;

  get doluIsinSayisi(): number {
    return this.doluSayac;
  }

  temizle(): void {
    this.dolu.fill(0);
    this.ornekSayisi.fill(0);
    this.sonIsin.dolu = false;
    this.sonIsin.ornekSayisi = 0;
    this.sonIsin.rMax = 0;
    this.oncekiHedefVar = false;
    this.oncekiHedefRMax = 0;
    this.oncekiHedefN = 0;
    this.sonSlot = -1;
    this.sonAdim = 1;
    this.doluSayac = 0;
  }

  private yuvaYaz(
    slot: number,
    g: Ping360IsinGirdisi,
    dunyaAzimut: number,
    kaynak: Uint8Array,
    n: number,
  ): void {
    const s = slotSar(slot);
    if (this.dolu[s] === 0) {
      this.dolu[s] = 1;
      this.doluSayac++;
    }
    this.aciGrad[s] = g.aci_grad;
    this.tNs[s] = g.t_ns;
    this.rMax[s] = g.rMax;
    this.sesHizi[s] = g.sesHizi;
    this.darbeUs[s] = g.darbeUs;
    this.frekansKhz[s] = g.frekansKhz;
    this.pruvaRad[s] = g.pruvaRad;
    this.dunyaAzimutRad[s] = dunyaAzimut;
    this.alimMs[s] = g.alimMs;
    this.ornekSayisi[s] = n;
    const ofset = s * this.azamiOrnek;
    if (kaynak.length === n) {
      this.ornekler.set(kaynak, ofset);
    } else {
      for (let i = 0; i < n; i++) this.ornekler[ofset + i] = kaynak[i]!;
    }
  }

  /** Yeni gelen Ping360 ışınını dönüş telafili dünya azimut yuvasına yazar. */
  ekle(g: Ping360IsinGirdisi): number {
    const n = g.ornekler.length < this.azamiOrnek ? g.ornekler.length : this.azamiOrnek;
    if (n <= 0 || !Number.isFinite(g.rMax) || g.rMax <= 0) return -1;

    const govdeRad = (g.aci_grad * 2 * Math.PI) / PING360_ADIM_SAYISI;
    const pruva = Number.isFinite(g.pruvaRad) ? g.pruvaRad : 0;
    const dunyaAzimut = aciSar2Pi(pruva + govdeRad);
    const hedefSlot = slotSar(Math.round((dunyaAzimut * PING360_ADIM_SAYISI) / (2 * Math.PI)));

    // Hedef yuvadaki önceki veriyi dalga cephesi önü geçişi için sakla
    if (this.dolu[hedefSlot] === 1 && this.ornekSayisi[hedefSlot]! > 0) {
      const nEski = this.ornekSayisi[hedefSlot]!;
      const ofsetEski = hedefSlot * this.azamiOrnek;
      for (let i = 0; i < nEski; i++) this.oncekiHedefOrnekler[i] = this.ornekler[ofsetEski + i]!;
      this.oncekiHedefVar = true;
      this.oncekiHedefRMax = this.rMax[hedefSlot]!;
      this.oncekiHedefN = nEski;
    } else {
      this.oncekiHedefVar = false;
    }

    // Ardışık ışınlar arasındaki küçük açısal adımları (ör. adim_grad = 2 veya yavaş dönüş)
    // ara değerlemeyle doldur ki karanlık tekerlek-teli çizgileri oluşmasın.
    if (this.sonSlot >= 0) {
      let fark = hedefSlot - this.sonSlot;
      if (fark > PING360_ADIM_SAYISI / 2) fark -= PING360_ADIM_SAYISI;
      if (fark < -PING360_ADIM_SAYISI / 2) fark += PING360_ADIM_SAYISI;
      const mutlakFark = Math.abs(fark);
      if (mutlakFark >= 1 && mutlakFark <= 6) {
        this.sonAdim = mutlakFark;
        const yon = fark > 0 ? 1 : -1;
        const oncekiSlot = this.sonSlot;
        const oncekiN = this.ornekSayisi[oncekiSlot]!;
        const oncekiOfset = oncekiSlot * this.azamiOrnek;
        const ayniN = this.dolu[oncekiSlot] === 1 && oncekiN === n;
        for (let k = 1; k < mutlakFark; k++) {
          const araSlot = slotSar(oncekiSlot + yon * k);
          const w = k / mutlakFark;
          const araAzimut = (araSlot * 2 * Math.PI) / PING360_ADIM_SAYISI;
          if (this.dolu[araSlot] === 0) {
            this.dolu[araSlot] = 1;
            this.doluSayac++;
          }
          this.aciGrad[araSlot] = g.aci_grad;
          this.tNs[araSlot] = g.t_ns;
          this.rMax[araSlot] = g.rMax;
          this.sesHizi[araSlot] = g.sesHizi;
          this.darbeUs[araSlot] = g.darbeUs;
          this.frekansKhz[araSlot] = g.frekansKhz;
          this.pruvaRad[araSlot] = pruva;
          this.dunyaAzimutRad[araSlot] = araAzimut;
          this.alimMs[araSlot] = g.alimMs;
          this.ornekSayisi[araSlot] = n;
          const araOfset = araSlot * this.azamiOrnek;
          if (ayniN) {
            const w0 = 1 - w;
            for (let i = 0; i < n; i++) {
              const a = this.ornekler[oncekiOfset + i]!;
              const b = g.ornekler[i]!;
              // İki komşu ışın da gölgedeyse (0) gölgeyi kesin koru
              this.ornekler[araOfset + i] = a === 0 && b === 0 ? 0 : Math.round(a * w0 + b * w);
            }
          } else {
            for (let i = 0; i < n; i++) this.ornekler[araOfset + i] = g.ornekler[i]!;
          }
        }
      }
    }

    this.yuvaYaz(hedefSlot, g, dunyaAzimut, g.ornekler, n);
    this.sonSlot = hedefSlot;

    // Son ışını A-Scan için ham haliyle sakla
    this.sonIsin.dolu = true;
    this.sonIsin.aci_grad = g.aci_grad;
    this.sonIsin.t_ns = g.t_ns;
    this.sonIsin.rMax = g.rMax;
    this.sonIsin.sesHizi = g.sesHizi;
    this.sonIsin.darbeUs = g.darbeUs;
    this.sonIsin.frekansKhz = g.frekansKhz;
    this.sonIsin.pruvaRad = pruva;
    this.sonIsin.dunyaAzimutRad = dunyaAzimut;
    this.sonIsin.alimMs = g.alimMs;
    this.sonIsin.ornekSayisi = n;
    for (let i = 0; i < n; i++) this.sonIsin.ornekler[i] = g.ornekler[i]!;
    return hedefSlot;
  }

  /** Tek bir yuvadan sürekli eğik menzil `rEgikM` için doğrusal radyal ara değerleme; menzil dışıysa -1. */
  private radyalOrnekle(slot: number, rEgikM: number): number {
    const n = this.ornekSayisi[slot]!;
    const rMaxS = this.rMax[slot]!;
    if (n <= 0 || rMaxS <= 0 || rEgikM < 0 || rEgikM > rMaxS) return -1;
    const bF = ((2 * n - 1) * (rEgikM / rMaxS) - 1) * 0.5;
    const ofset = slot * this.azamiOrnek;
    if (bF <= 0) return this.ornekler[ofset]!;
    if (bF >= n - 1) return this.ornekler[ofset + n - 1]!;
    const b0 = bF | 0;
    const fr = bF - b0;
    const v0 = this.ornekler[ofset + b0]!;
    const v1 = this.ornekler[ofset + b0 + 1]!;
    return v0 + (v1 - v0) * fr;
  }

  /** Dalga cephesi önündeki kutu için yedek önceki tarama satırını örnekler. */
  private oncekiRadyalOrnekle(rEgikM: number): number {
    if (!this.oncekiHedefVar || this.oncekiHedefN <= 0 || this.oncekiHedefRMax <= 0) return -1;
    if (rEgikM < 0 || rEgikM > this.oncekiHedefRMax) return -1;
    const n = this.oncekiHedefN;
    const bF = ((2 * n - 1) * (rEgikM / this.oncekiHedefRMax) - 1) * 0.5;
    if (bF <= 0) return this.oncekiHedefOrnekler[0]!;
    if (bF >= n - 1) return this.oncekiHedefOrnekler[n - 1]!;
    const b0 = bF | 0;
    const fr = bF - b0;
    const v0 = this.oncekiHedefOrnekler[b0]!;
    const v1 = this.oncekiHedefOrnekler[b0 + 1]!;
    return v0 + (v1 - v0) * fr;
  }

  /**
   * Sıcak çizim yolu: sürekli dünya azimutu ve eğik menzil için çift doğrusal (radyal + açısal)
   * örnekleme + yumuşak fosfor kalıcılığı + aktif akustik dalga cephesi aydınlatması.
   * Taranmamış ya da menzil dışı nokta için `-1`, aksi halde `[0, 255]` ham şiddet döner.
   */
  orneklePiksel(
    slotF: number,
    rEgikM: number,
    simdiMs: number,
    dalgaMenzilM = -1,
    dalgaAktif = false,
  ): number {
    let sF = slotF % PING360_ADIM_SAYISI;
    if (sF < 0) sF += PING360_ADIM_SAYISI;
    const s0 = sF | 0;
    const s1 = s0 + 1 >= PING360_ADIM_SAYISI ? 0 : s0 + 1;
    const fa = sF - s0;

    const d0 = this.dolu[s0] === 1;
    const d1 = this.dolu[s1] === 1;
    if (!d0 && !d1) return -1;

    let ham = -1;
    let alim = 0;

    if (d0 && d1) {
      const v0 = this.radyalOrnekle(s0, rEgikM);
      const v1 = this.radyalOrnekle(s1, rEgikM);
      if (v0 < 0 && v1 < 0) return -1;
      if (v0 < 0) {
        ham = v1;
        alim = this.alimMs[s1]!;
      } else if (v1 < 0) {
        ham = v0;
        alim = this.alimMs[s0]!;
      } else {
        ham = v0 + (v1 - v0) * fa;
        alim = this.alimMs[s0]! * (1 - fa) + this.alimMs[s1]! * fa;
      }
    } else if (d0 && fa <= 0.65) {
      ham = this.radyalOrnekle(s0, rEgikM);
      alim = this.alimMs[s0]!;
    } else if (d1 && fa >= 0.35) {
      ham = this.radyalOrnekle(s1, rEgikM);
      alim = this.alimMs[s1]!;
    } else {
      return -1;
    }

    if (ham < 0) return -1;

    // Aktif akustik darbe dalga cephesi geçişi: dalga henüz o menzile ulaşmadıysa önceki taramayı koru
    if (dalgaAktif && this.sonSlot >= 0 && dalgaMenzilM >= 0) {
      let dS = sF - this.sonSlot;
      if (dS > PING360_ADIM_SAYISI * 0.5) dS -= PING360_ADIM_SAYISI;
      if (dS < -PING360_ADIM_SAYISI * 0.5) dS += PING360_ADIM_SAYISI;
      const yariHuzme = Math.max(1.25, this.sonAdim * 0.75);
      if (Math.abs(dS) <= yariHuzme) {
        if (rEgikM > dalgaMenzilM) {
          const eskiV = this.oncekiRadyalOrnekle(rEgikM);
          if (eskiV >= 0) {
            ham = eskiV * 0.85;
          } else {
            ham = 0;
          }
        } else if (ham > 0) {
          // Dalga cephesinin hemen arkasında hafif akustik canlanma
          const dalgaYakinlik = dalgaMenzilM - rEgikM;
          if (dalgaYakinlik >= 0 && dalgaYakinlik < 0.9) {
            const parilti = 1 + 0.18 * (1 - dalgaYakinlik / 0.9);
            ham = Math.min(255, ham * parilti);
          }
        }
      }
    }

    // Ham u8 == 0 akustik gölgeleri daima saf 0 kalır
    if (ham <= 0.001) return 0;

    // Yumuşak fosfor kalıcılık sönümlemesi
    const yasS = simdiMs > alim ? (simdiMs - alim) * 0.001 : 0;
    const kal = kalicilikCarpani(yasS, 38, 0.52);
    const sonuc = ham * kal;
    return sonuc >= 255 ? 255 : sonuc;
  }

  /** Fare imleci okuması için ayrıntılı nokta örneklemesi. */
  ornekleDetay(dunyaAzimutRad: number, rEgikM: number): IsinOrnekDetay {
    const slotF = (aciSar2Pi(dunyaAzimutRad) * PING360_ADIM_SAYISI) / (2 * Math.PI);
    const s0 = slotSar(Math.round(slotF));
    if (this.dolu[s0] === 0) {
      return { dolu: false, hamU8: 0, db: PING360_DB_MIN, rMax: 0, sesHizi: this.sonIsin.sesHizi, tNs: 0n };
    }
    const v = this.radyalOrnekle(s0, rEgikM);
    if (v < 0) {
      return {
        dolu: false,
        hamU8: 0,
        db: PING360_DB_MIN,
        rMax: this.rMax[s0]!,
        sesHizi: this.sesHizi[s0]!,
        tNs: this.tNs[s0]!,
      };
    }
    const u8 = Math.max(0, Math.min(255, Math.round(v)));
    return {
      dolu: true,
      hamU8: u8,
      db: u8ToDb(u8),
      rMax: this.rMax[s0]!,
      sesHizi: this.sesHizi[s0]!,
      tNs: this.tNs[s0]!,
    };
  }
}

/** Kutupsal / FLS tuval geometrisi (ekran CSS pikseli cinsinden). */
export interface PolarGeometri {
  readonly kip: SonarGorunumKipi;
  readonly cx: number;
  readonly cy: number;
  readonly R: number;
  /** İzin verilen en küçük ekran açısı (rad, ekran yukarısından saat yönünde; -π..0). */
  readonly minAciRad: number;
  /** İzin verilen en büyük ekran açısı (rad, ekran yukarısından saat yönünde; 0..π). */
  readonly maxAciRad: number;
}

const FLS_YARI_ACI_RAD = (75 * Math.PI) / 180;

/**
 * Verilen tuval boyutu (G × Y, CSS px) ve görünüm kipi için en büyük temiz akustik
 * görüntüleme geometrisini hesaplar. Sağda renk çubuğu için yer bırakır.
 */
export function polarGeometriHesapla(G: number, Y: number, kip: SonarGorunumKipi): PolarGeometri {
  const sagBarPay = G >= 280 ? 54 : 18;
  const solPay = 18;
  const ustPay = 22;
  const altPay = kip === 'tam360' ? 22 : 26;
  const usableW = Math.max(40, G - solPay - sagBarPay);
  const usableH = Math.max(40, Y - ustPay - altPay);
  const cx = solPay + usableW * 0.5;

  if (kip === 'tam360') {
    const R = Math.max(32, Math.min(usableW * 0.5 - 12, usableH * 0.5 - 6));
    const cy = ustPay + usableH * 0.5;
    return { kip, cx, cy, R, minAciRad: -Math.PI, maxAciRad: Math.PI };
  }

  if (kip === 'fls150') {
    const sin75 = Math.sin(FLS_YARI_ACI_RAD);
    const R = Math.max(32, Math.min(usableH - 8, (usableW * 0.5 - 14) / sin75));
    const cy = ustPay + usableH - Math.max(4, (usableH - R) * 0.35);
    return { kip, cx, cy, R, minAciRad: -FLS_YARI_ACI_RAD, maxAciRad: FLS_YARI_ACI_RAD };
  }

  // ileri180 (±90°)
  const R = Math.max(32, Math.min(usableH - 8, usableW * 0.5 - 14));
  const cy = ustPay + usableH - Math.max(4, (usableH - R) * 0.35);
  return { kip, cx, cy, R, minAciRad: -Math.PI * 0.5, maxAciRad: Math.PI * 0.5 };
}

export interface EkranKutupsalSonuc {
  readonly icinde: boolean;
  /** Normalize yarıçap `[0, 1]`. */
  readonly rNorm: number;
  /** Ekran yukarısından saat yönünde açı (rad, `(-π, π]`). */
  readonly ekranAciRad: number;
}

/** Tuval pikselini `(px, py)` aktif görünüm geometrisinde `(rNorm, ekranAciRad)` çiftine çevirir. */
export function ekrandanKutupsala(px: number, py: number, geo: Readonly<PolarGeometri>): EkranKutupsalSonuc {
  const dx = px - geo.cx;
  const dy = geo.cy - py; // ekran yukarısı +dy
  const dist = Math.hypot(dx, dy);
  const rNorm = geo.R > 0 ? dist / geo.R : 2;
  const aci = Math.atan2(dx, dy); // ekran yukarısı = 0, sağ = +π/2, sol = -π/2
  const icinde =
    rNorm >= 0 &&
    rNorm <= 1 &&
    (geo.kip === 'tam360' || (aci >= geo.minAciRad && aci <= geo.maxAciRad));
  return { icinde, rNorm, ekranAciRad: aci };
}

/**
 * Önbellekli piksel → kutupsal tablosu.
 * Sıcak çizim döngüsünde her piksel için `atan2` ve `hypot` çağırmayı ortadan kaldırır:
 * yalnız maske içindeki etkin pikseller taranır.
 */
export class PolarPikselTablosu {
  gen = 0;
  yuk = 0;
  kip: SonarGorunumKipi = 'tam360';
  cx = 0;
  cy = 0;
  R = 0;

  etkinAdet = 0;
  etkinPikseller = new Int32Array(0);
  pixRNorm = new Float32Array(0);
  pixAciSlot = new Float32Array(0);
  pixDoku = new Float32Array(0);

  guncelle(gen: number, yuk: number, kip: SonarGorunumKipi): boolean {
    const g = Math.max(16, Math.round(gen));
    const y = Math.max(16, Math.round(yuk));
    if (g === this.gen && y === this.yuk && kip === this.kip) return false;
    this.gen = g;
    this.yuk = y;
    this.kip = kip;

    const minAci = kip === 'tam360' ? -Math.PI : kip === 'fls150' ? -FLS_YARI_ACI_RAD : -Math.PI * 0.5;
    const maxAci = kip === 'tam360' ? Math.PI : kip === 'fls150' ? FLS_YARI_ACI_RAD : Math.PI * 0.5;

    let cx = g * 0.5;
    let cy = y * 0.5;
    let R = Math.min(g, y) * 0.5 - 1;
    if (kip === 'fls150') {
      const sin75 = Math.sin(FLS_YARI_ACI_RAD);
      R = Math.min(y - 2, (g * 0.5 - 1) / sin75);
      cx = g * 0.5;
      cy = y - 1;
    } else if (kip === 'ileri180') {
      R = Math.min(y - 2, g * 0.5 - 1);
      cx = g * 0.5;
      cy = y - 1;
    }
    this.cx = cx;
    this.cy = cy;
    this.R = R;

    const toplam = g * y;
    if (this.etkinPikseller.length < toplam) {
      this.etkinPikseller = new Int32Array(toplam);
      this.pixRNorm = new Float32Array(toplam);
      this.pixAciSlot = new Float32Array(toplam);
      this.pixDoku = new Float32Array(toplam);
    }

    const rKare = R * R;
    const radToSlot = PING360_ADIM_SAYISI / (2 * Math.PI);
    let adet = 0;
    for (let py = 0; py < y; py++) {
      const dy = cy - (py + 0.5);
      const dy2 = dy * dy;
      const satirOfset = py * g;
      for (let px = 0; px < g; px++) {
        const dx = px + 0.5 - cx;
        const d2 = dx * dx + dy2;
        if (d2 > rKare) continue;
        const aci = Math.atan2(dx, dy);
        if (kip !== 'tam360' && (aci < minAci || aci > maxAci)) continue;
        const rNorm = Math.sqrt(d2) / R;
        let slot = aci * radToSlot;
        if (slot < 0) slot += PING360_ADIM_SAYISI;
        this.etkinPikseller[adet] = satirOfset + px;
        this.pixRNorm[adet] = rNorm;
        this.pixAciSlot[adet] = slot;
        // Doğal akustik mikro-doku (yalnız sıfır olmayan yankılarda çok ince %±3 modülasyon)
        const h = Math.imul(px * 374761393 + py * 668265263, 1274126177);
        const u = ((h ^ (h >>> 13)) >>> 0) / 4294967296;
        this.pixDoku[adet] = 0.965 + 0.07 * u;
        adet++;
      }
    }
    this.etkinAdet = adet;
    return true;
  }
}
