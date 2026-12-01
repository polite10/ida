// Elle kumanda (`manual`) isteği: DOM'suz mantık (W5-gorev-yukleme, web tarafı).
//
// Komut ve alan adları kataloğundandır (`protocol/komutlar.json`: `manual`, `axes[6]` = gövde X, Y,
// Z, K, M, N; A4-K49; A3-K100). Bu modül YALNIZ `manual` komutunu `POST /yer_istasyonu/komut` ile
// gönderir; silahlandırma, acil durdurma ve öteki emniyet denetimlerinin hiçbirini atlamaz, hiçbirine
// de dokunmaz: itkinin üretilip üretilmemesi kartın ve çekirdeğin kapılarındadır.
//
//  - Etkinlik yalnız sunucunun bildirdiğinden çıkar (W5-K44): bağlantı, `calistirma/durum`
//    (koşuyor), `kart/durum.kip` (MANUAL) ve sunucunun komut listesinde `manual` bulunması. İyimser
//    varsayım yoktur; bu koşullardan biri bozulursa akış durur ve bir kez sıfır eksen gönderilir.
//  - Akış: basılıyken en çok 20 Hz, aynı anda en çok iki istek havada; fazlası atlanır (kuyruk
//    büyümez). Bırakılınca önce havadaki istekler biter, sonra TEK sıfır eksen gider (sıra karışıp
//    eski bir komutun sıfırdan sonra işlenmesi önlenir).
//  - Hiçbir şey kendiliğinden yinelenmez: bir istek hata alırsa ya da kart reddederse akış durur;
//    yeniden başlatmak kullanıcının yeni basışıdır. Sıfır eksen gönderilemezse bu açıkça yazılır.
//  - Her komut ayrı `KomutKaydi` üretmez: 20 Hz'de komut kaydı penceresini (acil durdurma sonucu
//    dahil) doldurur. Sayaçlar ve son hata bu sınıftadır; kartın yanıtı `yer_istasyonu_yaniti`
//    olayından okunur.

import type { A3Baglanti } from './baglanti';
import { BAYRAK } from './cerceve';
import { hataIletisi } from './hata';
import { A3Hatasi } from './http';
import type { CalistirmaDurumAdi, KipAdi } from './iletiler';
import { YUKLER } from './katalog';
import type { OlayKaydi } from './olay';

export const ELLE_KOMUTU = 'manual';
/** `manual.parametreler` içindeki eksen dizisinin adı (katalog; gövde X, Y, Z, K, M, N). */
export const ELLE_ALANI = 'axes';
/** `IDAW_MODE_MANUAL` (protocol/ida.xml; A4 `IDA_MODE_MANUAL`). */
export const KIP_MANUAL = 2;

/** Gönderilen eksenler: ileri (X), yan (Y), dikey (Z), yön (N); K ve M daima 0. */
export type EksenAdi = 'ileri' | 'yan' | 'dikey' | 'yon';

export const EKSENLER: readonly { ad: EksenAdi; dizin: 0 | 1 | 2 | 5; etiket: string; arti: string; eksi: string }[] = [
  { ad: 'ileri', dizin: 0, etiket: 'İleri · X', arti: 'ileri', eksi: 'geri' },
  { ad: 'yan', dizin: 1, etiket: 'Yan · Y', arti: 'sancak', eksi: 'iskele' },
  { ad: 'dikey', dizin: 2, etiket: 'Dikey · Z', arti: 'aşağı', eksi: 'yukarı' },
  { ad: 'yon', dizin: 5, etiket: 'Yön · N', arti: 'sancağa dön', eksi: 'iskeleye dön' },
];

/** Gövde çerçevesi (x ileri, y sancak, z aşağı; iskelet §3.1) altı eksenli dizi. */
export function eksenDizisi(d: Readonly<Record<EksenAdi, number>>): number[] {
  const a = [0, 0, 0, 0, 0, 0];
  for (const e of EKSENLER) a[e.dizin] = eksenDegeri(d[e.ad]);
  return a;
}

