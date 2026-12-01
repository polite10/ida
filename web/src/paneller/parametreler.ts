import type { KomutTanimi } from '../a3/emniyet-istek';
import { YerKatalogu, YerYanitIzleyici, type YerIzi } from '../a3/gorev-istek';
import type { KomutKaydi } from '../a3/komut';
import {
  paramApplyIstegi, paramAyniDeger, paramGetIstegi, paramGirdisi, paramSaveIstegi, paramSonucu, paramYanitBeklemeMs,
  type ParamDegisikligi, type ParamIstegi, type ParamSonucu,
} from '../a3/param-istek';
import { PARAMETRELER, type ParamTanimi } from '../a3/parametre-tablosu';
import { YUKLER, type YukCalistirmaDurum } from '../a3/katalog';
import { el, kart, sinifSec, yaz } from '../ortak/dom';
import { panelBaslat } from '../ortak/kabuk';

const CANLI_DURUMLAR = new Set(['hazirlaniyor', 'kosuyor', 'duraklatildi']);
const DURUM_ADLARI: Readonly<Record<number, string>> = YUKLER.yuk_calistirma_durum.find((a) => a.ad === 'durum')?.degerler ?? {};
// 200 ms'yi aşan aralıkla, bir saniyelik pencerede en çok beş parametre isteği.
const ISTEK_ARALIGI_MS = 210;

interface Satir {
  tanim: ParamTanimi;
  kok: HTMLTableRowElement;
  arama: string;
  sec: HTMLInputElement;
  kartDegeri: HTMLTableCellElement;
  deger: number | null;
  guncel: boolean;
  girdi: HTMLInputElement | null;
  hata: HTMLElement;
}

interface ParamKomutKaydi {
  kayit: KomutKaydi;
  istek: ParamIstegi;
  tanim: KomutTanimi;
  iz: YerYanitIzleyici;
  izKaydi: YerIzi | null;
  sinyal: AbortSignal;
  kok: HTMLElement;
  sonuc: HTMLElement;
}

function kimlikYaz(kimlik: number): string {
  return `0x${kimlik.toString(16).toUpperCase().padStart(4, '0')}`;
}

function paramSatiri(tanim: ParamTanimi): Satir {
  const { ad, kimlik, tip, sinif, alt, ust, saltOkunur } = tanim;
  const sec = el('input', { type: 'checkbox', 'aria-label': `${ad} parametresini okumak için seç` });
  const girdi = saltOkunur ? null : el('input', { type: 'text', class: 'param-deger', readonly: true, inputmode: tip === 'U32' ? 'numeric' : 'decimal', 'aria-label': `${ad} için yeni değer`, 'aria-describedby': `param-hata-${kimlik}`, autocomplete: 'off' });
  const hata = el('small', { id: `param-hata-${kimlik}`, class: 'param-hata' });
  const kartDegeri = el('td', { class: 'param-kart-degeri' }, '—');
  const kok = el('tr', null,
    el('td', null, sec), el('th', { scope: 'row' }, ad), el('td', null, kimlikYaz(kimlik)),
    el('td', null, tip), el('td', null, sinif), el('td', null, `${alt} … ${ust}`), kartDegeri,
    el('td', null, girdi ?? 'Salt okunur', hata),
  );
  return { tanim, kok, arama: `${ad} ${kimlikYaz(kimlik)} ${kimlik} ${tip} ${sinif}`.toLowerCase(), sec, kartDegeri, deger: null, guncel: false, girdi, hata };
}

function kartDegeriniCiz(s: Satir): void {
  yaz(s.kartDegeri, s.deger === null ? '—' : `${s.deger}${s.guncel ? '' : ' (yeniden okuyun)'}`);
  s.kartDegeri.classList.toggle('param-bayat', !s.guncel);
}

