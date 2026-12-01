// Panel 5 — Arızalar (W5-ariza-enjeksiyon; A3 §3.6, A3-K81…K88).
//
// Katalogdan elle arıza enjeksiyonu (`POST /api/v1/arizalar`), etkin arızalar listesi
// (`ariza/etkin` akışı + `GET /api/v1/arizalar/etkin`) ve etkin listeden kaldırma
// (`POST /api/v1/arizalar/{fault_id}/kaldir`). Komut sonuçları `komutlar.dinle` ile izlenir;
// iyimser gösterim yoktur.

import { ArizaIstekleri, type ArizaKatalogTuru, type ArizaSinifiAdi, type EtkinArizaJson } from '../a3/ariza-istek';
import { hatadanIleti, ucYok } from '../a3/hata';
import { A3Hatasi } from '../a3/http';
import type { A5Raporu, CalistirmaDurumAdi } from '../a3/iletiler';
import { YUKLER, type YukArizaEtkinArizalarOge } from '../a3/katalog';
import type { KomutKaydi } from '../a3/komut';
import { tamsayi } from '../ortak/bicim';
import { el, kart, sinifSec, yaz } from '../ortak/dom';
import { panelBaslat } from '../ortak/kabuk';
import { kaynakIsareti } from '../ortak/kaynak';
import { formAlanlari, parametreleriOku, type FormAlani } from '../ortak/sema-form';

type DegerHaritasi = { degerler: Record<number, string> };
const DURUM_ADLARI = (YUKLER.yuk_calistirma_durum.find((a) => a.ad === 'durum') as unknown as DegerHaritasi).degerler;

const SINIF_ETIKETI: Readonly<Record<ArizaSinifiAdi, string>> = {
  sensor: 'Sensör',
  aktuator: 'Aktüatör',
  guc: 'Güç',
  baglanti: 'Bağlantı',
  protokol: 'Protokol',
  sistem: 'Sistem',
};

const SINIF_KODU: readonly ArizaSinifiAdi[] = ['sensor', 'aktuator', 'guc', 'baglanti', 'protokol', 'sistem'];
const BASLIKLAR = ['Kimlik', 'Sınıf', 'Tür', 'Hedef', 'Kaynak', 'Başlangıç adımı', 'Bitiş adımı', 'İşlem'];
const YOK_METNI = 'Sunucu arıza kataloğu ucunu sunmuyor (404 / 405).';

interface EtkinArizaSatiri {
  fault_id: string;
  sinif: ArizaSinifiAdi;
  hedef: string;
  tur: string;
  kaynak: 'senaryo' | 'elle';
  baslangic_adimi: number | bigint;
  bitis_adimi: number | bigint | null;
}