/** [−1, 1] aralığına kısar, üç ondalığa yuvarlar, −0'ı 0 yapar; sonlu olmayan 0 olur. */
export function eksenDegeri(v: number): number {
  if (!Number.isFinite(v)) return 0;
  const k = Math.max(-1, Math.min(1, v));
  const r = Math.round(k * 1000) / 1000;
  return r === 0 ? 0 : r;
}

const SIFIR_EKSEN: readonly number[] = [0, 0, 0, 0, 0, 0];

/** Gönderim sıklığı seçenekleri (Hz); üst sınır 20 Hz'dir (A1 toplu sınıf bütçesi: ≤ 50 Hz). */
export const GONDERIM_HIZLARI: readonly (5 | 10 | 20)[] = [5, 10, 20];
export const AZAMI_GONDERIM_HZ = 20;
const EN_COK_BEKLEYEN = 2;
/**
 * `kart/durum` çerçevesi bu süreden eskiyse kip bayat sayılır (ms). Ölçülmüş değer değildir:
 * 10 Hz abonelikte yirmi çerçeve süresi; çerçeve gelmiyorsa (kart bağlantısı ya da sunucu) kip
 * "bilinmiyor"dur ve elle kumanda etkin olmaz.
 */
export const KIP_TAZELIK_MS = 2000;
const NO_SINIRI = 128;

const TEKRAR_KIPLERI: ReadonlySet<KipAdi> = new Set(['tekrar_fizik', 'tekrar_girdi_sil', 'tekrar_yeniden_kurma']);

export interface ElleGirdi {
  baglantiBagli: boolean;
  calisma: CalistirmaDurumAdi | null;
  /** Sunucunun bildirdiği çalıştırma zaman kipi (`calistirma/durum.kip`); yoksa null. */
  zamanKipi?: KipAdi | null;
  kip: number | null;
  kipAdi: string | null;
  kipTaze: boolean;
  /** Sunucunun yer istasyonu listesinde `manual` var mı; liste henüz alınmadıysa null. */
  katalogda: boolean | null;
}

/** Elle kumandanın etkinliği: yalnız sunucunun bildirdiği durumdan (W5-K44, A3-K120). */
export function elleEtkinligi(g: ElleGirdi): { etkin: boolean; neden: string } {
  if (!g.baglantiBagli) return { etkin: false, neden: 'sunucuyla bağlantı yok; ekrandaki durum bayat' };
  if (g.katalogda === null) return { etkin: false, neden: 'yer istasyonu komut listesi henüz alınmadı' };
  if (!g.katalogda) return { etkin: false, neden: `sunucunun yer istasyonu listesinde ${ELLE_KOMUTU} yok` };
  if (g.calisma === null) return { etkin: false, neden: 'sunucudan çalıştırma durumu henüz gelmedi' };
  if (g.zamanKipi !== undefined && g.zamanKipi !== null && TEKRAR_KIPLERI.has(g.zamanKipi)) {
    return { etkin: false, neden: `tekrar oynatma kipi (${g.zamanKipi}); canlı yer istasyonu komutları kapalıdır` };
  }
  if (g.calisma !== 'kosuyor') return { etkin: false, neden: `çalıştırma "${g.calisma}"; elle kumanda yalnız çalıştırma koşarken etkindir` };
  if (g.kip === null) return { etkin: false, neden: 'kartın kipi bildirilmedi (kart durumu yok ya da kip bilinmiyor)' };
  if (!g.kipTaze) return { etkin: false, neden: 'kartın durum çerçevesi bayat; kip doğrulanamıyor' };
  if (g.kip !== KIP_MANUAL) return { etkin: false, neden: `kart kipi ${g.kipAdi ?? g.kip}; yalnız MANUAL kipinde etkindir` };
  return { etkin: true, neden: '' };
}

export interface KartYaniti {
  /** `yer_istasyonu_yaniti.sonuc`. */
  sonuc: string;
  ack: string | null;
  reason: number | null;
}

