// Emniyet panelinin gösterim mantığı (DOM'suz; test edilebilir).
//
// Kurallar (A3-K24, K89, K97):
// - Yalnız açıkça 0 ya da 1 olan ve çözücünün geçersiz işaretlemediği değer durum
//   etiketine çevrilir; başka her değer "geçersiz" gösterilir.
// - Kartın değeri bilinmiyorsa (yok değeri 255 → null) "bilinmiyor" gösterilir;
//   A3 §3.4 gereği o girdinin fark biti 0'dır, bu yüzden "eşit" SAYILMAZ.
// - Alan hiç yoksa (eksik) "yok" gösterilir.
// - Özet önceliği: geçersiz > fark > bilinmiyor > eşit. "Eşit" ancak beş girdinin
//   hem yetkili hem kart değeri bilinen ve geçerliyse ve hiçbirinde fark yoksa.

import { normalleYaw } from '../a3/emniyet-istek';
import type { YukAtisDurumTuplerOge, YukEmniyetGirdiler } from '../a3/katalog';

export type GirdiTuru = 'acil' | 'fis' | 'pim';
export type DegerSinifi = 'kisitlayan' | 'gevsek' | 'yok' | 'gecersiz' | 'bilinmiyor';

export interface HucreGosterimi {
  metin: string;
  sinif: DegerSinifi;
}

export type FarkDurumu = 'fark' | 'esit' | 'bilinmiyor' | 'gecersiz';

export interface GirdiSatiri {
  ad: string;
  yetkili: HucreGosterimi;
  kart: HucreGosterimi;
  fark: FarkDurumu;
}

export interface OzetGosterimi {
  durum: FarkDurumu;
  metin: string;
  sinif: 'iyi' | 'kotu' | 'uyari' | 'notr';
}

const SATIRLAR: readonly { ad: string; tur: GirdiTuru; bit: number; alan: string; dizin: number | null }[] = [
  { ad: 'Acil durdurma', tur: 'acil', bit: 0, alan: 'acil_durdurma', dizin: null },
  { ad: 'Silahlandırma fişi · f1', tur: 'fis', bit: 1, alan: 'silahlandirma_fisi', dizin: 0 },
  { ad: 'Silahlandırma fişi · f2', tur: 'fis', bit: 2, alan: 'silahlandirma_fisi', dizin: 1 },
  { ad: 'Emniyet pimi · f1', tur: 'pim', bit: 3, alan: 'emniyet_pimi', dizin: 0 },
  { ad: 'Emniyet pimi · f2', tur: 'pim', bit: 4, alan: 'emniyet_pimi', dizin: 1 },
];

type Okunan = { tur: 'deger'; v: 0 | 1 } | { tur: 'bilinmiyor' } | { tur: 'yok' } | { tur: 'gecersiz' };

function oku(y: Record<string, unknown>, alan: string, dizin: number | null, gecersiz: ReadonlySet<string>): Okunan {
  const yol = dizin === null ? alan : `${alan}[${dizin}]`;
  const ham = y[alan];
  if (ham === undefined || (dizin !== null && (ham === null || !Array.isArray(ham)))) return { tur: 'yok' };
  const v = dizin === null ? ham : (ham as unknown[])[dizin];
  if (v === undefined) return { tur: 'yok' };
  if (gecersiz.has(yol) || gecersiz.has(alan)) return { tur: 'gecersiz' };
  if (v === null) return dizin === null && ham === null && !alan.startsWith('kart_') ? { tur: 'yok' } : { tur: 'bilinmiyor' };
  if (v === 0 || v === 1) return { tur: 'deger', v };
  return { tur: 'gecersiz' };
}

function etiket(tur: GirdiTuru, o: Okunan): HucreGosterimi {
  switch (o.tur) {
    case 'yok':
      return { metin: 'yok', sinif: 'yok' };
    case 'bilinmiyor':
      return { metin: 'bilinmiyor', sinif: 'bilinmiyor' };
    case 'gecersiz':
      return { metin: 'geçersiz', sinif: 'gecersiz' };
    default: {
      const v = o.v;
      if (tur === 'acil') return { metin: v === 1 ? 'BASILI' : 'serbest', sinif: v === 1 ? 'kisitlayan' : 'gevsek' };
      const metin = v === 1 ? 'takılı' : 'çıkarılmış';
      // A3-K89: fişin çıkarılması ve pimin takılması emniyeti artıran (kısıtlayan) yöndür.
      const kisit = tur === 'fis' ? v === 0 : v === 1;
      return { metin, sinif: kisit ? 'kisitlayan' : 'gevsek' };
    }
  }
}

