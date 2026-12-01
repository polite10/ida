// "Görev yükle" bölümü (W5-gorev-yukleme, web tarafı): yüklü senaryonun görevini ya da yapıştırılan
// öğe listesini `mission_upload` komutuyla karta yükler. Mantık `a3/gorev-istek.ts`'tedir; bu dosya
// yalnız görünümdür.
//
//  - Komut, var olan yer istasyonu yolundan gider (`EmniyetIstekleri.yerGonder`): panel A1 iletilerini
//    ayrı ayrı göndermez; ağ geçidi MISSION_BEGIN, öğeler ve MISSION_END'i sırayla yürütür (A3-K105).
//  - Sonuç yalnız sunucunun bildirdiğinden gösterilir (W5-K44): 202 yanıtı "kuyrukta"dır; "KART KABUL
//    ETTİ" ancak `yer_istasyonu_yaniti` olayında ACCEPTED ve `adim` = null iken yazılır. Bir adım
//    reddedilirse `adim` ve ilgili A1 iletisi gösterilir.
//  - Hiçbir şey kendiliğinden yinelenmez; önceki yükleme sonuçlanmadan yenisi gönderilmez.
//  - Senaryodan okunan önizleme, okunduğu andaki yüklü senaryoya ve çalıştırmaya bağlıdır: bağlantı
//    koparsa önizleme geçersiz olur; çalıştırma kimliği değişirse yüklü senaryo sunucudan yeniden
//    okunur ve davranış özeti (A3-K80) ile öğeler aynı değilse önizleme geçersiz kılınır. Böylece bir
//    senaryonun görevi başka bir senaryonun koşusuna yüklenemez (inceleme bulgusu 6).
//  - Bu bölüm atış, silahlandırma ya da acil durdurma ile ilgili hiçbir arayüz öğesi içermez.

import type { A3Baglanti } from '../a3/baglanti';
import type { EmniyetIstekleri } from '../a3/emniyet-istek';
import { hataIletisi } from '../a3/hata';
import { A3Hatasi } from '../a3/http';
import type { CalistirmaDurumAdi, KipAdi } from '../a3/iletiler';
import { YUKLER } from '../a3/katalog';
import {
  bilesikGorunum,
  GOREV_ALANI,
  GOREV_KOMUTU,
  gorevMetniniOku,
  gorevOgeleriniCikar,
  gorevOgeleriniDenetle,
  gorevOzeti,
  gorevSemasi,
  type BilesikGorunum,
  type GorevOgesi,
  type YerKatalogu,
  type YerYanitIzleyici,
} from '../a3/gorev-istek';
import type { KomutKaydi, KomutYoneticisi } from '../a3/komut';
import { el, sinifSec, yaz } from '../ortak/dom';

interface Yukleme {
  kayit: KomutKaydi;
  adet: number;
  kaynak: string;
}

const DURUM_ADLARI = (YUKLER.yuk_calistirma_durum.find((a) => a.ad === 'durum') as unknown as { degerler: Record<number, string> }).degerler;
const KIP_ADLARI = (YUKLER.yuk_calistirma_durum.find((a) => a.ad === 'kip') as unknown as { degerler: Record<number, string> }).degerler;
const CANLI_DURUMLAR: ReadonlySet<CalistirmaDurumAdi> = new Set(['hazirlaniyor', 'kosuyor', 'duraklatildi']);
const TEKRAR_KIPLERI: ReadonlySet<KipAdi> = new Set(['tekrar_fizik', 'tekrar_girdi_sil', 'tekrar_yeniden_kurma']);

const ORNEK =
  '[{"item_type":"WAYPOINT","frame":"LOCAL","depth":0,"p":[0.3,0.3,0,0],"lat_e7":0,"lon_e7":0,"north_m":2,"east_m":0},\n {"item_type":"SURFACE","frame":"NONE","depth":0,"p":[0.25,0,0,0],"lat_e7":0,"lon_e7":0,"north_m":0,"east_m":0}]';

const KAYNAK_SENARYO = 'senaryo';
const KAYNAK_YAPISTIR = 'yapistir';

export interface GorevYukleBolumu {
  kok: HTMLElement;
  /** Abonelikleri ve zamanlayıcıyı kaldırır (bölüm belgeden çıkarılacaksa). */
  kapat(): void;
}

