// A3-K100…K103 ve protocol/komutlar.json. İstekler mevcut yerGonder yoluna verilir.
import type { KomutTanimi } from './emniyet-istek';
import { adimEtiketi, bilesikGorunum, nedenMetni, YANIT_BEKLEME_ESIGI_MS, type BilesikGorunum, type YerIzi } from './gorev-istek';
import type { KomutKaydi } from './komut';
import { PARAMETRELER, type ParamTanimi, type ParamTipi } from './parametre-tablosu';

export interface ParamDegisikligi {
  param_id: number;
  param_type: ParamTipi;
  value: number;
}

export type ParamIstegi =
  | { komut: 'param_get'; parametreler: { param_id: number } }
  | { komut: 'param_apply' | 'param_save'; parametreler: { params: readonly ParamDegisikligi[] } };

const TANIMLAR = new Map(PARAMETRELER.map((p) => [p.kimlik, p]));
const TAMSAYI = /^[+-]?\d+$/;
const ONDALIK = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const PARAM_ADEDI_AZAMI = 997;

function tipGecerli(tip: ParamTipi, v: unknown): v is number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return false;
  if (tip === 'F32') return Number.isFinite(Math.fround(v));
  if (!Number.isInteger(v)) return false;
  return tip === 'I32' ? v >= -0x8000_0000 && v <= 0x7fff_ffff : v >= 0 && v <= 0xffff_ffff;
}

function aralikta(p: ParamTanimi, deger: number): boolean {
  return tipGecerli(p.tip, deger) && deger >= p.alt && deger <= p.ust;
}

export function paramGirdisi(p: ParamTanimi, metin: string): ParamDegisikligi | null {
  const girdi = metin.trim().replace(',', '.');
  if (p.saltOkunur || !(p.tip === 'F32' ? ONDALIK : TAMSAYI).test(girdi)) return null;
  const deger = Number(girdi);
  return aralikta(p, deger) ? { param_id: p.kimlik, param_type: p.tip, value: deger } : null;
}

/** F32 karşılaştırması telin duyarlığındadır. Sunucu değeri ondalık JSON olarak bildirir. */
export function paramAyniDeger(tip: ParamTipi, a: number, b: number): boolean {
  return tip === 'F32' ? Math.fround(a) === Math.fround(b) : a === b;
}

export function paramGetIstegi(kimlik: number): ParamIstegi {
  if (!TANIMLAR.has(kimlik)) throw new Error('Okunacak parametre tabloda yok.');
  return { komut: 'param_get', parametreler: { param_id: kimlik } };
}

export function paramApplyIstegi(params: readonly ParamDegisikligi[]): ParamIstegi {
  if (params.length === 0 || params.length > PARAM_ADEDI_AZAMI) throw new Error(`Uygulama için 1–${PARAM_ADEDI_AZAMI} değer gerekir.`);
  const kimlikler = new Set<number>();
  for (const { param_id, param_type, value } of params) {
    const p = TANIMLAR.get(param_id);
    if (p === undefined || p.saltOkunur || p.tip !== param_type || !aralikta(p, value) || kimlikler.has(param_id)) {
      throw new Error(`Geçersiz parametre değişikliği (${param_id}).`);
    }
    kimlikler.add(param_id);
  }
  return { komut: 'param_apply', parametreler: { params } };
}

/** Katalog boş listeyi destekler. Taslaklar ayrı `param_apply` isteğiyle gönderilir. */
export function paramSaveIstegi(): ParamIstegi {
  return { komut: 'param_save', parametreler: { params: [] } };
}

export interface ParamSonucu extends BilesikGorunum {
  deger: number | null;
  adim: number | null;
  kabul: boolean;
  kartYaniti: boolean;
}

/** Kart yanıtı için ekran eşiği. Süre dolunca komut kendiliğinden yinelenmez. */
export function paramYanitBeklemeMs(istek: ParamIstegi): number {
  return istek.komut === 'param_get' ? 5000 : YANIT_BEKLEME_ESIGI_MS;
}