export function girdiGosterimi(y: YukEmniyetGirdiler, gecersiz: readonly string[] = []): { satirlar: GirdiSatiri[]; ozet: OzetGosterimi } {
  const g = new Set(gecersiz);
  const kayit = y as unknown as Record<string, unknown>;
  const farkBitleri = typeof kayit['geri_okuma_farki'] === 'number' && !g.has('geri_okuma_farki') ? (kayit['geri_okuma_farki'] as number) : null;
  const satirlar = SATIRLAR.map((s): GirdiSatiri => {
    const yo = oku(kayit, s.alan, s.dizin, g);
    const ko = oku(kayit, 'kart_' + s.alan, s.dizin, g);
    let fark: FarkDurumu;
    if (yo.tur === 'gecersiz' || ko.tur === 'gecersiz') fark = 'gecersiz';
    else if (yo.tur !== 'deger' || ko.tur !== 'deger' || farkBitleri === null) fark = 'bilinmiyor';
    else if (((farkBitleri >> s.bit) & 1) === 1 || yo.v !== ko.v) fark = 'fark';
    else fark = 'esit';
    return { ad: s.ad, yetkili: etiket(s.tur, yo), kart: etiket(s.tur, ko), fark };
  });
  const say = (d: FarkDurumu): number => satirlar.filter((s) => s.fark === d).length;
  let ozet: OzetGosterimi;
  if (say('gecersiz') > 0) ozet = { durum: 'gecersiz', metin: `${say('gecersiz')} geçersiz değer`, sinif: 'kotu' };
  else if (say('fark') > 0) ozet = { durum: 'fark', metin: `${say('fark')} fark`, sinif: 'kotu' };
  else if (say('bilinmiyor') > 0) ozet = { durum: 'bilinmiyor', metin: `${say('bilinmiyor')} geri okuma bilinmiyor`, sinif: 'uyari' };
  else ozet = { durum: 'esit', metin: 'Geri okuma eşit', sinif: 'iyi' };
  return { satirlar, ozet };
}

export interface TupGosterimi {
  dolu: HucreGosterimi & { cip: 'vurgu' | 'notr' | 'kotu' };
  izin: string;
}

/** `gecersizMi(alan)`: çözücünün bu tüp öğesindeki alanı geçersiz işaretleyip işaretlemediği. */
export function tupGosterimi(t: YukAtisDurumTuplerOge, gecersizMi: (alan: string) => boolean = () => false): TupGosterimi {
  const ikili = (alan: 'dolu' | 'sureli_izin_gecerli'): 0 | 1 | null => {
    const v = (t as unknown as Record<string, unknown>)[alan];
    return !gecersizMi(alan) && (v === 0 || v === 1) ? v : null;
  };
  const d = ikili('dolu');
  const i = ikili('sureli_izin_gecerli');
  return {
    dolu: d === null ? { metin: 'GEÇERSİZ', sinif: 'gecersiz', cip: 'kotu' } : d === 1 ? { metin: 'DOLU', sinif: 'kisitlayan', cip: 'vurgu' } : { metin: 'BOŞ', sinif: 'kisitlayan', cip: 'notr' },
    izin: i === null ? 'geçersiz' : i === 1 ? 'geçerli' : 'yok',
  };
}

/** A4 §3.16 `fc.state` (IDA_FCS_*). */
export const ATIS_ZINCIRI: readonly { kod: number; ad: string; aciklama: string; ayri?: boolean }[] = [
  { kod: 0, ad: 'SAFE', aciklama: 'emniyetli; açık izin yok' },
  { kod: 1, ad: 'ARMED', aciklama: 'atış kontrol silahlı; açık izin yok' },
  { kod: 2, ad: 'PERMIT_OPEN', aciklama: 'en az bir tüpte izin açık' },
  { kod: 3, ad: 'FIRE_PENDING', aciklama: 'sonucu beklenen istek var' },
  { kod: 4, ad: 'TEST', aciklama: 'sınama kipi', ayri: true },
  { kod: 5, ad: 'FAULT_LATCHED', aciklama: 'mandallı arıza', ayri: true },
];