export interface ElleDurumu {
  etkin: boolean;
  neden: string;
  /** Bu pencere şu an `manual` akışı gönderiyor (yerel olgu; aracın hareket ettiği anlamına gelmez). */
  gonderiyor: boolean;
  /** Bırakma sonrası havadaki istekler bitiyor / sıfır eksen gidiyor. */
  sifirlaniyor: boolean;
  gonderilen: number;
  kabul: number;
  reddedilen: number;
  atlanan: number;
  /** Emülatörün ya da kuyruğun düşürdüğü komut sayısı (`yer_istasyonu_komutu` olayları). */
  dusen: number;
  sonHata: string;
  /** Akışın son durma nedeni; kullanıcı bıraktıysa boş. */
  durmaNedeni: string;
  /** Son sıfır eksen gönderimi: true = sunucu 202 verdi, false = gönderilemedi, null = henüz yok. */
  sifirGitti: boolean | null;
  kartYaniti: KartYaniti | null;
}

export interface KartBilgisi {
  kip: number | null;
  silahli: number | null;
  taze: boolean;
}

const DURUM_ADLARI = (YUKLER.yuk_calistirma_durum.find((a) => a.ad === 'durum') as unknown as { degerler: Record<number, string> }).degerler;
const KIP_ADLARI = (YUKLER.yuk_calistirma_durum.find((a) => a.ad === 'kip') as unknown as { degerler: Record<number, string> }).degerler;
const KALICI_RET_KODLARI = new Set(['durum_uygun_degil', 'izleme_etkin', 'komut_listede_yok', 'desteklenmiyor']);

interface Akis {
  zamanlayici: ReturnType<typeof setInterval>;
}

interface YerOlayi {
  tur: 'yer_istasyonu_komutu' | 'yer_istasyonu_yaniti';
  ayrinti: Record<string, unknown>;
}

export class ElleKumandaIstegi {
  private calisma_: CalistirmaDurumAdi | null = null;
  private zamanKipi_: KipAdi | null = null;
  private kip_: number | null = null;
  private silahli_: number | null = null;
  private kipAni = Number.NEGATIVE_INFINITY;
  private akis: Akis | null = null;
  private sifirlaniyor_ = false;
  private readonly beklemede = new Set<Promise<boolean>>();
  private readonly no = new Set<number>();
  private readonly sonucArabellegi = new Map<number, { sonuc: string; hata_kodu: string | null }>();
  private readonly yerOlayArabellegi = new Map<number, YerOlayi[]>();
  private readonly dinleyiciler = new Set<() => void>();
  private readonly kaldir: (() => void)[] = [];
  private gonderilen = 0;
  private kabul = 0;
  private reddedilen = 0;
  private atlanan = 0;
  private dusen = 0;
  private sonHata = '';
  private durmaNedeni = '';
  private sifirGitti: boolean | null = null;
  private kartYaniti: KartYaniti | null = null;

  constructor(
    private readonly baglanti: A3Baglanti,
    /** Sunucunun yer istasyonu listesinde `manual` var mı (liste yoksa null). */
    private readonly katalogda: () => boolean | null,
    private readonly simdi: () => number = () => performance.now(),
    private readonly kipAdi: (kod: number) => string | null = () => null,
  ) {
    this.kaldir.push(
      baglanti.abone('calistirma/durum', (c) => {
        this.calisma_ = c.gecersiz.includes('durum') ? null : ((DURUM_ADLARI[c.yuk.durum] ?? null) as CalistirmaDurumAdi | null);
        this.zamanKipi_ = c.gecersiz.includes('kip') ? null : ((KIP_ADLARI[c.yuk.kip] ?? null) as KipAdi | null);
        this.kosulDenetle();
        this.degisti();
      }),
    );
    this.kaldir.push(
      baglanti.abone(
        'kart/durum',
        (c) => {
          if ((c.baslik.bayraklar & BAYRAK.KAYNAK_KAYIT) !== 0) return;
          this.kip_ = c.gecersiz.includes('kip') ? null : c.yuk.kip;
          this.silahli_ = c.gecersiz.includes('silahli') || c.yuk.silahli === 255 ? null : c.yuk.silahli;
          this.kipAni = this.simdi();
          this.kosulDenetle();
          this.degisti();
        },
        10,
      ),
    );
    this.kaldir.push(
      baglanti.durumDinle((b) => {
        if (b.durum !== 'bagli') {
          if (this.akis !== null) void this.durdur('bağlantı koptu', true);
          this.calisma_ = null;
          this.zamanKipi_ = null;
          this.kip_ = null;
          this.silahli_ = null;
          this.kipAni = Number.NEGATIVE_INFINITY;
        }
        this.degisti();
      }),
    );
    this.kaldir.push(baglanti.olaylar((o) => this.olay(o)));
  }

