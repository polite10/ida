// Panel 8 — Kayıtlar ve izleme (W5-kayit-izleme; A3 §3.6, §4.13, A3-K108…K115).
//
// Kayıt listesi ve üst verisi, dosyayı indirme, silme (onay kutusuyla) ve izleme (kayıttan oynatma:
// başlat, oynat/duraklat, konuma git, hız, bitir). Kurallar:
//  - Gösterilen her şey sunucunun bildirdiğidir (W5-K44): izleme durumu ve konum `calistirma/durum`
//    çerçevesinden, oynatılan kayıt ve oynatma durumu `izleme_durumu` olaylarından gelir. Bir
//    düğmeye basmak bunları değiştirmez; 202 yalnız "kuyrukta" demektir, sonuç ayrı satırda gelir.
//  - Konum kaydırıcısı sürüklenirken yalnız "hedef" yazar; bırakılınca `izleme/ara` gönderilir ve
//    kaydırıcı sunucunun bildirdiği konuma döner.
//  - Silme `onay: true` ister; onay kutusu hiçbir zaman önceden işaretli gelmez. Etkin çalıştırmanın
//    kaydında sunucu 409 `gecersiz_durum` döner; sunucunun iletisi gösterilir (A3-K111).
//  - Bir uç sunucuda yoksa (404 `bulunamadi` / 405) bölüm bunu söyler ve yeniden denenmez (W5-K45).
// Onay sayfa içindedir; tarayıcı `confirm`/`alert` kutusu kullanılmaz.

import { hatadanIleti, ucYok } from '../a3/hata';
import { A3Hatasi } from '../a3/http';
import {
  IZLEME_BASLAYABILEN_DURUMLAR,
  IZLEME_HIZ_ARALIGI,
  IzlemeTakipcisi,
  KayitIstekleri,
  kayitSonucMetni,
  type IzlemeGorunumu,
  type KayitKomutKaydi,
  type KayitOzeti,
  type YanitKayitUstVerisi,
} from '../a3/kayit-istek';
import { bayt, buyuk, durumAdi, kipAdi, simZamani, YOK } from '../ortak/bicim';
import { el, kart, sinifSec, yaz } from '../ortak/dom';
import { panelBaslat } from '../ortak/kabuk';

const YOK_METNI = 'Sunucu kayıt uçlarını sunmuyor (404 / 405); bu bölüm kullanılamıyor.';
/**
 * Dosya tarayıcı belleğinde `Blob` olarak tutulur (A3-K06: düz bağlantı Bearer başlığı taşıyamaz).
 * Hedef bilgisayar 8 GB belleklidir (K16); bu sınır bir önlemdir, tahmindir, ölçülmedi.
 */
const INDIRME_SINIRI_BAYT = 512 * 1024 * 1024;
/** Kaydırıcıyı kullanıcı bu kadar süre önce oynattıysa sunucu konumu onu ezmez (ms). */
const KAYDIRICI_SUKUNET_MS = 1500;
const HIZ_SECENEKLERI: readonly number[] = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20];
const SINIFLAR = ['iyi', 'uyari', 'kotu', 'notr', 'vurgu'] as const;

const OYNATMA_METNI: Record<IzlemeGorunumu['oynatma'], string> = {
  bilinmiyor: 'sunucu henüz oynatma durumu bildirmedi',
  oynuyor: 'oynuyor',
  duraklatildi: 'duraklatıldı',
  kayit_sonu: 'kayıt sonuna gelindi (oynatma durdu)',
};

function tarihMetni(utc: string | undefined): string {
  if (utc === undefined) return YOK;
  const t = new Date(utc);
  return Number.isNaN(t.getTime()) ? utc : t.toLocaleString('tr-TR');
}

function sureMetni(ns: number | null | undefined): string {
  return ns === null || ns === undefined ? YOK : simZamani(ns);
}

function guvenceSinifi(g: string): 'iyi' | 'uyari' | 'notr' {
  return g === 'fizik' || g === 'girdi' ? 'iyi' : g === 'yok' ? 'uyari' : 'notr';
}

/** Üst veri kayıtlarında bir anahtarın değeri (kapanış kaydı açılışı ezer; A6-K46). */
function ustVeriDegeri(uv: YanitKayitUstVerisi['ust_veri'], anahtar: string): string | null {
  let bulunan: string | null = null;
  for (const ad of ['ida_kayit', 'ida_kayit_guncelleme', 'ida_kayit_kapanis']) {
    const v = uv[ad]?.[anahtar];
    if (v !== undefined) bulunan = v;
  }
  if (bulunan !== null) return bulunan;
  for (const kayit of Object.values(uv)) if (kayit[anahtar] !== undefined) return kayit[anahtar]!;
  return null;
}

