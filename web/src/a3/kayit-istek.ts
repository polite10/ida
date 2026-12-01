// A3 kayıt yönetimi ve izleme istek katmanı (W5-kayit-izleme; A3 §3.6, §4.13, A3-K108…K115).
//
// Uçlar:
//   GET  /api/v1/kayitlar                        → yanit_kayit_listesi
//   GET  /api/v1/kayitlar/{run_id}               → yanit_kayit_ust_verisi
//   GET  /api/v1/kayitlar/{run_id}/dosya         → MCAP baytları (Authorization başlığı gerekir)
//   POST /api/v1/kayitlar/{run_id}/sil           → yanit_kabul (senkron; `onay: true`)
//   POST /api/v1/izleme/{baslat|oynat|duraklat|ara|hiz|bitir} → yanit_kuyrukta (asenkron)
//
// Kurallar:
//  - İyimser gösterim yoktur (W5-K44): bu modül izleme durumunu, konumu ya da oynatma durumunu
//    kendisi değiştirmez; `IzlemeTakipcisi` yalnız sunucunun `calistirma/durum` çerçevesini ve
//    `izleme_durumu` olayını okur.
//  - İzleme komutları çalıştırma kontrolü komutlarıdır (A3-K123): `beklenen_run_id` ve
//    `beklenen_durum_rev` ekranın gösterdiği (sunucunun son bildirdiği) değerlerden gider.
//  - Uygulanan her komut `durum_rev`'i artırır (A3-K122). Panelin kendi komutları ardışık gönderilirken
//    ikinci komut birincinin artırdığı revizyonu duymadan giderse sunucu onu reddeder: komutlar sıraya girer;
//    sıradaki komut, öncekinin sonucu gelene ve sunucu yeni revizyonu `calistirma/durum`'da bildirene kadar
//    (en çok birkaç saniye) bekler. Revizyon tahmin edilmez (`+1` yok); gönderilen hep sunucunun son bildirdiğidir.
//  - Sonuç izleme: 202 yalnız "kuyrukta" demektir; nihai sonuç `komut_sonucu` olayıyla gelir, olay
//    kaçarsa `GET /komutlar/{komut_no}` sorulur (A3-K56, K60). Süre sınırı ya da kopmada sonuç
//    "bilinmiyor"dur. Hiçbir istek kendiliğinden yinelenmez.
//  - Kayıttan yayınlanan `komut_sonucu` olayları (`kaynak_kayit`; A3-K112) başka bir sim sürecinin
//    komut numaralarını taşır; burada sonuç eşlemesinden dışlanır. Bu yüzden izleme komutları ortak
//    `KomutYoneticisi` yerine kendi izleyicisini (`KayitKomutTakibi`) kullanır.
//  - Dosya indirme: A3-K06 her `/api/` isteğinde Bearer başlığı ister; düz bağlantı olmaz, dosya
//    `Blob` olarak okunur (bellekte tutulur).

import type { A3Baglanti } from './baglanti';
import type { Cerceve } from './cerceve';
import { hataIletisi } from './hata';
import { A3Hatasi } from './http';
import type { KipAdi, YanitKomut, YanitKuyrukta } from './iletiler';
import { YUKLER, type YukCalistirmaDurum } from './katalog';
import type { OlayKaydi } from './olay';

// ---- Şema tipleri (a3-kanallar.json `$defs`) ----

export type KayitKademesi = 'olaylar' | 'telemetri' | 'tam';
export type KayitTekrarGuvencesi = 'yok' | 'izleme' | 'fizik' | 'girdi';

/** `$defs/kayit_ozeti`. Zorunlu: `run_id`, `dosya`, `boyut_bayt`, `kapanmis`, `tekrar_guvencesi`. */
export interface KayitOzeti {
  run_id: string;
  dosya: string;
  boyut_bayt: number;
  baslangic_utc?: string;
  sure_ns?: number | null;
  kademe?: KayitKademesi | string;
  kip?: KipAdi | string;
  gecerli?: boolean | null;
  tekrar_guvencesi: KayitTekrarGuvencesi | string;
  kapanmis: boolean;
  a6_surumu?: string;
}

export interface YanitKayitListesi {
  sonuc: 'kabul';
  kayitlar: KayitOzeti[];
}

export interface KayitEki {
  ad: string;
  media_type: string;
  boyut_bayt?: number;
}

/** `$defs/yanit_kayit_ust_verisi`: `ust_veri` MCAP Metadata kaydı adı → anahtar/değer (A6 §3.5). */
export interface YanitKayitUstVerisi {
  sonuc: 'kabul';
  ozet: KayitOzeti;
  ust_veri: Record<string, Record<string, string>>;
  ekler: KayitEki[];
}

export interface YanitKayitKabul {
  sonuc: 'kabul';
  yineleme?: boolean;
}

/** `$defs/run_id` (A3-K63). */
export const RUN_ID_DESENI = /^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$/;

/** `$defs/istek_izleme_hiz.carpan` aralığı (izleme hızı; A3-K66'daki canlı çalıştırma aralığından ayrıdır). */
export const IZLEME_HIZ_ARALIGI = { enAz: 0.1, enCok: 20 } as const;

/** Tablo 4.7a, `izleme/baslat` sütunu (A3-K69): izlemenin başlayabildiği durumlar. */
export const IZLEME_BASLAYABILEN_DURUMLAR: readonly string[] = ['bos', 'yuklendi', 'bitti', 'durduruldu', 'hata'];

