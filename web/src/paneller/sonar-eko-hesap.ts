// Ping1D eko şeridi (echogram) saf hesapları (DOM'suz; birim test edilebilir).
//
// Bu modül yalnız gösterim hesaplarını içerir: eksen çentik adımı seçimi,
// histerezisli otomatik menzil penceresi, üç renk paleti (256 girişli RGB/RGBA),
// veri boşluğu ölçütü, menzil↔piksel dönüşümü ve sabit boyutlu ping geçmişi halkası.
// Hedef algılama, sınıflandırma ya da izleme içermez.

export type EkoPaletAdi = 'kehribar' | 'derin_siyan' | 'termal' | 'iskandil' | 'gri';
export const VARSAYILAN_SONAR_PALETI: EkoPaletAdi = 'kehribar';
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

/** İlk geçerli dibe mesafe gelmeden önce kullanılan varsayılan Ping1D profil menzili (m; `ayarlar.hpp:74`). */
export const VARSAYILAN_PROFIL_MENZIL_M = 5.0;

/** Ping1D otomatik tarama penceresi alt/üst sınırları ve yankısız genişletme çarpanı (`sonar_kumesi.cpp:72-73, 766`). */
export const PING1D_ASGARI_MENZIL_M = 0.5;
export const PING1D_AZAMI_MENZIL_M = 100.0;
export const PING1D_YOK_CARPANI = 2.0;

/** Ping1D profilindeki azami örnek sayısı (A3 katalogu `yuk_ping1d.profil`). */
export const PING1D_AZAMI_ORNEK = 200;

/** Veri boşluğu ölçütü varsayılanları. */
export const VERI_BOSLUGU_CARPAN = 4;
export const VERI_BOSLUGU_EN_AZ_MS = 1500;
export const VERI_BOSLUGU_EN_COK_MS = 6000;

/** Şelale kısa boşluk doldurma varsayılanları (s). */
export const KISA_BOSLUK_PING_CARPAN = 3;
export const KISA_BOSLUK_SUTUN_CARPAN = 2;
export const KISA_BOSLUK_UST_SINIR_S = 1.0;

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

export type Ping1dRozetTuru = 'gizli' | 'veri_yok' | 'taban_yok';

export interface Ping1dAkisDurumGirdisi {
  /** Akış bekleniyor mu (bağlı ve canlı koşuyor ya da kayıtta oynatılıyor). */
  readonly akisBekleniyor: boolean;
  /** Akış beklenirken son profil alımından beri biriken süre (ms). */
  readonly beklemeGecenMs: number;
  /** Gözlenen medyan profil aralığı (ms); bilinmiyorsa 0. */
  readonly gozlenenAralikMs: number;
  /** Bu çalıştırma/bölümde en az bir profil alındı mı. */
  readonly profilGeldi: boolean;
  /** Son alınan pingin taban tespiti geçerli mi. */
  readonly tabanGecerli: boolean;
  readonly carpan?: number;
  readonly enAzMs?: number;
  readonly enCokMs?: number;
}

export interface Ping1dAkisDurumSonucu {
  readonly rozet: Ping1dRozetTuru;
  readonly veriYok: boolean;
  readonly tabanYok: boolean;
  readonly gecenS: number;
  readonly esikMs: number;
}

export interface Ping1dPencereAdimi {
  /** Bu pingin profilinin örneklenmiş olduğu tarama penceresi uzunluğu (m). */
  readonly buPingPencereM: number;
  /** Bu pingin sonucuna göre bir sonraki ping için güncellenmiş pencere uzunluğu (m). */
  readonly sonrakiPencereM: number;
}

export interface SagKenarAdimi {
  /** Tek yönde ilerleyen yeni sağ kenar sütun numarası (asla gerilemez). */
  readonly yeniSagSutunNo: number;
  /** Gelen sütun sağ kenardan eski mi (geç gelen ping). */
  readonly gecGeldi: boolean;
  /** Gelen sütun görünür şelale penceresi içinde mi. */
  readonly gorunur: boolean;
  /** Tam temizlik gerektiren büyük ileri sıçrama mı (`yeni - eski >= selaleGen`). */
  readonly pencereAsti: boolean;
}