  kapat(): void {
    if (this.akis !== null) clearInterval(this.akis.zamanlayici);
    this.akis = null;
    for (const k of this.kaldir) k();
    this.kaldir.length = 0;
    this.dinleyiciler.clear();
  }

  dinle(f: () => void): () => void {
    this.dinleyiciler.add(f);
    return () => this.dinleyiciler.delete(f);
  }

  private degisti(): void {
    for (const f of this.dinleyiciler) {
      try {
        f();
      } catch (h) {
        console.error(h);
      }
    }
  }

  private kosulDenetle(): void {
    if (this.akis === null) return;
    const e = this.etkinlik();
    if (!e.etkin) void this.durdur(e.neden, false);
  }

  /** Sunucunun son bildirdiği çalıştırma durumu; hiç gelmediyse null. */
  calismaDurumu(): CalistirmaDurumAdi | null {
    return this.calisma_;
  }

  kart(): KartBilgisi {
    return { kip: this.kip_, silahli: this.silahli_, taze: this.simdi() - this.kipAni < KIP_TAZELIK_MS };
  }

  etkinlik(): { etkin: boolean; neden: string } {
    const k = this.kart();
    return elleEtkinligi({
      baglantiBagli: this.baglanti.bilgi.durum === 'bagli',
      calisma: this.calisma_,
      zamanKipi: this.zamanKipi_,
      kip: k.kip,
      kipAdi: k.kip === null ? null : this.kipAdi(k.kip),
      kipTaze: k.taze,
      katalogda: this.katalogda(),
    });
  }

  durum(): ElleDurumu {
    const e = this.etkinlik();
    return {
      etkin: e.etkin,
      neden: e.neden,
      gonderiyor: this.akis !== null,
      sifirlaniyor: this.sifirlaniyor_,
      gonderilen: this.gonderilen,
      kabul: this.kabul,
      reddedilen: this.reddedilen,
      atlanan: this.atlanan,
      dusen: this.dusen,
      sonHata: this.sonHata,
      durmaNedeni: this.durmaNedeni,
      sifirGitti: this.sifirGitti,
      kartYaniti: this.kartYaniti,
    };
  }

  /**
   * Akışı başlatır (ilk istek hemen gider). `eksenler` her gönderimde çağrılır; böylece kaydırıcı
   * değişimi basılıyken de uygulanır. Etkin değilse hiçbir şey gönderilmez ve neden döner.
   */
  ac(eksenler: () => readonly number[], hz: number = 10): { tamam: true } | { tamam: false; neden: string } {
    if (this.akis !== null) return { tamam: true };
    if (this.sifirlaniyor_) return { tamam: false, neden: 'önceki akışın sıfır ekseni gönderiliyor; birazdan yeniden deneyin' };
    const e = this.etkinlik();
    if (!e.etkin) return { tamam: false, neden: e.neden };
    const temelHz = Number.isFinite(hz) ? hz : 10;
    const sinirli = Math.max(1, Math.min(AZAMI_GONDERIM_HZ, temelHz));
    const aralikMs = Math.max(Math.ceil(1000 / AZAMI_GONDERIM_HZ), Math.ceil(1000 / sinirli));
    this.no.clear();
    this.gonderilen = 0;
    this.kabul = 0;
    this.reddedilen = 0;
    this.atlanan = 0;
    this.dusen = 0;
    this.sonHata = '';
    this.durmaNedeni = '';
    this.sifirGitti = null;
    this.kartYaniti = null;
    this.akis = { zamanlayici: setInterval(() => this.tik(eksenler), aralikMs) };
    this.tik(eksenler);
    this.degisti();
    return { tamam: true };
  }