export function gorevYukleBolumu(p: {
  baglanti: A3Baglanti;
  komutlar: KomutYoneticisi;
  emniyet: EmniyetIstekleri;
  katalog: YerKatalogu;
  iz: YerYanitIzleyici;
}): GorevYukleBolumu {
  const { baglanti: b, komutlar, emniyet, katalog, iz } = p;
  const kaldir: (() => void)[] = [];

  const kaynakSecici = el(
    'select',
    { class: 'denetim-girdi gk-genis', 'aria-label': 'Görev kaynağı' },
    el('option', { value: KAYNAK_SENARYO }, 'Yüklü senaryonun görevi'),
    el('option', { value: KAYNAK_YAPISTIR }, 'Yapıştırılan öğe listesi (JSON)'),
  );
  const metin = el('textarea', {
    class: 'gk-metin',
    rows: '6',
    spellcheck: 'false',
    placeholder: ORNEK,
    'aria-label': 'Görev öğeleri (JSON)',
    hidden: true,
  });
  const oku = el('button', { class: 'dugme', type: 'button' }, 'Oku ve denetle');
  const yukle = el('button', { class: 'dugme gk-ana-dugme', type: 'button' }, 'Görevi karta yükle');
  const onizleme = el('div', { class: 'gk-onizleme', role: 'status', 'aria-live': 'polite' });
  const yerel = el('div', { class: 'onay-ileti', role: 'status' });

  const sonucBaslik = el('span', { class: 'cip notr' }, '—');
  const sonucAyrinti = el('div', { class: 'gk-sonuc-ayrinti' }, 'Bu oturumda görev yüklenmedi.');
  const sonucMeta = el('div', { class: 'aciklama-satiri' });
  const gecmis = el('ul', { class: 'islem-liste gk-gecmis' });

  const kok = el(
    'div',
    { class: 'gk-bolum-ic' },
    el(
      'div',
      { class: 'aciklama-satiri' },
      'Görevi tek `mission_upload` komutu olarak gönderir. Ağ geçidi MISSION_BEGIN, öğeler ve MISSION_END iletilerini sırayla, her birinin ACCEPTED yanıtını bekleyerek karta verir; görev, kartın yanıtı gelmeden kabul edilmiş sayılmaz.',
    ),
    el('label', { class: 'gk-satir' }, el('span', { class: 'gk-etiket' }, 'Kaynak'), kaynakSecici),
    metin,
    el('div', { class: 'gk-dugmeler' }, oku, yukle),
    yerel,
    onizleme,
    el('div', { class: 'gk-sonuc' }, el('div', { class: 'gk-sonuc-bas' }, el('span', { class: 'etiket' }, 'Son yükleme'), sonucBaslik), sonucAyrinti, sonucMeta),
    gecmis,
  );

  // ---- Durum ----
  let calisma: CalistirmaDurumAdi | null = null;
  let zamanKipi: KipAdi | null = null;
  let hazir: GorevOgesi[] | null = null;
  let hazirKaynak = '';
  /**
   * Senaryodan okunan önizlemenin bağlamı: yüklü senaryonun davranış özeti (`Ida-Davranis-Ozeti`),
   * öğelerin okunduğu andaki yazımı ve o andaki çalıştırma kimliği. Yapıştırılan listede null.
   */
  let hazirSenaryo: { ozet: string | null; ogeler: string; run: string | null; dogrulaniyor: boolean } | null = null;
  let runId: string | null = null;
  let runBilindi = false;
  let dogrulamaNesli = 0;
  let okuNesli = 0;
  let bekleyenYukleme: { adet: number; kaynak: string } | null = null;
  const yuklemeler: Yukleme[] = [];
  let tik: ReturnType<typeof setInterval> | null = null;

  const tanim = (): ReturnType<YerKatalogu['tanim']> => katalog.tanim(GOREV_KOMUTU);
  const gorunum = (y: Yukleme): BilesikGorunum =>
    bilesikGorunum(y.kayit, iz.iz(y.kayit.komut_no), { komut: GOREV_KOMUTU, tanim: tanim(), tekrar: y.adet, simdi: Date.now() });
  const sureniyor = (): boolean => {
    const son = yuklemeler[0];
    return son !== undefined && !gorunum(son).nihai;
  };

  const semaNedeni = (): string => {
    if (b.bilgi.durum !== 'bagli') return 'sunucuyla bağlantı yok';
    if (katalog.alinan() === null) return katalog.hata() !== '' ? katalog.hata() : 'yer istasyonu komut listesi henüz alınmadı';
    if (tanim() === null) return `sunucunun yer istasyonu listesinde ${GOREV_KOMUTU} yok`;
    if (gorevSemasi(tanim()) === null) return `${GOREV_KOMUTU} parametre şeması listede okunamadı`;
    return '';
  };

  const yukleNedeni = (): string => {
    const sn = semaNedeni();
    if (sn !== '') return sn;
    if (calisma === null) return 'sunucudan çalıştırma durumu henüz gelmedi';
    if (zamanKipi !== null && TEKRAR_KIPLERI.has(zamanKipi)) return `tekrar oynatma kipi (${zamanKipi}); canlı yer istasyonu komutları kapalıdır`;
    if (!CANLI_DURUMLAR.has(calisma)) return `canlı çalıştırma yok (durum: ${calisma})`;
    if (hazir === null) return 'önce görevi okuyup denetleyin';
    if (hazirSenaryo !== null) {
      if (hazirSenaryo.dogrulaniyor) return 'çalıştırma değişti; senaryo önizlemesi sunucudan yeniden doğrulanıyor';
      if (!runBilindi || hazirSenaryo.run !== runId) return 'senaryo önizlemesi başka bir çalıştırmada okundu; görevi yeniden okuyup denetleyin';
    }
    if (sureniyor()) return 'önceki yüklemenin sonucu bekleniyor';
    return '';
  };

  /** Önizlemeyi geçersiz kılar; bekleyen okuma ve doğrulama yanıtları da kullanılamaz olur. */
  const gecersizKil = (ileti: string): void => {
    okuNesli++;
    dogrulamaNesli++;
    oku.disabled = false;
    const vardi = hazir !== null;
    hazir = null;
    hazirSenaryo = null;
    if (vardi) {
      onizlemeYaz(null, [], '');
      yaz(yerel, ileti);
    }
  };

  /**
   * Çalıştırma kimliği değişti: senaryodan okunan önizleme, yüklü senaryo hâlâ aynıysa (davranış özeti
   * ve öğeler) yeni çalıştırmaya bağlanır; değilse ya da doğrulanamıyorsa geçersiz kılınır.
   */
  async function yenidenDogrula(yeniRun: string | null): Promise<void> {
    const hs = hazirSenaryo;
    if (hs === null) return;
    const nesil = ++dogrulamaNesli;
    hs.dogrulaniyor = true;
    ciz();
    let ayni = false;
    try {
      const r = await b.http.cozumlenmisSenaryoOzetli();
      const o = gorevOgeleriniCikar(r.senaryo);
      ayni = hs.ozet !== null && r.ozet !== null && r.ozet === hs.ozet && !('hata' in o) && JSON.stringify(o.ogeler) === hs.ogeler;
    } catch {
      ayni = false;
    }
    if (nesil !== dogrulamaNesli || hazirSenaryo !== hs) return;
    hs.dogrulaniyor = false;
    if (ayni && runBilindi && runId === yeniRun) hs.run = yeniRun;
    else gecersizKil('Çalıştırma değişti ve yüklü senaryo önizlemeyle aynı değil (ya da doğrulanamadı); görevi yeniden okuyup denetleyin.');
    ciz();
  }

  const ciz = (): void => {
    const neden = yukleNedeni();
    yukle.setAttribute('aria-disabled', neden === '' ? 'false' : 'true');
    yukle.classList.toggle('kapali', neden !== '');
    yukle.title = neden === '' ? 'Görevi karta yükler (mission_upload)' : `Şu an kullanılamaz: ${neden}`;
    const son = yuklemeler[0];
    if (son !== undefined) {
      const g = gorunum(son);
      yaz(sonucBaslik, g.baslik);
      sinifSec(sonucBaslik, ['iyi', 'uyari', 'kotu', 'notr', 'vurgu'], g.sinif);
      yaz(sonucAyrinti, g.ayrinti);
      yaz(sonucMeta, `${son.adet} öğe · kaynak: ${son.kaynak}${son.kayit.komut_no !== null ? ` · komut #${son.kayit.komut_no}` : ''} · ${new Date(son.kayit.gonderildi).toLocaleTimeString('tr-TR')}`);
    }
    gecmis.replaceChildren(
      ...yuklemeler.slice(1, 5).map((y) => {
        const g = gorunum(y);
        return el(
          'li',
          { class: 'islem' },
          el('span', { class: 'zaman' }, new Date(y.kayit.gonderildi).toLocaleTimeString('tr-TR')),
          el('span', { class: `cip ${g.sinif}` }, g.baslik),
          el('span', { class: 'islem-metin' }, `${y.adet} öğe · ${y.kaynak}`),
        );
      }),
    );
    // Sonuç sürerken geçen süre ve eşik için saniyede bir tazele.
    if (sureniyor() && tik === null) tik = setInterval(ciz, 1000);
    else if (!sureniyor() && tik !== null) {
      clearInterval(tik);
      tik = null;
    }
  };

  function onizlemeYaz(ogeler: GorevOgesi[] | null, hatalar: readonly string[], kaynak: string): void {
    onizleme.replaceChildren();
    sinifSec(onizleme, ['gk-hata'], hatalar.length > 0 ? 'gk-hata' : null);
    if (hatalar.length > 0) {
      onizleme.append(el('div', { class: 'gk-hata-baslik' }, 'Gönderilmedi: öğe listesinde hata var.'), el('ul', { class: 'gk-hata-liste' }, ...hatalar.map((h) => el('li', null, h))));
      return;
    }
    if (ogeler === null) return;
    const o = gorevOzeti(ogeler);
    onizleme.append(
      el('div', null, `${o.adet} öğe (${o.turler.map(([t, n]) => `${t} ×${n}`).join(', ')}) · kaynak: ${kaynak}${o.enDerin !== null ? ` · en derin ${o.enDerin} m` : ''}`),
      el('div', { class: 'aciklama-satiri' }, `ilk: ${o.ilk}`),
      el('div', { class: 'aciklama-satiri' }, `son: ${o.son}`),
      el('div', { class: 'aciklama-satiri' }, 'Yerel denetim yalnız bariz hataları yakalar; öğe türüne özgü kuralların hakemi sunucudur (422 gecersiz_deger).'),
    );
  }

  async function okuDenetle(): Promise<void> {
    const nesil = ++okuNesli;
    dogrulamaNesli++;
    hazir = null;
    hazirSenaryo = null;
    let senaryoBaglami: { ozet: string | null; ogeler: string; run: string | null } | null = null;
    yerel.textContent = '';
    onizlemeYaz(null, [], '');
    const sema = gorevSemasi(tanim());
    if (sema === null) {
      yaz(yerel, `Denetlenemedi: ${semaNedeni() || 'komut şeması yok'}.`);
      ciz();
      return;
    }
    let ham: { ogeler: unknown[]; kaynak: string } | { hata: string };
    if (kaynakSecici.value === KAYNAK_SENARYO && !runBilindi) {
      // Önizleme okunduğu çalıştırmaya bağlanır: çalıştırma kimliği bilinmeden okunmaz.
      ham = { hata: 'Yüklü senaryo okunmadı: sunucudan çalıştırma durumu henüz gelmedi.' };
    } else if (kaynakSecici.value === KAYNAK_SENARYO) {
      oku.disabled = true;
      const okunanRun = runId;
      try {
        const r = await b.http.cozumlenmisSenaryoOzetli();
        ham = gorevOgeleriniCikar(r.senaryo);
        if (!('hata' in ham)) senaryoBaglami = { ozet: r.ozet, ogeler: JSON.stringify(ham.ogeler), run: okunanRun };
      } catch (h) {
        const kod = h instanceof A3Hatasi ? h.kod : 'ag_hatasi';
        ham = { hata: `Yüklü senaryo okunamadı: ${hataIletisi(kod, h instanceof Error ? h.message : null)}` };
      } finally {
        if (nesil === okuNesli) oku.disabled = false;
      }
      if (nesil !== okuNesli) return;
      if (!('hata' in ham)) ham = { ogeler: ham.ogeler, kaynak: 'yüklü senaryo (gorev.ogeler)' };
    } else {
      ham = gorevMetniniOku(metin.value);
      if (!('hata' in ham)) ham = { ogeler: ham.ogeler, kaynak: `yapıştırılan liste (${ham.kaynak})` };
    }
    if ('hata' in ham) {
      onizlemeYaz(null, [ham.hata], '');
      ciz();
      return;
    }
    const guncelSema = gorevSemasi(tanim());
    if (guncelSema === null) {
      yaz(yerel, `Denetlenemedi: ${semaNedeni() || 'komut şeması yok'}.`);
      ciz();
      return;
    }
    const d = gorevOgeleriniDenetle(ham.ogeler, guncelSema);
    if ('hatalar' in d) {
      onizlemeYaz(null, d.hatalar, ham.kaynak);
      ciz();
      return;
    }
    hazir = d.ogeler;
    hazirKaynak = ham.kaynak;
    hazirSenaryo = senaryoBaglami === null ? null : { ...senaryoBaglami, dogrulaniyor: false };
    onizlemeYaz(d.ogeler, [], ham.kaynak);
    // Okuma sürerken çalıştırma değiştiyse önizleme yeni çalıştırmaya ancak doğrulanarak bağlanır.
    if (hazirSenaryo !== null && hazirSenaryo.run !== runId) void yenidenDogrula(runId);
    ciz();
  }

  function gonder(): void {
    const neden = yukleNedeni();
    if (neden !== '' || hazir === null) {
      yaz(yerel, `Gönderilmedi: ${neden}.`);
      return;
    }
    const sema = gorevSemasi(tanim());
    if (sema === null) return;
    // Katalog yeniden alınmış olabilir: gönderim anındaki şemayla bir kez daha denetle.
    const d = gorevOgeleriniDenetle(hazir, sema);
    if ('hatalar' in d) {
      hazir = null;
      hazirSenaryo = null;
      onizlemeYaz(null, d.hatalar, hazirKaynak);
      ciz();
      return;
    }
    yerel.textContent = '';
    bekleyenYukleme = { adet: d.ogeler.length, kaynak: hazirKaynak };
    let sonuc: Promise<KomutKaydi> | KomutKaydi;
    try {
      sonuc = emniyet.yerGonder(GOREV_KOMUTU, { [GOREV_ALANI]: d.ogeler });
    } finally {
      bekleyenYukleme = null;
    }
    ciz();
    void Promise.resolve(sonuc).then(ciz);
  }

  kaynakSecici.addEventListener('change', () => {
    okuNesli++;
    dogrulamaNesli++;
    oku.disabled = false;
    metin.hidden = kaynakSecici.value !== KAYNAK_YAPISTIR;
    hazir = null;
    hazirSenaryo = null;
    onizlemeYaz(null, [], '');
    yerel.textContent = '';
    ciz();
  });
  metin.addEventListener('input', () => {
    // Metin değişti: önceki denetim geçersiz; yeniden denetlenmeden gönderilmez.
    okuNesli++;
    hazir = null;
    hazirSenaryo = null;
    onizlemeYaz(null, [], '');
    ciz();
  });
  oku.addEventListener('click', () => void okuDenetle());
  yukle.addEventListener('click', gonder);

  kaldir.push(komutlar.dinle((_, kayit) => {
    if (bekleyenYukleme !== null && kayit !== null && kayit.komut === 'yer_istasyonu_komut' && kayit.asama === 'gonderiliyor') {
      const bekleyen = bekleyenYukleme;
      bekleyenYukleme = null;
      yuklemeler.unshift({ kayit, adet: bekleyen.adet, kaynak: bekleyen.kaynak });
      if (yuklemeler.length > 8) yuklemeler.pop();
    }
    ciz();
  }));
  kaldir.push(iz.dinle(ciz));
  kaldir.push(katalog.dinle(ciz));
  kaldir.push(b.abone('calistirma/durum', (c) => {
    calisma = c.gecersiz.includes('durum') ? null : ((DURUM_ADLARI[c.yuk.durum] ?? null) as CalistirmaDurumAdi | null);
    zamanKipi = c.gecersiz.includes('kip') ? null : ((KIP_ADLARI[c.yuk.kip] ?? null) as KipAdi | null);
    const yeniRun = c.yuk.run_id === '' ? null : c.yuk.run_id;
    const degisti = !runBilindi || yeniRun !== runId;
    runBilindi = true;
    runId = yeniRun;
    // Senaryodan okunan önizleme okunduğu çalıştırmaya bağlıdır: çalıştırma değişince yeniden doğrulanır.
    if (degisti && hazirSenaryo !== null && hazirSenaryo.run !== yeniRun) void yenidenDogrula(yeniRun);
    ciz();
  }));
  kaldir.push(b.durumDinle((bd) => {
    if (bd.durum !== 'bagli') {
      calisma = null;
      zamanKipi = null;
      runBilindi = false;
      runId = null;
      // Kopukluk sırasında başka bir istemci senaryoyu ve koşuyu değiştirmiş olabilir; `senaryo_yuklendi`
      // olayı da geri alınamayabilir: senaryodan okunan önizleme tutulmaz.
      if (hazirSenaryo !== null) gecersizKil('Bağlantı koptu; senaryo görevi yeniden okunup denetlenmeli.');
      else {
        okuNesli++;
        oku.disabled = false;
      }
    }
    ciz();
  }));
  kaldir.push(b.olaylar((o) => {
    if (o.gecmisten || o.kaynak_kayit) return;
    if (o.tur === 'senaryo_yuklendi' && kaynakSecici.value === KAYNAK_SENARYO) {
      gecersizKil('Yeni senaryo yüklendi; görevi yeniden okuyup denetleyin.');
      ciz();
    }
  }));
  ciz();
  return {
    kok,
    kapat(): void {
      okuNesli++;
      dogrulamaNesli++;
      if (tik !== null) clearInterval(tik);
      tik = null;
      for (const k of kaldir) k();
      kaldir.length = 0;
    },
  };
}
