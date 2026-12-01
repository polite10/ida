// Elle kumanda (`manual`) isteği: DOM'suz mantık (W5-gorev-yukleme, web tarafı).
//
// Komut ve alan adları kataloğundandır (`protocol/komutlar.json`: `manual`, `axes[6]` = gövde X, Y,
// Z, K, M, N; A4-K49; A3-K100). Bu modül YALNIZ `manual` komutunu `POST /yer_istasyonu/komut` ile
// gönderir; silahlandırma, acil durdurma ve öteki emniyet denetimlerinin hiçbirini atlamaz, hiçbirine
// de dokunmaz: itkinin üretilip üretilmemesi kartın ve çekirdeğin kapılarındadır.
//
//  - Etkinlik yalnız sunucunun bildirdiğinden çıkar (W5-K44): bağlantı, `calistirma/durum`
//    (koşuyor), `kart/durum.kip` (MANUAL; yalnız CANLI çerçeve, kayıttan gelen sayılmaz) ve sunucunun
//    komut listesinde `manual` bulunması. İyimser varsayım yoktur.
//  - Basış bağlamı: akış, başladığı çalıştırmaya (`run_id`), bağlantıya ve kart oturumuna bağlıdır.
//    Biri değişirse akış biter; yeni koşu taze kart durumu ve yeni basış ister. Bir basışın bütün
//    istekleri (sıfır dahil) basışın `run_id`'sini taşır: gecikmiş bir istek yeni koşuya uygulanamaz
//    (sunucu `beklenen_run_id` uyuşmazlığında reddeder).
//  - Tek gönderim kapısı: bütün `manual` gönderimleri (ilk istek, periyodik akış, bırakma sıfırı,
//    pekiştirme sıfırı, "sıfır eksen gönder" düğmesi) aynı hız sınırından (art arda iki gönderim
//    arası ≥ 50 ms, yani ≤ 20 Hz) ve aynı bekleyen istek bütçesinden (en çok iki istek havada)
//    geçer. Sıfır önceliklidir: havadaki akış istekleri iptal edilir, sıfır onları beklemez.
//    Tek istisna sayfanın kapanışıdır (`sayfaKapaniyor`): beklenecek zaman yoktur, tek sıfır hemen gider.
//  - Bırakma (kullanıcı bıraktı, sekme gizlendi, odak gitti, bölüm kapandı, kip değişti, kart verisi
//    bayatladı, izleme başladı, sunucu ya da kart reddetti): akış durur ve SIFIR EKSEN işi başlar.
//    Sıfır her isteğinde süre sınırlıdır, taşıma hatasında ve emülatör düşürmesinde yeniden denenir
//    (toplam `SIFIR_DENEME` kez), sonucu o isteğin komut numarasıyla izlenir. Kart kabul etmedikçe
//    "doğrulandı" sayılmaz; doğrulanamayan her durumda panel "sıfır komutu doğrulanmadı" yazar.
//    Kart kabulü yalnız karta ait açık sonuçtur: `kabul` + `ack = ACCEPTED` ve `reason` ≠ COALESCED.
//    Ağ geçidinin ezilen isteğe verdiği yerel `ACCEPTED` / `COALESCED` (`reason = 15`) sonucu ayrı
//    aşamadır (`ezildi`): sıfır karta ulaşmamıştır, doğrulanmadı sayılır (Sol akşam incelemesi, bulgu 3).
//  - Sıfırın bağlamı (bulgu 5): her sıfır gönderiminden HEMEN ÖNCE (ilk deneme, yeniden deneme,
//    pekiştirme, sayfa kapanışı) basışın kart oturumu ve bağlantı nesli denetlenir; biri değiştiyse
//    sıfır gönderilmez. Yeni oturumda bu basışın ekseni yoktur (çekirdek oturum sonunda bırakır);
//    gönderilen sıfır başka bir operatörün yeni oturumdaki eksenini sıfırlardı. Oturum BİLİNMİYORSA
//    (soket kopuk, çerçeve gelmedi) sıfır yine denenir: değiştiği bilinmeyen oturuma nötr komut.
//    Sunucunun reddedeceği bilinen durumda (canlı koşu yok, izleme, kip MANUAL değil, koşu değişti)
//    boşuna istek gönderilmez; neden açıkça yazılır.
//  - Emniyet kapıları (çekirdek denemesinden): sunucunun bildirdiği CANLI acil durdurma etkin olduğu
//    anda, kart silahsızlandığında ya da kip MANUAL dışına çıktığında akış SONLANIR ve kendiliğinden
//    SÜRMEZ: kullanıcı tuşu/işaretçiyi bırakıp yeniden basmalıdır (çekirdek acil bırakıldıktan sonraki
//    ilk `manual`'ı yeniden saklar; tutulan tuş itkiyi geri getirmesin diye). Bu durumlarda kart zaten
//    nötrdür; sıfır gönderilmez, neden yazılır. Elle kumanda yalnız kart silahlıyken ve acil durdurma
//    serbest bildirilmişken etkindir.
//  - Akış kesintisi: çekirdek 500 ms içinde yenilenmeyen ekseni bırakır. İki akış gönderimi arası
//    500 ms'yi aşarsa (arka plan sekmesinde zamanlayıcı kısılması, biriken istekler) akış "kesildi"
//    diye sonlandırılır; sessizce sürüyormuş gibi gösterilmez.
//  - Sıra güvencesi: sunucunun `manual` yuvası tektir ve en yeni istek geçerlidir. Bırakma anında
//    havada akış isteği varsa (iptal edilse de sunucuya sıfırdan sonra ulaşmış olabilir) ilk sıfırın
//    ardından bir pekiştirme sıfırı daha gönderilir; izlenen sonuç son sıfırınkidir.
//  - Akış istekleri kendiliğinden yinelenmez: bir akış isteği hata alırsa ya da kart reddederse akış
//    durur; yeniden başlatmak kullanıcının yeni basışıdır. Yinelenen yalnız sıfır eksendir (nötr komut).
//  - Her komut ayrı `KomutKaydi` üretmez: 20 Hz'de komut kaydı penceresini (acil durdurma sonucu
//    dahil) doldurur. Sayaçlar ve son hata bu sınıftadır; kartın yanıtı `yer_istasyonu_yaniti`
//    olayından okunur. Kayıttan yayınlanan olaylar (`kaynak_kayit`) hiçbir isteğe bağlanmaz.
//
// Bu modülün veremediği güvence: tarayıcı ya da makine çökerse, ağ tümüyle kesilirse son `manual`
// komutu kartta geçerli kalır; nötrleşme güvencesi o durumda çekirdeğin ve sunucunun işidir (web
// dışında; inceleme bulgusu 1'in açık kalan kısmı).

import type { A3Baglanti } from './baglanti';
import { kayittanMi } from './cerceve';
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
/**
 * `IDAW_REASON_COALESCED` (protocol/ida.xml, değer 15). Ağ geçidi, karta gitmeden daha yeni bir `manual`
 * isteğiyle ezilen isteğe yerel olarak `kabul` / `ACCEPTED` / `reason = 15` sonucu verir (A1-K61, K67).
 * Bu, isteğin karta ULAŞTIĞI anlamına gelmez: kartın kabulü sayılmaz.
 */