function nesneOku(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function hedefSecenekleri(tur: ArizaKatalogTuru): string[] {
  const oz = nesneOku(tur.parametre_semasi.properties);
  const hedef = oz === null ? null : nesneOku(oz.hedef);
  if (hedef === null || !Array.isArray(hedef.enum)) return [];
  return hedef.enum.filter((x): x is string => typeof x === 'string');
}

function siddetSemasi(tur: ArizaKatalogTuru): Record<string, unknown> | null {
  const oz = nesneOku(tur.parametre_semasi.properties);
  return oz === null ? null : nesneOku(oz.siddet);
}

function siraBozVar(tur: ArizaKatalogTuru): boolean {
  const oz = nesneOku(tur.parametre_semasi.properties);
  return oz !== null && nesneOku(oz.sira_boz) !== null;
}

function varsayilanMetin(sema: Record<string, unknown>, ad: string): string {
  const oz = nesneOku(sema.properties);
  const alan = oz === null ? null : nesneOku(oz[ad]);
  if (alan === null || alan.default === undefined) return '';
  return String(alan.default);
}

function akisSatiri(a: YukArizaEtkinArizalarOge): EtkinArizaSatiri {
  const sinif = SINIF_KODU[a.sinif] ?? 'sistem';
  return {
    fault_id: a.fault_id,
    sinif,
    hedef: a.hedef,
    tur: a.tur,
    kaynak: a.kaynak === 0 ? 'senaryo' : 'elle',
    baslangic_adimi: a.baslangic_adimi,
    bitis_adimi: a.bitis_adimi,
  };
}

function jsonSatiri(a: EtkinArizaJson): EtkinArizaSatiri {
  return {
    fault_id: a.fault_id,
    sinif: a.sinif,
    hedef: a.hedef,
    tur: a.tur,
    kaynak: a.kaynak,
    baslangic_adimi: a.baslangic_adimi,
    bitis_adimi: a.bitis_adimi,
  };
}

panelBaslat('ariza', ({ baglanti, komutlar, icerik }) => {
  icerik.classList.add('ariza-izgara');
  const istekler = new ArizaIstekleri(baglanti, komutlar);

  // ---- Durum (yalnız sunucudan) ----
  let bagli = false;
  let durum: CalistirmaDurumAdi | null = null;
  let runId: string | null = null;
  let simTNs = 0;
  let katalog: ArizaKatalogTuru[] = [];
  let katalogYok = false;
  let katalogYuklendi = false;
  let etkinSatirlar: EtkinArizaSatiri[] = [];
  let etkinAlindi = false;
  let etkinNesli = 0;
  let katalogNesli = 0;
  /** Tabloda çizili satırların özeti; veri değişmedikçe satırlar (ve "Kaldır" düğmeleri) yeniden kurulmaz. */
  let tabloImzasi: string | null = null;

  // ---- 1. Enjeksiyon formu kartı ----
  const formKarti = kart('Elle arıza enjeksiyonu');
  const katalogIleti = el('div', { class: 'ariza-ileti', role: 'status' }, 'Bağlantı bekleniyor.');

  const sinifSecim = el('select', { class: 'denetim-girdi ariza-girdi', id: 'ariza-sinif' });
  const turSecim = el('select', { class: 'denetim-girdi ariza-girdi', id: 'ariza-tur' });
  const hedefSecim = el('select', { class: 'denetim-girdi ariza-girdi', id: 'ariza-hedef' });
  const hedefSatir = el(
    'div',
    { class: 'ariza-satir' },
    el('label', { class: 'ariza-etiket', for: 'ariza-hedef' }, 'Hedef'),
    hedefSecim,
  );

  const siddetKutusu = el('div', { class: 'ariza-form' });
  let siddetAlanlari: FormAlani[] = [];
  let siddetGirdileri = new Map<string, HTMLInputElement | HTMLSelectElement>();
  let siddetHatalari = new Map<string, HTMLElement>();

  const siraBozGirdi = el('input', { type: 'checkbox', id: 'ariza-sira-boz' });
  const siraBozSatir = el(
    'label',
    { class: 'ariza-onay-satir', hidden: true },
    siraBozGirdi,
    'Teslim sırasını boz (sira_boz)',
  );

  const desenSecim = el(
    'select',
    { class: 'denetim-girdi ariza-girdi', id: 'ariza-desen' },
    el('option', { value: 'surekli' }, 'Sürekli'),
    el('option', { value: 'bernoulli' }, 'Bernoulli'),
    el('option', { value: 'gilbert_elliott' }, 'Gilbert–Elliott'),
  );
  // Sayı girdilerinde `step="any"`: HTML adım tabanı `min` olduğundan (`min=0.001`, `step=0.1`)
  // 1 ve 2 gibi varsayılanlar geçersiz sayılıyor ve yerel form doğrulaması gönderimi, odaklanamayan
  // (gizli) bir girdi yüzünden sessizce engelliyordu. Aralık denetimi (min/max) kalır; asıl
  // doğrulama gönderim işleyicisinde ve sunucudadır.
  const desenPGirdi = el('input', {
    class: 'denetim-girdi ariza-girdi',
    id: 'ariza-desen-p',
    type: 'number',
    step: 'any',
    min: '0',
    max: '1',
    value: '0.5',
  });
  const desenIyiGirdi = el('input', {
    class: 'denetim-girdi ariza-girdi',
    id: 'ariza-desen-iyi',
    type: 'number',
    step: 'any',
    min: '0.001',
    value: '2',
  });
  const desenKotuGirdi = el('input', {
    class: 'denetim-girdi ariza-girdi',
    id: 'ariza-desen-kotu',
    type: 'number',
    step: 'any',
    min: '0.001',
    value: '1',
  });
  const desenPKutusu = el(
    'div',
    { class: 'ariza-satir', hidden: true },
    el('label', { class: 'ariza-etiket', for: 'ariza-desen-p' }, 'Olasılık p (0–1)'),
    desenPGirdi,
  );
  const desenGeKutusu = el(
    'div',
    { class: 'ariza-satir-iki', hidden: true },
    el(
      'div',
      { class: 'ariza-satir' },
      el('label', { class: 'ariza-etiket', for: 'ariza-desen-iyi' }, 'İyi süre (s)'),
      desenIyiGirdi,
    ),
    el(
      'div',
      { class: 'ariza-satir' },
      el('label', { class: 'ariza-etiket', for: 'ariza-desen-kotu' }, 'Kötü süre (s)'),
      desenKotuGirdi,
    ),
  );
  const desenBolumu = el(
    'div',
    { class: 'ariza-form', hidden: true },
    el(
      'div',
      { class: 'ariza-satir' },
      el('label', { class: 'ariza-etiket', for: 'ariza-desen' }, 'Zaman deseni'),
      desenSecim,
    ),
    desenPKutusu,
    desenGeKutusu,
  );

  const sureGirdi = el('input', {
    class: 'denetim-girdi ariza-girdi',
    id: 'ariza-sure',
    type: 'number',
    step: 'any',
    min: '0',
    value: '0',
  });
  const baslangicSecim = el(
    'select',
    { class: 'denetim-girdi ariza-girdi', id: 'ariza-baslangic' },
    el('option', { value: 'hemen' }, 'Hemen (sonraki adım)'),
    el('option', { value: 'sim_zamani' }, 'Sim zamanı (gelecek)'),
  );
  const baslangicZGirdi = el('input', {
    class: 'denetim-girdi ariza-girdi',
    id: 'ariza-baslangic-s',
    type: 'number',
    step: 'any',
    min: '0',
    value: '5',
  });
  const baslangicZSatir = el(
    'div',
    { class: 'ariza-satir', hidden: true },
    el('label', { class: 'ariza-etiket', for: 'ariza-baslangic-s' }, 'Başlangıç sim zamanı (s)'),
    baslangicZGirdi,
  );

  const enjekteDugme = el('button', { class: 'dugme', type: 'submit', id: 'ariza-gonder' }, 'Arıza enjekte et');
  const formHata = el('div', { class: 'ariza-hata' });
  const komutIleti = el('div', { class: 'ariza-ileti', role: 'status' });
  const raporListe = el('ul', { class: 'ariza-bulgular', hidden: true });

  const form = el(
    'form',
    { class: 'ariza-form', hidden: true },
    el(
      'div',
      { class: 'ariza-satir-iki' },
      el(
        'div',
        { class: 'ariza-satir' },
        el('label', { class: 'ariza-etiket', for: 'ariza-sinif' }, 'Sınıf'),
        sinifSecim,
      ),
      el(
        'div',
        { class: 'ariza-satir' },
        el('label', { class: 'ariza-etiket', for: 'ariza-tur' }, 'Tür'),
        turSecim,
      ),
    ),
    hedefSatir,
    siddetKutusu,
    siraBozSatir,
    desenBolumu,
    el(
      'div',
      { class: 'ariza-satir-iki' },
      el(
        'div',
        { class: 'ariza-satir' },
        el('label', { class: 'ariza-etiket', for: 'ariza-sure' }, 'Süre (s; 0 = süresiz)'),
        sureGirdi,
      ),
      el(
        'div',
        { class: 'ariza-satir' },
        el('label', { class: 'ariza-etiket', for: 'ariza-baslangic' }, 'Başlangıç'),
        baslangicSecim,
      ),
    ),
    baslangicZSatir,
    formHata,
    el('div', { class: 'ariza-eylem' }, enjekteDugme),
    komutIleti,
    raporListe,
  );

  formKarti.govde.append(katalogIleti, form);

  // ---- 2. Etkin arızalar kartı ----
  // Kayıttan izleme (A3-K112): izleme sürerken liste kayıttaki etkin arızaları gösterir; başlık bunu işaretler.
  const listeKaynak = kaynakIsareti();
  const listeKarti = kart('Etkin arızalar', listeKaynak.cip);
  const listeBilgi = el('div', { class: 'ariza-ileti', role: 'status' }, 'Bağlantı bekleniyor.');
  const govde = el('tbody');
  const tablo = el(
    'table',
    { class: 'tablo', hidden: true, 'aria-label': 'Etkin arızalar' },
    el('thead', null, el('tr', null, ...BASLIKLAR.map((ad) => el('th', { scope: 'col' }, ad)))),
    govde,
  );
  listeKarti.govde.append(listeBilgi, el('div', { style: 'overflow-x:auto' }, tablo));
  icerik.append(formKarti.kok, listeKarti.kok);

  // ---- Yardımcılar ----
  const mesaj = (hedefEl: HTMLElement, metin: string, sinif: 'iyi' | 'uyari' | 'kotu' | null = null): void => {
    yaz(hedefEl, metin);
    sinifSec(hedefEl, ['iyi', 'uyari', 'kotu'], sinif);
  };

  const enjeksiyonEtkin = (): boolean =>
    bagli && (durum === 'kosuyor' || durum === 'duraklatildi') && !katalogYok && katalog.length > 0;

  const kaldirEtkin = (): boolean => bagli && (durum === 'kosuyor' || durum === 'duraklatildi');

  function seciliTur(): ArizaKatalogTuru | null {
    const sinif = sinifSecim.value;
    const tur = turSecim.value;
    return katalog.find((k) => k.sinif === sinif && k.tur === tur) ?? null;
  }

  function dugmeleriGuncelle(): void {
    const etkin = enjeksiyonEtkin() && seciliTur() !== null;
    enjekteDugme.disabled = !etkin;
    enjekteDugme.classList.toggle('kapali', !etkin);
    if (!bagli) enjekteDugme.title = 'Sunucuyla bağlantı yok';
    else if (durum !== 'kosuyor' && durum !== 'duraklatildi') {
      enjekteDugme.title = 'Arıza enjeksiyonu yalnız koşuyor ya da duraklatıldı durumunda yapılabilir (A3-K82)';
    } else enjekteDugme.title = '';

    const kEtkin = kaldirEtkin();
    for (const d of govde.querySelectorAll<HTMLButtonElement>('button[data-kaldir]')) {
      d.disabled = !kEtkin;
      d.classList.toggle('kapali', !kEtkin);
    }
  }

  function raporTemizle(): void {
    raporListe.replaceChildren();
    raporListe.hidden = true;
  }

  function raporGoster(rapor: A5Raporu): void {
    raporListe.replaceChildren(
      ...rapor.bulgular.map((b) => el('li', null, el('span', { class: 'sabit' }, `[${b.kural}] ${b.yol}`), `: ${b.ileti}`)),
    );
    raporListe.hidden = rapor.bulgular.length === 0;
  }

  /**
   * O an görünmeyen (kendisi ya da bir üst kapsayıcısı `hidden`) form denetimlerini `disabled`
   * yapar: devre dışı denetim yerel form doğrulamasından ve gönderimden çıkar. Aksi halde gizli
   * bir girdinin geçersiz değeri, odaklanamadığı için ileti de göstermeden gönderimi engelleyebilir.
   * `hidden` bayrağı değişen her yerden sonra çağrılır; gönderim işleyicisi yalnız ilgili
   * (görünür) denetimleri okur, devre dışı denetimin `value` değeri okunabilir kalır.
   */
  function gizlileriDevreDisiBirak(): void {
    for (const g of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')) {
      let gizli = false;
      for (let ata = g.parentElement; ata !== null && ata !== form; ata = ata.parentElement) {
        if (ata.hidden) {
          gizli = true;
          break;
        }
      }
      if (g.disabled !== gizli) g.disabled = gizli;
    }
  }

  function desenGuncelle(): void {
    const d = desenSecim.value;
    desenPKutusu.hidden = d !== 'bernoulli';
    desenGeKutusu.hidden = d !== 'gilbert_elliott';
    gizlileriDevreDisiBirak();
  }

  function baslangicGuncelle(): void {
    const z = baslangicSecim.value === 'sim_zamani';
    baslangicZSatir.hidden = !z;
    if (z) {
      const onerilen = Math.ceil(simTNs / 1e9) + 2;
      if (Number(baslangicZGirdi.value) <= simTNs / 1e9) {
        baslangicZGirdi.value = String(onerilen);
      }
    }
    gizlileriDevreDisiBirak();
  }

  function turAyrintilariniCiz(): void {
    const sec = seciliTur();
    yaz(formHata, '');
    siddetKutusu.replaceChildren();
    siddetAlanlari = [];
    siddetGirdileri = new Map();
    siddetHatalari = new Map();
    if (sec === null) {
      hedefSatir.hidden = true;
      siraBozSatir.hidden = true;
      desenBolumu.hidden = true;
      gizlileriDevreDisiBirak();
      dugmeleriGuncelle();
      return;
    }

    const hedefler = hedefSecenekleri(sec);
    hedefSatir.hidden = sec.hedef_turu === 'yok' || hedefler.length === 0;
    hedefSecim.replaceChildren(...hedefler.map((h) => el('option', { value: h }, h)));

    const sidSema = siddetSemasi(sec);
    if (sidSema !== null) {
      const sonuc = formAlanlari(sidSema);
      if ('alanlar' in sonuc) {
        siddetAlanlari = sonuc.alanlar;
        for (const a of sonuc.alanlar) {
          const girdiId = `ariza-sid-${a.ad}`;
          const vars = varsayilanMetin(sidSema, a.ad);
          let girdi: HTMLInputElement | HTMLSelectElement;
          if (a.tur === 'secim' && a.secenekler !== null) {
            girdi = el(
              'select',
              { class: 'denetim-girdi ariza-girdi', id: girdiId },
              ...a.secenekler.map((s) => el('option', { value: s }, s)),
            );
            if (vars !== '') girdi.value = vars;
          } else {
            girdi = el('input', {
              class: 'denetim-girdi ariza-girdi',
              id: girdiId,
              type: a.tur === 'tamsayi' || a.tur === 'sayi' ? 'number' : 'text',
              step: a.tur === 'tamsayi' ? '1' : 'any',
              value: vars,
            });
            if (a.min !== null) girdi.min = String(a.min);
            if (a.max !== null) girdi.max = String(a.max);
          }
          const hataEl = el('div', { class: 'ariza-hata' });
          const aralik =
            a.min !== null || a.max !== null
              ? ` (${a.min !== null ? `≥ ${a.min}` : ''}${a.min !== null && a.max !== null ? ', ' : ''}${a.max !== null ? `≤ ${a.max}` : ''})`
              : '';
          siddetGirdileri.set(a.ad, girdi);
          siddetHatalari.set(a.ad, hataEl);
          siddetKutusu.append(
            el(
              'div',
              { class: 'ariza-satir' },
              el('label', { class: 'ariza-etiket', for: girdiId }, `${a.ad}${a.zorunlu ? ' *' : ''}${aralik}`),
              girdi,
              hataEl,
            ),
          );
        }
      }
    }

    const sensorMu = sec.sinif === 'sensor';
    siraBozSatir.hidden = !siraBozVar(sec);
    siraBozGirdi.checked = false;
    desenBolumu.hidden = !sensorMu;
    desenSecim.value = 'surekli';
    desenGuncelle();
    dugmeleriGuncelle();
  }

  function turleriDoldur(): void {
    const sinif = sinifSecim.value;
    const uyanlar = katalog.filter((k) => k.sinif === sinif);
    turSecim.replaceChildren(...uyanlar.map((k) => el('option', { value: k.tur }, k.tur)));
    turAyrintilariniCiz();
  }

  function kataloguCiz(): void {
    if (katalog.length === 0) {
      form.hidden = true;
      mesaj(katalogIleti, 'Sunucu kataloğunda kullanılabilir arıza türü yok.', 'uyari');
      dugmeleriGuncelle();
      return;
    }
    const siniflar: ArizaSinifiAdi[] = [];
    for (const k of katalog) {
      if (!siniflar.includes(k.sinif)) siniflar.push(k.sinif);
    }
    const oncekiSinif = sinifSecim.value;
    sinifSecim.replaceChildren(
      ...siniflar.map((s) => el('option', { value: s }, SINIF_ETIKETI[s])),
    );
    if (siniflar.includes(oncekiSinif as ArizaSinifiAdi)) sinifSecim.value = oncekiSinif;
    form.hidden = false;
    mesaj(katalogIleti, '');
    turleriDoldur();
  }

  async function kataloguYukle(): Promise<void> {
    if (katalogYok) return;
    const nesil = ++katalogNesli;
    try {
      const y = await istekler.katalog();
      if (!bagli || nesil !== katalogNesli) return;
      katalog = y.turler;
      katalogYuklendi = true;
      kataloguCiz();
    } catch (h) {
      if (!bagli || nesil !== katalogNesli) return;
      if (ucYok(h)) {
        katalogYok = true;
        form.hidden = true;
        mesaj(katalogIleti, YOK_METNI, 'uyari');
      } else {
        mesaj(katalogIleti, h instanceof A3Hatasi ? hatadanIleti(h) : String(h), 'kotu');
      }
      dugmeleriGuncelle();
    }
  }

  async function etkinleriYukle(): Promise<void> {
    const nesil = ++etkinNesli;
    try {
      const y = await istekler.etkin();
      if (!bagli || nesil !== etkinNesli) return;
      // Canlı liste sunucudan doğrudan alındı: izlemeden kalan kaynak rozeti artık gizlenir.
      listeKaynak.gizle();
      etkinSatirlar = y.arizalar.map(jsonSatiri);
      etkinAlindi = true;
      tabloyuCiz();
    } catch (h) {
      if (!bagli || nesil !== etkinNesli) return;
      if (!ucYok(h)) {
        mesaj(listeBilgi, h instanceof A3Hatasi ? hatadanIleti(h) : String(h), 'kotu');
      }
    }
  }

  function tabloyuCiz(): void {
    if (!bagli) {
      govde.replaceChildren();
      tablo.hidden = true;
      tabloImzasi = null;
      mesaj(listeBilgi, 'Bağlantı bekleniyor.');
      return;
    }
    // `ariza/etkin` akışı her çerçevede aynı listeyi yineleyebilir; satırları her seferinde yeniden
    // kurmak "Kaldır" düğmesini basma ile bırakma arasında DOM'dan atıp tıklamayı kaybettirebilir.
    // Yalnız veri değiştiğinde yeniden çiz (düğmelerin etkin/kapalı durumunu `dugmeleriGuncelle` tutar).
    const imza = etkinSatirlar
      .map((a) =>
        [a.fault_id, a.sinif, a.hedef, a.tur, a.kaynak, String(a.baslangic_adimi), a.bitis_adimi === null ? '' : String(a.bitis_adimi)].join('\u001f'),
      )
      .join('\u001e');
    if (imza === tabloImzasi) {
      mesaj(listeBilgi, !etkinAlindi ? 'Arıza verisi bekleniyor.' : tablo.hidden ? 'Etkin arıza yok.' : '');
      return;
    }
    tabloImzasi = imza;
    const kEtkin = kaldirEtkin();
    const satirlar: HTMLTableRowElement[] = [];
    for (const a of etkinSatirlar) {
      const kaldirDugme = el(
        'button',
        {
          class: `dugme ariza-kaldir-dugme${kEtkin ? '' : ' kapali'}`,
          type: 'button',
          'data-kaldir': a.fault_id,
          disabled: !kEtkin,
        },
        'Kaldır',
      );
      kaldirDugme.addEventListener('click', () => {
        if (!kaldirEtkin()) return;
        sonIzlenen = { yerel: null, komut: 'ariza_kaldir', faultId: a.fault_id };
        raporTemizle();
        void istekler.kaldir(a.fault_id);
      });
      satirlar.push(
        el(
          'tr',
          null,
          el('td', { class: 'sabit' }, a.fault_id),
          el('td', null, SINIF_ETIKETI[a.sinif]),
          el('td', { class: 'sabit' }, a.tur),
          el('td', { class: 'sabit' }, a.hedef),
          el('td', null, a.kaynak === 'senaryo' ? 'Senaryo' : 'Elle'),
          el('td', { class: 'sayi' }, tamsayi(a.baslangic_adimi)),
          el('td', { class: 'sayi' }, a.bitis_adimi === null ? 'Süresiz' : tamsayi(a.bitis_adimi)),
          el('td', null, kaldirDugme),
        ),
      );
    }
    govde.replaceChildren(...satirlar);
    tablo.hidden = satirlar.length === 0;
    mesaj(listeBilgi, !etkinAlindi ? 'Arıza verisi bekleniyor.' : tablo.hidden ? 'Etkin arıza yok.' : '');
  }

  // ---- Komut sonucu izleme (`senaryo.ts` kalıbı) ----
  let sonIzlenen: { yerel: number | null; komut: 'ariza_ekle' | 'ariza_kaldir'; faultId: string | null } | null = null;

  komutlar.dinle((_, kayit: KomutKaydi | null) => {
    if (sonIzlenen === null || kayit === null) return;
    if (kayit.komut !== 'ariza_ekle' && kayit.komut !== 'ariza_kaldir') return;
    if (sonIzlenen.yerel === null && kayit.komut === sonIzlenen.komut && kayit.asama === 'gonderiliyor') {
      sonIzlenen.yerel = kayit.yerel;
    }
    if (sonIzlenen.yerel !== kayit.yerel) return;
    const ekAd = sonIzlenen.faultId !== null ? ` (${sonIzlenen.faultId})` : kayit.ozet !== '' ? ` (${kayit.ozet})` : '';
    const eylem = kayit.komut === 'ariza_ekle' ? 'Arıza enjeksiyonu' : 'Arıza kaldırma';
    switch (kayit.asama) {
      case 'gonderiliyor':
        mesaj(komutIleti, `${eylem}${ekAd} gönderiliyor…`);
        break;
      case 'kuyrukta':
        mesaj(komutIleti, `${eylem}${ekAd}: kuyrukta (#${kayit.komut_no ?? '?'})`);
        break;
      case 'uygulandi':
        mesaj(
          komutIleti,
          `${eylem}${ekAd} uygulandı${kayit.uygulama_adimi !== null ? ` (adım ${tamsayi(kayit.uygulama_adimi)})` : ''}.`,
          'iyi',
        );
        break;
      case 'reddedildi':
        mesaj(komutIleti, `${eylem}${ekAd} reddedildi: ${kayit.ileti}`, 'kotu');
        break;
      case 'bilinmiyor':
        mesaj(komutIleti, `${eylem}${ekAd} sonucu bilinmiyor: ${kayit.ileti}`, 'uyari');
        break;
    }
  });

  // ---- Olay dinleyicileri ----
  sinifSecim.addEventListener('change', turleriDoldur);
  turSecim.addEventListener('change', turAyrintilariniCiz);
  desenSecim.addEventListener('change', desenGuncelle);
  baslangicSecim.addEventListener('change', baslangicGuncelle);

  // Tarayıcının yerel form doğrulaması gönderimi engellerse (ör. min/max dışı ya da okunamayan
  // sayı) nedeni görünür bir iletiyle yaz; tarayıcı balonu tek başına yetmez (odaklanamayan
  // denetimde hiç çıkmaz). Bir gönderim denemesinde ilk geçersiz denetim bildirilir.
  let gonderimDenemesi = 0;
  let bildirilenDeneme = -1;
  enjekteDugme.addEventListener('click', () => {
    ++gonderimDenemesi;
  });
  form.addEventListener(
    'invalid',
    (ev) => {
      const g = ev.target;
      if (!(g instanceof HTMLInputElement || g instanceof HTMLSelectElement)) return;
      if (bildirilenDeneme === gonderimDenemesi) return;
      bildirilenDeneme = gonderimDenemesi;
      const etiket = g.labels?.[0]?.textContent?.trim() ?? g.id;
      yaz(formHata, `Form gönderilemedi: ${etiket} geçersiz (${g.validationMessage}).`);
      raporTemizle();
    },
    true,
  );

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    yaz(formHata, '');
    raporTemizle();
    const sec = seciliTur();
    if (!enjeksiyonEtkin() || sec === null) return;

    const tanim: Record<string, unknown> = { sinif: sec.sinif, tur: sec.tur };
    if (sec.hedef_turu !== 'yok') {
      const h = hedefSecim.value;
      if (h === '') {
        yaz(formHata, 'Hedef seçilmelidir.');
        return;
      }
      tanim.hedef = h;
    }

    if (siddetAlanlari.length > 0) {
      const metinler: Record<string, string> = {};
      for (const a of siddetAlanlari) {
        const g = siddetGirdileri.get(a.ad);
        metinler[a.ad] = g === undefined ? '' : g.value;
        const hEl = siddetHatalari.get(a.ad);
        if (hEl !== undefined) yaz(hEl, '');
      }
      const okunan = parametreleriOku(siddetAlanlari, metinler);
      if ('hatalar' in okunan) {
        for (const [ad, ileti] of Object.entries(okunan.hatalar)) {
          const hEl = siddetHatalari.get(ad);
          if (hEl !== undefined) yaz(hEl, ileti);
        }
        yaz(formHata, 'Şiddet alanlarını düzeltin.');
        return;
      }
      tanim.siddet = okunan.parametreler;
    }

    if (siraBozVar(sec) && siraBozGirdi.checked) {
      tanim.sira_boz = true;
    }

    if (sec.sinif === 'sensor' && desenSecim.value !== 'surekli') {
      if (desenSecim.value === 'bernoulli') {
        const p = Number(desenPGirdi.value);
        if (!Number.isFinite(p) || p < 0 || p > 1) {
          yaz(formHata, 'Bernoulli olasılığı p, 0 ile 1 arasında olmalıdır.');
          return;
        }
        tanim.zaman_deseni = { tur: 'bernoulli', p };
      } else if (desenSecim.value === 'gilbert_elliott') {
        const iyi = Number(desenIyiGirdi.value);
        const kotu = Number(desenKotuGirdi.value);
        if (!Number.isFinite(iyi) || iyi <= 0 || !Number.isFinite(kotu) || kotu <= 0) {
          yaz(formHata, 'Gilbert–Elliott iyi ve kötü süreleri 0’dan büyük olmalıdır.');
          return;
        }
        tanim.zaman_deseni = {
          tur: 'gilbert_elliott',
          t_iyi_ns: Math.max(1, Math.round(iyi * 1e9)),
          t_kotu_ns: Math.max(1, Math.round(kotu * 1e9)),
        };
      }
    }

    const sureS = Number(sureGirdi.value);
    if (!Number.isFinite(sureS) || sureS < 0) {
      yaz(formHata, 'Süre 0 ya da pozitif olmalıdır.');
      return;
    }
    const sureNs = Math.round(sureS * 1e9);
    if (!Number.isSafeInteger(sureNs)) {
      yaz(formHata, 'Süre desteklenen nanosaniye aralığını aşıyor.');
      return;
    }
    tanim.sure_ns = sureNs;

    if (baslangicSecim.value === 'sim_zamani') {
      const zamanNs = Math.round(Number(baslangicZGirdi.value) * 1e9);
      if (!Number.isSafeInteger(zamanNs) || zamanNs <= simTNs) {
        yaz(formHata, 'Başlangıç sim zamanı güncel sim zamanından ileri olmalıdır.');
        return;
      }
      tanim.baslangic = { tur: 'sim_zamani', zaman_ns: zamanNs };
    } else {
      tanim.baslangic = 'hemen';
    }

    const ozet = `${sec.sinif}/${sec.tur}${typeof tanim.hedef === 'string' ? ` → ${tanim.hedef}` : ''}`;
    const izlenen = { yerel: null as number | null, komut: 'ariza_ekle' as const, faultId: null as string | null };
    sonIzlenen = izlenen;
    void istekler
      .ekle(tanim, ozet, (id) => {
        izlenen.faultId = id;
      })
      .then(({ faultId, hata }) => {
        if (faultId !== null) izlenen.faultId = faultId;
        const rapor = hata?.ayrinti?.rapor as A5Raporu | undefined;
        if (rapor !== undefined && Array.isArray(rapor.bulgular)) {
          raporGoster(rapor);
        }
      });
  });

  // ---- A3 bağlantısı ve kanallar ----
  baglanti.durumDinle(({ durum: bagDurum }) => {
    const guncel = bagDurum === 'bagli';
    if (bagli === guncel) return;
    bagli = guncel;
    if (!bagli) {
      ++katalogNesli;
      ++etkinNesli;
      katalogYok = false;
      katalogYuklendi = false;
      durum = null;
      runId = null;
      etkinSatirlar = [];
      etkinAlindi = false;
      tabloyuCiz();
      if (!katalogYuklendi) mesaj(katalogIleti, 'Bağlantı bekleniyor.');
      dugmeleriGuncelle();
      return;
    }
    void kataloguYukle();
    void etkinleriYukle();
    dugmeleriGuncelle();
  });

  baglanti.abone('calistirma/durum', (c) => {
    const yeniDurum = (DURUM_ADLARI[c.yuk.durum] ?? null) as CalistirmaDurumAdi | null;
    const yeniRun = c.yuk.run_id === '' ? null : c.yuk.run_id;
    simTNs = Number(c.baslik.t_ns);
    if (runId !== yeniRun) {
      ++etkinNesli;
      etkinSatirlar = [];
      etkinAlindi = false;
      tabloyuCiz();
      if (bagli && yeniDurum !== 'izleme') void etkinleriYukle();
    }
    runId = yeniRun;
    durum = yeniDurum;
    dugmeleriGuncelle();
  });

  baglanti.abone('ariza/etkin', (c) => {
    if (!bagli) return;
    const { yuk } = c;
    listeKaynak.cerceve(c);
    ++etkinNesli;
    etkinSatirlar = yuk.arizalar.map(akisSatiri);
    etkinAlindi = true;
    tabloyuCiz();
  }, undefined, () => {
    // İzleme bitti, kayıttan kalan arıza listesi atıldı: canlı liste yeniden alınana kadar "CANLI DEĞER YOK".
    listeKaynak.yok();
    ++etkinNesli;
    etkinSatirlar = [];
    etkinAlindi = false;
    tabloyuCiz();
    if (bagli) void etkinleriYukle();
  });

  baglanti.olaylar((o) => {
    if (o.gecmisten || o.kaynak_kayit) return;
    if (o.tur === 'senaryo_yuklendi') {
      katalogYok = false;
      void kataloguYukle();
    }
  });

  gizlileriDevreDisiBirak();
  dugmeleriGuncelle();
});