type DegerHaritasi = { degerler: Record<number, string> };
const DURUM_ADLARI = (YUKLER.yuk_calistirma_durum.find((a) => a.ad === 'durum') as unknown as DegerHaritasi).degerler;

// ---- Komut kayıtları (izleme komutlarının sonuç izleme) ----

export type KayitKomutAdi = 'izleme_baslat' | 'izleme_oynat' | 'izleme_duraklat' | 'izleme_ara' | 'izleme_hiz' | 'izleme_bitir';
export type KayitKomutAsamasi = 'gonderiliyor' | 'kuyrukta' | 'uygulandi' | 'reddedildi' | 'bilinmiyor';

export const KAYIT_KOMUT_ETIKETLERI: Readonly<Record<KayitKomutAdi, string>> = {
  izleme_baslat: 'İzlemeyi başlat',
  izleme_oynat: 'Oynat',
  izleme_duraklat: 'Duraklat',
  izleme_ara: 'Konuma git',
  izleme_hiz: 'İzleme hızı',
  izleme_bitir: 'İzlemeyi bitir',
};

export interface KayitKomutKaydi {
  /** Bu istemci içinde artan yerel numara. */
  yerel: number;
  komut: KayitKomutAdi;
  etiket: string;
  asama: KayitKomutAsamasi;
  /** Sunucunun verdiği A3 komut numarası (202 / ret yanıtından). */
  komut_no: number | null;
  /** Ret ya da bilinmeyen sonucun nedeni: A3 §3.9 kodu ya da istemci içi kod. */
  hata_kodu: string | null;
  ileti: string;
  uygulama_adimi: number | null;
  gonderildi: number;
  sonuc_zamani: number | null;
  /** İstek gerçekten sunucuya gönderildi mi (yerel engel değilse true). */
  gonderildi_mi: boolean;
  /** Komutun ne istediğini söyleyen kısa metin (kayıt kimliği, konum, çarpan). */
  ozet: string;
  /** İstekteki komuta özgü alanlar (`run_id`, `t_ns`, `carpan`); sonuç "uygulandı" olunca neyin uygulandığını söyler. */
  ek: Readonly<Record<string, unknown>>;
}

export interface KayitKomutAyari {
  /** 202'den nihai sonuca kadar süre sınırı (ms); varsayılan 15 000. */
  sureMs?: number;
  /** Olay gelmezse `GET /komutlar` sorgusunun başladığı bekleme (ms); varsayılan 1 000. */
  olayBeklemeMs?: number;
  /** Sorgular arası süre (ms); varsayılan 500. */
  yoklamaMs?: number;
  /** HTTP yanıtı için süre sınırı (ms); varsayılan 10 000. */
  istekSureMs?: number;
  /** Tutulan en çok kayıt; varsayılan 30. */
  enCokKayit?: number;
}

export interface KayitSonucMetni {
  baslik: string;
  sinif: 'iyi' | 'uyari' | 'kotu' | 'vurgu';
  ayrinti: string;
}

/** Komut kaydının ekranda gösterilecek sonucu: 202 hiçbir zaman "uygulandı" diye yazılmaz. */
export function kayitSonucMetni(k: KayitKomutKaydi): KayitSonucMetni {
  switch (k.asama) {
    case 'gonderiliyor':
      return { baslik: 'GÖNDERİLİYOR', sinif: 'vurgu', ayrinti: 'yanıt bekleniyor; gösterge değişmedi' };
    case 'kuyrukta':
      return { baslik: 'KUYRUKTA — henüz uygulandığı bildirilmedi', sinif: 'uyari', ayrinti: 'sunucu isteği kabul etti; uygulandığını bildirene kadar gösterge değişmez' };
    case 'uygulandi':
      return { baslik: 'UYGULANDI', sinif: 'iyi', ayrinti: `sunucu bildirdi${k.uygulama_adimi !== null ? ` (adım ${k.uygulama_adimi})` : ''}` };
    case 'reddedildi':
      return { baslik: 'UYGULANMADI', sinif: 'kotu', ayrinti: `${k.gonderildi_mi ? 'sunucu reddetti' : 'istek gönderilmedi'}: ${k.ileti}` };
    default:
      return { baslik: 'SONUÇ BİLİNMİYOR', sinif: 'uyari', ayrinti: `${k.ileti} İstek uygulanmış olabilir; durumu yalnız sunucunun bildirdiği gösterge belirler.` };
  }
}

interface Bekleyen {
  zamanlayicilar: ReturnType<typeof setTimeout>[];
  coz: (k: KayitKomutKaydi) => void;
}

const SONUC_ARABELLEGI = 256;

/**
 * İzleme komutlarının sonuç izleyicisi: 202 → `komut_sonucu` olayı (kaçarsa `GET /komutlar/{no}`),
 * süre sınırı ve bağlantı kopması "bilinmiyor". Yalnız kayıtları tutar; çalıştırma ya da izleme
 * durumunu kendisi değiştirmez ya da tahmin etmez.
 */
export class KayitKomutTakibi {
  private readonly kayitlar_: KayitKomutKaydi[] = [];
  private readonly komutNoyaGore = new Map<number, KayitKomutKaydi>();
  private readonly bekleyenler = new Map<number, Bekleyen>();
  private readonly sonucArabellegi = new Map<number, Record<string, unknown>>();
  private readonly dinleyiciler = new Set<(k: readonly KayitKomutKaydi[], son: KayitKomutKaydi | null) => void>();
  private yerelNo = 0;
  private baglantiVardi = false;
  private kapali = false;
  private readonly kaldir: (() => void)[] = [];
  private readonly ayar: Required<KayitKomutAyari>;