/** A4 §3.16 `fc.inhibit_mask` (IDA_FCI_*), bit 0–17; 18–31 ayrılmış. */
export const ATIS_ENGELLERI: readonly { bit: number; ad: string; aciklama: string; kritik?: boolean }[] = [
  { bit: 0, ad: 'NOT_ARMED', aciklama: 'araç silahsız' },
  { bit: 1, ad: 'MODE', aciklama: 'kip izin kümesinde değil (GUIDED gerekir)' },
  { bit: 2, ad: 'EST', aciklama: 'kestirim düzeyi OK değil' },
  { bit: 3, ad: 'FAILSAFE', aciklama: 'arıza eylemi HOLD ya da üstü', kritik: true },
  { bit: 4, ad: 'ESTOP', aciklama: 'etkin acil durdurma basılı', kritik: true },
  { bit: 5, ad: 'PLUG_T0', aciklama: 'tüp f1 fişi çıkık' },
  { bit: 6, ad: 'PLUG_T1', aciklama: 'tüp f2 fişi çıkık' },
  { bit: 7, ad: 'PIN_T0', aciklama: 'tüp f1 pimi takılı' },
  { bit: 8, ad: 'PIN_T1', aciklama: 'tüp f2 pimi takılı' },
  { bit: 9, ad: 'EMPTY_T0', aciklama: 'tüp f1 boş' },
  { bit: 10, ad: 'EMPTY_T1', aciklama: 'tüp f2 boş' },
  { bit: 11, ad: 'EVENTS_OFF', aciklama: 'olay kimliği kullanılamaz' },
  { bit: 12, ad: 'IMU_LAG', aciklama: 'IMU gecikmeli' },
  { bit: 13, ad: 'IMU_STALE', aciklama: 'IMU bayat' },
  { bit: 14, ad: 'SESSION', aciklama: 'A1 oturumu yok', kritik: true },
  { bit: 15, ad: 'RESULT_PENDING', aciklama: 'sonucu beklenen olay var' },
  { bit: 16, ad: 'FAULT_LATCHED', aciklama: 'mandallı arıza', kritik: true },
  { bit: 17, ad: 'DET_STALE', aciklama: 'kamera algılama akışı bayat' },
];

export interface AktifEngel {
  bit: number;
  ad: string;
  aciklama: string;
  kritik: boolean;
}

export function aktifEngeller(maske: number | null): AktifEngel[] {
  if (maske === null) return [];
  const sonuc: AktifEngel[] = [];
  for (const e of ATIS_ENGELLERI) {
    if (((maske >>> e.bit) & 1) === 1) {
      sonuc.push({ bit: e.bit, ad: e.ad, aciklama: e.aciklama, kritik: e.kritik === true });
    }
  }
  return sonuc;
}

export interface BagilHedefKonumu {
  mesafeM: number;
  yatayM: number;
  /** Aracın burnuna göre bağıl kerteriz (°): pozitif sağ (sancak), negatif sol (iskele), [-180, +180]. */
  kerterizDerece: number;
}

/** NED düzleminde aracın konum ve pruvasına göre hedefin mesafesi ve bağıl kerterizi. */
export function hedefBagilKonum(
  arac: { n: number; e: number; d: number; yon: number },
  hedef: { n: number; e: number; d: number },
): BagilHedefKonumu {
  const dn = hedef.n - arac.n;
  const de = hedef.e - arac.e;
  const dd = hedef.d - arac.d;
  const yatayM = Math.hypot(dn, de);
  const mesafeM = Math.hypot(dn, de, dd);
  let fark = Math.atan2(de, dn) - arac.yon;
  while (fark > Math.PI) fark -= 2 * Math.PI;
  while (fark < -Math.PI) fark += 2 * Math.PI;
  return { mesafeM, yatayM, kerterizDerece: (fark * 180) / Math.PI };
}

/**
 * Hedefe kilitlenme için `guided_sp` parametrelerini hesaplar:
 *  - Seçili tüp yanal ofseti (`f1` = +0,10 m sancak, `f2` = -0,10 m iskele)
 *  - Tüp dikey ofseti (+0,10 m aşağı → `depth = max(0,35, hD - 0,10)`)
 *  - `yawRad` her zaman `(-π, π]` aralığında döner.
 */