export interface SelaleDoldurmaAraligi {
  /** Yeni pingin profilinin yazılacağı ilk mutlak sütun numarası (dahil). */
  readonly basSutunNo: number;
  /** Yeni pingin profilinin yazılacağı son mutlak sütun numarası (dahil; yeni pingin kendi sütunu). */
  readonly sonSutunNo: number;
  /** Önceki pingle arada en az bir boş sütun dolduruldu mu (`basSutunNo < sonSutunNo`). */
  readonly dolduruldu: boolean;
  /** İki ping arası sürenin kısa boşluk ölçütüne uyup uymadığı. */
  readonly kisaBosluk: boolean;
  /** Uygulanan kısa boşluk eşiği (s). */
  readonly esikS: number;
}

export const PALET_ADLARI: Readonly<Record<EkoPaletAdi, string>> = {
  kehribar: 'Kehribar (Oculus)',
  derin_siyan: 'Derin Siyan',
  termal: 'Termal',
  iskandil: 'İskandil',
  gri: 'Akustik Gri',
};

type Durak = readonly [number, readonly [number, number, number]];

const PALET_DURAKLARI: Readonly<Record<EkoPaletAdi, readonly Durak[]>> = {
  // Zifiri akustik gölge → koyu bronz/kahve → parlak kehribar → sıcak altın-fildişi (Oculus / Tritech tarzı)
  kehribar: [
    [0, [4, 4, 5]],
    [0.1, [24, 13, 6]],
    [0.28, [86, 40, 10]],
    [0.54, [186, 98, 16]],
    [0.78, [242, 184, 64]],
    [0.92, [252, 232, 162]],
    [1, [255, 252, 240]],
  ],
  // Zifiri derin su gölgesi → koyu petrol → Kongsberg derin deniz siyanı → açık buz-beyaz
  derin_siyan: [
    [0, [3, 7, 12]],
    [0.14, [6, 26, 44]],
    [0.34, [10, 68, 96]],
    [0.58, [22, 136, 158]],
    [0.8, [102, 214, 216]],
    [0.94, [202, 246, 244]],
    [1, [248, 254, 255]],
  ],
  // Akustik magma / termal (tekdüze artan algılanan parlaklık)
  termal: [
    [0, [5, 3, 10]],
    [0.18, [34, 11, 64]],
    [0.4, [118, 28, 96]],
    [0.62, [206, 68, 56]],
    [0.82, [248, 162, 34]],
    [1, [254, 248, 206]],
  ],
  // Koyu lacivert → mavi → yeşil → sarı → kırmızı (klasik deniz iskandili)
  iskandil: [
    [0, [6, 12, 26]],
    [0.22, [14, 58, 148]],
    [0.48, [30, 168, 112]],
    [0.74, [238, 212, 52]],
    [1, [240, 56, 44]],
  ],
  // Zifiri gölge → soğuk taş grisi → sıcak akustik kemik/beyaz
  gri: [
    [0, [5, 6, 8]],
    [0.45, [102, 108, 112]],
    [0.82, [204, 206, 202]],
    [1, [252, 252, 248]],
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
  kehribar: paletUret(PALET_DURAKLARI.kehribar),
  derin_siyan: paletUret(PALET_DURAKLARI.derin_siyan),
  termal: paletUret(PALET_DURAKLARI.termal),
  iskandil: paletUret(PALET_DURAKLARI.iskandil),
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
  kehribar: lutOlustur(RGB_ONBELLEK.kehribar),
  derin_siyan: lutOlustur(RGB_ONBELLEK.derin_siyan),
  termal: lutOlustur(RGB_ONBELLEK.termal),
  iskandil: lutOlustur(RGB_ONBELLEK.iskandil),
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

/** Gözlenen aralığa göre veri boşluğu eşiğini (ms) hesaplar. */
export function veriBosluguEsigiMs(
  gozlenenAralikMs = 0,
  carpan = VERI_BOSLUGU_CARPAN,
  enAzMs = VERI_BOSLUGU_EN_AZ_MS,
  enCokMs = VERI_BOSLUGU_EN_COK_MS,
): number {
  const hamEsik = Number.isFinite(gozlenenAralikMs) && gozlenenAralikMs > 0 ? gozlenenAralikMs * carpan : enAzMs;
  return Math.max(enAzMs, Math.min(enCokMs, hamEsik));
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
  const esikMs = veriBosluguEsigiMs(gozlenenAralikMs, carpan, enAzMs, enCokMs);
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

/**
 * Akış bekleniyor mu? Yalnız bağlantı kuruluyken ve ya canlı çalıştırma `kosuyor`
 * durumundayken ya da kayıttan izleme oynatılıyorken `true` döner.
 */
export function akisBekleniyorMu(
  bagli: boolean,
  calismaDurum: number,
  izlemeOynuyor: boolean,
  durumKosuyor: number,
  durumIzleme: number,
): boolean {
  if (!bagli) return false;
  if (calismaDurum === durumKosuyor) return true;
  return calismaDurum === durumIzleme && izlemeOynuyor;
}

/**
 * Akış beklenirken biriken süreye göre veri yokluğu ölçütü (Ping360 ve ortak kontrol).
 * Akış beklenmiyorsa (duraklatıldı, bitti, durduruldu, kopuk) `yok = false` döner.
 */
export function akisVeriYokDurumu(
  akisBekleniyor: boolean,
  beklemeGecenMs: number,
  gozlenenAralikMs = 0,
  carpan = VERI_BOSLUGU_CARPAN,
  enAzMs = VERI_BOSLUGU_EN_AZ_MS,
  enCokMs = VERI_BOSLUGU_EN_COK_MS,
): VeriBosluguSonucu {
  const esikMs = veriBosluguEsigiMs(gozlenenAralikMs, carpan, enAzMs, enCokMs);
  const gecenMs = Number.isFinite(beklemeGecenMs) && beklemeGecenMs > 0 ? beklemeGecenMs : 0;
  return {
    yok: akisBekleniyor && gecenMs >= esikMs,
    gecenS: gecenMs / 1000,
    esikMs,
  };
}

/**
 * Ping1D rozet ölçütü: üç durumu ayrı izler — akış beklentisi, profil alımı ve taban geçerliliği.
 * - Akış beklenmiyorsa rozet gizlenir.
 * - Akış bekleniyor ve profil alımı eskidiyse: `'veri_yok'`.
 * - Akış bekleniyor, profil taze ama taban tespiti geçersizse: `'taban_yok'`.
 * - Aksi: `'gizli'`.
 */
export function ping1dAkisDurumu(girdi: Ping1dAkisDurumGirdisi): Ping1dAkisDurumSonucu {
  const esikMs = veriBosluguEsigiMs(
    girdi.gozlenenAralikMs,
    girdi.carpan ?? VERI_BOSLUGU_CARPAN,
    girdi.enAzMs ?? VERI_BOSLUGU_EN_AZ_MS,
    girdi.enCokMs ?? VERI_BOSLUGU_EN_COK_MS,
  );
  const gecenMs = Number.isFinite(girdi.beklemeGecenMs) && girdi.beklemeGecenMs > 0 ? girdi.beklemeGecenMs : 0;
  const gecenS = gecenMs / 1000;
  if (!girdi.akisBekleniyor) {
    return { rozet: 'gizli', veriYok: false, tabanYok: false, gecenS, esikMs };
  }
  if (gecenMs >= esikMs) {
    return { rozet: 'veri_yok', veriYok: true, tabanYok: false, gecenS, esikMs };
  }
  if (girdi.profilGeldi && !girdi.tabanGecerli) {
    return { rozet: 'taban_yok', veriYok: false, tabanYok: true, gecenS, esikMs };
  }
  return { rozet: 'gizli', veriYok: false, tabanYok: false, gecenS, esikMs };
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
    return Math.max(PING1D_ASGARI_MENZIL_M, Math.min(PING1D_AZAMI_MENZIL_M, mesafeM * carpan));
  }
  if (Number.isFinite(oncekiMenzilM) && oncekiMenzilM > 0) {
    return Math.max(PING1D_ASGARI_MENZIL_M, Math.min(PING1D_AZAMI_MENZIL_M, oncekiMenzilM));
  }
  return VARSAYILAN_PROFIL_MENZIL_M;
}

/**
 * Simülatördeki Ping1D tarama penceresi kuralı (`sonar_kumesi.cpp:762-769`, `866-885`; `ayarlar.hpp:36, 73-75`):
 * - Mevcut ping, gönderim anındaki pencere uzunluğuyla (`mevcutPencereM`; ilk pingde `5,0 m`) örneklenmiştir.
 * - Sonraki pingin penceresi bu pingin sonucundan güncellenir:
 *   - Taban tespiti geçerliyse: `clamp(carpan * mesafeM, 0,5, 100)`.
 *   - Taban tespiti geçersizse (yankı/taban yok): `clamp(2,0 * buPingPencereM, 0,5, 100)`.
 */
export function ping1dPencereIlerle(
  mevcutPencereM: number,
  tabanGecerli: boolean,
  mesafeM: number | null,
  carpan = VARSAYILAN_OTO_MENZIL_CARPANI,
): Ping1dPencereAdimi {
  const buPingPencereM =
    Number.isFinite(mevcutPencereM) && mevcutPencereM > 0
      ? Math.max(PING1D_ASGARI_MENZIL_M, Math.min(PING1D_AZAMI_MENZIL_M, mevcutPencereM))
      : VARSAYILAN_PROFIL_MENZIL_M;
  const hamSonraki =
    tabanGecerli && mesafeM !== null && Number.isFinite(mesafeM) && mesafeM >= 0 && Number.isFinite(carpan) && carpan > 0
      ? carpan * mesafeM
      : PING1D_YOK_CARPANI * buPingPencereM;
  const sonrakiPencereM = Math.max(PING1D_ASGARI_MENZIL_M, Math.min(PING1D_AZAMI_MENZIL_M, hamSonraki));
  return { buPingPencereM, sonrakiPencereM };
}

/** `tS` (s) zaman damgasının şelaledeki mutlak tam sayı sütun numarası. */
export function zamanSutunu(tS: number, zamanPenceresiS: number, selaleGenSutun: number): number {
  if (
    !Number.isFinite(tS) ||
    !Number.isFinite(zamanPenceresiS) ||
    zamanPenceresiS <= 0 ||
    !Number.isFinite(selaleGenSutun) ||
    selaleGenSutun <= 0
  ) {
    return -1;
  }
  return Math.floor(tS / (zamanPenceresiS / selaleGenSutun));
}

/**
 * Şelale sağ kenarını tek yönde ilerletir: `gelenSutunNo < mevcutSagSutunNo` ise
 * sağ kenar GERİLEMEZ (`gecGeldi = true`), görünür penceredeyse yalnız kendi sütununa yazılır.
 */
export function sagKenarIlerlet(
  mevcutSagSutunNo: number,
  gelenSutunNo: number,
  selaleGenSutun: number,
): SagKenarAdimi {
  if (gelenSutunNo < 0 || selaleGenSutun <= 0) {
    return { yeniSagSutunNo: mevcutSagSutunNo, gecGeldi: false, gorunur: false, pencereAsti: false };
  }
  if (mevcutSagSutunNo < 0) {
    return { yeniSagSutunNo: gelenSutunNo, gecGeldi: false, gorunur: true, pencereAsti: false };
  }
  if (gelenSutunNo < mevcutSagSutunNo) {
    const solSutunNo = mevcutSagSutunNo - selaleGenSutun + 1;
    return {
      yeniSagSutunNo: mevcutSagSutunNo,
      gecGeldi: true,
      gorunur: gelenSutunNo >= solSutunNo,
      pencereAsti: false,
    };
  }
  return {
    yeniSagSutunNo: gelenSutunNo,
    gecGeldi: false,
    gorunur: true,
    pencereAsti: gelenSutunNo - mevcutSagSutunNo >= selaleGenSutun,
  };
}

/**
 * İki ardışık ping arasındaki kısa boşluk doldurma eşiğini (s) hesaplar:
 * `min(ustSinirS, max(3 × ortalamaPingAraligiS, 2 × sutunSuresiS))`.
 * Geçersiz ya da ≤ 0 girdiler 0 olarak ele alınır; üst sınır varsayılan 1,0 s'dir.
 */
export function kisaBoslukEsigiS(
  ortalamaPingAraligiS: number,
  sutunSuresiS: number,
  ustSinirS = KISA_BOSLUK_UST_SINIR_S,
  pingCarpan = KISA_BOSLUK_PING_CARPAN,
  sutunCarpan = KISA_BOSLUK_SUTUN_CARPAN,
): number {
  const ust = Number.isFinite(ustSinirS) && ustSinirS > 0 ? ustSinirS : 0;
  const pingTerim =
    Number.isFinite(ortalamaPingAraligiS) && ortalamaPingAraligiS > 0 && Number.isFinite(pingCarpan) && pingCarpan > 0
      ? ortalamaPingAraligiS * pingCarpan
      : 0;
  const sutunTerim =
    Number.isFinite(sutunSuresiS) && sutunSuresiS > 0 && Number.isFinite(sutunCarpan) && sutunCarpan > 0
      ? sutunSuresiS * sutunCarpan
      : 0;
  return Math.min(ust, Math.max(pingTerim, sutunTerim));
}

/**
 * İki ping arasındaki sürenin (`aralikS`, s) kısa boşluk ölçütüne uyup uymadığını döndürür:
 * `0 <= aralikS <= min(ustSinirS, max(3 × ortalamaPingAraligiS, 2 × sutunSuresiS))`.
 */
export function ikiPingArasiKisaMi(
  aralikS: number,
  ortalamaPingAraligiS: number,
  sutunSuresiS: number,
  ustSinirS = KISA_BOSLUK_UST_SINIR_S,
): boolean {
  if (!Number.isFinite(aralikS) || aralikS < 0) return false;
  const esikS = kisaBoslukEsigiS(ortalamaPingAraligiS, sutunSuresiS, ustSinirS);
  if (esikS <= 0) return false;
  return aralikS <= esikS + 1e-12;
}

/**
 * Şelaleye yazılacak yeni ping için doldurulacak mutlak sütun aralığını (`[basSutunNo, sonSutunNo]`) hesaplar.
 *
 * - İlk ping (`oncekiSutunNo < 0` veya önceki zaman yok): doldurma yok, yalnız kendi sütunu.
 * - Geç gelen ping (`yeniPingTS < oncekiPingTS` veya `yeniSutunNo < oncekiSutunNo`): doldurma yok, yalnız kendi sütunu.
 * - Aynı sütun veya bitişik sütun (`yeniSutunNo <= oncekiSutunNo + 1`): arada boş sütun yok, doldurma yok.
 * - Arada boş sütun varsa (`yeniSutunNo >= oncekiSutunNo + 2`) ve süre kısa boşluk ölçütüne uyuyorsa:
 *   `[max(oncekiSutunNo + 1, enSolSutunNo), yeniSutunNo]` aralığı yeni pingin profiliyle doldurulur.
 * - Süre ölçütten uzunsa (gerçek veri kesintisi): aradaki sütunlar boş kalır, yalnız yeni pingin sütunu yazılır.
 */
export function selaleDoldurmaAraligi(
  oncekiSutunNo: number,
  oncekiPingTS: number,
  yeniSutunNo: number,
  yeniPingTS: number,
  ortalamaPingAraligiS: number,
  sutunSuresiS: number,
  enSolSutunNo?: number,
): SelaleDoldurmaAraligi {
  const esikS = kisaBoslukEsigiS(ortalamaPingAraligiS, sutunSuresiS);
  if (!Number.isFinite(yeniSutunNo) || yeniSutunNo < 0) {
    return { basSutunNo: -1, sonSutunNo: -1, dolduruldu: false, kisaBosluk: false, esikS };
  }
  if (
    !Number.isFinite(oncekiSutunNo) ||
    oncekiSutunNo < 0 ||
    !Number.isFinite(oncekiPingTS) ||
    !Number.isFinite(yeniPingTS)
  ) {
    return { basSutunNo: yeniSutunNo, sonSutunNo: yeniSutunNo, dolduruldu: false, kisaBosluk: false, esikS };
  }
  if (yeniPingTS < oncekiPingTS || yeniSutunNo < oncekiSutunNo) {
    return { basSutunNo: yeniSutunNo, sonSutunNo: yeniSutunNo, dolduruldu: false, kisaBosluk: false, esikS };
  }
  const aralikS = yeniPingTS - oncekiPingTS;
  const kisa = ikiPingArasiKisaMi(aralikS, ortalamaPingAraligiS, sutunSuresiS);
  if (yeniSutunNo <= oncekiSutunNo + 1 || !kisa) {
    return { basSutunNo: yeniSutunNo, sonSutunNo: yeniSutunNo, dolduruldu: false, kisaBosluk: kisa, esikS };
  }
  let bas = oncekiSutunNo + 1;
  if (enSolSutunNo !== undefined && Number.isFinite(enSolSutunNo)) {
    const sol = Math.floor(enSolSutunNo);
    if (sol > bas) bas = sol;
  }
  if (bas > yeniSutunNo) bas = yeniSutunNo;
  return {
    basSutunNo: bas,
    sonSutunNo: yeniSutunNo,
    dolduruldu: bas < yeniSutunNo,
    kisaBosluk: true,
    esikS,
  };
}

/** Mutlak sütun numarasını şelale tuvalindeki yatay merkez pikseline çevirir (çizim ve imleç ortaktır). */
export function sutunMerkezX(
  sutunNo: number,
  sagSutunNo: number,
  selaleGenSutun: number,
  plotSolPx: number,
  plotGenPx: number,
): number {
  if (sagSutunNo < 0 || selaleGenSutun <= 0 || plotGenPx <= 0) return Number.NaN;
  const solSutunNo = sagSutunNo - selaleGenSutun + 1;
  return plotSolPx + ((sutunNo - solSutunNo + 0.5) / selaleGenSutun) * plotGenPx;
}

/** Şelale tuvalindeki yatay pikseli mutlak sütun numarasına çevirir (`sutunMerkezX`'in tersi); aralık dışıysa -1. */
export function pikseldenSutuna(
  px: number,
  sagSutunNo: number,
  selaleGenSutun: number,
  plotSolPx: number,
  plotGenPx: number,
): number {
  if (
    !Number.isFinite(px) ||
    sagSutunNo < 0 ||
    selaleGenSutun <= 0 ||
    plotGenPx <= 0 ||
    px < plotSolPx ||
    px > plotSolPx + plotGenPx
  ) {
    return -1;
  }
  const hamRel = Math.floor(((px - plotSolPx) / plotGenPx) * selaleGenSutun);
  const rel = hamRel < 0 ? 0 : hamRel >= selaleGenSutun ? selaleGenSutun - 1 : hamRel;
  return sagSutunNo - selaleGenSutun + 1 + rel;
}

/** Verilen mutlak sütunun sağ kenara göre geri zamanı (s, ≥ 0). */
export function sutunGeriS(
  sutunNo: number,
  sagSutunNo: number,
  zamanPenceresiS: number,
  selaleGenSutun: number,
): number {
  if (sagSutunNo < 0 || selaleGenSutun <= 0 || zamanPenceresiS <= 0) return 0;
  return Math.max(0, (sagSutunNo - sutunNo) * (zamanPenceresiS / selaleGenSutun));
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

  /** Başka bir halkanın anlık görüntüsünü bu halkaya kopyalar (Dondur kipi; sıfır ayırma). */
  kopyala(kaynak: EkoGecmisHalkasi): void {
    if (kaynak.kapasite === this.kapasite && kaynak.azamiOrnek === this.azamiOrnek) {
      this.zamanS.set(kaynak.zamanS);
      this.mesafeM.set(kaynak.mesafeM);
      this.guven.set(kaynak.guven);
      this.aracDerinlikM.set(kaynak.aracDerinlikM);
      this.profilMenzilM.set(kaynak.profilMenzilM);
      this.gecerli.set(kaynak.gecerli);
      this.ornekSayisi.set(kaynak.ornekSayisi);
      this.profiller.set(kaynak.profiller);
      this.yaz = kaynak.yaz;
      this.adet = kaynak.adet;
      return;
    }
    this.temizle();
    const n = kaynak.boyut;
    for (let sira = 0; sira < n; sira++) {
      const idx = kaynak.dizin(sira);
      const ofset = idx * kaynak.azamiOrnek;
      const ornekAdet = kaynak.ornekSayisi[idx]!;
      const k = this.yaz;
      this.zamanS[k] = kaynak.zamanS[idx]!;
      this.mesafeM[k] = kaynak.mesafeM[idx]!;
      this.guven[k] = kaynak.guven[idx]!;
      this.aracDerinlikM[k] = kaynak.aracDerinlikM[idx]!;
      this.profilMenzilM[k] = kaynak.profilMenzilM[idx]!;
      this.gecerli[k] = kaynak.gecerli[idx]!;
      const kopyaN = ornekAdet < this.azamiOrnek ? ornekAdet : this.azamiOrnek;
      this.ornekSayisi[k] = kopyaN;
      const hedefOfset = k * this.azamiOrnek;
      for (let i = 0; i < kopyaN; i++) {
        this.profiller[hedefOfset + i] = kaynak.profiller[ofset + i]!;
      }
      this.yaz = k + 1 >= this.kapasite ? 0 : k + 1;
      if (this.adet < this.kapasite) this.adet++;
    }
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
        if (!Number.isFinite(d)) continue;
        const td = d + m;
        if (td > azami) azami = td;
      } else if (m > azami) {
        azami = m;
      }
    }
    return azami;
  }
}