  constructor(
    private readonly baglanti: A3Baglanti,
    ayar: KayitKomutAyari = {},
  ) {
    this.ayar = {
      sureMs: ayar.sureMs ?? 15_000,
      olayBeklemeMs: ayar.olayBeklemeMs ?? 1_000,
      yoklamaMs: ayar.yoklamaMs ?? 500,
      istekSureMs: ayar.istekSureMs ?? 10_000,
      enCokKayit: ayar.enCokKayit ?? 30,
    };
    this.kaldir.push(baglanti.olaylar((o) => this.olay(o)));
    this.kaldir.push(baglanti.durumDinle(() => this.baglantiDegisti()));
  }

  kapat(): void {
    if (this.kapali) return;
    this.kapali = true;
    for (const k of this.kaldir) k();
    // Bekleyen komutlar sonuçlandırılır: sözler askıda kalmaz. Sonuç "bilinmiyor"dur (komut
    // uygulanmış olabilir); `bitir` zamanlayıcıları temizler ve bekleyeni çözer.
    for (const k of [...this.kayitlar_]) {
      if (this.bekleyenler.has(k.yerel)) this.bitir(k, 'bilinmiyor', 'kapatildi', 'İzleyici kapatıldı; komutun sonucu bilinmiyor.', null);
    }
    for (const b of this.bekleyenler.values()) for (const z of b.zamanlayicilar) clearTimeout(z);
    this.bekleyenler.clear();
  }

  /** En yeni başta. */
  kayitlar(): readonly KayitKomutKaydi[] {
    return this.kayitlar_;
  }

  dinle(f: (k: readonly KayitKomutKaydi[], son: KayitKomutKaydi | null) => void): () => void {
    this.dinleyiciler.add(f);
    f(this.kayitlar_, this.kayitlar_[0] ?? null);
    return () => this.dinleyiciler.delete(f);
  }

  private yeni(komut: KayitKomutAdi, ozet: string, ek: Readonly<Record<string, unknown>>): KayitKomutKaydi {
    const k: KayitKomutKaydi = {
      yerel: ++this.yerelNo,
      komut,
      etiket: KAYIT_KOMUT_ETIKETLERI[komut],
      asama: 'gonderiliyor',
      komut_no: null,
      hata_kodu: null,
      ileti: 'sunucuya gönderiliyor…',
      uygulama_adimi: null,
      gonderildi: Date.now(),
      sonuc_zamani: null,
      gonderildi_mi: true,
      ozet,
      ek,
    };
    this.kayitlar_.unshift(k);
    while (this.kayitlar_.length > this.ayar.enCokKayit) {
      const eski = this.kayitlar_.pop()!;
      if (eski.komut_no !== null && this.komutNoyaGore.get(eski.komut_no) === eski) this.komutNoyaGore.delete(eski.komut_no);
    }
    this.bildir(k);
    return k;
  }

  private bildir(k: KayitKomutKaydi | null): void {
    for (const f of this.dinleyiciler) {
      try {
        f(this.kayitlar_, k);
      } catch (h) {
        console.error(h);
      }
    }
  }

  /** Hiç istek göndermeden "uygulanmadı" kaydı bırakır (yerel engel). */
  engelle(komut: KayitKomutAdi, kod: string, ileti: string, ozet = '', ek: Readonly<Record<string, unknown>> = {}): KayitKomutKaydi {
    const k = this.yeni(komut, ozet, ek);
    k.asama = 'reddedildi';
    k.hata_kodu = kod;
    k.ileti = ileti;
    k.gonderildi_mi = false;
    k.sonuc_zamani = Date.now();
    this.bildir(k);
    return k;
  }

  /**
   * İsteği gönderir ve kaydı sonuçlanana kadar izler; söz hiç reddedilmez. Aynı komut yanıt
   * beklerken ikinci kez gönderilmez (çift tıklama). `hazirla` verilirse HTTP isteği ve istek
   * süre sınırı (`istekSureMs`) hazırlık bittikten sonra başlar; hazırlık yerel bir engel dönerse
   * istek gönderilmeden kayıt "reddedildi" ile kapatılır.
   */
  async gonder(
    komut: KayitKomutAdi,
    ozet: string,
    ek: Readonly<Record<string, unknown>>,
    istek: () => Promise<YanitKuyrukta>,
    hazirla?: () => Promise<{ kod: string; ileti: string } | null>,
  ): Promise<KayitKomutKaydi> {
    if (this.kapali) throw new Error('kayıt komut izleyicisi kapatıldı');
    if (this.kayitlar_.some((k) => k.komut === komut && k.asama === 'gonderiliyor')) {
      return this.engelle(komut, 'gonderiliyor', 'Aynı komut zaten gönderiliyor; yanıt bekleniyor.', ozet, ek);
    }
    const k = this.yeni(komut, ozet, ek);
    if (hazirla !== undefined) {
      const engel = await hazirla();
      if (this.kapali) {
        k.gonderildi_mi = false;
        this.bitir(k, 'reddedildi', 'kapatildi', 'İzleyici kapatıldı; komut gönderilmedi.', null);
        return k;
      }
      if (engel !== null) {
        k.gonderildi_mi = false;
        this.bitir(k, 'reddedildi', engel.kod, engel.ileti, null);
        return k;
      }
    }
    let zamanlayici: ReturnType<typeof setTimeout> | undefined;
    const sureAsimi = new Promise<'zaman_asimi'>((coz) => {
      zamanlayici = setTimeout(() => coz('zaman_asimi'), this.ayar.istekSureMs);
    });
    const yanitSozu = istek();
    yanitSozu.catch(() => undefined); // süre aşımından sonra gelen hata aşağıda ele alınır
    let yanit: YanitKuyrukta | 'zaman_asimi';
    try {
      yanit = await Promise.race([yanitSozu, sureAsimi]);
    } catch (h) {
      clearTimeout(zamanlayici);
      this.gonderimHatasi(k, h);
      return k;
    }
    clearTimeout(zamanlayici);
    if (yanit === 'zaman_asimi') {
      this.bitir(k, 'bilinmiyor', 'zaman_asimi', hataIletisi('zaman_asimi'), null);
      // Geç yanıt izlenmeye devam eder; istek yeniden GÖNDERİLMEZ.
      void yanitSozu.then(
        (y) => this.gecYanit(k, y.komut_no),
        (h: unknown) => this.gecHata(k, h),
      );
      return k;
    }
    k.komut_no = yanit.komut_no;
    this.komutNoyaGore.set(yanit.komut_no, k);
    k.asama = 'kuyrukta';
    k.ileti = 'sunucu kabul etti (kuyrukta); uygulanması bekleniyor';
    this.bildir(k);
    return this.sonucuBekle(k);
  }