panelBaslat('parametreler', ({ baglanti, komutlar, emniyet, icerik }) => {
  const katalog = new YerKatalogu(baglanti, () => emniyet.yerKomutlari());
  let iz = new YerYanitIzleyici(baglanti);
  let bagli = false;
  let calisma: YukCalistirmaDurum | null = null;
  let baglam = '';
  let oturum = new AbortController();
  let mesgul = false;
  let sonIstek = -Infinity;
  let yazimNesli = 0;
  const kayitlar: ParamKomutKaydi[] = [];
  let bekleyen: Pick<ParamKomutKaydi, 'istek' | 'tanim' | 'iz' | 'sinyal'> | null = null;

  const tabloKarti = kart('Parametreler');
  const kayitKarti = kart('Parametre komut kaydı');
  const suzgec = el('input', { type: 'search', placeholder: 'Örn. R_BARO veya 0x021E', 'aria-label': 'Parametreleri süz' });
  const sayac = el('span', { class: 'kart-not' });
  const secimiTemizle = el('button', { type: 'button', class: 'dugme' }, 'Seçimi temizle');
  const oku = el('button', { type: 'button', class: 'dugme', disabled: true }, 'Oku');
  const uygula = el('button', { type: 'button', class: 'dugme', disabled: true }, 'Uygula');
  const onay = el('input', { type: 'checkbox', disabled: true });
  const kaydet = el('button', { type: 'button', class: 'dugme', disabled: true }, 'Kalıcı kaydet');
  const komutDurumu = el('p', { class: 'kart-not' });
  const ileti = el('p', { role: 'status', class: 'param-ileti' });
  const kayitListesi = el('ol', { class: 'param-kayitlar' });
  const ilkKayit = el('p', { class: 'kart-not' }, 'Henüz parametre komutu gönderilmedi.');
  kayitKarti.govde.append(ilkKayit, kayitListesi);

  const sutunlar = ['Seç', 'Ad', 'Kimlik', 'Tip', 'Sınıf', 'Aralık', 'Karttan okunan değer', 'Yeni değer'];
  const satirlar = PARAMETRELER.map(paramSatiri);
  let gorunen = satirlar;
  const tablo = el('table', { class: 'tablo param-tablo' },
    el('thead', null, el('tr', null, ...sutunlar.map((s) => el('th', { scope: 'col' }, s)))),
    el('tbody', null, ...satirlar.map((s) => s.kok)),
  );
  tabloKarti.govde.append(
    el('div', { class: 'param-araclar' }, el('label', { class: 'param-araclar' }, 'Süz', suzgec), sayac, secimiTemizle),
    el('div', { class: 'param-araclar' }, oku, uygula, el('label', { class: 'param-araclar' }, onay, 'Karttaki parametreleri kalıcı belleğe kaydetmeyi onaylıyorum'), kaydet),
    el('p', { class: 'kart-not' }, 'A sınıfı çalışırken değişebilir. B sınıfı yalnız silahsızken değişebilir. Taslakları önce Uygula ile karta gönderin. Önceki bir komuttan kartta bekleyen değerler kaydetme sırasında uygulanabilir.'),
    komutDurumu, ileti, el('div', { class: 'param-tablo-kapsayici' }, tablo),
  );
  icerik.append(tabloKarti.kok, kayitKarti.kok);

  function komutTanimi(komut: ParamIstegi['komut']): KomutTanimi | null {
    const t = katalog.tanim(komut);
    return t?.sinif === 'notr' && t.onay === false && t.bilesik === (komut !== 'param_get') ? t : null;
  }

  function taslaklariOku(): { params: ParamDegisikligi[]; hatali: number } {
    const params: ParamDegisikligi[] = [];
    let hatali = 0;
    for (const s of satirlar) {
      if (s.girdi === null) continue;
      const bos = s.girdi.value.trim() === '';
      const p = bos ? null : paramGirdisi(s.tanim, s.girdi.value);
      const hataVar = !bos && p === null;
      s.girdi.setAttribute('aria-invalid', String(hataVar));
      yaz(s.hata, hataVar ? `${s.tanim.tip} · ${s.tanim.alt} … ${s.tanim.ust} aralığında değer girin.` : '');
      if (hataVar) hatali++;
      if (p !== null && (!s.guncel || s.deger === null || !paramAyniDeger(p.param_type, p.value, s.deger))) params.push(p);
    }
    return { params, hatali };
  }

  function dugmeleriCiz(): void {
    const secili = satirlar.filter((s) => s.sec.checked).length;
    const { params, hatali } = taslaklariOku();
    const acik = !mesgul && baglam !== '';
    oku.disabled = !acik || (secili === 0 && gorunen.length === 0) || komutTanimi('param_get') === null;
    uygula.disabled = !acik || hatali > 0 || params.length === 0 || komutTanimi('param_apply') === null;
    onay.disabled = !acik || komutTanimi('param_save') === null;
    kaydet.disabled = onay.disabled || !onay.checked;
    secimiTemizle.disabled = secili === 0 || mesgul;
    yaz(oku, `Oku (${secili || gorunen.length})`);
    yaz(uygula, params.length > 0 ? `Uygula (${params.length})` : 'Uygula');
    yaz(sayac, `${gorunen.length} / ${satirlar.length} görünür · ${secili} seçili${hatali ? ` · ${hatali} hatalı giriş` : ''}`);
    const eksik = (['param_get', 'param_apply', 'param_save'] as const).filter((k) => komutTanimi(k) === null);
    yaz(komutDurumu, !bagli ? 'Sunucu bağlantısı bekleniyor.' : katalog.hata() || (katalog.alinan() === null ? 'Komut kataloğu bekleniyor.'
      : eksik.length > 0 ? `Katalogda kullanılamayan komutlar · ${eksik.join(', ')}.` : baglam === '' ? 'Parametre komutları canlı bir çalıştırma gerektirir.' : ''));
  }

  function kayitCiz(g: ParamKomutKaydi, simdi = Date.now()): ParamSonucu {
    g.izKaydi = g.iz.iz(g.kayit.komut_no) ?? g.izKaydi;
    let r = paramSonucu(g.kayit, g.izKaydi, g.istek, g.tanim, simdi);
    if (g.sinyal.aborted && !r.nihai) {
      r = { ...r, baslik: 'SONUÇ BİLİNMİYOR', sinif: 'uyari', ayrinti: 'Çalıştırma ya da kart oturumu değişti.', nihai: true };
    }
    const no = g.kayit.komut_no === null ? '' : ` #${g.kayit.komut_no}`;
    const kimlik = g.istek.komut === 'param_get' ? ` · ${kimlikYaz(g.istek.parametreler.param_id)}` : '';
    yaz(g.sonuc, `${g.istek.komut}${no}${kimlik} · ${r.baslik} · ${r.ayrinti}`);
    sinifSec(g.kok, ['iyi', 'kotu', 'uyari', 'vurgu'], r.sinif);
    return r;
  }

  const kayitlariCiz = (): void => { for (const g of kayitlar) kayitCiz(g); };

  function yanitiBekle(g: ParamKomutKaydi): Promise<ParamSonucu | null> {
    const { sinyal } = g;
    return new Promise((coz) => {
      const son = (g.kayit.sonuc_zamani ?? Date.now()) + paramYanitBeklemeMs(g.istek);
      const zamanlayici = setTimeout(() => kontrol(Math.max(son, Date.now())), Math.max(0, son - Date.now()));
      const kaldir = g.iz.dinle(() => kontrol());
      sinyal.addEventListener('abort', iptal, { once: true });
      kontrol();

      function bitir(r: ParamSonucu | null): void {
        clearTimeout(zamanlayici);
        kaldir();
        sinyal.removeEventListener('abort', iptal);
        coz(r);
      }
      function iptal(): void { bitir(null); }
      function kontrol(simdi?: number): void {
        if (sinyal.aborted) return iptal();
        const r = kayitCiz(g, simdi);
        if (r.nihai) bitir(r);
      }
    });
  }

  async function gonder(istek: ParamIstegi, sinyal: AbortSignal): Promise<ParamSonucu | null> {
    const kalan = sonIstek + ISTEK_ARALIGI_MS - performance.now();
    if (kalan > 0) await new Promise((coz) => setTimeout(coz, Math.ceil(kalan)));
    const tanim = komutTanimi(istek.komut);
    if (sinyal.aborted || tanim === null) return null;
    sonIstek = performance.now();
    bekleyen = { istek, tanim, iz, sinyal };
    let cevap: Promise<KomutKaydi> | KomutKaydi;
    try {
      cevap = emniyet.yerGonder(istek.komut, istek.parametreler);
    } finally {
      bekleyen = null;
    }
    const kayit = await cevap;
    const g = kayitlar.find((g) => g.kayit === kayit);
    if (g === undefined) throw new Error('Parametre komut kaydı bulunamadı.');
    return yanitiBekle(g);
  }

  async function islemYap(islem: (sinyal: AbortSignal) => Promise<void>): Promise<void> {
    if (mesgul || baglam === '') return;
    mesgul = true;
    for (const s of satirlar) {
      s.sec.disabled = true;
      if (s.girdi !== null) s.girdi.readOnly = true;
    }
    dugmeleriCiz();
    try {
      await islem(oturum.signal);
    } catch (h) {
      yaz(ileti, h instanceof Error ? h.message : String(h));
    } finally {
      mesgul = false;
      for (const s of satirlar) {
        s.sec.disabled = false;
        if (s.girdi !== null) s.girdi.readOnly = baglam === '';
      }
      dugmeleriCiz();
    }
  }

  async function degerleriOku(sinyal: AbortSignal): Promise<void> {
    const secili = satirlar.filter((s) => s.sec.checked);
    const hedef = secili.length > 0 ? secili : gorunen;
    let okunan = 0;
    let sirasi = 0;
    for (const s of hedef) {
      yaz(ileti, `Okunuyor ${++sirasi} / ${hedef.length} · ${s.tanim.ad}`);
      const nesil = yazimNesli;
      const r = await gonder(paramGetIstegi(s.tanim.kimlik), sinyal);
      if (sinyal.aborted) return;
      const deger = r?.deger ?? null;
      s.guncel = deger !== null && nesil === yazimNesli;
      if (deger !== null) {
        s.deger = deger;
        okunan++;
      }
      kartDegeriniCiz(s);
      if (!r?.kartYaniti) {
        yaz(ileti, `Okuma durdu. ${okunan} / ${hedef.length} değer okundu. Ayrıntılar komut kaydında.`);
        return;
      }
    }
    yaz(ileti, `${okunan} / ${hedef.length} değer karttan okundu.`);
  }

  function degerleriBayatlat(): void {
    yazimNesli++;
    for (const s of satirlar) {
      s.guncel = false;
      kartDegeriniCiz(s);
    }
  }

  async function yazmaIstegi(istek: ParamIstegi, sinyal: AbortSignal): Promise<void> {
    yaz(ileti, 'Kartın yanıtı bekleniyor.');
    // Bileşik istek daha önce kartta bekletilmiş değerleri de uygulayabilir (A4-K81).
    degerleriBayatlat();
    const r = await gonder(istek, sinyal);
    if (sinyal.aborted) return;
    if (r?.kabul && istek.komut === 'param_apply') {
      for (const s of satirlar) if (s.girdi !== null) s.girdi.value = '';
    }
    yaz(ileti, r?.kabul ? `${r.ayrinti} Güncel değerler için Oku’yu kullanın.` : 'Ayrıntılar komut kaydında.');
  }

  function baglamiCiz(): void {
    const y = calisma;
    const yeni = bagli && y !== null && y.run_id !== '' && CANLI_DURUMLAR.has(DURUM_ADLARI[y.durum] ?? '')
      ? `${y.run_id}/${y.a1_oturum}` : '';
    if (yeni === baglam) return;
    if (mesgul) yaz(ileti, 'Çalıştırma ya da kart oturumu değişti. İşlem durdu.');
    else yaz(ileti, '');
    oturum.abort();
    kayitlariCiz();
    oturum = new AbortController();
    baglam = yeni;
    onay.checked = false;
    for (const s of satirlar) {
      s.deger = null;
      s.guncel = false;
      if (s.girdi !== null) {
        s.girdi.value = '';
        s.girdi.readOnly = mesgul || baglam === '';
      }
      kartDegeriniCiz(s);
    }
    dugmeleriCiz();
  }

  suzgec.addEventListener('input', () => {
    const terimler = suzgec.value.trim().toLowerCase().split(/\s+/);
    gorunen = satirlar.filter((s) => {
      s.kok.hidden = !terimler.every((t) => s.arama.includes(t));
      return !s.kok.hidden;
    });
    dugmeleriCiz();
  });
  secimiTemizle.addEventListener('click', () => {
    for (const s of satirlar) s.sec.checked = false;
    dugmeleriCiz();
  });
  tablo.addEventListener('input', dugmeleriCiz);
  onay.addEventListener('change', dugmeleriCiz);
  oku.addEventListener('click', () => { if (!oku.disabled) void islemYap(degerleriOku); });
  uygula.addEventListener('click', () => {
    const { params, hatali } = taslaklariOku();
    if (!uygula.disabled && hatali === 0 && params.length > 0) void islemYap((s) => yazmaIstegi(paramApplyIstegi(params), s));
  });
  kaydet.addEventListener('click', () => {
    if (kaydet.disabled || !onay.checked) return;
    onay.checked = false;
    void islemYap((s) => yazmaIstegi(paramSaveIstegi(), s));
  });

  komutlar.dinle((_, kayit) => {
    if (bekleyen !== null && kayit?.asama === 'gonderiliyor' && kayit.ozet.startsWith(`${bekleyen.istek.komut} `)) {
      const sonuc = el('span');
      const ozet = el('code', null, kayit.ozet);
      const kok = el('li', null, el('details', null, el('summary', null, sonuc), ozet));
      const okuma = bekleyen.istek.komut === 'param_get';
      kayitlar.unshift({ ...bekleyen, kayit, kok, sonuc, izKaydi: null });
      bekleyen = null;
      ilkKayit.hidden = true;
      kayitListesi.prepend(kok);
      const ayniTur = kayitlar.filter((g) => (g.istek.komut === 'param_get') === okuma);
      const eski = ayniTur.at(-1);
      if (eski !== undefined && ayniTur.length > (okuma ? 30 : 10)) {
        eski.kok.remove();
        kayitlar.splice(kayitlar.indexOf(eski), 1);
      }
    }
    kayitlariCiz();
  });
  iz.dinle(kayitlariCiz);
  katalog.dinle(dugmeleriCiz);
  baglanti.abone('calistirma/durum', (c) => {
    calisma = c.gecersiz.some((a) => a === 'durum' || a === 'run_id' || a === 'a1_oturum') ? null : c.yuk;
    baglamiCiz();
  });
  baglanti.olaylar((o) => {
    if (o.kaynak_kayit || o.gecmisten || o.tur !== 'yer_istasyonu_yaniti') return;
    const komut = o.ayrinti?.komut;
    if (komut === 'param_apply' || komut === 'param_save') {
      degerleriBayatlat();
      dugmeleriCiz();
    }
  });
  baglanti.durumDinle((b) => {
    const yeniBagli = b.durum === 'bagli';
    if (bagli && !yeniBagli) {
      calisma = null;
      iz.kapat();
      iz = new YerYanitIzleyici(baglanti);
      iz.dinle(kayitlariCiz);
    }
    bagli = yeniBagli;
    baglamiCiz();
    dugmeleriCiz();
  });
}, { icerikSinifi: 'param-panel' });