export function paramSonucu(
  kayit: KomutKaydi,
  iz: YerIzi | null,
  istek: ParamIstegi,
  tanim: KomutTanimi | null,
  simdi: number,
): ParamSonucu {
  const tekil = istek.komut === 'param_get';
  const params = tekil ? [] : istek.parametreler.params;
  const varsayilan = { deger: null, adim: null, kabul: false };
  const yanit = iz?.komut === istek.komut ? iz.yanit : null;
  if (yanit === null) {
    const secenek = { komut: istek.komut, tanim, tekrar: params.length, simdi, tekil, yanitBeklemeMs: paramYanitBeklemeMs(istek) };
    return { ...varsayilan, kartYaniti: false, ...bilesikGorunum(kayit, iz?.komut === istek.komut ? iz : null, secenek) };
  }

  const bos = { ...varsayilan, kartYaniti: true };
  const veri = yanit.veri;
  const neden = nedenMetni(yanit.reason);
  const adim = yanit.adim;
  const sonAdim = 1 + params.length + Number(istek.komut === 'param_save');
  const basarisizAdim = (!tekil && adim !== null && adim >= 0 && adim <= sonAdim) ? adim : null;
  if (yanit.sonuc !== 'kabul') {
    const etiket = basarisizAdim === null ? null : adimEtiketi(tanim, istek.komut, basarisizAdim, params.length);
    const param = basarisizAdim === null || basarisizAdim === 0 ? undefined : params[basarisizAdim - 1];
    const ad = param === undefined ? undefined : TANIMLAR.get(param.param_id)?.ad;
    const adimMetni = tekil ? '' : basarisizAdim === null ? ' Başarısız adım bilgisi eksik veya geçersiz.'
      : ` Başarısız adım ${basarisizAdim}${etiket === null ? '' : ` (${etiket})`}${ad === undefined ? '' : ` · ${ad}`}.`;
    const baslik = yanit.sonuc === 'ret' ? 'RET' : yanit.sonuc === 'suruyor' ? 'SÜRÜYOR'
      : yanit.sonuc === 'yineleme' ? 'YİNELEME' : yanit.sonuc === 'desteklenmiyor' ? 'DESTEKLENMİYOR' : 'YANIT TANINMADI';
    return { ...bos, adim: basarisizAdim, baslik, sinif: yanit.sonuc === 'ret' ? 'kotu' : 'uyari', ayrinti: `${yanit.ack ?? 'ACK bildirilmedi'} · ${neden}.${adimMetni}`, nihai: true };
  }

  const tutarsiz: ParamSonucu = { ...bos, baslik: 'YANIT TUTARSIZ', sinif: 'uyari', ayrinti: `Katalogdaki sonuç alanları eksik veya geçersiz. ${neden}.`, nihai: true };
  const kod = yanit.reason;
  if (yanit.ack !== 'ACCEPTED' || kod === null || !((kod >= 0 && kod <= 15) || (kod >= 128 && kod <= 131))) return tutarsiz;
  if (tekil) {
    const p = TANIMLAR.get(istek.parametreler.param_id);
    const deger = veri?.value;
    if (p === undefined || veri?.param_id !== p.kimlik || veri.param_type !== p.tip || !tipGecerli(p.tip, deger)) return tutarsiz;
    return { ...bos, deger, kabul: true, baslik: 'KABUL', sinif: 'iyi', ayrinti: `${p.ad} = ${deger} · ${neden}`, nihai: true };
  }
  if (veri?.adim !== null) return tutarsiz;
  const kaydetme = istek.komut === 'param_save';
  const { saveGen, saveLen, saveCrc } = yanit;
  const ozet = saveGen !== null && saveLen !== null && saveCrc !== null ? ` (save_gen ${saveGen}, save_len ${saveLen}, save_crc ${saveCrc})` : '';
  const bildirim = kaydetme ? `Kart kayıt isteğini kabul etti${ozet}` : 'Kart parametre değişikliklerini kabul etti';
  return { ...bos, kabul: true, baslik: 'KABUL', sinif: 'iyi', ayrinti: `${bildirim} · ${neden}.`, nihai: true };
}