  private gecYanit(k: KayitKomutKaydi, komutNo: number): void {
    if (this.kapali || k.asama !== 'bilinmiyor' || !this.kayitlar_.includes(k)) return;
    k.komut_no = komutNo;
    this.komutNoyaGore.set(komutNo, k);
    const ara = this.sonucArabellegi.get(komutNo);
    if (ara !== undefined && this.arabellektenUygula(k, ara)) return;
    k.ileti = 'geç yanıt: sunucu kabul etti; uygulandığı henüz bildirilmedi';
    this.bildir(k);
    void this.baglanti.http.komutDurumu(komutNo).then(
      (y) => {
        if (!this.kapali && k.asama === 'bilinmiyor') this.sorguUygula(k, y);
      },
      () => undefined,
    );
  }

  private gecHata(k: KayitKomutKaydi, h: unknown): void {
    if (this.kapali || k.asama !== 'bilinmiyor' || !this.kayitlar_.includes(k)) return;
    if (h instanceof A3Hatasi && h.kod !== 'ag_hatasi' && h.kod !== 'yanit_cozulemedi') this.gonderimHatasi(k, h);
  }

  private gonderimHatasi(k: KayitKomutKaydi, h: unknown): void {
    if (h instanceof A3Hatasi && h.kod !== 'ag_hatasi' && h.kod !== 'yanit_cozulemedi') {
      k.komut_no = h.komut_no;
      if (h.komut_no !== null) this.komutNoyaGore.set(h.komut_no, k);
      this.bitir(k, 'reddedildi', h.kod, hataIletisi(h.kod, h.message, h.ayrinti), null);
      return;
    }
    // Ağ hatası ya da çözülemeyen yanıt: istek sunucuya ulaşmış olabilir.
    const kod = h instanceof A3Hatasi ? h.kod : 'ag_hatasi';
    this.bitir(k, 'bilinmiyor', kod, hataIletisi(kod, h instanceof Error ? h.message : null), null);
  }

  private bitir(k: KayitKomutKaydi, asama: KayitKomutAsamasi, kod: string | null, ileti: string, adim: number | null): void {
    k.asama = asama;
    k.hata_kodu = kod;
    k.ileti = ileti;
    k.uygulama_adimi = adim;
    k.sonuc_zamani = Date.now();
    const b = this.bekleyenler.get(k.yerel);
    if (b !== undefined && asama !== 'kuyrukta') {
      for (const z of b.zamanlayicilar) clearTimeout(z);
      this.bekleyenler.delete(k.yerel);
      b.coz(k);
    }
    this.bildir(k);
  }

  private sonucUygula(k: KayitKomutKaydi, s: { sonuc: string; hata_kodu?: string | null; uygulama_adimi?: number | null }, hataIleti?: string): boolean {
    const adim = typeof s.uygulama_adimi === 'number' ? s.uygulama_adimi : null;
    if (s.sonuc === 'uygulandi') {
      this.bitir(k, 'uygulandi', null, 'uygulandı', adim);
      return true;
    }
    if (s.sonuc === 'reddedildi') {
      const kod = s.hata_kodu ?? 'bilinmiyor';
      this.bitir(k, 'reddedildi', kod, hataIletisi(kod, hataIleti), adim);
      return true;
    }
    return false;
  }

