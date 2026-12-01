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

export function gorevYukleBolumu(p: {
  baglanti: A3Baglanti;
  komutlar: KomutYoneticisi;
  emniyet: EmniyetIstekleri;
  katalog: YerKatalogu;
  iz: YerYanitIzleyici;
}): HTMLElement {
  const { baglanti: b, komutlar, emniyet, katalog, iz } = p;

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
    if (sureniyor()) return 'önceki yüklemenin sonucu bekleniyor';
    return '';
  };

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
    hazir = null;
    yerel.textContent = '';
    onizlemeYaz(null, [], '');
    const sema = gorevSemasi(tanim());
    if (sema === null) {
      yaz(yerel, `Denetlenemedi: ${semaNedeni() || 'komut şeması yok'}.`);
      ciz();
      return;
    }
    let ham: { ogeler: unknown[]; kaynak: string } | { hata: string };
    if (kaynakSecici.value === KAYNAK_SENARYO) {
      oku.disabled = true;
      try {
        ham = gorevOgeleriniCikar(await b.http.cozumlenmisSenaryo());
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
    onizlemeYaz(d.ogeler, [], ham.kaynak);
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
    oku.disabled = false;
    metin.hidden = kaynakSecici.value !== KAYNAK_YAPISTIR;
    hazir = null;
    onizlemeYaz(null, [], '');
    yerel.textContent = '';
    ciz();
  });
  metin.addEventListener('input', () => {
    // Metin değişti: önceki denetim geçersiz; yeniden denetlenmeden gönderilmez.
    okuNesli++;
    hazir = null;
    onizlemeYaz(null, [], '');
    ciz();
  });
  oku.addEventListener('click', () => void okuDenetle());
  yukle.addEventListener('click', gonder);

  komutlar.dinle((_, kayit) => {
    if (bekleyenYukleme !== null && kayit !== null && kayit.komut === 'yer_istasyonu_komut' && kayit.asama === 'gonderiliyor') {
      const bekleyen = bekleyenYukleme;
      bekleyenYukleme = null;
      yuklemeler.unshift({ kayit, adet: bekleyen.adet, kaynak: bekleyen.kaynak });
      if (yuklemeler.length > 8) yuklemeler.pop();
    }
    ciz();
  });
  iz.dinle(ciz);
  katalog.dinle(ciz);
  b.abone('calistirma/durum', (c) => {
    calisma = c.gecersiz.includes('durum') ? null : ((DURUM_ADLARI[c.yuk.durum] ?? null) as CalistirmaDurumAdi | null);
    zamanKipi = c.gecersiz.includes('kip') ? null : ((KIP_ADLARI[c.yuk.kip] ?? null) as KipAdi | null);
    ciz();
  });
  b.durumDinle((bd) => {
    if (bd.durum !== 'bagli') {
      okuNesli++;
      oku.disabled = false;
      calisma = null;
      zamanKipi = null;
    }
    ciz();
  });
  b.olaylar((o) => {
    if (o.gecmisten || o.kaynak_kayit) return;
    if (o.tur === 'senaryo_yuklendi' && kaynakSecici.value === KAYNAK_SENARYO) {
      okuNesli++;
      oku.disabled = false;
      if (hazir !== null) {
        hazir = null;
        onizlemeYaz(null, [], '');
        yaz(yerel, 'Yeni senaryo yüklendi; görevi yeniden okuyup denetleyin.');
      }
      ciz();
    }
  });
  ciz();
  return kok;
}