  /** Kullanıcı bıraktı: akış durur, havadaki istekler bitince bir kez sıfır eksen gider. */
  birak(): Promise<void> {
    return this.durdur('', true);
  }

  /** Kullanıcının açık isteğiyle tek sıfır eksen (yalnız etkinlik sağlanıyorken; akışı durdurmaz). */
  async sifirGonder(): Promise<boolean> {
    const e = this.etkinlik();
    if (!e.etkin) {
      this.sifirGitti = false;
      this.sonHata = `Sıfır eksen gönderilmedi: ${e.neden}.`;
      this.degisti();
      return false;
    }
    const ok = await this.gonder(SIFIR_EKSEN);
    this.sifirGitti = ok;
    this.degisti();
    return ok;
  }

  private tik(eksenler: () => readonly number[]): void {
    if (this.akis === null) return;
    const e = this.etkinlik();
    if (!e.etkin) {
      void this.durdur(e.neden, false);
      return;
    }
    if (this.beklemede.size >= EN_COK_BEKLEYEN) {
      this.atlanan++;
      this.degisti();
      return;
    }
    const ham = eksenler();
    const a = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6; i++) a[i] = eksenDegeri(ham[i] ?? 0);
    void this.gonder(a);
  }

  private async durdur(neden: string, sifirGonderilsin = true): Promise<void> {
    const a = this.akis;
    if (a === null) return;
    clearInterval(a.zamanlayici);
    this.akis = null;
    this.durmaNedeni = neden;
    this.sifirlaniyor_ = true;
    this.degisti();
    try {
      await Promise.allSettled([...this.beklemede]);
      if (!sifirGonderilsin) {
        this.sifirGitti = null;
      } else {
        const e = this.etkinlik();
        if (e.etkin) {
          this.sifirGitti = await this.gonder(SIFIR_EKSEN);
        } else {
          this.sifirGitti = false;
          if (this.baglanti.bilgi.durum !== 'bagli') {
            this.sonHata = 'Bağlantı yok: sıfır eksen gönderilemedi; kartın son manual komutu geçerli kalmış olabilir.';
          } else if (this.sonHata === '') {
            this.sonHata = `Sıfır eksen gönderilmedi: ${e.neden}.`;
          }
        }
      }
    } finally {
      this.sifirlaniyor_ = false;
      this.degisti();
    }
  }

  private gonder(axes: readonly number[]): Promise<boolean> {
    const c = this.baglanti.son('calistirma/durum');
    const runId = c === undefined || c.yuk.run_id === '' ? null : c.yuk.run_id;
    const p = (async (): Promise<boolean> => {
      this.gonderilen++;
      try {
        const y = await this.baglanti.http.komut<{ komut_no: number }>('/yer_istasyonu/komut', {
          beklenen_run_id: runId,
          komut: ELLE_KOMUTU,
          parametreler: { [ELLE_ALANI]: [...axes] },
        });
        this.kabul++;
        this.no.add(y.komut_no);
        if (this.no.size > NO_SINIRI) {
          const ilk = this.no.keys().next().value;
          if (ilk !== undefined) this.no.delete(ilk);
        }
        let reddedildi = false;
        const ara = this.sonucArabellegi.get(y.komut_no);
        if (ara !== undefined) {
          this.sonucArabellegi.delete(y.komut_no);
          reddedildi = ara.sonuc === 'reddedildi';
          this.sonuc(y.komut_no, ara.sonuc, ara.hata_kodu);
        }
        const yerAra = this.yerOlayArabellegi.get(y.komut_no);
        if (yerAra !== undefined) {
          this.yerOlayArabellegi.delete(y.komut_no);
          for (const yo of yerAra) this.yerOlayiIsle(yo.tur, yo.ayrinti);
        }
        this.degisti();
        return !reddedildi;
      } catch (h) {
        this.reddedilen++;
        const kod = h instanceof A3Hatasi ? h.kod : 'ag_hatasi';
        this.sonHata = hataIletisi(kod, h instanceof Error ? h.message : null, h instanceof A3Hatasi ? h.ayrinti : null);
        if (this.akis !== null) void this.durdur(`gönderim hatası (${kod})`, !KALICI_RET_KODLARI.has(kod));
        this.degisti();
        return false;
      }
    })();
    this.beklemede.add(p);
    void p.finally(() => this.beklemede.delete(p));
    return p;
  }

  private sonuc(komutNo: number, sonuc: string, hataKodu: string | null): void {
    if (sonuc !== 'reddedildi') return;
    this.reddedilen++;
    this.sonHata = hataIletisi(hataKodu ?? 'bilinmiyor');
    this.no.delete(komutNo);
    void this.durdur(`sunucu komutu reddetti (${hataKodu ?? 'bilinmiyor'})`, false);
  }

  private yerOlayiIsle(tur: 'yer_istasyonu_komutu' | 'yer_istasyonu_yaniti', a: Record<string, unknown>): void {
    if (tur === 'yer_istasyonu_komutu' && typeof a.durum === 'string') {
      if (a.durum === 'emulator_dusurdu' || a.durum === 'kuyruk_tasti' || a.durum === 'bayat_yetki') this.dusen++;
      if (a.durum === 'oturum_yok') {
        this.sonHata = 'Kartla A1 oturumu yok: manual komutu karta gitmedi.';
        void this.durdur('A1 oturumu yok', false);
      }
      return;
    }
    if (tur === 'yer_istasyonu_yaniti' && typeof a.sonuc === 'string') {
      const v = a.veri !== null && typeof a.veri === 'object' && !Array.isArray(a.veri) ? (a.veri as Record<string, unknown>) : null;
      this.kartYaniti = {
        sonuc: a.sonuc,
        ack: v !== null && typeof v.ack === 'string' ? v.ack : null,
        reason: v !== null && typeof v.reason === 'number' && Number.isInteger(v.reason) ? v.reason : null,
      };
      if (a.sonuc === 'ret' || a.sonuc === 'desteklenmiyor') {
        void this.durdur(a.sonuc === 'ret' ? 'kart manual komutunu reddetti' : 'sunucu manual komutunu desteklemiyor', false);
      }
    }
  }

  private olay(o: OlayKaydi): void {
    if (o.kaynak_kayit) return;
    const a = o.ayrinti;
    if (a === null) return;
    if (o.tur === 'komut_sonucu') {
      const no = typeof a.komut_no === 'number' && Number.isInteger(a.komut_no) ? a.komut_no : null;
      if (no === null || typeof a.sonuc !== 'string') return;
      const hata = typeof a.hata_kodu === 'string' ? a.hata_kodu : null;
      if (this.no.has(no)) {
        this.sonuc(no, a.sonuc, hata);
        this.degisti();
      } else if (!o.gecmisten) {
        this.sonucArabellegi.set(no, { sonuc: a.sonuc, hata_kodu: hata });
        if (this.sonucArabellegi.size > NO_SINIRI) {
          const ilk = this.sonucArabellegi.keys().next().value;
          if (ilk !== undefined) this.sonucArabellegi.delete(ilk);
        }
      }
      return;
    }
    if ((o.tur !== 'yer_istasyonu_komutu' && o.tur !== 'yer_istasyonu_yaniti') || a.komut !== ELLE_KOMUTU) return;
    const no = typeof a.komut_no === 'number' && Number.isInteger(a.komut_no) ? a.komut_no : o.komut_no > 0 ? o.komut_no : null;
    if (no === null) return;
    if (this.no.has(no)) {
      this.yerOlayiIsle(o.tur, a);
      this.degisti();
    } else if (!o.gecmisten) {
      let liste = this.yerOlayArabellegi.get(no);
      if (liste === undefined) {
        liste = [];
        this.yerOlayArabellegi.set(no, liste);
        if (this.yerOlayArabellegi.size > NO_SINIRI) {
          const ilk = this.yerOlayArabellegi.keys().next().value;
          if (ilk !== undefined) this.yerOlayArabellegi.delete(ilk);
        }
      }
      liste.push({ tur: o.tur, ayrinti: a });
    }
  }
}