  private sonucuBekle(k: KayitKomutKaydi): Promise<KayitKomutKaydi> {
    const komutNo = k.komut_no!;
    const sureMs = this.ayar.sureMs;
    return new Promise<KayitKomutKaydi>((coz) => {
      const ara = this.sonucArabellegi.get(komutNo);
      if (ara !== undefined && this.arabellektenUygula(k, ara)) {
        coz(k);
        return;
      }
      const son = Date.now() + sureMs;
      const b: Bekleyen = { zamanlayicilar: [], coz };
      this.bekleyenler.set(k.yerel, b);
      const yokla = (): void => {
        if (this.bekleyenler.get(k.yerel) !== b) return;
        if (Date.now() >= son) {
          this.bitir(k, 'bilinmiyor', 'zaman_asimi', hataIletisi('zaman_asimi'), null);
          return;
        }
        void this.baglanti.http.komutDurumu(komutNo).then(
          (y) => {
            if (this.bekleyenler.get(k.yerel) !== b) return;
            if (!this.sorguUygula(k, y)) b.zamanlayicilar.push(setTimeout(yokla, this.ayar.yoklamaMs));
          },
          () => {
            if (this.bekleyenler.get(k.yerel) !== b) return;
            b.zamanlayicilar.push(setTimeout(yokla, this.ayar.yoklamaMs));
          },
        );
      };
      // Olay kaçarsa sorgula; olay gelirse `olay()` bekleyeni çözer.
      b.zamanlayicilar.push(setTimeout(yokla, Math.min(this.ayar.olayBeklemeMs, sureMs)));
      b.zamanlayicilar.push(
        setTimeout(() => {
          if (this.bekleyenler.get(k.yerel) === b) this.bitir(k, 'bilinmiyor', 'zaman_asimi', hataIletisi('zaman_asimi'), null);
        }, sureMs + 5),
      );
    });
  }

  private arabellektenUygula(k: KayitKomutKaydi, a: Record<string, unknown>): boolean {
    return this.sonucUygula(k, {
      sonuc: String(a.sonuc),
      hata_kodu: typeof a.hata_kodu === 'string' ? a.hata_kodu : null,
      uygulama_adimi: typeof a.uygulama_adimi === 'number' ? a.uygulama_adimi : null,
    });
  }

  private sorguUygula(k: KayitKomutKaydi, y: YanitKomut): boolean {
    if (y.durum === 'kuyrukta') return false;
    const kod = typeof y.hata?.kod === 'string' ? y.hata.kod : null;
    const iletiS = typeof y.hata?.ileti === 'string' ? y.hata.ileti : undefined;
    return this.sonucUygula(k, { sonuc: y.durum, hata_kodu: kod, uygulama_adimi: y.uygulama_adimi ?? null }, iletiS);
  }

  private olay(o: OlayKaydi): void {
    // Kayıttan yayınlanan olaylar başka sürecin komut numaralarını taşır (A3-K112): eşlemeye girmez.
    if (o.kaynak_kayit || o.tur !== 'komut_sonucu' || o.ayrinti === null) return;
    const no = o.ayrinti.komut_no;
    if (typeof no !== 'number') return;
    this.sonucArabellegi.set(no, o.ayrinti);
    if (this.sonucArabellegi.size > SONUC_ARABELLEGI) this.sonucArabellegi.delete(this.sonucArabellegi.keys().next().value as number);
    const k = this.komutNoyaGore.get(no);
    if (k !== undefined && (k.asama === 'kuyrukta' || k.asama === 'bilinmiyor')) this.arabellektenUygula(k, o.ayrinti);
  }

  private baglantiDegisti(): void {
    const bagli = this.baglanti.bilgi.durum === 'bagli';
    if (!bagli && this.baglantiVardi) {
      // Bağlantı koptu: kuyruktaki komutların sonucu bilinmiyor; geç gelen olay/sorgu düzeltir.
      for (const k of this.kayitlar_) {
        if (k.asama === 'kuyrukta') this.bitir(k, 'bilinmiyor', 'baglanti_koptu', hataIletisi('baglanti_koptu'), null);
      }
    }
    if (bagli) {
      this.baglantiVardi = true;
      // Toparlanma: sonucu bilinmeyenleri bir kez sorgula.
      for (const k of this.kayitlar_) {
        if (k.asama !== 'bilinmiyor' || k.komut_no === null) continue;
        const ara = this.sonucArabellegi.get(k.komut_no);
        if (ara !== undefined && this.arabellektenUygula(k, ara)) continue;
        void this.baglanti.http.komutDurumu(k.komut_no).then(
          (y) => {
            if (k.asama === 'bilinmiyor') this.sorguUygula(k, y);
          },
          () => undefined,
        );
      }
    }
  }
}

// ---- İstekler ----

/** `KomutYoneticisi.beklenen()` ile aynı sözleşme: ekranın gösterdiği `run_id` ve `durum_rev`. */
export interface BeklenenKaynagi {
  beklenen(): { run_id: string | null; durum_rev: number } | null;
}

function runIdDenetle(runId: string): void {
  if (!RUN_ID_DESENI.test(runId)) throw new A3Hatasi('gecersiz_deger', `run_id biçimi geçersiz: ${runId}`, null);
}

/** Önceki komut uygulandıktan sonra sunucunun yeni `durum_rev`'i bildirmesi için en uzun bekleme (ms). */
const REVIZYON_BEKLEME_MS = 3_000;
const REVIZYON_YOKLAMA_MS = 25;
/** Önceki komutun sonucu bundan eskiyse yeni revizyon çoktan bildirilmiştir: beklenmez (ms). */
const ONCEKI_TAZELIK_MS = 10_000;

interface BeklenenDurum {
  run_id: string | null;
  durum_rev: number;
}

/** `beklenen`: komutun gönderirken kullandığı durum; henüz gönderilmediyse null. */
interface OncekiKomut {
  sonuc: Promise<KayitKomutKaydi | null>;
  beklenen: BeklenenDurum | null;
}

export class KayitIstekleri {
  /** İzleme komutlarının sonuç izleyicisi (panel `takip.dinle` ile okur). */
  readonly takip: KayitKomutTakibi;
  /** Son gönderilen izleme komutu: sonucu ve gönderirken kullandığı `run_id`/`durum_rev`. */
  private onceki: OncekiKomut | null = null;
  private kapali = false;
  private readonly bekleyenUyan = new Set<() => void>();