/**
 * Kayan zaman penceresinde sabit bellekli (döngüde ayırmasız) azami değer izleyici.
 *
 * Tek yönlü azalan kuyruk (`zaman` artan, `deger` kesin azalan) tutar:
 * - Sıralı ekleme ve pencereden çıkarma ortalamada O(1)'dir.
 * - Geç gelen (eski zaman damgalı) değerler pencere içindeyse ikili aramayla doğru
 *   konuma yerleştirilir; daha yeni ve büyük bir değerin gölgesindeyse atlanır.
 */
export class KayanAzami {
  readonly kapasite: number;
  private readonly zamanlar: Float64Array;
  private readonly degerler: Float64Array;
  private bas = 0;
  private adet = 0;

  constructor(kapasite = 6400) {
    this.kapasite = Math.max(1, Math.floor(kapasite));
    this.zamanlar = new Float64Array(this.kapasite);
    this.degerler = new Float64Array(this.kapasite);
  }

  get boyut(): number {
    return this.adet;
  }

  temizle(): void {
    this.bas = 0;
    this.adet = 0;
  }

  private slot(sira: number): number {
    const p = this.bas + sira;
    return p >= this.kapasite ? p - this.kapasite : p;
  }

  /** `baslangicTS` öncesi kayıtları pencereden çıkarır. */
  kirp(baslangicTS: number): void {
    if (!Number.isFinite(baslangicTS)) return;
    while (this.adet > 0 && this.zamanlar[this.bas]! < baslangicTS) {
      this.bas = this.bas + 1 >= this.kapasite ? 0 : this.bas + 1;
      this.adet--;
    }
  }

