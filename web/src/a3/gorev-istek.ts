// Görev yükleme (`mission_upload`) ve bileşik yer istasyonu komutlarının DOM'suz mantığı
// (W5-gorev-yukleme, web tarafı). Komut ve alan adları `protocol/komutlar.json` kataloğundandır
// (A3-K100, A1-K125); sunucunun listelediği katalog (`GET /yer_istasyonu/komutlar`) esastır ve
// bu modül adları ondan okur. Ağ geçidi bileşik komutu tek komut olarak alır ve iletileri
// (MISSION_BEGIN, öğeler, MISSION_END) kendisi sırayla yürütür (A3-K105, A1-K125): bu modül hiçbir
// A1 iletisini ayrı ayrı göndermez.
//
//  - Gönderim, var olan yer istasyonu yolundan geçer (`EmniyetIstekleri.yerGonder`): katalog
//    kapısı, bağlantı denetimi ve komut kaydı orada kalır; bu modül yalnız parametreyi hazırlar.
//  - Gösterim yalnız sunucunun bildirdiğinden kurulur (W5-K44): 202 yanıtı komutun kuyruğa
//    alındığını söyler; kartın sonucu `yer_istasyonu_yaniti` olayıyla gelir (A3-K102). "KART KABUL
//    ETTİ" yalnız o olayda `ack` = ACCEPTED ve `adim` = null iken yazılır.
//  - Hiçbir şey kendiliğinden yinelenmez: yanıt gelmezse sonuç "bilinmiyor" diye gösterilir,
//    yeniden gönderme kullanıcının yeni komutudur (A3-K102).

import type { A3Baglanti } from './baglanti';
import type { KomutTanimi } from './emniyet-istek';
import type { KomutKaydi } from './komut';
import type { OlayKaydi } from './olay';

export const GOREV_KOMUTU = 'mission_upload';
/** `mission_upload.parametreler` içindeki öğe dizisinin adı (katalog). */
export const GOREV_ALANI = 'items';

type Sema = Record<string, unknown>;
const nesne = (v: unknown): Sema | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Sema) : null);
const sayiMi = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const tamsayiMi = (v: unknown): v is number => sayiMi(v) && Number.isInteger(v);

export type GorevOgesi = Record<string, unknown>;

// ---------------------------------------------------------------- katalogdan görev şeması

/** Kataloğun `mission_upload` öğe tanımından okunan kurallar (adlar ve sınırlar katalogdan). */
export interface GorevSemasi {
  /** Öğe alanları ve tanımları (`properties`). */
  alanlar: Readonly<Record<string, Sema>>;
  zorunlu: readonly string[];
  enAz: number;
  enCok: number;
}