  constructor(
    private readonly baglanti: A3Baglanti,
    private readonly kaynak: BeklenenKaynagi,
    ayar: KayitKomutAyari = {},
  ) {
    this.takip = new KayitKomutTakibi(baglanti, ayar);
  }

  kapat(): void {
    this.kapali = true;
    for (const uyan of [...this.bekleyenUyan]) uyan();
    this.bekleyenUyan.clear();
    this.takip.kapat();
  }

  // ---- Kayıt yönetimi (A3-K110, K111) ----

  /** `GET /kayitlar`: kayıt dizinindeki `.mcap` dosyalarının özeti. */
  liste(): Promise<YanitKayitListesi> {
    return this.baglanti.http.istek<YanitKayitListesi>('GET', '/kayitlar');
  }

  /** `GET /kayitlar/{run_id}`: özet, üst veri ve ekler. */
  async ustVeri(runId: string): Promise<YanitKayitUstVerisi> {
    runIdDenetle(runId);
    return this.baglanti.http.istek<YanitKayitUstVerisi>('GET', `/kayitlar/${runId}`);
  }

  /**
   * `GET /kayitlar/{run_id}/dosya`: MCAP baytları (tamamı bellekte). `enCokBayt` aktarılan dosyaya
   * uygulanır (`Content-Length` ve fiilî bayt sayısı); aşılırsa aktarım kesilir (`indirme_siniri`).
   */
  async dosya(runId: string, enCokBayt?: number): Promise<Blob> {
    runIdDenetle(runId);
    return this.baglanti.http.ikiliAl(`/kayitlar/${runId}/dosya`, enCokBayt);
  }

  /**
   * `POST /kayitlar/{run_id}/sil`: yalnız `onay: true` ile (A3-K111). Senkron uçtur: 200 `kabul`
   * silindi demektir; etkin çalıştırmanın kaydı için sunucu 409 `gecersiz_durum` döner ve hata
   * `A3Hatasi` olarak atılır (çağıran sunucunun iletisini gösterir).
   */
  async sil(runId: string): Promise<YanitKayitKabul> {
    runIdDenetle(runId);
    return this.baglanti.http.komut<YanitKayitKabul>(`/kayitlar/${runId}/sil`, { onay: true });
  }

  // ---- İzleme (A3-K112…K115, K123) ----

  /** `izleme/baslat`: kaydı açar, durumu `izleme` yapar (A3-K69: yalnız Tablo 4.7a'daki durumlardan). */
  baslat(runId: string): Promise<KayitKomutKaydi> {
    if (!RUN_ID_DESENI.test(runId)) {
      return Promise.resolve(this.takip.engelle('izleme_baslat', 'gecersiz_deger', `Gönderilmedi: run_id biçimi geçersiz (${runId}).`, runId, { run_id: runId }));
    }
    return this.izlemeKomutu('izleme_baslat', '/izleme/baslat', runId, { run_id: runId });
  }

  oynat(): Promise<KayitKomutKaydi> {
    return this.izlemeKomutu('izleme_oynat', '/izleme/oynat', 'oynat');
  }

  duraklat(): Promise<KayitKomutKaydi> {
    return this.izlemeKomutu('izleme_duraklat', '/izleme/duraklat', 'duraklat');
  }

  /** `izleme/ara`: `t_ns` kayıttaki konum (tamsayı ≥ 0). */
  ara(tNs: number): Promise<KayitKomutKaydi> {
    if (!Number.isSafeInteger(tNs) || tNs < 0) {
      return Promise.resolve(this.takip.engelle('izleme_ara', 'gecersiz_deger', `Gönderilmedi: konum geçersiz (${tNs} ns).`, String(tNs), { t_ns: tNs }));
    }
    return this.izlemeKomutu('izleme_ara', '/izleme/ara', `${tNs} ns`, { t_ns: tNs });
  }

  /** `izleme/hiz`: çarpan [0,1; 20] (`istek_izleme_hiz`). */
  hiz(carpan: number): Promise<KayitKomutKaydi> {
    if (!Number.isFinite(carpan) || carpan < IZLEME_HIZ_ARALIGI.enAz || carpan > IZLEME_HIZ_ARALIGI.enCok) {
      return Promise.resolve(
        this.takip.engelle('izleme_hiz', 'gecersiz_deger', `Gönderilmedi: çarpan ${IZLEME_HIZ_ARALIGI.enAz}–${IZLEME_HIZ_ARALIGI.enCok} aralığında olmalı.`, `${carpan}×`, { carpan }),
      );
    }
    return this.izlemeKomutu('izleme_hiz', '/izleme/hiz', `${carpan}×`, { carpan });
  }

  /** `izleme/bitir`: durumu izlemeden önceki duruma döndürür (A3-K115). */
  bitir(): Promise<KayitKomutKaydi> {
    return this.izlemeKomutu('izleme_bitir', '/izleme/bitir', 'bitir');
  }