  /** Penceredeki en büyük değer; boşsa 0. */
  azami(): number {
    return this.adet > 0 ? this.degerler[this.bas]! : 0;
  }

  /**
   * `(tS, deger)` örneğini ekler; `baslangicTS` verilirse pencere dışı eski kayıtları kırpar.
   * Geçersiz veya negatif değerler yok sayılır.
   */
  ekle(tS: number, deger: number, baslangicTS?: number): void {
    if (baslangicTS !== undefined && Number.isFinite(baslangicTS)) {
      this.kirp(baslangicTS);
    }
    if (!Number.isFinite(tS) || !Number.isFinite(deger) || deger < 0) return;
    if (baslangicTS !== undefined && Number.isFinite(baslangicTS) && tS < baslangicTS) return;

    if (this.adet === 0) {
      this.bas = 0;
      this.zamanlar[0] = tS;
      this.degerler[0] = deger;
      this.adet = 1;
      return;
    }

    const sonIdx = this.slot(this.adet - 1);
    const sonT = this.zamanlar[sonIdx]!;

    // Sıralı ekleme (tS >= sonT) — ortalamada O(1)
    if (tS >= sonT) {
      while (this.adet > 0) {
        const k = this.slot(this.adet - 1);
        const v = this.degerler[k]!;
        const tk = this.zamanlar[k]!;
        if (v <= deger) {
          this.adet--;
        } else if (tk === tS) {
          return;
        } else {
          break;
        }
      }
      if (this.adet === this.kapasite) {
        this.bas = this.bas + 1 >= this.kapasite ? 0 : this.bas + 1;
        this.adet--;
      }
      const yaz = this.slot(this.adet);
      this.zamanlar[yaz] = tS;
      this.degerler[yaz] = deger;
      this.adet++;
      return;
    }

    // Geç gelen (sıra dışı) değer: `zaman >= tS` olan ilk konumu ikili aramayla bul.
    let lo = 0;
    let hi = this.adet;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.zamanlar[this.slot(mid)]! < tS) lo = mid + 1;
      else hi = mid;
    }
    const p = lo;

    // Sağdaki (aynı zaman veya daha yeni) ilk kayıt `>= deger` ise yeni değer gölgede kalır.
    if (this.degerler[this.slot(p)]! >= deger) return;

    const silSon = this.zamanlar[this.slot(p)]! === tS ? p + 1 : p;
    let silBas = p;
    while (silBas > 0 && this.degerler[this.slot(silBas - 1)]! <= deger) {
      silBas--;
    }

    const silinen = silSon - silBas;
    if (silinen === 1) {
      const k = this.slot(silBas);
      this.zamanlar[k] = tS;
      this.degerler[k] = deger;
      return;
    }

    if (silinen > 1) {
      const hedef = this.slot(silBas);
      this.zamanlar[hedef] = tS;
      this.degerler[hedef] = deger;
      const kaydir = silinen - 1;
      for (let i = silSon; i < this.adet; i++) {
        const dst = this.slot(i - kaydir);
        const src = this.slot(i);
        this.zamanlar[dst] = this.zamanlar[src]!;
        this.degerler[dst] = this.degerler[src]!;
      }
      this.adet -= kaydir;
      return;
    }

    // silinen === 0: ekleme için [silBas..adet-1] bir sağa kaydırılır.
    if (this.adet === this.kapasite) {
      if (silBas === 0) return; // Tam kapasitede en eskiden bile eski değer atılır.
      this.bas = this.bas + 1 >= this.kapasite ? 0 : this.bas + 1;
      this.adet--;
      silBas--;
    }
    for (let i = this.adet; i > silBas; i--) {
      const dst = this.slot(i);
      const src = this.slot(i - 1);
      this.zamanlar[dst] = this.zamanlar[src]!;
      this.degerler[dst] = this.degerler[src]!;
    }
    const ekleSlot = this.slot(silBas);
    this.zamanlar[ekleSlot] = tS;
    this.degerler[ekleSlot] = deger;
    this.adet++;
  }
}