/** `senaryo_kaynak_ozetleri`: RFC 8785 JSON metni, dosya adı → `sha256:` özeti. Çözülemezse null. */
function senaryoDosyalari(uv: YanitKayitUstVerisi['ust_veri']): string[] | null {
  const ham = ustVeriDegeri(uv, 'senaryo_kaynak_ozetleri');
  if (ham === null) return null;
  try {
    const v: unknown = JSON.parse(ham);
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : null;
  } catch {
    return null;
  }
}

/** Aynı anda en çok bir indirme nesnesi tutulur: ardışık indirmeler bellekte birikmez. */
let sonIndirme: { url: string; zamanlayici: ReturnType<typeof setTimeout> } | null = null;

function indirmeyiBirak(): void {
  if (sonIndirme === null) return;
  clearTimeout(sonIndirme.zamanlayici);
  URL.revokeObjectURL(sonIndirme.url);
  sonIndirme = null;
}

function blobuKaydet(blob: Blob, ad: string): void {
  indirmeyiBirak();
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: ad, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  // Tarayıcı kaydetmeyi başlatana kadar adres geçerli kalmalı; sonra bellek geri verilir.
  sonIndirme = { url, zamanlayici: setTimeout(indirmeyiBirak, 30_000) };
}

panelBaslat(
  'kayit',
  ({ baglanti: b, komutlar, icerik }) => {
    icerik.classList.add('kayit-izgara');
    const kayit = new KayitIstekleri(b, komutlar);
    const izleme = new IzlemeTakipcisi(b);

    // ---- Durum değişkenleri ----
    let kayitlar: KayitOzeti[] = [];
    let secili: string | null = null;
    let ustVeri: YanitKayitUstVerisi | null = null;
    let ustVeriMesaji = '';
    let ustVeriNesli = 0;
    let listeYok = false;
    let listeYuklendi = false;
    let indiriyor = false;
    let siliniyor = false;
    let sonGirdi = 0;
    /** `izleme/hiz` sonucu "uygulandı" olan son çarpan (sunucu bildirdi); izleme bitince silinir. */
    let uygulananHiz: number | null = null;

    const mesaj = (e: HTMLElement, m: string, sinif: 'iyi' | 'uyari' | 'kotu' | null = null): void => {
      yaz(e, m);
      sinifSec(e, ['iyi', 'uyari', 'kotu'], sinif);
    };
    const ayarla = (d: HTMLButtonElement, etkin: boolean, neden: string): void => {
      const bayrak = etkin ? 'false' : 'true';
      if (d.getAttribute('aria-disabled') !== bayrak) d.setAttribute('aria-disabled', bayrak);
      d.classList.toggle('kapali', !etkin);
      const baslik = etkin ? '' : `Şu an kullanılamaz: ${neden}`;
      if (d.title !== baslik) d.title = baslik;
    };
    const seciliOzet = (): KayitOzeti | undefined => (secili === null ? undefined : kayitlar.find((k) => k.run_id === secili));

    // ---- 1. Kayıt listesi ----
    const yenileDugme = el('button', { class: 'dugme', type: 'button', id: 'kayit-yenile' }, 'Yenile');
    const listeNot = el('span', { class: 'kart-not' }, 'sunucudan');
    const listeGovde = el('tbody');
    const listeIleti = el('div', { class: 'kayit-ileti' });
    const kListe = kart('Kayıtlar', listeNot, yenileDugme);
    kListe.govde.append(
      el(
        'table',
        { class: 'tablo kayit-tablo', 'aria-label': 'Kayıt dosyaları' },
        el('thead', null, el('tr', null, ...['Başlangıç', 'Süre', 'Kademe', 'Kip', 'Tekrar güvencesi', 'Kayıt', 'Boyut'].map((x) => el('th', null, x)))),
        listeGovde,
      ),
      listeIleti,
    );

    // ---- 2. Seçilen kayıt ----
    const ayrintiGovde = el('div', { class: 'kayit-ayrinti' });
    const indirDugme = el('button', { class: 'dugme', type: 'button', id: 'kayit-indir' }, 'İndir');
    const izleDugme = el('button', { class: 'dugme', type: 'button', id: 'kayit-izle' }, 'İzle');
    const onayKutu = el('input', { type: 'checkbox', id: 'kayit-sil-onay', class: 'onay-kutu' });
    const silDugme = el('button', { class: 'dugme kayit-sil', type: 'button', id: 'kayit-sil' }, 'Sil');
    const eylemIleti = el('div', { class: 'kayit-ileti', role: 'status' });
    const kAyrinti = kart('Seçilen kayıt');
    // Eylem düğmeleri ve iletisi ayrıntı tablosunun üstünde: kart kaydırılabilir ve tablo uzundur; düğmeler
    // kaydırmadan erişilebilir kalır (gerçek sim ile denemede alttaki düğmeler görünür alanın dışında kalıyordu).
    kAyrinti.govde.append(
      el('div', { class: 'kayit-eylem' }, indirDugme, izleDugme),
      el(
        'div',
        { class: 'kayit-sil-blok' },
        el('label', { class: 'onay-etiket', for: 'kayit-sil-onay' }, onayKutu, ' Bu kayıt dosyasının sunucudan kalıcı olarak silinmesini onaylıyorum (geri alınamaz).'),
        silDugme,
      ),
      eylemIleti,
      ayrintiGovde,
    );

    // ---- 3. İzleme ----
    const durumCip = el('span', { class: 'cip notr' }, YOK);
    const calanEl = el('span', { class: 'sabit' }, YOK);
    const konumEl = el('span', { class: 'sabit' }, YOK);
    const oynatmaEl = el('span', null, YOK);
    const hizEl = el('span', null, YOK);
    const kaydirici = el('input', { type: 'range', min: '0', max: '0', step: '1', value: '0', id: 'izleme-konum', 'aria-label': 'Kayıttaki konum (ms)' });
    const hedefEl = el('span', { class: 'kayit-hedef' });
    const oynatDugme = el('button', { class: 'dugme', type: 'button', id: 'izleme-oynat' }, 'Oynat');
    const duraklatDugme = el('button', { class: 'dugme', type: 'button', id: 'izleme-duraklat' }, 'Duraklat');
    const bitirDugme = el('button', { class: 'dugme', type: 'button', id: 'izleme-bitir' }, 'Bitir');
    const hizSec = el('select', { class: 'kayit-hiz', id: 'izleme-hiz', 'aria-label': 'İzleme hızı' });
    for (const h of HIZ_SECENEKLERI) hizSec.append(el('option', { value: String(h), ...(h === 1 ? { selected: true } : {}) }, `${String(h).replace('.', ',')}×`));
    const hizDugme = el('button', { class: 'dugme', type: 'button', id: 'izleme-hiz-uygula' }, 'Hızı uygula');
    const izlemeIleti = el('div', { class: 'kayit-ileti' });
    const satir = (etiket: string, ...cocuk: (Node | string)[]): HTMLElement => el('tr', null, el('th', null, etiket), el('td', null, ...cocuk));
    const kIzleme = kart('İzleme · sunucunun bildirdiği durum');
    kIzleme.govde.append(
      el('table', { class: 'tablo kayit-ozet' }, el('tbody', null, satir('Çalıştırma durumu', durumCip), satir('Oynatılan kayıt', calanEl), satir('Konum', konumEl), satir('Oynatma', oynatmaEl), satir('Son uygulanan hız', hizEl))),
      el('div', { class: 'kayit-kaydirici', id: 'izleme-kaydirici' }, kaydirici, hedefEl),
      el('div', { class: 'kayit-eylem' }, oynatDugme, duraklatDugme, bitirDugme),
      el('div', { class: 'kayit-eylem' }, el('label', { for: 'izleme-hiz', class: 'kayit-etiket' }, 'Hız'), hizSec, hizDugme),
      izlemeIleti,
      el(
        'div',
        { class: 'aciklama-satiri' },
        'Konum ve durum yalnız sunucu bildirince değişir; düğmeye basmak onları değiştirmez. İzleme sürerken canlı çalıştırma, arıza, emniyet ve yer istasyonu komutları sunucuda reddedilir.',
      ),
    );

    // ---- 4. İşlem sonuçları ----
    const sonucListe = el('ul', { class: 'islem-liste', 'aria-label': 'İzleme komutlarının sonuçları' });
    const kSonuc = kart('İzleme komutlarının sonuçları');
    kSonuc.govde.append(sonucListe);

    kListe.kok.classList.add('a-liste');
    kAyrinti.kok.classList.add('a-ayrinti');
    kIzleme.kok.classList.add('a-izleme');
    kSonuc.kok.classList.add('a-sonuc');
    icerik.append(kListe.kok, kAyrinti.kok, kIzleme.kok, kSonuc.kok);

    // ---- Liste ----
    function listeCiz(): void {
      const g = izleme.gorunum();
      const canliRun = g.run_id !== null && g.durum !== null && ['hazirlaniyor', 'kosuyor', 'duraklatildi'].includes(g.durum) ? g.run_id : null;
      listeGovde.replaceChildren();
      const sirali = [...kayitlar].sort((x, y) => (x.run_id < y.run_id ? 1 : x.run_id > y.run_id ? -1 : 0));
      for (const o of sirali) {
        const tr = el('tr', { class: 'kayit-satir', tabindex: '0', 'data-run-id': o.run_id, 'aria-current': o.run_id === secili ? 'true' : 'false', title: o.dosya });
        const kapali = el('span', { class: `cip ${o.kapanmis ? 'iyi' : 'uyari'}` }, o.kapanmis ? 'kapanmış' : 'kapanmamış');
        tr.append(
          el('td', null, tarihMetni(o.baslangic_utc), el('small', { class: 'sabit' }, o.run_id)),
          el('td', { class: 'sayi' }, sureMetni(o.sure_ns)),
          el('td', null, o.kademe ?? YOK),
          el('td', null, o.kip === undefined ? YOK : kipAdi(o.kip), o.gecerli === false ? el('span', { class: 'cip kotu', title: 'Sim çalıştırmayı zamanlama bakımından geçersiz saydı' }, 'geçersiz') : null),
          el('td', null, el('span', { class: `cip ${guvenceSinifi(o.tekrar_guvencesi)}` }, o.tekrar_guvencesi)),
          el('td', null, kapali, o.run_id === canliRun ? el('span', { class: 'cip vurgu', title: 'Çalışan koşunun kaydı; silinemez (A3-K111)' }, 'etkin çalıştırma') : null),
          el('td', { class: 'sayi' }, bayt(o.boyut_bayt)),
        );
        const sec = (): void => void kayitSec(o.run_id);
        tr.addEventListener('click', sec);
        tr.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            sec();
          }
        });
        listeGovde.append(tr);
      }
      if (listeYok) mesaj(listeIleti, YOK_METNI, 'uyari');
      else if (listeYuklendi && kayitlar.length === 0) mesaj(listeIleti, 'Sunucuda kayıt yok.');
      yaz(listeNot, listeYuklendi ? `${kayitlar.length} kayıt · sunucudan` : 'sunucudan');
    }

    let listeIstegi = 0;
    async function listele(): Promise<void> {
      if (listeYok) return;
      const nesil = ++listeIstegi;
      try {
        const y = await kayit.liste();
        if (nesil !== listeIstegi) return;
        kayitlar = y.kayitlar;
        listeYuklendi = true;
        mesaj(listeIleti, '');
        if (secili !== null && !kayitlar.some((k) => k.run_id === secili)) {
          secili = null;
          ustVeri = null;
          ustVeriMesaji = '';
        } else if (secili !== null) {
          void ustVeriYukle(secili); // kayıt kapanmış ya da değişmiş olabilir
        }
      } catch (h) {
        if (nesil !== listeIstegi) return;
        if (ucYok(h)) listeYok = true;
        else mesaj(listeIleti, h instanceof A3Hatasi ? `Liste alınamadı: ${hatadanIleti(h)}` : String(h), 'kotu');
      }
      listeCiz();
      ayrintiCiz();
      izlemeCiz();
      dugmeleriGuncelle();
    }

    // ---- Seçilen kayıt ----
    async function ustVeriYukle(runId: string): Promise<void> {
      const nesil = ++ustVeriNesli;
      try {
        const y = await kayit.ustVeri(runId);
        if (nesil !== ustVeriNesli || secili !== runId) return;
        ustVeri = y;
        ustVeriMesaji = '';
      } catch (h) {
        if (nesil !== ustVeriNesli || secili !== runId) return;
        ustVeri = null;
        ustVeriMesaji = h instanceof A3Hatasi ? `Üst veri alınamadı: ${ucYok(h) ? 'sunucu bu ucu sunmuyor ya da kayıt yok (404 / 405)' : hatadanIleti(h)}` : `Üst veri alınamadı: ${String(h)}`;
      }
      ayrintiCiz();
      dugmeleriGuncelle();
    }

    async function kayitSec(runId: string): Promise<void> {
      secili = runId;
      ustVeri = null;
      ustVeriMesaji = 'üst veri alınıyor…';
      onayKutu.checked = false;
      mesaj(eylemIleti, '');
      listeCiz();
      ayrintiCiz();
      dugmeleriGuncelle();
      await ustVeriYukle(runId);
    }

    function ayrintiCiz(): void {
      const liste = seciliOzet();
      const o = ustVeri !== null && ustVeri.ozet.run_id === secili ? ustVeri.ozet : liste;
      if (o === undefined) {
        ayrintiGovde.replaceChildren(el('div', { class: 'kayit-ileti' }, 'Soldaki listeden bir kayıt seçin.'));
        return;
      }
      const t = el('table', { class: 'tablo kayit-ozet' });
      const g = el('tbody');
      const ekle = (etiket: string, ...c: (Node | string | null)[]): void => void g.append(el('tr', null, el('th', null, etiket), el('td', null, ...c)));
      ekle('Çalıştırma', el('span', { class: 'sabit' }, o.run_id));
      ekle('Dosya', `${o.dosya} · ${bayt(o.boyut_bayt)}`);
      ekle('Başlangıç', tarihMetni(o.baslangic_utc), o.baslangic_utc !== undefined ? el('small', { class: 'sabit' }, o.baslangic_utc) : null);
      ekle('Süre', sureMetni(o.sure_ns));
      ekle('Kademe', o.kademe ?? YOK);
      ekle('Kip', o.kip === undefined ? YOK : kipAdi(o.kip));
      ekle('Geçerli', o.gecerli === undefined || o.gecerli === null ? 'bilinmiyor' : o.gecerli ? 'evet' : 'hayır');
      ekle('Tekrar güvencesi', el('span', { class: `cip ${guvenceSinifi(o.tekrar_guvencesi)}` }, o.tekrar_guvencesi));
      ekle(
        'Kayıt',
        el('span', { class: `cip ${o.kapanmis ? 'iyi' : 'uyari'}` }, o.kapanmis ? 'kapanmış' : 'kapanmamış'),
        o.kapanmis ? null : el('small', null, 'yalnız okunabilen önek izlenir (A6 §5)'),
      );
      ekle('A6 sürümü', o.a6_surumu ?? YOK);
      if (ustVeri !== null && ustVeri.ozet.run_id === secili) {
        const uv = ustVeri.ust_veri;
        const dosyalar = senaryoDosyalari(uv);
        const ozet = ustVeriDegeri(uv, 'senaryo_ozeti');
        ekle('Senaryo', dosyalar === null ? YOK : dosyalar.length === 0 ? '—' : dosyalar.join(', '), ozet === null ? null : el('small', { class: 'sabit' }, ozet.slice(0, 7 + 12) + (ozet.length > 19 ? '…' : '')));
        for (const [etiket, anahtar] of [
          ['Tohum', 'tohum'],
          ['Bitiş durumu', 'bitis_durumu'],
          ['Sim sürümü', 'sim_surumu'],
          ['Platform', 'platform'],
        ] as const) {
          const v = ustVeriDegeri(uv, anahtar);
          if (v !== null) ekle(etiket, v);
        }
        if (ustVeri.ekler.length > 0) ekle('Ekler', ustVeri.ekler.map((e) => `${e.ad} (${e.media_type}${e.boyut_bayt !== undefined ? ', ' + bayt(e.boyut_bayt) : ''})`).join('; '));
      }
      t.append(g);
      ayrintiGovde.replaceChildren(t);
      if (ustVeriMesaji !== '') ayrintiGovde.append(el('div', { class: `kayit-ileti${ustVeri === null && ustVeriMesaji.startsWith('Üst veri alınamadı') ? ' uyari' : ''}` }, ustVeriMesaji));
      if (ustVeri !== null && ustVeri.ozet.run_id === secili) {
        const ayrinti = el('details', { class: 'kayit-ayrinti-tum' }, el('summary', null, 'Tüm üst veri (MCAP Metadata kayıtları)'));
        const adlar = Object.keys(ustVeri.ust_veri);
        if (adlar.length === 0) ayrinti.append(el('div', { class: 'kayit-ileti' }, 'Üst veri kaydı yok.'));
        for (const ad of adlar) {
          const kayitT = el('table', { class: 'tablo kayit-ozet' }, el('thead', null, el('tr', null, el('th', { colspan: '2' }, ad))));
          const kg = el('tbody');
          for (const [a, v] of Object.entries(ustVeri.ust_veri[ad]!)) kg.append(el('tr', null, el('th', null, a), el('td', { class: 'sabit kayit-uzun' }, v)));
          kayitT.append(kg);
          ayrinti.append(kayitT);
        }
        ayrintiGovde.append(ayrinti);
      }
    }

    // ---- Düğme etkinlikleri ----
    function izlemeDurumuNedeni(g: Readonly<IzlemeGorunumu>): string {
      if (b.bilgi.durum !== 'bagli') return 'sunucuyla bağlantı yok';
      if (g.etkin === null) return 'sunucudan henüz durum gelmedi';
      if (!g.etkin) return `izleme etkin değil (durum: ${g.durum === null ? YOK : durumAdi(g.durum).toLocaleLowerCase('tr-TR')})`;
      return '';
    }

    function dugmeleriGuncelle(): void {
      const bagli = b.bilgi.durum === 'bagli';
      const g = izleme.gorunum();
      const o = seciliOzet();
      ayarla(yenileDugme, bagli && !listeYok, !bagli ? 'sunucuyla bağlantı yok' : YOK_METNI);
      ayarla(indirDugme, bagli && !listeYok && o !== undefined && !indiriyor, !bagli ? 'sunucuyla bağlantı yok' : o === undefined ? 'önce bir kayıt seçin' : 'indirme sürüyor');
      // `izleme/baslat` yalnız Tablo 4.7a'daki durumlardan (A3-K69); durum yalnız sunucudan.
      const baslayabilir = g.durum !== null && IZLEME_BASLAYABILEN_DURUMLAR.includes(g.durum);
      const baslatNeden = !bagli
        ? 'sunucuyla bağlantı yok'
        : o === undefined
          ? 'önce bir kayıt seçin'
          : g.durum === null
            ? 'sunucudan henüz durum gelmedi'
            : g.durum === 'izleme'
              ? 'izleme zaten sürüyor; önce bitirin'
              : `çalıştırma durumu ${durumAdi(g.durum).toLocaleLowerCase('tr-TR')}; izleme yalnız boş, yüklenmiş, bitmiş, durdurulmuş ya da hatalı durumdan başlar`;
      ayarla(izleDugme, bagli && o !== undefined && baslayabilir, baslatNeden);
      ayarla(silDugme, bagli && !listeYok && o !== undefined && onayKutu.checked && !siliniyor, !bagli ? 'sunucuyla bağlantı yok' : o === undefined ? 'önce bir kayıt seçin' : siliniyor ? 'silme sürüyor' : 'önce onay kutusunu işaretleyin');
      onayKutu.disabled = o === undefined || siliniyor;

      const neden = izlemeDurumuNedeni(g);
      const etkin = neden === '';
      // Kayıt sonunda sunucu `oynat`ı reddeder (önce daha erken bir konuma gidilmelidir; deneme).
      ayarla(oynatDugme, etkin && g.oynatma !== 'oynuyor' && g.oynatma !== 'kayit_sonu', etkin ? (g.oynatma === 'kayit_sonu' ? 'kayıt sonuna gelindi; oynatmak için önce daha erken bir konuma gidin' : 'kayıt zaten oynuyor') : neden);
      ayarla(duraklatDugme, etkin && g.oynatma !== 'duraklatildi' && g.oynatma !== 'kayit_sonu', etkin ? (g.oynatma === 'kayit_sonu' ? 'oynatma kayıt sonunda durdu' : 'oynatma zaten duraklatıldı') : neden);
      ayarla(bitirDugme, etkin, neden);
      ayarla(hizDugme, etkin, neden);
      hizSec.disabled = !etkin;
      const sure = calanSure();
      kaydirici.disabled = !etkin || sure === null;
      kaydirici.title = !etkin ? `Kullanılamaz: ${neden}` : sure === null ? 'Kullanılamaz: kaydın süresi bilinmiyor (kapanmamış kayıt)' : '';
    }

    /** Oynatılan kaydın süresi (liste özetinden); bilinmiyorsa null. */
    function calanSure(): number | null {
      const run = izleme.gorunum().kayit_run_id;
      const o = run === null ? undefined : kayitlar.find((k) => k.run_id === run);
      return o?.sure_ns ?? null;
    }

    // ---- İzleme paneli ----
    function izlemeCiz(): void {
      const g = izleme.gorunum();
      const etkin = g.etkin === true;
      yaz(durumCip, g.durum === null ? YOK : buyuk(durumAdi(g.durum)));
      sinifSec(durumCip, SINIFLAR, g.durum === null ? 'notr' : etkin ? 'vurgu' : 'notr');
      const sure = calanSure();
      yaz(calanEl, etkin ? (g.kayit_run_id ?? 'sunucu bildirmedi') : YOK);
      yaz(konumEl, etkin && g.konum_ns !== null ? `${simZamani(g.konum_ns)}${sure !== null ? ` / ${simZamani(sure)}` : ''}` : YOK);
      yaz(oynatmaEl, etkin ? OYNATMA_METNI[g.oynatma] : YOK);
      yaz(hizEl, etkin && uygulananHiz !== null ? `${String(uygulananHiz).replace('.', ',')}× (komut sonucu: uygulandı)` : YOK);
      // Kaydırıcı: konum yalnız sunucunun bildirdiği; kullanıcı oynatırken ezilmez.
      if (Date.now() - sonGirdi > KAYDIRICI_SUKUNET_MS) {
        const azami = etkin && sure !== null ? Math.floor(sure / 1e6) : 0;
        if (kaydirici.max !== String(azami)) kaydirici.max = String(azami);
        const deger = etkin && g.konum_ns !== null ? Math.min(azami, Math.floor(g.konum_ns / 1e6)) : 0;
        if (kaydirici.value !== String(deger)) kaydirici.value = String(deger);
        yaz(hedefEl, '');
      }
      dugmeleriGuncelle();
    }

    kaydirici.addEventListener('input', () => {
      sonGirdi = Date.now();
      yaz(hedefEl, `hedef: ${simZamani(Number(kaydirici.value) * 1e6)}`);
    });
    kaydirici.addEventListener('change', () => {
      if (kaydirici.disabled) return;
      const ns = Math.round(Number(kaydirici.value)) * 1e6;
      // Gösterge sunucunun bildirdiği konuma döner; yeni konum yalnız sunucu bildirince görünür.
      sonGirdi = 0;
      void kayit.ara(ns);
      izlemeCiz();
    });

    const engelliMi = (d: HTMLButtonElement): boolean => d.getAttribute('aria-disabled') === 'true';
    const nedenYaz = (e: HTMLElement, d: HTMLButtonElement): void => mesaj(e, d.title.replace(/^Şu an kullanılamaz: /, ''), 'uyari');

    oynatDugme.addEventListener('click', () => {
      if (engelliMi(oynatDugme)) return nedenYaz(izlemeIleti, oynatDugme);
      mesaj(izlemeIleti, '');
      void kayit.oynat();
    });
    duraklatDugme.addEventListener('click', () => {
      if (engelliMi(duraklatDugme)) return nedenYaz(izlemeIleti, duraklatDugme);
      mesaj(izlemeIleti, '');
      void kayit.duraklat();
    });
    bitirDugme.addEventListener('click', () => {
      if (engelliMi(bitirDugme)) return nedenYaz(izlemeIleti, bitirDugme);
      mesaj(izlemeIleti, '');
      void kayit.bitir();
    });
    hizDugme.addEventListener('click', () => {
      if (engelliMi(hizDugme)) return nedenYaz(izlemeIleti, hizDugme);
      const c = Number(hizSec.value);
      if (!(c >= IZLEME_HIZ_ARALIGI.enAz && c <= IZLEME_HIZ_ARALIGI.enCok)) return;
      mesaj(izlemeIleti, '');
      void kayit.hiz(c);
    });
    izleDugme.addEventListener('click', () => {
      if (engelliMi(izleDugme)) return nedenYaz(eylemIleti, izleDugme);
      const o = seciliOzet();
      if (o === undefined) return;
      mesaj(eylemIleti, o.kapanmis ? '' : 'Kayıt kapanmamış: yalnız okunabilen önek izlenir; sunucu nedeni olayla bildirir (A6 §5).', o.kapanmis ? null : 'uyari');
      void kayit.baslat(o.run_id);
    });

    // ---- İndir ----
    indirDugme.addEventListener('click', () => {
      if (engelliMi(indirDugme)) return nedenYaz(eylemIleti, indirDugme);
      const o = seciliOzet();
      if (o === undefined) return;
      if (o.boyut_bayt > INDIRME_SINIRI_BAYT) {
        mesaj(eylemIleti, `Dosya ${bayt(o.boyut_bayt)}; tarayıcı belleğinde tutulamayacak kadar büyük (sınır ${bayt(INDIRME_SINIRI_BAYT)}, tahmin). Dosyayı sunucunun kayıt dizininden alın.`, 'uyari');
        return;
      }
      indiriyor = true;
      dugmeleriGuncelle();
      mesaj(eylemIleti, `indiriliyor… (${bayt(o.boyut_bayt)})`);
      // Sınır listedeki (eski olabilecek) boyuta değil, aktarılan dosyaya uygulanır: etkin kayıt liste
      // alındıktan sonra büyümüş olabilir.
      void kayit
        .dosya(o.run_id, INDIRME_SINIRI_BAYT)
        .then(
          (blob) => {
            blobuKaydet(blob, `${o.run_id}.mcap`);
            mesaj(eylemIleti, `İndirildi: ${o.run_id}.mcap (${bayt(blob.size)}).`, 'iyi');
          },
          (h: unknown) => mesaj(eylemIleti, h instanceof A3Hatasi ? `İndirilemedi: ${hatadanIleti(h)}` : String(h), 'kotu'),
        )
        .finally(() => {
          indiriyor = false;
          dugmeleriGuncelle();
        });
    });

    // ---- Sil ----
    onayKutu.addEventListener('change', dugmeleriGuncelle);
    silDugme.addEventListener('click', () => {
      if (engelliMi(silDugme)) return nedenYaz(eylemIleti, silDugme);
      const o = seciliOzet();
      if (o === undefined || !onayKutu.checked) return;
      const run = o.run_id;
      siliniyor = true;
      dugmeleriGuncelle();
      mesaj(eylemIleti, 'siliniyor…');
      void kayit
        .sil(run)
        .then(
          () => {
            mesaj(eylemIleti, `${run} silindi (sunucu bildirdi).`, 'iyi');
            if (secili === run) {
              secili = null;
              ustVeri = null;
              ustVeriMesaji = '';
            }
          },
          (h: unknown) => {
            if (h instanceof A3Hatasi && h.kod !== 'ag_hatasi' && h.kod !== 'yanit_cozulemedi') {
              // Sunucunun kendi iletisi de gösterilir (ör. "etkin çalıştırmanın kaydı silinemez").
              mesaj(eylemIleti, `Silinmedi: ${hatadanIleti(h)}${h.message !== '' ? ` Sunucu: ${h.message}` : ''}`, 'kotu');
            } else {
              mesaj(eylemIleti, `SONUÇ BİLİNMİYOR: ${h instanceof A3Hatasi ? hatadanIleti(h) : String(h)} Kayıt silinmiş olabilir; liste sunucudan yenileniyor.`, 'uyari');
            }
          },
        )
        .finally(() => {
          siliniyor = false;
          onayKutu.checked = false;
          void listele();
        });
    });

    yenileDugme.addEventListener('click', () => {
      if (engelliMi(yenileDugme)) return;
      void listele();
    });

    // ---- Komut sonuçları ----
    function sonucCiz(liste: readonly KayitKomutKaydi[]): void {
      sonucListe.replaceChildren();
      if (liste.length === 0) {
        sonucListe.append(el('li', { class: 'kayit-ileti' }, 'Henüz izleme komutu gönderilmedi.'));
        return;
      }
      for (const k of liste.slice(0, 12)) {
        const m = kayitSonucMetni(k);
        sonucListe.append(
          el(
            'li',
            { class: 'islem' },
            el('span', { class: 'zaman' }, new Date(k.gonderildi).toLocaleTimeString('tr-TR')),
            el('span', { class: `cip ${m.sinif}` }, m.baslik),
            el('span', { class: 'islem-metin' }, `${k.etiket} · ${k.ozet}`, el('small', null, m.ayrinti)),
          ),
        );
      }
    }
    // Sayfa yaşam döngüsü: abonelikler, zamanlayıcı ve izleyiciler sayfa kapanırken kaldırılır.
    const kaldir: (() => void)[] = [];
    kaldir.push(kayit.takip.dinle((liste, son) => {
      sonucCiz(liste);
      if (son === null) return;
      // Sunucunun "uygulandı" dediği son hız komutu gösterilir; başka hiçbir yerden çıkarım yapılmaz.
      if (son.komut === 'izleme_hiz' && son.asama === 'uygulandi' && typeof son.ek.carpan === 'number') {
        uygulananHiz = son.ek.carpan;
        izlemeCiz();
      }
    }));

    // ---- Bağlantı, çerçeve ve olaylar ----
    let yenileZamani: ReturnType<typeof setTimeout> | undefined;
    const yenilemeyiPlanla = (): void => {
      clearTimeout(yenileZamani);
      yenileZamani = setTimeout(() => void listele(), 500);
    };
    const canliDurum = (d: string | null): boolean => d === 'hazirlaniyor' || d === 'kosuyor' || d === 'duraklatildi';
    let oncekiEtkin: boolean | null = null;
    let oncekiImza = '';
    let oncekiDurum: string | null = null;
    kaldir.push(izleme.dinle((g) => {
      if (oncekiEtkin === true && g.etkin === false) uygulananHiz = null;
      oncekiEtkin = g.etkin;
      // Çerçeveler sık gelir; liste yalnız çalıştırma durumu ya da kimliği değişince yeniden çizilir.
      const imza = `${g.durum ?? ''}|${g.run_id ?? ''}`;
      if (imza !== oncekiImza) {
        oncekiImza = imza;
        listeCiz();
      }
      // Canlı koşu başlayınca kayıt dosyası açılır, bitince kapanır (A3-K108). Sim `kayit_durumu` olayını
      // yalnız kapanış/hata yollarında üretiyor (açılışta üretmiyor; gerçek sim ile denemede liste bayat
      // kalıyordu): liste canlı koşuya girişte, çıkışta ve hazırlıktan koşuya geçişte sunucudan yenilenir.
      if (oncekiDurum !== null && g.durum !== null && g.durum !== oncekiDurum) {
        if (canliDurum(oncekiDurum) !== canliDurum(g.durum) || oncekiDurum === 'hazirlaniyor') yenilemeyiPlanla();
      }
      if (g.durum !== null) oncekiDurum = g.durum;
      izlemeCiz();
    }));

    let bagliydi = false;
    kaldir.push(b.durumDinle((bi) => {
      const bagli = bi.durum === 'bagli';
      if (bagli && !bagliydi) void listele();
      bagliydi = bagli;
      dugmeleriGuncelle();
    }));

    kaldir.push(b.olaylar((o) => {
      // Kayıt açıldı/kapandı/yazılamadı: liste sunucudan yenilenir. Kayıttan yayınlanan olaylar sayılmaz.
      if (o.gecmisten || o.kaynak_kayit || o.tur !== 'kayit_durumu') return;
      yenilemeyiPlanla();
    }));

    // Sayfa gerçekten kapanırken (geri-ileri önbelleğine alınmıyorsa) kaynaklar bırakılır: bekleyen
    // liste yenilemesi iptal edilir, abonelikler kalkar, izleyiciler kapanır (bekleyen komut sözleri
    // "bilinmiyor" ile sonuçlanır), indirme nesnesi geri verilir.
    window.addEventListener('pagehide', (e) => {
      if (e.persisted) return;
      clearTimeout(yenileZamani);
      for (const k of kaldir) k();
      kaldir.length = 0;
      izleme.kapat();
      kayit.kapat();
      indirmeyiBirak();
    });

    ayrintiCiz();
    sonucCiz(kayit.takip.kayitlar());
    listeCiz();
    izlemeCiz();
  },
  // Panel izleme sürerken açılırsa oynatılan kayıt ve oynatma durumu son olaylardan okunur.
  { gecmisOlay: 200 },
);