  private izlemeKomutu(komut: KayitKomutAdi, yol: string, ozet: string, ek: Record<string, unknown> = {}): Promise<KayitKomutKaydi> {
    if (this.kapali) return Promise.reject(new Error('kayıt komut izleyicisi kapatıldı'));
    const ilk = this.kaynak.beklenen();
    if (ilk === null) {
      return Promise.resolve(this.takip.engelle(komut, 'durum_yok', 'Gönderilmedi: sunucudan güncel durum gelmedi ya da bağlantı yok.', ozet, ek));
    }
    let bitirSozu: (k: KayitKomutKaydi | null) => void = () => undefined;
    const bu = new Promise<KayitKomutKaydi | null>((coz) => {
      bitirSozu = coz;
    });
    let secilen: BeklenenDurum = ilk;
    // Kayıt hemen "gönderiliyor" olarak açılır (çift tıklama bu sırada da engellenir).
    // Önceki komutun sonucu ve yeni revizyon beklemesi `hazirla` içinde yapılır; HTTP süre sınırı
    // (`istekSureMs`) yalnız gerçek gönderim başladığında işler.
    const sonuc = this.takip.gonder(
      komut,
      ozet,
      ek,
      () => this.baglanti.http.komut<YanitKuyrukta>(yol, { beklenen_run_id: secilen.run_id, beklenen_durum_rev: secilen.durum_rev, ...ek }),
      async () => {
        // Bu işlev `gonder` içinde eşzamanlı başlar: kuyruk sırası çağrı sırasıdır. Yinelenen komut buraya hiç gelmez.
        const onceki = this.onceki;
        const ben: OncekiKomut = { sonuc: bu, beklenen: null };
        this.onceki = ben;
        await this.oncekiniBekle(onceki);
        if (this.kapali) return { kod: 'kapatildi', ileti: 'İzleyici kapatıldı; komut gönderilmedi.' };
        // Bekleme sırasında sunucu yeni revizyon bildirmiş olabilir: gönderilen, sunucunun SON bildirdiğidir.
        // Bağlantı koptuysa ya da durum düştüyse eski `ilk` revizyonla gönderilmez.
        const beklenen = this.kaynak.beklenen();
        if (beklenen === null) {
          return { kod: 'durum_yok', ileti: 'Gönderilmedi: sunucudan güncel durum gelmedi ya da bağlantı yok.' };
        }
        secilen = beklenen;
        ben.beklenen = beklenen;
        return null;
      },
    );
    void sonuc.then(
      (k) => bitirSozu(k),
      () => bitirSozu(null),
    );
    return sonuc;
  }

  /**
   * Önceki izleme komutunun sunucudan gelen sonucunu ve (uygulandıysa / bilinmiyorsa) sunucunun
   * `calistirma/durum`'da bildirdiği yeni `durum_rev`'i bekler. Revizyon tahmin edilmez; bekleme
   * süresi dolarsa istek yine sunucunun son bildirdiği revizyonla gider ve sonucu sunucu belirler.
   */
  private async oncekiniBekle(onceki: OncekiKomut | null): Promise<void> {
    if (onceki === null || this.kapali) return;
    const k = await onceki.sonuc;
    if (this.kapali || k === null) return;
    // Reddedilen ya da hiç gönderilmemiş komut revizyonu artırmaz; uygulanan artırır; bilinmeyen artırmış olabilir.
    if (k.asama === 'reddedildi' || onceki.beklenen === null) return;
    if (k.sonuc_zamani !== null && Date.now() - k.sonuc_zamani > ONCEKI_TAZELIK_MS) return;
    await this.yeniRevizyonuBekle(onceki.beklenen);
  }

  /** Sunucu `eski`'den farklı bir `durum_rev` (ya da `run_id`) bildirene, durum düşene ya da süre dolana kadar bekler. */
  private yeniRevizyonuBekle(eski: BeklenenDurum): Promise<void> {
    const hazirMi = (): boolean => {
      if (this.kapali) return true;
      const b = this.kaynak.beklenen();
      return b === null || b.durum_rev !== eski.durum_rev || b.run_id !== eski.run_id;
    };
    if (hazirMi()) return Promise.resolve();
    return new Promise<void>((coz) => {
      let bitti = false;
      const bittiMi = (): boolean => bitti;
      const kaldir: (() => void)[] = [];
      let zamanlayici: ReturnType<typeof setTimeout> | undefined;
      let yoklayici: ReturnType<typeof setInterval> | undefined;
      const bitir = (): void => {
        if (bitti) return;
        bitti = true;
        clearTimeout(zamanlayici);
        clearInterval(yoklayici);
        this.bekleyenUyan.delete(bitir);
        for (const k of kaldir) k();
        coz();
      };
      const denetle = (): void => {
        if (hazirMi()) bitir();
      };
      this.bekleyenUyan.add(bitir);
      // Gerçek bağlantıda yeni `calistirma/durum` çerçevesi ya da kopma geldiği anda uyanılır.
      if (typeof this.baglanti.abone === 'function') {
        const unsubDurum = this.baglanti.abone('calistirma/durum', denetle);
        if (bittiMi()) {
          unsubDurum();
          return;
        }
        kaldir.push(unsubDurum);
      }
      const unsubBag = this.baglanti.durumDinle(denetle);
      if (bittiMi()) {
        unsubBag();
        return;
      }
      kaldir.push(unsubBag);
      // `kaynak` ayrı bir kaynak nesnesiyle (ör. birim testinde) sürüldüğünde de kısa yoklamayla uyanılır.
      yoklayici = setInterval(denetle, REVIZYON_YOKLAMA_MS);
      zamanlayici = setTimeout(bitir, REVIZYON_BEKLEME_MS);
    });
  }
}

// ---- İzleme durumu (yalnız sunucunun bildirdiği) ----

export type OynatmaDurumu = 'bilinmiyor' | 'oynuyor' | 'duraklatildi' | 'kayit_sonu';