export const NEDEN_BIRLESTIRILDI = 15;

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
/** Art arda iki `manual` gönderimi arasındaki en kısa süre (ms): 20 Hz. */
export const EN_AZ_ARALIK_MS = 1000 / AZAMI_GONDERIM_HZ;
const EN_COK_BEKLEYEN = 2;
/**
 * `kart/durum` çerçevesi bu süreden eskiyse kip bayat sayılır (ms). Ölçülmüş değer değildir:
 * 10 Hz abonelikte yirmi çerçeve süresi; çerçeve gelmiyorsa (kart bağlantısı ya da sunucu) kip
 * "bilinmiyor"dur ve elle kumanda etkin olmaz.
 */
export const KIP_TAZELIK_MS = 2000;
/**
 * Çekirdek bu süre içinde yenilenmeyen `manual` eksenini bırakır (mimarın bildirdiği çekirdek davranışı:
 * 500 ms). İki akış gönderimi arası bunu aşarsa akış kesilmiş sayılır.
 */
export const AKIS_KOPMA_MS = 500;
/** Süre sınırları ve deneme sayıları: ölçülmüş değil, seçilmiş değerlerdir (yerel döngüde yanıt milisaniyeler sürer). */
export const AKIS_ISTEK_SURE_MS = 1000;
export const SIFIR_ISTEK_SURE_MS = 400;
/** Sıfır eksen için toplam gönderim denemesi (ilk + yeniden denemeler). */
export const SIFIR_DENEME = 3;
export const SIFIR_YENIDEN_MS = 150;
/** İlk sıfırdan sonra pekiştirme sıfırına kadar beklenen süre (ms). */
export const PEKISTIRME_MS = 150;
/** Son sıfırın 202'sinden sonra kartın kabulü bu sürede gelmezse "doğrulanmadı" (ms). */
export const SIFIR_DOGRULAMA_MS = 3000;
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
  /** Kartın bildirdiği silahlılık (1 silahlı, 0 silahsız, null bilinmiyor); verilmezse denetlenmez. */
  silahli?: number | null;
  /** Sunucunun CANLI bildirdiği acil durdurma: true etkin, false serbest, null bilinmiyor/bayat; verilmezse denetlenmez. */
  acilEtkin?: boolean | null;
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
  if (g.calisma === 'izleme') return { etkin: false, neden: 'kayıttan izleme sürüyor; canlı yer istasyonu komutları kapalıdır' };
  if (g.calisma !== 'kosuyor') return { etkin: false, neden: `çalıştırma "${g.calisma}"; elle kumanda yalnız çalıştırma koşarken etkindir` };
  if (g.kip === null) return { etkin: false, neden: 'kartın kipi bildirilmedi (bu koşu için canlı kart durumu yok ya da kip bilinmiyor)' };
  if (!g.kipTaze) return { etkin: false, neden: 'kartın durum çerçevesi bayat; kip doğrulanamıyor' };
  if (g.kip !== KIP_MANUAL) return { etkin: false, neden: `kart kipi ${g.kipAdi ?? g.kip}; yalnız MANUAL kipinde etkindir` };
  if (g.acilEtkin === true) return { etkin: false, neden: 'sunucu acil durdurmanın ETKİN olduğunu bildiriyor; acil bırakıldıktan sonra yeniden basmanız gerekir' };
  if (g.acilEtkin === null) return { etkin: false, neden: 'sunucu canlı acil durdurma durumunu bildirmedi (ya da çerçeve bayat); emniyet durumu doğrulanamıyor' };
  if (g.silahli !== undefined && g.silahli !== 1) return { etkin: false, neden: g.silahli === 0 ? 'kart silahsız; elle kumanda yalnız kart silahlıyken etkindir' : 'kartın silahlılığı bilinmiyor' };
  return { etkin: true, neden: '' };
}

export interface KartYaniti {
  /** `yer_istasyonu_yaniti.sonuc`. */
  sonuc: string;
  ack: string | null;
  reason: number | null;
}

/**
 * Sıfır eksen işinin aşaması (son gönderilen sıfıra göre):
 *  - `gonderilmedi`: sunucunun reddedeceği bilinen durum; istek gönderilmedi (neden `ayrinti`'da).
 *  - `kosu_yok`: sıfır gönderildi ama sunucu canlı koşu olmadığını bildirdi (koşu bitti, değişti ya da
 *    izleme başladı): o koşuda `manual` komutu artık uygulanmaz; yeniden denenmez.
 *  - `kuyrukta` → `sunucu_isledi` → `karta_iletildi` → `kart_kabul`: sunucunun ve kartın bildirdikleri.
 *  - `gonderilemedi`, `sunucu_reddetti`, `karta_ulasmadi`, `kart_reddetti`, `dogrulanmadi`: sıfır
 *    DOĞRULANMADI; kartın son `manual` komutu geçerli kalmış olabilir.
 *  - `ezildi`: ağ geçidi sıfırı karta göndermeden daha yeni bir `manual` isteğiyle birleştirdi
 *    (`ACCEPTED` / `COALESCED`). Kartın kabulü DEĞİLDİR; sıfır doğrulanmadı sayılır.
 */
export type SifirAsamasi =
  | 'yok'
  | 'gonderiliyor'
  | 'kuyrukta'
  | 'sunucu_isledi'
  | 'karta_iletildi'
  | 'kart_kabul'
  | 'gonderilmedi'
  | 'kosu_yok'
  | 'gonderilemedi'
  | 'sunucu_reddetti'
  | 'karta_ulasmadi'
  | 'kart_reddetti'
  | 'ezildi'
  | 'dogrulanmadi';

export interface SifirDurumu {
  asama: SifirAsamasi;
  /** Neden ya da hata; kullanıcıya gösterilir. */
  ayrinti: string;
  /** Bu işte yapılan gönderim denemesi sayısı. */
  deneme: number;
  /** Son gönderilen sıfırın sunucudaki komut numarası (202 alındıysa). */
  komut_no: number | null;
  /** İş sürüyor: gönderim, yeniden deneme, pekiştirme ya da kartın yanıtı bekleniyor. */
  suruyor: boolean;
  /** Kart sıfır ekseni kabul etti. */
  dogrulandi: boolean;
}

/** Sıfırın doğrulanmadığı (kartın son komutu geçerli kalmış olabileceği) nihai aşamalar. */
export const SIFIR_DOGRULANMADI: ReadonlySet<SifirAsamasi> = new Set(['gonderilemedi', 'sunucu_reddetti', 'karta_ulasmadi', 'kart_reddetti', 'ezildi', 'dogrulanmadi']);

export interface ElleDurumu {
  etkin: boolean;
  neden: string;
  /** Bu pencere şu an `manual` akışı gönderiyor (yerel olgu; aracın hareket ettiği anlamına gelmez). */
  gonderiyor: boolean;
  /** Sıfır eksen işi sürüyor. */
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
  sifir: SifirDurumu;
  kartYaniti: KartYaniti | null;
}

export interface KartBilgisi {
  kip: number | null;
  silahli: number | null;
  taze: boolean;
  /** Sunucunun canlı bildirdiği acil durdurma: true etkin, false serbest, null bilinmiyor ya da bayat. */
  acil: boolean | null;
}