/**
 * Sim zamanı tabanlı sabit boyutlu kayan ortalama ping aralığı izleyicisi (döngüde bellek ayırmaz).
 * Yalnız `0 < dtS <= azamiGecerliS` (varsayılan `KISA_BOSLUK_UST_SINIR_S = 1,0 s`) ileri aralıkları
 * ortalamaya katar; uzun veri kesintileri gözlenen ortalamayı bozmaz.
 */
export class PingAralikOrtalamasi {
  readonly pencereBoyutu: number;
  readonly azamiGecerliS: number;
  private readonly araliklar: Float64Array;
  private yaz = 0;
  private adet = 0;

  constructor(pencereBoyutu = 16, azamiGecerliS = KISA_BOSLUK_UST_SINIR_S) {
    this.pencereBoyutu = Math.max(1, Math.floor(pencereBoyutu));
    this.azamiGecerliS = Number.isFinite(azamiGecerliS) && azamiGecerliS > 0 ? azamiGecerliS : KISA_BOSLUK_UST_SINIR_S;
    this.araliklar = new Float64Array(this.pencereBoyutu);
  }

  get boyut(): number {
    return this.adet;
  }

  temizle(): void {
    this.yaz = 0;
    this.adet = 0;
  }

  kopyala(kaynak: PingAralikOrtalamasi): void {
    if (kaynak.pencereBoyutu === this.pencereBoyutu) {
      this.araliklar.set(kaynak.araliklar);
      this.yaz = kaynak.yaz;
      this.adet = kaynak.adet;
      return;
    }
    this.temizle();
    const n = kaynak.adet;
    const bas = n < kaynak.pencereBoyutu ? 0 : kaynak.yaz;
    for (let i = 0; i < n; i++) {
      const k = (bas + i) % kaynak.pencereBoyutu;
      this.ekle(kaynak.araliklar[k]!);
    }
  }

  /** İleri ping aralığını (s) kaydeder; `<= 0`, sonlu olmayan veya `> azamiGecerliS` değerler yok sayılır. */
  ekle(dtS: number): void {
    if (!Number.isFinite(dtS) || dtS <= 0 || dtS > this.azamiGecerliS) return;
    this.araliklar[this.yaz] = dtS;
    this.yaz = this.yaz + 1 >= this.pencereBoyutu ? 0 : this.yaz + 1;
    if (this.adet < this.pencereBoyutu) this.adet++;
  }

  /** Gözlenen ortalama ping aralığı (s); henüz geçerli aralık yoksa 0. */
  ortalamaS(): number {
    if (this.adet === 0) return 0;
    let toplam = 0;
    for (let i = 0; i < this.adet; i++) toplam += this.araliklar[i]!;
    return toplam / this.adet;
  }
}