export function hedefKilitParametreleri(
  arac: { n: number; e: number },
  hedef: { n: number; e: number; d: number },
  seciliTup: 0 | 1,
): { posNe: [number, number]; depth: number; yawRad: number } {
  const dN = hedef.n - arac.n;
  const dE = hedef.e - arac.e;
  const dist = Math.hypot(dN, dE);
  const tupY = seciliTup === 0 ? 0.10 : -0.10;
  const ofsetAci = dist > 0.5 ? Math.asin(Math.max(-0.5, Math.min(0.5, tupY / dist))) : 0;
  const yawRad = normalleYaw(Math.atan2(dE, dN) - ofsetAci);
  const depth = Math.max(0.35, hedef.d - 0.10);
  return { posNe: [arac.n, arac.e], depth, yawRad };
}

export interface KilitHizalamaDurumu {
  hazir: boolean;
  mesafeM: number;
  sapmaDerece: number;
  derinlikFarkiM: number;
}

/** Canlı `fizik/durum` yönelim ve derinliğiyle kilitli hedefin hizalanma ölçütü (`|kerteriz| ≤ 2,5°`, `|Δd| ≤ 0,35 m`). */
export function hedefKilitHizalama(
  arac: { n: number; e: number; d: number; yon: number },
  hedef: { n: number; e: number; d: number },
): KilitHizalamaDurumu {
  const bagil = hedefBagilKonum(arac, hedef);
  const sapmaDerece = Math.abs(bagil.kerterizDerece);
  const derinlikFarkiM = Math.abs(hedef.d - arac.d);
  return {
    hazir: sapmaDerece <= 2.5 && derinlikFarkiM <= 0.35,
    mesafeM: bagil.mesafeM,
    sapmaDerece,
    derinlikFarkiM,
  };
}

/** `uyari` (`kod === 'hedef_imha'`) olay ayrıntısından hedef adı ve kimliğini okur. */
export function hedefImhaCoz(ayrinti: Record<string, unknown> | null): { ad: string | null; kimlik: number | null } {
  if (ayrinti === null) return { ad: null, kimlik: null };
  let ad = typeof ayrinti['hedef'] === 'string' && ayrinti['hedef'] !== '' ? ayrinti['hedef'] : null;
  let kimlik = typeof ayrinti['kimlik'] === 'number' && Number.isFinite(ayrinti['kimlik']) ? ayrinti['kimlik'] : null;
  const ileti = typeof ayrinti['ileti'] === 'string' ? ayrinti['ileti'] : '';
  if (ad === null) {
    const mAd = /Hedef\s+([^\s(]+)/i.exec(ileti);
    if (mAd?.[1]) ad = mAd[1];
  }
  if (kimlik === null) {
    const mKimlik = /kimlik\s*=\s*(\d+)/i.exec(ileti);
    if (mKimlik?.[1]) kimlik = Number(mKimlik[1]);
  }
  return { ad, kimlik };
}

/**
 * Olay akışından (geçmiş + canlı) hedef imha durumunu izler. Yeni senaryo yüklendiğinde
 * ya da yeni çalıştırma başladığında (`senaryo_yuklendi`, `hazirlaniyor`/`yuklendi`),
 * olay geçmişten gelse bile önceki çalıştırmanın imha kayıtlarını temizler (Ö-3).
 */
export class HedefImhaIzleyici {
  private readonly adlar = new Set<string>();
  private readonly kimlikler = new Set<number>();

  olayIsle(o: { tur: string; kaynak_kayit?: boolean; ayrinti: Record<string, unknown> | null }): 'imha' | 'sifirlandi' | null {
    if (o.kaynak_kayit) return null;
    if (o.tur === 'senaryo_yuklendi') {
      this.temizle();
      return 'sifirlandi';
    }
    if (o.tur === 'calistirma_durumu_degisti') {
      const sonraki = o.ayrinti?.['sonraki'];
      if (sonraki === 'hazirlaniyor' || sonraki === 'yuklendi') {
        this.temizle();
        return 'sifirlandi';
      }
      return null;
    }
    if (o.tur === 'uyari' && o.ayrinti?.['kod'] === 'hedef_imha') {
      const imha = hedefImhaCoz(o.ayrinti);
      if (imha.ad !== null) this.adlar.add(imha.ad);
      if (imha.kimlik !== null) this.kimlikler.add(imha.kimlik);
      return 'imha';
    }
    return null;
  }

  imhaMi(ad: string, kimlik: number | null): boolean {
    return this.adlar.has(ad) || (kimlik !== null && this.kimlikler.has(kimlik));
  }

  temizle(): void {
    this.adlar.clear();
    this.kimlikler.clear();
  }
}