export interface IzlemeGorunumu {
  /** `calistirma/durum` çerçevesi `izleme` diyorsa true; hiç çerçeve gelmediyse null. */
  etkin: boolean | null;
  /** Son çerçevedeki durum adı (Tablo 4.7a); çerçeve yoksa null. */
  durum: string | null;
  /** Son çerçevedeki güncel çalıştırma kimliği (izlemede null; A3-K124). */
  run_id: string | null;
  /** İzleme etkinken çerçeve başlığındaki `t_ns` = kayıttaki konum (A3-K113); değilse null. */
  konum_ns: number | null;
  /** Oynatılan kaydın `run_id`'si: yalnız `izleme_durumu` olayından. */
  kayit_run_id: string | null;
  /** Oynatma durumu: yalnız `izleme_durumu` olaylarından; `basladi` sonrası bildirilmediği için "bilinmiyor". */
  oynatma: OynatmaDurumu;
  /** Son `izleme_durumu` olayının `islem` alanı. */
  son_islem: string | null;
}

function bosGorunum(): IzlemeGorunumu {
  return { etkin: null, durum: null, run_id: null, konum_ns: null, kayit_run_id: null, oynatma: 'bilinmiyor', son_islem: null };
}

/**
 * İzleme durumunu yalnız sunucudan okur (W5-K44): durum ve konum `calistirma/durum` çerçevesinden
 * (A3-K113), oynatılan kayıt ve oynatma durumu `izleme_durumu` olaylarından (A3-K115). Komut
 * göndermek bu görünümü değiştirmez. Kayıttan yayınlanan olaylar (`kaynak_kayit`) yok sayılır.
 */
export class IzlemeTakipcisi {
  private g: IzlemeGorunumu = bosGorunum();
  private readonly dinleyiciler = new Set<(g: Readonly<IzlemeGorunumu>) => void>();
  private readonly kaldir: (() => void)[] = [];

  constructor(baglanti: A3Baglanti) {
    this.kaldir.push(baglanti.abone('calistirma/durum', (c) => this.cerceve(c)));
    this.kaldir.push(baglanti.olaylar((o) => this.olay(o)));
  }

  kapat(): void {
    for (const k of this.kaldir) k();
    this.kaldir.length = 0;
  }

  gorunum(): Readonly<IzlemeGorunumu> {
    return this.g;
  }

  dinle(f: (g: Readonly<IzlemeGorunumu>) => void): () => void {
    this.dinleyiciler.add(f);
    f(this.g);
    return () => this.dinleyiciler.delete(f);
  }

  private yaz(g: IzlemeGorunumu): void {
    this.g = g;
    for (const f of this.dinleyiciler) {
      try {
        f(g);
      } catch (h) {
        console.error(h);
      }
    }
  }

  private cerceve(c: Cerceve<YukCalistirmaDurum>): void {
    const ad = DURUM_ADLARI[c.yuk.durum] ?? String(c.yuk.durum);
    const etkin = ad === 'izleme';
    const g: IzlemeGorunumu = {
      ...this.g,
      etkin,
      durum: ad,
      run_id: c.yuk.run_id === '' ? null : c.yuk.run_id,
      konum_ns: etkin ? Number(c.baslik.t_ns) : null,
    };
    if (this.g.etkin === true && !etkin) {
      // İzleme bitti: oynatılan kayıt ve oynatma durumu artık geçerli değil.
      g.kayit_run_id = null;
      g.oynatma = 'bilinmiyor';
      g.son_islem = null;
    }
    this.yaz(g);
  }

  private olay(o: OlayKaydi): void {
    if (o.kaynak_kayit || o.tur !== 'izleme_durumu' || o.ayrinti === null) return;
    const islem = o.ayrinti.islem;
    if (typeof islem !== 'string') return;
    const runId = typeof o.ayrinti.run_id === 'string' ? o.ayrinti.run_id : null;
    const konum = typeof o.ayrinti.konum_ns === 'number' ? o.ayrinti.konum_ns : null;
    const g: IzlemeGorunumu = { ...this.g, son_islem: islem };
    switch (islem) {
      case 'basladi':
        g.kayit_run_id = runId;
        g.oynatma = 'bilinmiyor';
        break;
      case 'oynuyor':
        g.oynatma = 'oynuyor';
        if (runId !== null) g.kayit_run_id = runId;
        break;
      case 'duraklatildi':
        g.oynatma = 'duraklatildi';
        if (runId !== null) g.kayit_run_id = runId;
        break;
      case 'kayit_sonu':
        g.oynatma = 'kayit_sonu';
        if (runId !== null) g.kayit_run_id = runId;
        break;
      case 'arandi':
        // Konum değişir; oynatma durumu bu olayla bildirilmez. Kayıt sonundan geri aranınca sunucu
        // oynatmayı durdurmuş kalır ama "kayıt sonu" artık geçerli değildir: bilinmiyor (kayıt sonuna
        // aranmışsa ardından gelen `kayit_sonu` olayı durumu yeniden yazar).
        if (runId !== null) g.kayit_run_id = runId;
        if (g.oynatma === 'kayit_sonu') g.oynatma = 'bilinmiyor';
        break;
      case 'bitti':
        g.kayit_run_id = null;
        g.oynatma = 'bilinmiyor';
        break;
      default:
        break; // bilinmeyen işlem: yalnız `son_islem` yazılır (A3-K18)
    }
    // Geçmişten doldurulan olayın konumu bayattır; çerçeve konumunu ezmez.
    if (konum !== null && !o.gecmisten && g.etkin !== false) g.konum_ns = konum;
    this.yaz(g);
  }
}