const DURUM_ADLARI = (YUKLER.yuk_calistirma_durum.find((a) => a.ad === 'durum') as unknown as { degerler: Record<number, string> }).degerler;
const KIP_ADLARI = (YUKLER.yuk_calistirma_durum.find((a) => a.ad === 'kip') as unknown as { degerler: Record<number, string> }).degerler;
/** Aynı durumda sıfır eksenin de reddedileceği sunucu kodları: sıfır denenmez, neden yazılır. */
const KALICI_RET_KODLARI = new Set([
  'durum_uygun_degil',
  'izleme_etkin',
  'komut_listede_yok',
  'desteklenmiyor',
  'canli_calistirma_yok',
  'beklenen_durum_uyusmuyor',
  'gecersiz_durum',
  'tekrar_kipinde_yasak',
  'erisim_reddedildi',
]);
/** Sunucunun "bu koşu artık canlı değil" anlamına gelen ret kodları (koşu bitti, değişti, izleme başladı). */
const KOSU_YOK_KODLARI = new Set(['canli_calistirma_yok', 'izleme_etkin', 'beklenen_durum_uyusmuyor']);
/** Canlı koşu olmayan çalıştırma durumları: sunucu `manual` komutunu kabul etmez. */
const KOSU_YOK: ReadonlySet<string> = new Set(['bos', 'yuklendi', 'bitti', 'durduruldu', 'hata', 'izleme']);
const KARTA_GITMEYEN = new Set(['emulator_dusurdu', 'kuyruk_tasti', 'bayat_yetki']);

/** Bir basışın bağlamı: akış ve sıfırı bu değerlere bağlıdır (inceleme bulgusu 3). */
interface Basis {
  runId: string | null;
  baglantiNesli: number;
  /** A1 oturum anahtarı (`baglanti/durum`: oturum durumu, `sess`, açılış sayacı); bilinmiyorsa null. */
  oturum: string | null;
}

interface Akis {
  basis: Basis;
  aralikMs: number;
  eksenler: () => readonly number[];
  zamanlayici: ReturnType<typeof setTimeout> | null;
  /** Son akış gönderiminin anı; kesinti (> AKIS_KOPMA_MS) buna göre saptanır. */
  sonGonderim: number | null;
}

interface Havada {
  ctrl: AbortController;
  sifir: boolean;
  iptal: boolean;
  /** Süre sınırı ya da iptalde sözü hemen çözer (taşıma askıda kalsa da). */
  birak: (kod: string) => void;
}

type HamSonuc = { tamam: true; komut_no: number } | { tamam: false; kod: string; ileti: string };

interface SifirIsi {
  basis: Basis;
  asama: SifirAsamasi;
  ayrinti: string;
  deneme: number;
  /** Bu işte 202 almış sıfırların komut numaraları; sonuç yalnız `sonNo` için izlenir. */
  nolar: Set<number>;
  sonNo: number | null;
  /** İlk sıfırdan sonra bir pekiştirme sıfırı gönderilecek mi. */
  pekistir: boolean;
  /** İlk sıfır 202 aldı, pekiştirme sıfırı henüz gönderilmedi: iş kart kabul etse de bitmez. */
  pekistirmeBekliyor: boolean;
  /** Bu işte daha önce gönderilen bir sıfırı kart kabul etti (son sıfır doğrulanmasa da bilgi olarak yazılır). */
  oncekiKabul: boolean;
  suruyor: boolean;
  zamanlayicilar: Set<ReturnType<typeof setTimeout>>;
}

interface YerOlayi {
  tur: 'yer_istasyonu_komutu' | 'yer_istasyonu_yaniti';
  ayrinti: Record<string, unknown>;
}

const SIRA: Readonly<Partial<Record<SifirAsamasi, number>>> = { gonderiliyor: 0, kuyrukta: 1, sunucu_isledi: 2, karta_iletildi: 3, kart_kabul: 4 };