export function gorevSemasi(t: Pick<KomutTanimi, 'parametreler'> | null): GorevSemasi | null {
  const dizi = nesne(nesne(nesne(t?.parametreler)?.properties)?.[GOREV_ALANI]);
  const oge = nesne(dizi?.items);
  const alanlar = nesne(oge?.properties);
  if (dizi === null || oge === null || alanlar === null) return null;
  const zorunlu = Array.isArray(oge.required) ? (oge.required as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  return {
    alanlar: alanlar as Record<string, Sema>,
    zorunlu,
    enAz: sayiMi(dizi.minItems) ? dizi.minItems : 1,
    enCok: sayiMi(dizi.maxItems) ? dizi.maxItems : 128,
  };
}

// ---------------------------------------------------------------- girdiyi okuma ve denetleme

/**
 * Yapıştırılan ya da senaryodan gelen veriden öğe dizisini çıkarır: düz dizi, `{items: […]}`,
 * `{ogeler: […]}` ya da çözümlenmiş senaryonun `gorev.ogeler` alanı (A5).
 */
export function gorevOgeleriniCikar(ham: unknown): { ogeler: unknown[]; kaynak: string } | { hata: string } {
  if (Array.isArray(ham)) return { ogeler: ham, kaynak: 'dizi' };
  const o = nesne(ham);
  if (o !== null) {
    if (Array.isArray(o[GOREV_ALANI])) return { ogeler: o[GOREV_ALANI] as unknown[], kaynak: GOREV_ALANI };
    if (Array.isArray(o.ogeler)) return { ogeler: o.ogeler, kaynak: 'ogeler' };
    const g = nesne(o.gorev);
    if (g !== null && Array.isArray(g.ogeler)) return { ogeler: g.ogeler, kaynak: 'gorev.ogeler' };
  }
  return { hata: `Görev ögeleri bulunamadı: öğe dizisi, {"${GOREV_ALANI}": […]} ya da çözümlenmiş senaryonun "gorev.ogeler" alanı bekleniyordu.` };
}

export function gorevMetniniOku(metin: string): { ogeler: unknown[]; kaynak: string } | { hata: string } {
  if (metin.trim() === '') return { hata: 'Öğe listesi boş: JSON yapıştırın.' };
  let ham: unknown;
  try {
    ham = JSON.parse(metin);
  } catch (h) {
    // Tarayıcının ayrıştırıcı iletisi İngilizcedir: Türkçe kısa ileti öne, motor iletisi ayrıntı olarak sona.
    return { hata: `JSON okunamadı: yapıştırılan metin geçerli JSON değil (eksik virgül, tırnak ya da parantez olabilir). Ayrıntı (tarayıcının iletisi): ${h instanceof Error ? h.message : String(h)}` };
  }
  return gorevOgeleriniCikar(ham);
}

function alanHatasi(ad: string, v: unknown, t: Sema): string | null {
  if (Array.isArray(t.enum)) return t.enum.includes(v) ? null : `${ad}: şunlardan biri olmalı: ${(t.enum as unknown[]).map(String).join(', ')}`;
  if (t.type === 'integer' || t.type === 'number') {
    if (t.type === 'integer' ? !tamsayiMi(v) : !sayiMi(v)) return `${ad}: ${t.type === 'integer' ? 'tamsayı' : 'sonlu sayı'} olmalı`;
    if (sayiMi(t.minimum) && (v as number) < t.minimum) return `${ad}: en az ${t.minimum} olmalı`;
    if (sayiMi(t.exclusiveMinimum) && (v as number) <= t.exclusiveMinimum) return `${ad}: ${t.exclusiveMinimum} değerinden büyük olmalı`;
    if (sayiMi(t.maximum) && (v as number) > t.maximum) return `${ad}: en çok ${t.maximum} olmalı`;
    if (sayiMi(t.exclusiveMaximum) && (v as number) >= t.exclusiveMaximum) return `${ad}: ${t.exclusiveMaximum} değerinden küçük olmalı`;
    return null;
  }
  if (t.type === 'array') {
    if (!Array.isArray(v)) return `${ad}: dizi olmalı`;
    if (sayiMi(t.minItems) && v.length < t.minItems) return `${ad}: en az ${t.minItems} öğe olmalı`;
    if (sayiMi(t.maxItems) && v.length > t.maxItems) return `${ad}: en çok ${t.maxItems} öğe olmalı`;
    const alt = nesne(t.items);
    if (alt !== null) {
      for (let i = 0; i < v.length; i++) {
        const h = alanHatasi(`${ad}[${i}]`, v[i], alt);
        if (h !== null) return h;
      }
    }
  }
  return null;
}

const HATA_SINIRI = 12;

/**
 * Bariz hataları göndermeden yakalar: adet sınırı, zorunlu ve bilinmeyen alanlar, tür, aralık ve
 * liste değerleri (hepsi katalog şemasından). Öğe türüne özgü `p` kuralları (Tablo 3.6a) ve
 * çerçeve tutarlılığı burada denetlenmez: onların hakemi sunucudur (A3-K100, 422 `gecersiz_deger`).
 */
export function gorevOgeleriniDenetle(ogeler: readonly unknown[], sema: GorevSemasi): { ogeler: GorevOgesi[] } | { hatalar: string[] } {
  const hatalar: string[] = [];
  let fazla = 0;
  const ekle = (h: string): void => {
    if (hatalar.length < HATA_SINIRI) hatalar.push(h);
    else fazla++;
  };
  if (ogeler.length < sema.enAz || ogeler.length > sema.enCok) {
    ekle(`Öğe sayısı ${sema.enAz}–${sema.enCok} arasında olmalı (${ogeler.length} verildi).`);
  }
  const sonuc: GorevOgesi[] = [];
  ogeler.forEach((ham, i) => {
    const o = nesne(ham);
    if (o === null) {
      ekle(`Öğe ${i}: nesne olmalı.`);
      return;
    }
    for (const z of sema.zorunlu) if (!Object.hasOwn(o, z)) ekle(`Öğe ${i}: zorunlu alan yok: ${z}`);
    for (const [ad, v] of Object.entries(o)) {
      const t = sema.alanlar[ad];
      if (t === undefined) {
        ekle(`Öğe ${i}: beklenmeyen alan: ${ad}`);
        continue;
      }
      const h = alanHatasi(ad, v, t);
      if (h !== null) ekle(`Öğe ${i}: ${h}`);
    }
    sonuc.push(o);
  });
  if (hatalar.length > 0) {
    if (fazla > 0) hatalar.push(`… ve ${fazla} hata daha.`);
    return { hatalar };
  }
  return { ogeler: sonuc };
}

export interface GorevOzeti {
  adet: number;
  /** Öğe türü → adet, ilk görülme sırasıyla. */
  turler: readonly (readonly [string, number])[];
  enDerin: number | null;
  /** İlk ve son öğenin kısa yazımı (önizleme). */
  ilk: string;
  son: string;
}

function ogeYazisi(o: GorevOgesi): string {
  const tur = typeof o.item_type === 'string' ? o.item_type : '?';
  const cerceve = typeof o.frame === 'string' ? o.frame : '?';
  const konum = cerceve === 'LOCAL' && sayiMi(o.north_m) && sayiMi(o.east_m) ? ` K ${o.north_m} m · D ${o.east_m} m` : cerceve === 'GLOBAL' ? ` enlem/boylam (e7) ${String(o.lat_e7)}, ${String(o.lon_e7)}` : '';
  const derinlik = sayiMi(o.depth) ? ` · derinlik ${o.depth} m` : '';
  return `${tur} (${cerceve})${konum}${derinlik}`;
}

export function gorevOzeti(ogeler: readonly GorevOgesi[]): GorevOzeti {
  const turler = new Map<string, number>();
  let enDerin: number | null = null;
  for (const o of ogeler) {
    const t = typeof o.item_type === 'string' ? o.item_type : '?';
    turler.set(t, (turler.get(t) ?? 0) + 1);
    if (sayiMi(o.depth) && (enDerin === null || o.depth > enDerin)) enDerin = o.depth;
  }
  const ilk = ogeler[0];
  const son = ogeler[ogeler.length - 1];
  return { adet: ogeler.length, turler: [...turler], enDerin, ilk: ilk === undefined ? '—' : ogeYazisi(ilk), son: son === undefined ? '—' : ogeYazisi(son) };
}

// ---------------------------------------------------------------- adım ve neden adları

/** A1-K125 tablosu: bileşik komutta yinelenen `a1.tur` dizisi dizini (0'dan). */
const YINELENEN_DIZIN: Readonly<Record<string, number>> = { mission_upload: 1, param_apply: 0, param_save: 0 };

const NEDEN_ADLARI: Readonly<Record<number, string>> = {
  0: 'NONE',
  1: 'CALL_REJECTED',
  2: 'ARMED',
  3: 'NOT_ARMABLE',
  4: 'PARAM_BUSY',
  5: 'PARAM_INVALID',
  6: 'OUT_OF_RANGE',
  7: 'BAD_MODE',
  8: 'EVENTS_OFF',
  9: 'SESSION',
  10: 'NARROWED',
  11: 'IMU_LAG',
  12: 'IMU_REJECTED',
  13: 'ONE_PER_CALL',
  14: 'NOT_INIT',
  15: 'COALESCED',
  128: 'LINK_DROPPED',
  129: 'LINK_SESSION_END',
  130: 'LINK_BAD_FIELD',
  131: 'LINK_STALE_SESSION',
};

/** `IDAW_REASON` kodu: ad (protocol/ida.xml) ve anlamın yeri; anlamlar burada yinelenmez (A3-K102). */
export function nedenMetni(reason: number | null): string {
  if (reason === null) return 'neden bildirilmedi';
  const ad = NEDEN_ADLARI[reason];
  const yer = reason >= 128 ? 'A4-K120' : 'A4 §3.17';
  return ad === undefined ? `neden ${reason} (kapalı tabloda yok; ${yer})` : `${ad} (${reason}; anlamı ${yer})`;
}

/**
 * Bileşik komutun `adim` sırasının hangi A1 iletisine denk geldiği. `tekrar` yinelenen iletinin
 * sayısıdır (öğe ya da parametre sayısı). Katalog yoksa, komut bileşik değilse ya da `adim`
 * aralık dışındaysa null.
 */
export function adimEtiketi(t: Pick<KomutTanimi, 'a1'> | null, komut: string, adim: number, tekrar: number): string | null {
  if (!Number.isInteger(adim) || adim < 0 || !Number.isInteger(tekrar) || tekrar < 0) return null;
  const r = YINELENEN_DIZIN[komut];
  const a1 = nesne(t?.a1);
  const turler = a1 !== null && Array.isArray(a1.tur) ? (a1.tur as unknown[]).filter((x): x is string => typeof x === 'string') : null;
  if (r === undefined || turler === null || r >= turler.length) return null;
  const ad = (s: string): string => s.replace(/^IDAW_CMD_TYPE_/, '');
  if (adim < r) {
    const k = turler[adim];
    return k === undefined ? null : ad(k);
  }
  if (adim < r + tekrar) {
    const k = turler[r];
    return k === undefined ? null : `${ad(k)} · ${adim - r}. öğe (0'dan)`;
  }
  const kalan = turler[adim - tekrar + 1];
  return kalan === undefined ? null : ad(kalan);
}

// ---------------------------------------------------------------- yer istasyonu olaylarının izlenmesi

export interface YerAsamasi {
  /** `yer_istasyonu_komutu.durum`: emulatore_verildi, karta_iletildi, emulator_dusurdu, … */
  durum: string;
  sira: number;
}

export interface YerYaniti {
  /** `yer_istasyonu_yaniti.sonuc`: kabul, ret, suruyor, yineleme, desteklenmiyor. */
  sonuc: string;
  ack: string | null;
  reason: number | null;
  /** Bileşik komutta ilk ACCEPTED olmayan adımın sırası (0'dan); hepsi kabulse null. */
  adim: number | null;
  /** `veri.adim` beklenen tamsayı ya da `null` biçiminde değilse true. */
  adimGecersiz: boolean;
  /**
   * Yanıtta `veri.adim` alanı hiç yoksa true. Bileşik komutun sonucunda `adim` zorunludur
   * (katalog `sonuc.required`); eksik alan açık `adim: null` ("bütün adımlar kabul") sayılmaz.
   */
  adimEksik: boolean;
  /** `param_save` kabul yanıtındaki kalıcı kayıt özet alanları (A1-K68); öteki komutlarda null. */
  saveGen: number | null;
  saveLen: number | null;
  saveCrc: number | null;
  /** Komuta özgü alanlar (ör. `param_get` türü ve değeri). */
  veri?: Readonly<Record<string, unknown>> | null;
  sira: number;
}

export interface YerIzi {
  komut_no: number;
  komut: string;
  asamalar: YerAsamasi[];
  yanit: YerYaniti | null;
}

const IZ_SINIRI = 128;

/**
 * `yer_istasyonu_komutu` ve `yer_istasyonu_yaniti` olaylarını komut numarasına göre tutar
 * (olay 202 yanıtından önce de gelebilir; bu yüzden kayıt `komut_no` bilinmeden önce başlar).
 * Eşleşme `ayrinti.komut_no`, yoksa olay başlığındaki `komut_no` iledir; ikisi de yoksa olay
 * bu izleyiciye girmez (olay günlüğünde yine görünür).
 */
export class YerYanitIzleyici {
  private readonly izler = new Map<number, YerIzi>();
  private readonly dinleyiciler = new Set<() => void>();
  private readonly kaldir: () => void;

  constructor(baglanti: A3Baglanti) {
    this.kaldir = baglanti.olaylar((o) => this.olay(o));
  }

  kapat(): void {
    this.kaldir();
    this.dinleyiciler.clear();
  }

  dinle(f: () => void): () => void {
    this.dinleyiciler.add(f);
    return () => this.dinleyiciler.delete(f);
  }

  iz(komutNo: number | null): YerIzi | null {
    return komutNo === null ? null : (this.izler.get(komutNo) ?? null);
  }

  private olay(o: OlayKaydi): void {
    if (o.kaynak_kayit) return;
    if ((o.tur !== 'yer_istasyonu_komutu' && o.tur !== 'yer_istasyonu_yaniti') || o.ayrinti === null) return;
    const a = o.ayrinti;
    const no = tamsayiMi(a.komut_no) ? a.komut_no : o.komut_no > 0 ? o.komut_no : null;
    if (no === null) return;
    let iz = this.izler.get(no);
    if (iz === undefined) {
      iz = { komut_no: no, komut: typeof a.komut === 'string' ? a.komut : '', asamalar: [], yanit: null };
      this.izler.set(no, iz);
      if (this.izler.size > IZ_SINIRI) this.izler.delete(this.izler.keys().next().value as number);
    }
    if (typeof a.komut === 'string' && iz.komut === '') iz.komut = a.komut;
    if (o.tur === 'yer_istasyonu_komutu') {
      if (typeof a.durum === 'string' && !iz.asamalar.some((x) => x.sira === o.sira)) iz.asamalar.push({ durum: a.durum, sira: o.sira });
    } else {
      const v = nesne(a.veri);
      const adimEksik = v === null || !Object.hasOwn(v, 'adim');
      const adimHam = adimEksik ? undefined : v.adim;
      const adimGecersiz = adimHam !== undefined && adimHam !== null && !tamsayiMi(adimHam);
      iz.yanit = {
        sonuc: typeof a.sonuc === 'string' ? a.sonuc : '?',
        ack: v !== null && typeof v.ack === 'string' ? v.ack : null,
        reason: v !== null && tamsayiMi(v.reason) ? v.reason : null,
        adim: tamsayiMi(adimHam) ? adimHam : null,
        adimGecersiz,
        adimEksik,
        saveGen: v !== null && tamsayiMi(v.save_gen) ? v.save_gen : null,
        saveLen: v !== null && tamsayiMi(v.save_len) ? v.save_len : null,
        saveCrc: v !== null && tamsayiMi(v.save_crc) ? v.save_crc : null,
        veri: v,
        sira: o.sira,
      };
    }
    for (const f of this.dinleyiciler) {
      try {
        f();
      } catch (h) {
        console.error(h);
      }
    }
  }
}

// ---------------------------------------------------------------- yer istasyonu kataloğu

/** Sunucunun komut listesini bağlantı kurulunca bir kez alır (atış isteği komutları çıkarılmış gelir). */
export class YerKatalogu {
  private liste: KomutTanimi[] | null = null;
  private hata_ = '';
  private alindi = false;
  private nesil = 0;
  private kapali = false;
  private readonly dinleyiciler = new Set<() => void>();
  private readonly kaldir: () => void;

  constructor(
    baglanti: A3Baglanti,
    private readonly getir: () => Promise<{ komutlar: KomutTanimi[] } | { hata: { kod: string; ileti: string } }>,
  ) {
    this.kaldir = baglanti.durumDinle((b) => {
      if (b.durum === 'bagli' && !this.alindi) {
        this.alindi = true;
        void this.yukle();
      } else if (b.durum !== 'bagli') {
        this.alindi = false;
        this.nesil++;
        const degisti = this.liste !== null || this.hata_ !== '';
        this.liste = null;
        this.hata_ = '';
        if (degisti) this.bildir();
      }
    });
  }

  kapat(): void {
    this.kapali = true;
    this.nesil++;
    this.kaldir();
    this.dinleyiciler.clear();
  }

  dinle(f: () => void): () => void {
    this.dinleyiciler.add(f);
    return () => this.dinleyiciler.delete(f);
  }

  /** Liste alındıysa komutun sunucudaki tanımı; yoksa null. */
  tanim(ad: string): KomutTanimi | null {
    return this.liste?.find((k) => k.ad === ad) ?? null;
  }

  /** Liste henüz alınmadıysa null. */
  alinan(): readonly KomutTanimi[] | null {
    return this.liste;
  }

  hata(): string {
    return this.hata_;
  }

  private bildir(): void {
    for (const f of this.dinleyiciler) {
      try {
        f();
      } catch (h) {
        console.error(h);
      }
    }
  }

  private async yukle(): Promise<void> {
    const nesil = ++this.nesil;
    const r = await this.getir();
    if (this.kapali || nesil !== this.nesil) return;
    if ('hata' in r) {
      this.hata_ = `Komut listesi alınamadı: ${r.hata.ileti}`;
      this.liste = null;
      this.alindi = false; // sonraki bağlantı durumu değişiminde yeniden denenir
    } else {
      this.hata_ = '';
      this.liste = r.komutlar;
    }
    this.bildir();
  }
}

// ---------------------------------------------------------------- sonucun gösterimi

export interface BilesikGorunum {
  baslik: string;
  sinif: 'vurgu' | 'uyari' | 'iyi' | 'kotu';
  ayrinti: string;
  /** Başka güncelleme beklenmiyor (kabul, ret, ulaşmadı, bilinmiyor); false = hâlâ sürüyor. */
  nihai: boolean;
}

/**
 * Yanıt gelmeyen komut için "bilinmiyor" eşiği (ms). Ölçülmüş bir değer değildir: bileşik komut
 * her iletiyi emülatör hattından geçirip `ACCEPTED` bekler (A1-K125), süre öğe sayısı ve
 * emülatör gecikmesiyle büyür; eşik yalnız ekranın sonsuza dek "bekleniyor" demesini önler.
 */
export const YANIT_BEKLEME_ESIGI_MS = 60_000;

const ASAMA_METNI: Readonly<Record<string, string>> = {
  emulatore_verildi: 'emülatör hattına verildi',
  karta_iletildi: 'karta iletildi',
  emulator_dusurdu: 'emülatör düşürdü (karta gitmedi)',
  kuyruk_tasti: 'kuyruk taştı (karta gitmedi)',
  oturum_yok: 'A1 oturumu yok (karta gitmedi)',
  bayat_yetki: 'yetki bayatladı, atıldı (karta gitmedi)',
};
const KARTA_GITMEYEN = new Set(['emulator_dusurdu', 'kuyruk_tasti', 'oturum_yok', 'bayat_yetki']);

export function asamaMetni(durum: string): string {
  return ASAMA_METNI[durum] ?? durum;
}

/**
 * Bileşik komutun ekran metni. `kayit`: komut yöneticisinin kaydı; `iz`: olay izi; `tekrar`: yinelenen
 * ileti sayısı (öğe sayısı); `simdi`: duvar saati (ms).
 */
export function bilesikGorunum(
  kayit: KomutKaydi,
  iz: YerIzi | null,
  secenek: { komut: string; tanim: Pick<KomutTanimi, 'a1'> | null; tekrar: number; simdi: number; tekil?: boolean; yanitBeklemeMs?: number },
): BilesikGorunum {
  const y = iz?.yanit ?? null;
  if (y !== null) {
    const adim = y.adim === null ? null : adimEtiketi(secenek.tanim, secenek.komut, y.adim, secenek.tekrar);
    const adimYazisi = y.adim === null ? '' : ` Başarısız adım: ${y.adim}${adim !== null ? ` (${adim})` : ''}.`;
    const ack = y.ack === null ? '' : ` ack ${y.ack},`;
    const neden = `${ack} ${nedenMetni(y.reason)}.`;
    switch (y.sonuc) {
      case 'kabul':
        // Başarı yalnız `adim` alanı VAR ve açıkça `null` iken: eksik alan tutarsız yanıttır.
        if (y.ack === 'ACCEPTED' && y.adim === null && !y.adimGecersiz && !y.adimEksik) {
          const kayitBilgi =
            y.saveGen !== null && y.saveLen !== null && y.saveCrc !== null
              ? ` (save_gen ${y.saveGen}, save_len ${y.saveLen}, save_crc ${y.saveCrc})`
              : '';
          return { baslik: 'KART KABUL ETTİ', sinif: 'iyi', ayrinti: `kartın yanıtı: bütün iletiler ACCEPTED${kayitBilgi} (yer istasyonu yanıt olayı).`, nihai: true };
        }
        return {
          baslik: 'YANIT TUTARSIZ',
          sinif: 'uyari',
          ayrinti: `sonuç "kabul" ama${neden}${adimYazisi}${y.adimGecersiz ? ' adim alanı geçersiz.' : ''}${y.adimEksik ? ' Zorunlu adim alanı yanıtta yok.' : ''} Kabul sayılmadı.`,
          nihai: true,
        };
      case 'ret':
        return { baslik: 'KART REDDETTİ', sinif: 'kotu', ayrinti: `komut kabul edilmedi;${neden}${adimYazisi}`, nihai: true };
      case 'suruyor':
        return { baslik: 'KART: SÜRÜYOR', sinif: 'uyari', ayrinti: `nihai sonuç gelmedi;${neden}${adimYazisi}`, nihai: false };
      case 'yineleme':
        return { baslik: 'KART: YİNELEME', sinif: 'uyari', ayrinti: `kart komutu yineleme saydı;${neden}${adimYazisi}`, nihai: true };
      case 'desteklenmiyor': {
        const detay = y.ack !== null || y.reason !== null || y.adim !== null ? ` (${neden.trim()}${adimYazisi})` : '';
        return { baslik: 'DESTEKLENMİYOR', sinif: 'kotu', ayrinti: `komut ya da adımı desteklenmiyor (yer istasyonu yanıtı: desteklenmiyor)${detay}.`, nihai: true };
      }
      default:
        return { baslik: 'YANIT TANINMADI', sinif: 'uyari', ayrinti: `yer istasyonu yanıtı: sonuç "${y.sonuc}";${neden}${adimYazisi}`, nihai: true };
    }
  }
  switch (kayit.asama) {
    case 'gonderiliyor':
      return { baslik: 'GÖNDERİLİYOR', sinif: 'vurgu', ayrinti: 'sunucunun yanıtı bekleniyor.', nihai: false };
    case 'kuyrukta':
      return { baslik: 'KUYRUKTA — henüz işlendiği bildirilmedi', sinif: 'uyari', ayrinti: 'sunucu komutu kuyruğa aldı; kartın yanıtı bekleniyor.', nihai: false };
    case 'reddedildi':
      return { baslik: 'UYGULANMADI', sinif: 'kotu', ayrinti: `${kayit.gonderildi_mi ? 'sunucu reddetti' : 'istek gönderilmedi'}: ${kayit.ileti}`, nihai: true };
    case 'bilinmiyor':
      return { baslik: 'SONUÇ BİLİNMİYOR', sinif: 'uyari', ayrinti: `${kayit.ileti} Komut sunucuya ulaşmış ve işlenmiş olabilir; kartın yanıtı gelirse burada görünür.`, nihai: true };
    default:
      break;
  }
  // Sunucu komutu işledi (komut_sonucu: uygulandı); kartın yanıtı henüz yok.
  const asamalar = iz?.asamalar ?? [];
  const dusen = asamalar.find((a) => KARTA_GITMEYEN.has(a.durum));
  if (dusen !== undefined) {
    return { baslik: 'KARTA ULAŞMADI', sinif: 'kotu', ayrinti: `${asamaMetni(dusen.durum)}. Kartın yanıtı gelmeyecek; yeniden gönderme kullanıcının kararıdır (A3-K102).`, nihai: true };
  }
  const sonAsama = asamalar[asamalar.length - 1];
  const bekle = kayit.sonuc_zamani === null ? 0 : secenek.simdi - kayit.sonuc_zamani;
  const durum = sonAsama === undefined ? 'sunucu işledi' : asamaMetni(sonAsama.durum);
  const esik = secenek.yanitBeklemeMs ?? YANIT_BEKLEME_ESIGI_MS;
  if (bekle >= esik) {
    return {
      baslik: 'SONUÇ BİLİNMİYOR',
      sinif: 'uyari',
      ayrinti: `${durum}; kartın yanıtı ${Math.round(bekle / 1000)} s'dir gelmedi (eşik ${esik / 1000} s, ölçülmüş değil). Komut yürütülüyor olabilir; yeniden göndermeden önce olay günlüğüne bakın.`,
      nihai: true,
    };
  }
  return { baslik: 'KARTIN YANITI BEKLENİYOR', sinif: 'vurgu', ayrinti: secenek.tekil ? `${durum}.` : `${durum}; bileşik komutta iletiler sırayla, her biri ACCEPTED alındıktan sonra gider (A1-K125). Kabul edildi sayılmaz.`, nihai: false };
}