export class ElleKumandaIstegi {
  private calisma_: CalistirmaDurumAdi | null = null;
  private zamanKipi_: KipAdi | null = null;
  private runId_: string | null = null;
  private runBilindi = false;
  private kip_: number | null = null;
  private silahli_: number | null = null;
  private kipAni = Number.NEGATIVE_INFINITY;
  private acil_: boolean | null = null;
  private acilAni = Number.NEGATIVE_INFINITY;
  private oturum_: string | null = null;
  private baglantiNesli = 0;
  private bagliydi = false;
  private akis: Akis | null = null;
  private sifirIs: SifirIsi | null = null;
  /** Son basışın bağlamı ("sıfır eksen gönder" düğmesi ve sayfa kapanışı için). */
  private sonBasis: Basis | null = null;
  /**
   * Akış acil durdurma etkinken sonlandıysa: acil bırakıldığı anda TEK sıfır eksen gönderilecek basış
   * bağlamı. Acil etkinken gönderilen sıfırı çekirdek saklamaz; acilden sonraki ilk `manual` ise
   * saklanır. O ilk komutun sıfır olması, acil öncesi eksenin geri gelmesine karşı ek güvencedir
   * (çekirdek ekseni kendisi bırakıyorsa etkisizdir). Akışı yeniden BAŞLATMAZ.
   */
  private acilBorcu: Basis | null = null;
  private readonly havada = new Set<Havada>();
  private sonGonderimAni = Number.NEGATIVE_INFINITY;
  private readonly no = new Set<number>();
  private readonly sonucArabellegi = new Map<number, { sonuc: string; hata_kodu: string | null }>();
  private readonly yerOlayArabellegi = new Map<number, YerOlayi[]>();
  private readonly dinleyiciler = new Set<() => void>();
  private readonly kaldir: (() => void)[] = [];
  private kapali = false;
  private gonderilen = 0;
  private kabul = 0;
  private reddedilen = 0;
  private atlanan = 0;
  private dusen = 0;
  private sonHata = '';
  private durmaNedeni = '';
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
        if (kayittanMi(c)) return;
        this.calisma_ = c.gecersiz.includes('durum') ? null : ((DURUM_ADLARI[c.yuk.durum] ?? null) as CalistirmaDurumAdi | null);
        this.zamanKipi_ = c.gecersiz.includes('kip') ? null : ((KIP_ADLARI[c.yuk.kip] ?? null) as KipAdi | null);
        const run = c.yuk.run_id === '' ? null : c.yuk.run_id;
        if (!this.runBilindi || run !== this.runId_) {
          // Koşu değişti: önceki koşunun kart kipi yeni koşuya taşınmaz; taze kart durumu beklenir.
          this.runBilindi = true;
          this.runId_ = run;
          this.kartiUnut();
        }
        this.kosulDenetle();
        this.degisti();
      }),
    );
    this.kaldir.push(
      baglanti.abone(
        'kart/durum',
        (c) => {
          // Kayıttan izlemede yayınlanan kart durumu canlı kip değildir (A3-K112).
          if (kayittanMi(c)) return;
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
      baglanti.abone(
        'emniyet/girdiler',
        (c) => {
          // Yalnız CANLI çerçeve: kayıttaki acil durdurma durumu canlı kapı değildir.
          if (kayittanMi(c)) return;
          const y = c.yuk;
          const yetkili = c.gecersiz.includes('acil_durdurma') ? null : y.acil_durdurma;
          const kart = c.gecersiz.includes('kart_acil_durdurma') ? null : y.kart_acil_durdurma;
          // Yetkili (sim) ya da kartın geri okuması "basılı" diyorsa etkin; serbest sayılması için yetkili değer 0 olmalı.
          const onceki = this.acil_;
          this.acil_ = yetkili === 1 || kart === 1 ? true : yetkili === 0 ? false : null;
          this.acilAni = this.simdi();
          this.kosulDenetle();
          const borc = this.acilBorcu;
          if (onceki === true && this.acil_ === false && borc !== null) {
            // Acil bırakıldı: akış sürmez; yalnız tek sıfır eksen gider (nötr komut).
            this.acilBorcu = null;
            if (this.akis === null && this.baglamNedeni(borc) === null) this.sifirBaslat(borc, null, false);
          }
          this.degisti();
        },
        10,
        () => {
          this.acil_ = null;
          this.acilAni = Number.NEGATIVE_INFINITY;
          this.kosulDenetle();
          this.degisti();
        },
      ),
    );
    this.kaldir.push(
      baglanti.abone(
        'baglanti/durum',
        (c) => {
          if (kayittanMi(c)) return;
          const anahtar = `${c.yuk.a1_oturum}:${c.yuk.sess}:${c.yuk.acilis_sayaci}`;
          if (this.oturum_ !== null && anahtar !== this.oturum_) {
            // Kart oturumu değişti (yeniden el sıkışma, kart açılışı): eski oturumun kipi geçersiz.
            this.kartiUnut();
          }
          this.oturum_ = anahtar;
          if (this.akis !== null && this.akis.basis.oturum === null) this.akis.basis.oturum = anahtar;
          this.kosulDenetle();
          this.degisti();
        },
        10,
      ),
    );
    this.kaldir.push(
      baglanti.durumDinle((b) => {
        const bagli = b.durum === 'bagli';
        if (bagli && !this.bagliydi) this.baglantiNesli++;
        if (!bagli && this.bagliydi) {
          // WebSocket koptu: akış durur. Sıfır yine de HTTP'den denenir (HTTP ulaşabiliyor olabilir).
          if (this.akis !== null) this.durdur('bağlantı koptu');
          this.calisma_ = null;
          this.zamanKipi_ = null;
          this.runBilindi = false;
          this.runId_ = null;
          this.oturum_ = null;
          this.kartiUnut();
        }
        this.bagliydi = bagli;
        this.degisti();
      }),
    );
    this.kaldir.push(baglanti.olaylar((o) => this.olay(o)));
  }

  kapat(): void {
    this.kapali = true;
    if (this.akis?.zamanlayici != null) clearTimeout(this.akis.zamanlayici);
    this.akis = null;
    this.sifirIsiniBirak();
    for (const h of [...this.havada]) this.iptalEt(h);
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

  private kartiUnut(): void {
    this.kip_ = null;
    this.silahli_ = null;
    this.kipAni = Number.NEGATIVE_INFINITY;
    this.acil_ = null;
    this.acilAni = Number.NEGATIVE_INFINITY;
  }

  /** Akış sürerken basış bağlamı ya da etkinlik bozulduysa akışı durdurur (sıfır işi başlar). */
  private kosulDenetle(): void {
    const a = this.akis;
    if (a === null) return;
    const neden = this.baglamNedeni(a.basis) ?? (this.etkinlik().etkin ? null : this.etkinlik().neden);
    if (neden !== null) this.durdur(neden);
  }

  /** Basış bağlamı hâlâ geçerli mi; değilse neden. */
  private baglamNedeni(b: Basis): string | null {
    if (this.runBilindi && this.runId_ !== b.runId) return 'çalıştırma değişti (basış başka bir koşuda başlamıştı)';
    if (this.baglantiNesli !== b.baglantiNesli) return 'sunucu bağlantısı yeniden kuruldu (basış önceki bağlantıda başlamıştı)';
    if (b.oturum !== null && this.oturum_ !== null && this.oturum_ !== b.oturum) return 'kart oturumu değişti (basış önceki oturumda başlamıştı)';
    return null;
  }

  /**
   * Sıfır eksenin gönderilmeyeceği bağlam değişikliği (bulgu 5); yoksa null. Her sıfır gönderiminden
   * hemen önce çağrılır. Bağlantı nesli değiştiyse arada oturumun aynı kaldığı doğrulanamaz; oturum
   * anahtarı değiştiyse basışın ekseni yeni oturumda yoktur. İki durumda da eski basışın sıfırı
   * gönderilmez. Oturum bilinmiyorsa (null) engel sayılmaz.
   */
  private sifirBaglamEngeli(b: Basis): string | null {
    if (this.baglantiNesli !== b.baglantiNesli) {
      return 'sunucu bağlantısı basıştan sonra yeniden kuruldu: kart oturumunun aynı kaldığı doğrulanamıyor, eski basışın sıfırı gönderilmez (çekirdek, oturum sonunda ve 500 ms yenilenmeyen ekseni bırakır)';
    }
    if (b.oturum !== null && this.oturum_ !== null && this.oturum_ !== b.oturum) {
      return 'kart oturumu değişti (basış önceki oturumda başlamıştı): yeni oturumda bu basışın ekseni yoktur, eski basışın sıfırı gönderilmez';
    }
    return null;
  }

  /** Sunucunun son bildirdiği çalıştırma durumu; hiç gelmediyse null. */
  calismaDurumu(): CalistirmaDurumAdi | null {
    return this.calisma_;
  }

  kart(): KartBilgisi {
    const simdi = this.simdi();
    return { kip: this.kip_, silahli: this.silahli_, taze: simdi - this.kipAni < KIP_TAZELIK_MS, acil: simdi - this.acilAni < KIP_TAZELIK_MS ? this.acil_ : null };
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
      silahli: k.silahli,
      acilEtkin: k.acil,
    });
  }

  durum(): ElleDurumu {
    const e = this.etkinlik();
    const s = this.sifirIs;
    return {
      etkin: e.etkin,
      neden: e.neden,
      gonderiyor: this.akis !== null,
      sifirlaniyor: s !== null && s.suruyor,
      gonderilen: this.gonderilen,
      kabul: this.kabul,
      reddedilen: this.reddedilen,
      atlanan: this.atlanan,
      dusen: this.dusen,
      sonHata: this.sonHata,
      durmaNedeni: this.durmaNedeni,
      sifir:
        s === null
          ? { asama: 'yok', ayrinti: '', deneme: 0, komut_no: null, suruyor: false, dogrulandi: false }
          : { asama: s.asama, ayrinti: s.ayrinti, deneme: s.deneme, komut_no: s.sonNo, suruyor: s.suruyor, dogrulandi: s.asama === 'kart_kabul' && !s.suruyor },
      kartYaniti: this.kartYaniti,
    };
  }

  /**
   * Akışı başlatır (ilk istek hız kapısı izin verir vermez gider). `eksenler` her gönderimde çağrılır;
   * böylece kaydırıcı değişimi basılıyken de uygulanır. Etkin değilse hiçbir şey gönderilmez ve neden
   * döner. Süren bir sıfır işi varsa yeni basış onun yerine geçer (yeni basışın bırakılması yeni sıfır
   * işini başlatır).
   */
  ac(eksenler: () => readonly number[], hz: number = 10): { tamam: true } | { tamam: false; neden: string } {
    if (this.kapali) return { tamam: false, neden: 'elle kumanda kapatıldı' };
    if (this.akis !== null) return { tamam: true };
    const e = this.etkinlik();
    if (!e.etkin) return { tamam: false, neden: e.neden };
    if (!this.runBilindi) return { tamam: false, neden: 'sunucudan çalıştırma kimliği henüz gelmedi' };
    const temelHz = Number.isFinite(hz) ? hz : 10;
    const sinirli = Math.max(1, Math.min(AZAMI_GONDERIM_HZ, temelHz));
    const aralikMs = Math.max(EN_AZ_ARALIK_MS, Math.ceil(1000 / sinirli));
    this.sifirIsiniBirak();
    this.sifirIs = null;
    this.acilBorcu = null;
    this.no.clear();
    this.gonderilen = 0;
    this.kabul = 0;
    this.reddedilen = 0;
    this.atlanan = 0;
    this.dusen = 0;
    this.sonHata = '';
    this.durmaNedeni = '';
    this.kartYaniti = null;
    const basis: Basis = { runId: this.runId_, baglantiNesli: this.baglantiNesli, oturum: this.oturum_ };
    this.sonBasis = basis;
    const a: Akis = { basis, aralikMs, eksenler, zamanlayici: null, sonGonderim: null };
    this.akis = a;
    this.akisPlanla(a, 0);
    this.degisti();
    return { tamam: true };
  }

  /** Kullanıcı bıraktı (ya da odak, görünürlük, bölüm kapanışı): akış durur, sıfır eksen işi hemen başlar. */
  birak(): void {
    this.durdur('');
  }

  /**
   * Kullanıcının açık isteğiyle sıfır eksen: akış açıksa durdurur. Aynı sıfır işinden (hız kapısı,
   * süre sınırı, yeniden deneme, sonuç izleme) geçer. Sunucunun reddedeceği durumda gönderilmez.
   */
  sifirGonder(): void {
    if (this.kapali) return;
    if (this.akis !== null) {
      this.durdur('kullanıcı sıfır eksen istedi');
      return;
    }
    const basis: Basis = this.sonBasis !== null && this.baglamNedeni(this.sonBasis) === null ? this.sonBasis : { runId: this.runId_, baglantiNesli: this.baglantiNesli, oturum: this.oturum_ };
    this.sonBasis = basis;
    this.sifirBaslat(basis, null, this.havada.size > 0);
  }

  /**
   * Sayfa kapanıyor (`pagehide`): akış durur ve TEK sıfır eksen `fetch` `keepalive` ile hemen
   * gönderilir; sonucu beklenemez. Yalnız bu pencere bu koşuda `manual` göndermişse (akış açık ya da
   * son sıfır doğrulanmamış) çalışır. Hız kapısının tek istisnasıdır: beklenecek zaman yoktur.
   */
  sayfaKapaniyor(): void {
    if (this.kapali) return;
    const a = this.akis;
    const s = this.sifirIs;
    const gerekli = a !== null || (s !== null && s.asama !== 'kart_kabul' && s.asama !== 'gonderilmedi' && s.asama !== 'kosu_yok' && s.asama !== 'yok');
    if (a !== null) {
      if (a.zamanlayici !== null) clearTimeout(a.zamanlayici);
      this.akis = null;
      this.durmaNedeni = 'sayfa kapanıyor';
    }
    this.sifirIsiniBirak();
    const basis = a?.basis ?? s?.basis ?? this.sonBasis;
    if (!gerekli || basis === null || basis === undefined) return;
    for (const h of [...this.havada]) if (!h.sifir) this.iptalEt(h);
    if (!this.baglanti.http.istemciVar()) return; // bu pencere hiç komut göndermemiş: sıfırlanacak bir şey yok
    // Bulgu 5: basışın oturumu ya da bağlantı nesli değiştiyse kapanış sıfırı da gönderilmez.
    const baglam = this.sifirBaglamEngeli(basis);
    if (baglam !== null) {
      this.sifirIs = { basis, asama: 'gonderilmedi', ayrinti: baglam, deneme: 0, nolar: new Set(), sonNo: null, pekistir: false, pekistirmeBekliyor: false, oncekiKabul: false, suruyor: false, zamanlayicilar: new Set() };
      this.degisti();
      return;
    }
    this.sifirIs = { basis, asama: 'gonderiliyor', ayrinti: 'sayfa kapanırken son sıfır denemesi (keepalive); sonucu izlenemez', deneme: 1, nolar: new Set(), sonNo: null, pekistir: false, pekistirmeBekliyor: false, oncekiKabul: false, suruyor: false, zamanlayicilar: new Set() };
    void this.ham(SIFIR_EKSEN, basis.runId, true, SIFIR_ISTEK_SURE_MS, true).soz;
    this.degisti();
  }

  // ---------------------------------------------------------------- tek gönderim kapısı

  /** Hız kapısı: bir sonraki gönderime kadar beklenmesi gereken süre (ms); 0 = şimdi gönderilebilir. */
  private kapiBeklemesi(): number {
    return Math.max(0, EN_AZ_ARALIK_MS - (this.simdi() - this.sonGonderimAni));
  }

  private iptalEt(h: Havada): void {
    if (!this.havada.has(h)) return;
    h.iptal = true;
    this.havada.delete(h);
    try {
      h.ctrl.abort();
    } catch {
      /* iptal desteklenmiyorsa söz yine de aşağıda çözülür */
    }
    h.birak('iptal');
  }

  /**
   * Tek taşıma noktası: bütün `manual` istekleri buradan geçer. Çağıran hız kapısını ve bütçeyi
   * denetlemiş olmalıdır. Süre sınırında istek iptal edilir ve söz "zaman_asimi" ile çözülür
   * (taşıma askıda kalsa da); hiçbir koşulda reddetmez.
   */
  private ham(axes: readonly number[], runId: string | null, sifir: boolean, sureMs: number, keepalive = false): { soz: Promise<HamSonuc>; kayit: Havada } {
    let coz!: (r: HamSonuc) => void;
    const soz = new Promise<HamSonuc>((c) => {
      coz = c;
    });
    let bitti = false;
    const ctrl = new AbortController();
    const kayit: Havada = {
      ctrl,
      sifir,
      iptal: false,
      birak: (kod) => {
        if (bitti) return;
        bitti = true;
        clearTimeout(z);
        this.havada.delete(kayit);
        coz({ tamam: false, kod, ileti: kod === 'iptal' ? 'istek iptal edildi' : hataIletisi(kod) });
      },
    };
    const z = setTimeout(() => {
      if (bitti) return;
      try {
        ctrl.abort();
      } catch {
        /* yok say */
      }
      kayit.birak('zaman_asimi');
    }, sureMs);
    this.havada.add(kayit);
    this.sonGonderimAni = this.simdi();
    this.gonderilen++;
    const secenek = keepalive ? { signal: ctrl.signal, keepalive: true } : { signal: ctrl.signal };
    this.baglanti.http
      .komut<{ komut_no: number }>('/yer_istasyonu/komut', { beklenen_run_id: runId, komut: ELLE_KOMUTU, parametreler: { [ELLE_ALANI]: [...axes] } }, secenek)
      .then(
        (y) => {
          if (bitti) return;
          bitti = true;
          clearTimeout(z);
          this.havada.delete(kayit);
          if (typeof y?.komut_no === 'number') coz({ tamam: true, komut_no: y.komut_no });
          else coz({ tamam: false, kod: 'yanit_cozulemedi', ileti: hataIletisi('yanit_cozulemedi') });
        },
        (h: unknown) => {
          if (bitti) return;
          bitti = true;
          clearTimeout(z);
          this.havada.delete(kayit);
          const kod = h instanceof A3Hatasi ? h.kod : 'ag_hatasi';
          coz({ tamam: false, kod, ileti: hataIletisi(kod, h instanceof Error ? h.message : null, h instanceof A3Hatasi ? h.ayrinti : null) });
        },
      );
    return { soz, kayit };
  }

  // ---------------------------------------------------------------- akış

  private akisPlanla(a: Akis, gecikmeMs: number): void {
    if (this.akis !== a) return;
    a.zamanlayici = setTimeout(() => {
      a.zamanlayici = null;
      this.tik(a);
    }, Math.max(0, gecikmeMs));
  }

  private tik(a: Akis): void {
    if (this.akis !== a) return;
    const neden = this.baglamNedeni(a.basis) ?? (this.etkinlik().etkin ? null : this.etkinlik().neden);
    if (neden !== null) {
      this.durdur(neden);
      return;
    }
    // Kesinti: çekirdek AKIS_KOPMA_MS içinde yenilenmeyen ekseni bırakır. Zamanlayıcı kısıldıysa (arka
    // plan sekmesi) ya da istekler biriktiyse akış sessizce sürüyormuş gibi gösterilmez: sonlandırılır.
    if (a.sonGonderim !== null && this.simdi() - a.sonGonderim > AKIS_KOPMA_MS) {
      const ms = Math.round(this.simdi() - a.sonGonderim);
      this.durdur(`akış kesildi: iki gönderim arası ${ms} ms oldu (sınır ${AKIS_KOPMA_MS} ms; zamanlayıcı kısılmış ya da istekler birikmiş olabilir). Kart bu sürede yenilenmeyen ekseni bırakır; yeniden basın`);
      return;
    }
    const bekle = this.kapiBeklemesi();
    if (bekle > 0) {
      this.akisPlanla(a, bekle);
      return;
    }
    if (this.havada.size >= EN_COK_BEKLEYEN) {
      // Bütçe dolu: bu gönderim atlanır (kuyruk büyümez).
      this.atlanan++;
      this.akisPlanla(a, a.aralikMs);
      this.degisti();
      return;
    }
    const ham = a.eksenler();
    const axes = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6; i++) axes[i] = eksenDegeri(ham[i] ?? 0);
    const { soz } = this.ham(axes, a.basis.runId, false, AKIS_ISTEK_SURE_MS);
    a.sonGonderim = this.simdi();
    void soz.then((r) => this.akisSonucu(a, r));
    this.akisPlanla(a, a.aralikMs);
  }

  private akisSonucu(a: Akis, r: HamSonuc): void {
    if (this.kapali) return;
    if (r.tamam) {
      this.kabul++;
      this.noEkle(r.komut_no);
      const ara = this.sonucArabellegi.get(r.komut_no);
      if (ara !== undefined) {
        this.sonucArabellegi.delete(r.komut_no);
        this.akisKomutSonucu(r.komut_no, ara.sonuc, ara.hata_kodu);
      }
      const yerAra = this.yerOlayArabellegi.get(r.komut_no);
      if (yerAra !== undefined) {
        this.yerOlayArabellegi.delete(r.komut_no);
        for (const yo of yerAra) this.akisYerOlayi(yo.tur, yo.ayrinti);
      }
      this.degisti();
      return;
    }
    if (r.kod === 'iptal') return; // bırakma sırasında iptal edildi: sıfır işi sürüyor
    this.reddedilen++;
    this.sonHata = r.ileti;
    if (this.akis === a) {
      this.durdur(`gönderim hatası (${r.kod})`, KALICI_RET_KODLARI.has(r.kod) ? `sunucu manual komutunu reddetti (${r.kod}): ${r.ileti}` : null);
    }
    this.degisti();
  }

  private noEkle(no: number): void {
    this.no.add(no);
    if (this.no.size > NO_SINIRI) {
      const ilk = this.no.keys().next().value;
      if (ilk !== undefined) this.no.delete(ilk);
    }
  }

  /**
   * Akışı durdurur ve sıfır eksen işini başlatır. `kaliciEngel`: sunucunun aynı durumda sıfırı da
   * reddedeceği biliniyorsa nedeni (sıfır gönderilmez, panel bunu yazar).
   */
  private durdur(neden: string, kaliciEngel: string | null = null): void {
    const a = this.akis;
    if (a === null) return;
    if (a.zamanlayici !== null) clearTimeout(a.zamanlayici);
    this.akis = null;
    this.durmaNedeni = neden;
    // Akıştan çıkışta her zaman pekiştirme sıfırı da gönderilir: iptal edilen ya da süresi dolan bir
    // akış isteği sunucuya ilk sıfırdan sonra ulaşmış olabilir.
    this.sifirBaslat(a.basis, kaliciEngel, true);
    this.degisti();
  }

  // ---------------------------------------------------------------- sıfır eksen işi

  private sifirIsiniBirak(): void {
    const s = this.sifirIs;
    if (s === null) return;
    for (const z of s.zamanlayicilar) clearTimeout(z);
    s.zamanlayicilar.clear();
    s.suruyor = false;
  }

  private sifirZamanla(s: SifirIsi, ms: number, f: () => void): void {
    const z = setTimeout(() => {
      s.zamanlayicilar.delete(z);
      if (this.sifirIs === s && !this.kapali) f();
    }, Math.max(0, ms));
    s.zamanlayicilar.add(z);
  }

  /** Sunucunun sıfır ekseni reddedeceği BİLİNEN durum; yoksa null (bilinmeyen durumda sıfır denenir). */
  private sifirEngeli(b: Basis): string | null {
    const baglam = this.sifirBaglamEngeli(b);
    if (baglam !== null) return baglam;
    const kat = this.katalogda();
    if (kat === false) return `sunucunun yer istasyonu listesinde ${ELLE_KOMUTU} yok`;
    if (this.calisma_ !== null && KOSU_YOK.has(this.calisma_)) {
      return this.calisma_ === 'izleme' ? 'kayıttan izleme sürüyor; sunucu canlı komutları reddeder (izleme_etkin)' : `canlı koşu yok (çalıştırma "${this.calisma_}"); sunucu manual komutunu kabul etmez`;
    }
    if (this.runBilindi && this.runId_ !== b.runId) return 'basışın çalıştırması bitti ya da değişti; eski koşuya komut gönderilmez (sunucu reddeder)';
    if (this.zamanKipi_ !== null && TEKRAR_KIPLERI.has(this.zamanKipi_)) return `tekrar oynatma kipi (${this.zamanKipi_}); sunucu canlı komutları reddeder`;
    const k = this.kart();
    if (k.kip !== null && k.taze && k.kip !== KIP_MANUAL) return `kart kipi ${this.kipAdi(k.kip) ?? k.kip} (MANUAL değil); kart bu kipte manual komutunu reddeder`;
    // Acil durdurma etkinken ve silahsızken çekirdek saklı manual eksenlerini bırakır: kart zaten nötrdür.
    if (k.acil === true) return 'sunucu acil durdurmanın etkin olduğunu bildiriyor: kart nötrdür ve acil sırasında gelen ekseni saklamaz; sıfır eksen acil bırakıldığı anda bir kez gönderilecek. Akış kendiliğinden sürmez; yeniden basmanız gerekir';
    if (k.silahli === 0 && k.taze) return 'kart silahsız: itki üretilmez ve kart saklı manual eksenlerini bıraktı, sıfır gerekmez';
    return null;
  }

  private sifirBaslat(basis: Basis, kaliciEngel: string | null, pekistir: boolean): void {
    this.sifirIsiniBirak();
    // Sıfır önceliklidir: havadaki akış istekleri beklenmez, iptal edilir (bütçe boşalır).
    for (const h of [...this.havada]) if (!h.sifir) this.iptalEt(h);
    const s: SifirIsi = { basis, asama: 'gonderiliyor', ayrinti: '', deneme: 0, nolar: new Set(), sonNo: null, pekistir, pekistirmeBekliyor: false, oncekiKabul: false, suruyor: true, zamanlayicilar: new Set() };
    this.sifirIs = s;
    const engel = kaliciEngel ?? this.sifirEngeli(basis);
    if (engel !== null && kaliciEngel === null && this.kart().acil === true) this.acilBorcu = basis;
    if (engel !== null) {
      s.asama = 'gonderilmedi';
      s.ayrinti = engel;
      s.suruyor = false;
      return;
    }
    this.sifirDene(s);
  }

  private sifirBitir(s: SifirIsi, asama: SifirAsamasi, ayrinti: string): void {
    if (this.sifirIs !== s) return;
    for (const z of s.zamanlayicilar) clearTimeout(z);
    s.zamanlayicilar.clear();
    s.asama = asama;
    s.ayrinti = SIFIR_DOGRULANMADI.has(asama) && s.oncekiKabul ? `${ayrinti}; bu işte önceki sıfırı kart kabul etmişti, pekiştirme sıfırı doğrulanmadı` : ayrinti;
    s.suruyor = false;
    s.pekistirmeBekliyor = false;
    this.degisti();
  }

  /** Bir sıfır gönderimi (ilk, yeniden deneme ya da pekiştirme); hız kapısından ve bütçeden geçer. */
  private sifirDene(s: SifirIsi): void {
    if (this.sifirIs !== s || this.kapali) return;
    const bekle = this.kapiBeklemesi();
    if (bekle > 0) {
      this.sifirZamanla(s, bekle, () => this.sifirDene(s));
      return;
    }
    // Bütçe: akış istekleri iptal edildi; önceki sıfır denemesi sonuçlanmadan yenisi başlamaz.
    if (this.havada.size >= EN_COK_BEKLEYEN) {
      this.sifirZamanla(s, EN_AZ_ARALIK_MS, () => this.sifirDene(s));
      return;
    }
    // Bulgu 5: gönderimden hemen önce (zamanlayıcıdan gelen ilk deneme, yeniden deneme ve pekiştirme
    // dahil) basışın kart oturumu ve bağlantı nesli denetlenir; değiştiyse bu sıfır gönderilmez.
    const baglam = this.sifirBaglamEngeli(s.basis);
    if (baglam !== null) {
      if (s.deneme === 0) this.sifirBitir(s, 'gonderilmedi', baglam);
      else if (s.asama === 'kart_kabul') this.sifirBitir(s, 'gonderilmedi', `${baglam} (bu işte önceki sıfırı kart kabul etmişti; pekiştirme sıfırı gönderilmedi)`);
      // Önceki denemeler doğrulanmadı ve yenisi gönderilmiyor: "gönderilmedi" diye hafifletilmez. Geç gelen
      // kart yanıtı (önceki sıfırın komut numarasıyla) bu sonucu düzeltebilir.
      else this.sifirBitir(s, 'dogrulanmadi', `bu işte gönderilen ${s.deneme} sıfır denemesi doğrulanmadı ve yenisi gönderilmedi: ${baglam}`);
      return;
    }
    s.deneme++;
    if (s.asama === 'kart_kabul') s.oncekiKabul = true;
    s.pekistirmeBekliyor = false;
    s.sonNo = null;
    s.asama = 'gonderiliyor';
    this.degisti();
    const { soz } = this.ham(SIFIR_EKSEN, s.basis.runId, true, SIFIR_ISTEK_SURE_MS);
    void soz.then((r) => this.sifirYaniti(s, r));
  }

  private sifirYaniti(s: SifirIsi, r: HamSonuc): void {
    if (this.sifirIs !== s || this.kapali) return;
    if (!r.tamam) {
      this.reddedilen++;
      if (KOSU_YOK_KODLARI.has(r.kod)) {
        // Koşu sıfır yoldayken bitti/değişti: o koşuda manual komutu artık uygulanmaz.
        this.sifirBitir(s, 'kosu_yok', `sunucu canlı koşu olmadığını bildirdi (${r.kod}): ${r.ileti}`);
        return;
      }
      if (KALICI_RET_KODLARI.has(r.kod) || r.kod === 'gecersiz_istek' || r.kod === 'gecersiz_deger') {
        this.sifirBitir(s, 'sunucu_reddetti', `${r.ileti} (${r.kod})`);
        return;
      }
      if (s.deneme < SIFIR_DENEME) {
        s.ayrinti = `${s.deneme}. deneme başarısız (${r.kod}); yeniden deneniyor`;
        this.degisti();
        this.sifirZamanla(s, SIFIR_YENIDEN_MS, () => this.sifirDene(s));
        return;
      }
      this.sifirBitir(s, 'gonderilemedi', `${s.deneme} denemede gönderilemedi; son hata: ${r.ileti} (${r.kod})`);
      return;
    }
    this.kabul++;
    s.nolar.add(r.komut_no);
    s.sonNo = r.komut_no;
    s.asama = 'kuyrukta';
    s.ayrinti = '';
    if (s.pekistir) {
      // Akıştan çıkış: sunucuya bu sıfırdan sonra bir akış isteği ulaşmış olabilir. Sunucunun manual
      // yuvası tektir ve en yeni istek geçerlidir; bir sıfır daha gönderilir, izlenen sonuç onunkidir.
      s.pekistir = false;
      s.pekistirmeBekliyor = true;
    }
    // Olaylar 202'den önce gelmiş olabilir.
    const ara = this.sonucArabellegi.get(r.komut_no);
    if (ara !== undefined) {
      this.sonucArabellegi.delete(r.komut_no);
      this.sifirKomutSonucu(s, ara.sonuc, ara.hata_kodu);
    }
    const yerAra = this.yerOlayArabellegi.get(r.komut_no);
    if (yerAra !== undefined) {
      this.yerOlayArabellegi.delete(r.komut_no);
      for (const yo of yerAra) this.sifirYerOlayi(s, yo.tur, yo.ayrinti);
    }
    if (this.sifirIs !== s || !s.suruyor) return;
    // Olay yolu yeniden deneme planladıysa (emülatör düşürdü) burada ikinci bir zamanlayıcı kurulmaz.
    if (s.sonNo === r.komut_no && s.zamanlayicilar.size === 0) {
      if (s.pekistirmeBekliyor) this.sifirZamanla(s, PEKISTIRME_MS, () => this.sifirDene(s));
      else this.sifirZamanla(s, SIFIR_DOGRULAMA_MS, () => this.sifirSuresiDoldu(s));
    }
    this.degisti();
  }

  private sifirSuresiDoldu(s: SifirIsi): void {
    if (s.asama === 'kart_kabul') return;
    const nerede =
      s.asama === 'karta_iletildi'
        ? 'karta iletildi ama kart yanıt vermedi'
        : s.asama === 'sunucu_isledi'
          ? 'sunucu işledi ama karta iletildiği bildirilmedi'
          : this.calisma_ === 'duraklatildi'
            ? 'çalıştırma duraklatılmış: sıfır komutu sunucuda kuyrukta, çalıştırma sürdürülünce işlenir'
            : 'sunucu kuyruğa aldı ama işlediğini bildirmedi';
    this.sifirBitir(s, 'dogrulanmadi', `${nerede} (${SIFIR_DOGRULAMA_MS / 1000} s beklendi)`);
  }

  private sifirIlerle(s: SifirIsi, asama: SifirAsamasi): void {
    // Geç gelen olay "doğrulanmadı" sonucunu düzeltebilir; öteki nihai sonuçlar değişmez.
    if (!s.suruyor && s.asama !== 'dogrulanmadi') return;
    const onceki = s.asama === 'dogrulanmadi' ? -1 : (SIRA[s.asama] ?? -1);
    if ((SIRA[asama] ?? -1) <= onceki) return;
    if (asama === 'kart_kabul' && !s.pekistirmeBekliyor) {
      this.sifirBitir(s, 'kart_kabul', '');
      return;
    }
    if (s.suruyor) {
      s.asama = asama;
      this.degisti();
    }
  }

  private sifirKomutSonucu(s: SifirIsi, sonuc: string, hataKodu: string | null): void {
    if (sonuc === 'uygulandi') this.sifirIlerle(s, 'sunucu_isledi');
    else if (sonuc === 'reddedildi' && (s.suruyor || s.asama === 'dogrulanmadi')) {
      this.reddedilen++;
      const kod = hataKodu ?? 'bilinmiyor';
      if (KOSU_YOK_KODLARI.has(kod)) this.sifirBitir(s, 'kosu_yok', `sunucu canlı koşu olmadığını bildirdi (${kod}): ${hataIletisi(kod)}`);
      else this.sifirBitir(s, 'sunucu_reddetti', `${hataIletisi(kod)} (${kod})`);
    }
  }

  private sifirYerOlayi(s: SifirIsi, tur: 'yer_istasyonu_komutu' | 'yer_istasyonu_yaniti', a: Record<string, unknown>): void {
    if (tur === 'yer_istasyonu_komutu' && typeof a.durum === 'string') {
      if (a.durum === 'karta_iletildi') this.sifirIlerle(s, 'karta_iletildi');
      else if (a.durum === 'emulatore_verildi') this.sifirIlerle(s, 'sunucu_isledi');
      else if (KARTA_GITMEYEN.has(a.durum)) {
        this.dusen++;
        if (!s.suruyor) return;
        if (s.deneme < SIFIR_DENEME) {
          // Bağlantı emülatörü sıfırı düşürdü: sıfır nötr komuttur, yeniden gönderilir.
          for (const z of s.zamanlayicilar) clearTimeout(z);
          s.zamanlayicilar.clear();
          s.ayrinti = `${s.deneme}. deneme karta ulaşmadı (${a.durum}); yeniden deneniyor`;
          this.degisti();
          this.sifirZamanla(s, SIFIR_YENIDEN_MS, () => this.sifirDene(s));
        } else {
          this.sifirBitir(s, 'karta_ulasmadi', `${s.deneme} denemede karta ulaşmadı (son: ${a.durum})`);
        }
      } else if (a.durum === 'oturum_yok' && s.suruyor) {
        this.sifirBitir(s, 'karta_ulasmadi', 'kartla A1 oturumu yok: sıfır komutu karta gitmedi');
      }
      return;
    }
    if (tur === 'yer_istasyonu_yaniti' && typeof a.sonuc === 'string') {
      const v = a.veri !== null && typeof a.veri === 'object' && !Array.isArray(a.veri) ? (a.veri as Record<string, unknown>) : null;
      const ack = v !== null && typeof v.ack === 'string' ? v.ack : null;
      const reason = v !== null && typeof v.reason === 'number' && Number.isInteger(v.reason) ? v.reason : null;
      this.kartYaniti = { sonuc: a.sonuc, ack, reason };
      if (a.sonuc === 'kabul' && reason === NEDEN_BIRLESTIRILDI) {
        // Bulgu 3: ağ geçidinin yerel sonucu. Sıfır karta gitmeden daha yeni bir manual isteğiyle ezildi;
        // kartın kabulü değildir. Pekiştirme sıfırı bekleniyorsa o zaten gönderilecek ve izlenecek.
        if (!s.pekistirmeBekliyor && (s.suruyor || s.asama === 'dogrulanmadi')) {
          this.sifirBitir(s, 'ezildi', 'ağ geçidi sıfırı karta göndermeden daha yeni bir manual isteğiyle birleştirdi (ACCEPTED / COALESCED, neden 15); bu, kartın kabulü değildir ve sıfırın karta ulaştığı doğrulanmadı');
        }
      } else if (a.sonuc === 'kabul' && ack === 'ACCEPTED') {
        // Kart kabulü: yalnız karta ait açık sonuç (ACCEPTED, birleştirme değil).
        this.sifirIlerle(s, 'kart_kabul');
      } else if ((a.sonuc === 'ret' || a.sonuc === 'desteklenmiyor') && (s.suruyor || s.asama === 'dogrulanmadi')) {
        this.sifirBitir(s, 'kart_reddetti', a.sonuc === 'ret' ? `kart sıfır eksen komutunu reddetti${ack !== null ? ` (${ack}${reason !== null ? `, neden ${reason}` : ''})` : ''}` : 'sunucu manual komutunu desteklemiyor');
      }
    }
  }

  // ---------------------------------------------------------------- akış isteklerinin olayları

  private akisKomutSonucu(komutNo: number, sonuc: string, hataKodu: string | null): void {
    if (sonuc !== 'reddedildi') return;
    this.reddedilen++;
    this.sonHata = hataIletisi(hataKodu ?? 'bilinmiyor');
    this.no.delete(komutNo);
    const kod = hataKodu ?? 'bilinmiyor';
    this.durdur(`sunucu komutu reddetti (${kod})`, KALICI_RET_KODLARI.has(kod) ? `sunucu manual komutunu reddetti (${kod}): ${this.sonHata}` : null);
  }

  private akisYerOlayi(tur: 'yer_istasyonu_komutu' | 'yer_istasyonu_yaniti', a: Record<string, unknown>): void {
    if (tur === 'yer_istasyonu_komutu' && typeof a.durum === 'string') {
      if (KARTA_GITMEYEN.has(a.durum)) this.dusen++;
      if (a.durum === 'oturum_yok') {
        this.sonHata = 'Kartla A1 oturumu yok: manual komutu karta gitmedi.';
        this.durdur('A1 oturumu yok');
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
      if (a.sonuc === 'ret') this.durdur('kart manual komutunu reddetti');
      else if (a.sonuc === 'desteklenmiyor') this.durdur('sunucu manual komutunu desteklemiyor', 'sunucu manual komutunu desteklemiyor (yer istasyonu yanıtı: desteklenmiyor)');
    }
  }

  private olay(o: OlayKaydi): void {
    // Kayıttan yayınlanan olaylar başka bir sürecin komut numaralarını taşır: hiçbir isteğe bağlanmaz.
    if (o.kaynak_kayit) return;
    const a = o.ayrinti;
    if (a === null) return;
    const s = this.sifirIs;
    if (o.tur === 'komut_sonucu') {
      const no = typeof a.komut_no === 'number' && Number.isInteger(a.komut_no) ? a.komut_no : null;
      if (no === null || typeof a.sonuc !== 'string') return;
      const hata = typeof a.hata_kodu === 'string' ? a.hata_kodu : null;
      if (s !== null && s.sonNo === no) {
        this.sifirKomutSonucu(s, a.sonuc, hata);
        this.degisti();
      } else if (s !== null && s.nolar.has(no)) {
        /* önceki sıfırın sonucu: izlenen son sıfırdır */
      } else if (this.no.has(no)) {
        this.akisKomutSonucu(no, a.sonuc, hata);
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
    if (s !== null && s.sonNo === no) {
      this.sifirYerOlayi(s, o.tur, a);
      this.degisti();
    } else if (s !== null && s.nolar.has(no)) {
      /* önceki sıfırın olayı */
    } else if (this.no.has(no)) {
      this.akisYerOlayi(o.tur, a);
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
