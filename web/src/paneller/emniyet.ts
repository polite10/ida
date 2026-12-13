// Panel 7 — Emniyet girdileri, ateşleme kontrolü ve yer istasyonu komutu (W5-web-emniyet, W7-atis-simulasyon).
//
// Emniyet kararını sunucu verir; bu panel istek gönderir ve sunucunun bildirdiğini gösterir:
//  - Tablodaki "yetkili" ve "kart" sütunları yalnız `emniyet/girdiler` çerçevesinden, atış
//    zinciri/engeller/tüpler yalnız `atis/durum` çerçevesinden, hedef ve torpido konumları yalnız
//    `fizik/durum` ve `olay` akışından gelir (W5-K51); bir düğmeye basmak hiçbir göstergeyi değiştirmez.
//  - Kayıttan izleme sırasında çerçeveler kayıttan yayınlanır (`kaynak_kayit`; A3-K112): kartlar bunu
//    başlığında "KAYITTAN · canlı durum değil" diye işaretler; izleme bitince kayıttan kalan değerler
//    silinir. Emniyeti artıran yön ve daraltıcı komutlar (`fc_abort`, `fc_disarm`) tek adımda basılabilir.
//  - Emniyeti azaltan yön ve genişletici komutlar (`fc_arm`, `fc_fire`, `fc_reset`, `arm`,
//    `set_mode_genisletici`) iki adımdır: 1. adımda onay jetonu istenir; ardından önceden işaretsiz
//    gelen onay kutusu işaretlenip gönderilir. Jeton süresi dolarsa, revizyon değişirse, bağlantı kopar
//    ya da istek reddedilirse iki adım baştan yapılır; hiçbir şey kendiliğinden yinelenmez (W5-K52).
//    Klavye kısayolu yoktur (W5-K53).
// Onay sayfa içindedir; tarayıcı iletişim kutuları kullanılmaz.

import { kayittanMi } from '../a3/cerceve';
import {
  EmniyetIstekleri,
  atisKomutuMu,
  sonucMetni,
  type AtisDaralticiKomut,
  type AtisGenisleticiKomut,
  type GirdiAdi,
  type HazirlikKomutu,
  type HedefDurum,
  type KomutTanimi,
  type Secim,
  type Tup,
} from '../a3/emniyet-istek';
import { YUKLER } from '../a3/katalog';
import type { KomutKaydi } from '../a3/komut';
import { siraYeni } from '../a3/sira';
import { OTOPILOT_KIPLERI, aracNedHizi, euler, isaretli, sayi, simZamani, sure_ns, tamsayi } from '../ortak/bicim';
import { el, kart, sinifSec, yaz } from '../ortak/dom';
import {
  ATIS_ZINCIRI,
  HedefImhaIzleyici,
  aktifEngeller,
  girdiGosterimi,
  hedefBagilKonum,
  hedefKilitHizalama,
  hedefKilitParametreleri,
  tupGosterimi,
} from '../ortak/emniyet';
import { olayGunlugu } from '../ortak/gunluk';
import { kaynakIsareti } from '../ortak/kaynak';
import { panelBaslat } from '../ortak/kabuk';
import { formAlanlari, parametreleriOku, type FormAlani } from '../ortak/sema-form';

type KatalogAlani = { ad: string; degerler?: Record<number, string>; oge?: readonly KatalogAlani[] };
const TUP_ALANI = (YUKLER.yuk_atis_durum as readonly KatalogAlani[]).find((a) => a.ad === 'tupler')!;
const OLAY_SONUCU = TUP_ALANI.oge!.find((a) => a.ad === 'son_olay_sonucu')!.degerler!;

const ATIS_UYARI_KODLARI = new Set(['hedef_imha', 'torpido_firlatildi', 'torpido_sonlandi']);
const ATIS_PANEL_KOMUTLARI = new Set(['fc_arm', 'fc_fire', 'fc_reset', 'arm', 'set_mode_genisletici']);

interface SenaryoHedefi {
  ad: string;
  kimlik: number | null;
  n: number;
  e: number;
  d: number;
}

interface CanliTorpido {
  id: number;
  n: number;
  e: number;
  d: number;
  hiz: number;
}

interface SatirTanimi {
  ad: string;
  girdi: GirdiAdi;
  tup?: Tup;
  /** Emniyeti artıran yönün hedefi ve düğme yazısı. */
  artir: { hedef: HedefDurum; yazi: string };
  /** Emniyeti azaltan yönün hedefi ve düğme yazısı. */
  azalt: { hedef: HedefDurum; yazi: string };
}

const SATIRLAR: readonly SatirTanimi[] = [
  { ad: 'Acil durdurma', girdi: 'acil_durdurma', artir: { hedef: 'basili', yazi: 'Acil durdurmaya bas' }, azalt: { hedef: 'serbest', yazi: 'Serbest bırak…' } },
  { ad: 'Silahlandırma fişi · f1', girdi: 'silahlandirma_fisi', tup: 'f1', artir: { hedef: 'cikarilmis', yazi: 'Fişi çıkar' }, azalt: { hedef: 'takili', yazi: 'Fişi tak…' } },
  { ad: 'Silahlandırma fişi · f2', girdi: 'silahlandirma_fisi', tup: 'f2', artir: { hedef: 'cikarilmis', yazi: 'Fişi çıkar' }, azalt: { hedef: 'takili', yazi: 'Fişi tak…' } },
  { ad: 'Emniyet pimi · f1', girdi: 'emniyet_pimi', tup: 'f1', artir: { hedef: 'takili', yazi: 'Pimi tak' }, azalt: { hedef: 'cikarilmis', yazi: 'Pimi çıkar…' } },
  { ad: 'Emniyet pimi · f2', girdi: 'emniyet_pimi', tup: 'f2', artir: { hedef: 'takili', yazi: 'Pimi tak' }, azalt: { hedef: 'cikarilmis', yazi: 'Pimi çıkar…' } },
];

const SINIFLAR = ['kisitlayan', 'gevsek', 'yok', 'gecersiz', 'bilinmiyor'];
const secimOf = (s: SatirTanimi, hedef: HedefDurum): Secim => (s.tup === undefined ? { girdi: s.girdi, hedef } : { girdi: s.girdi, tup: s.tup, hedef });

function sonucSatiri(k: KomutKaydi, yer = false): HTMLElement {
  const m = sonucMetni(k);
  const baslik = yer && k.asama === 'uygulandi' ? 'SUNUCU İŞLEDİ' : m.baslik;
  const ayrinti = yer && k.asama === 'uygulandi' ? 'komut emülatör hattına verildi; kartın yanıtı ayrı olayla gelir (A3-K102)' : m.ayrinti;
  return el(
    'li',
    { class: 'islem' },
    el('span', { class: 'zaman' }, new Date(k.gonderildi).toLocaleTimeString('tr-TR')),
    el('span', { class: `cip ${m.sinif}` }, baslik),
    el('span', { class: 'islem-metin' }, k.ozet, el('small', null, ayrinti)),
  );
}

panelBaslat(
  'emniyet',
  ({ baglanti: b, komutlar, emniyet: em, icerik }) => {
    icerik.classList.add('emniyet-izgara');

    // ---- 1. Sanal emniyet girdileri ----
    const revEl = el('span', { class: 'rev', title: 'Emniyet revizyonu (A3-K117); sunucudan' }, 'rev —');
    const farkCip = el('span', { class: 'cip notr' }, '—');
    const girdiKaynak = kaynakIsareti();
    const girdi = kart('Sanal emniyet girdileri · sunucunun bildirdiği durum', girdiKaynak.cip, farkCip, revEl);
    const govde = el('tbody');
    const satirlar = SATIRLAR.map((s) => {
      const yetkili = el('td', { class: 'durum-hucre' }, '—');
      const kartD = el('td', { class: 'durum-hucre' }, '—');
      const fark = el('td', null, '—');
      const artir = el('button', { class: 'dugme emniyet-artir', type: 'button', 'data-girdi': s.girdi, 'data-tup': s.tup ?? '', 'data-yon': 'artiran' }, s.artir.yazi);
      const azalt = el('button', { class: 'dugme emniyet-azalt', type: 'button', 'data-girdi': s.girdi, 'data-tup': s.tup ?? '', 'data-yon': 'azaltan' }, s.azalt.yazi);
      artir.addEventListener('click', () => void em.artir(secimOf(s, s.artir.hedef)));
      azalt.addEventListener('click', () => void em.jetonIste(secimOf(s, s.azalt.hedef)).then((r) => 'hata' in r && yaz(jetonHata, `UYGULANMADI — onay jetonu alınamadı: ${r.hata.ileti}`)));
      govde.append(el('tr', null, el('td', null, s.ad), yetkili, kartD, fark, el('td', { class: 'eylem' }, artir, azalt)));
      return { yetkili, kartD, fark };
    });
    const girdiAlt = el('div', { class: 'aciklama-satiri' }, 'Sunucu henüz bildirmedi.');
    girdi.govde.append(
      el(
        'table',
        { class: 'tablo girdi-tablo' },
        el('thead', null, el('tr', null, el('th', null, 'Girdi'), el('th', null, 'Yetkili · sim'), el('th', null, 'Kart geri okuması'), el('th', null, 'Fark'), el('th', null, 'İstek'))),
        govde,
      ),
      girdiAlt,
      el('div', { class: 'aciklama-satiri' }, 'Düğmeye basmak bu tabloyu değiştirmez: değerler yalnız sunucu bildirince değişir. "…" ile biten düğmeler emniyeti azaltır ve iki adım ister.'),
    );

    // ---- 2. Gevşetme onayı (iki adımlı) ----
    const jetonHata = el('div', { class: 'onay-ileti', role: 'status' });
    const onay = kart('Gevşetme onayı');
    const onayIc = el('div', { class: 'onay-ic' });
    onay.govde.append(onayIc, jetonHata);
    let gosterilenJeton: string | null = null;

    const onayCiz = (): void => {
      const j = em.jeton();
      const yerJeton = j !== null && j.tur === 'yer_istasyonu';
      if (j === null || j.tur !== 'emniyet') {
        const aciklama = yerJeton ? 'Bekleyen onay yer istasyonu komutu içindir (aşağıda).' : 'Bekleyen gevşetme yok.';
        const neden = em.jetonNedeni('emniyet');
        if (gosterilenJeton !== null || onayIc.childElementCount === 0) {
          gosterilenJeton = null;
          onayIc.replaceChildren(el('div', { class: 'aciklama-satiri' }, aciklama));
          if (neden !== '') onayIc.append(el('div', { class: 'onay-ileti uyari' }, neden));
        } else {
          const ilk = onayIc.firstElementChild;
          if (ilk !== null) yaz(ilk, aciklama);
          const n = onayIc.querySelector('.onay-ileti.uyari');
          if (neden === '') {
            if (n !== null) n.remove();
          } else if (n !== null) {
            yaz(n, neden);
          } else {
            onayIc.append(el('div', { class: 'onay-ileti uyari' }, neden));
          }
        }
        return;
      }
      if (gosterilenJeton !== j.jeton) {
        // Yeni jeton: onay kutusu her zaman işaretsiz başlar (W5-K53).
        gosterilenJeton = j.jeton;
        jetonHata.textContent = '';
        const kutu = el('input', { type: 'checkbox', id: 'gevset-onay', class: 'onay-kutu' });
        const gonder = el('button', { class: 'dugme onay-gonder', type: 'button', disabled: true }, 'Gönder (emniyeti azalt)');
        const vazgec = el('button', { class: 'dugme', type: 'button' }, 'Vazgeç');
        kutu.addEventListener('change', () => {
          gonder.disabled = !kutu.checked;
        });
        gonder.addEventListener('click', () => {
          if (j.secim === undefined) return;
          void em.gevset(j.secim, kutu.checked);
        });
        vazgec.addEventListener('click', () => em.vazgec());
        onayIc.replaceChildren(
          el('div', { class: 'onay-baslik' }, `Onay bekleniyor: ${j.ozet}`),
          el('div', { class: 'onay-kalan aciklama-satiri' }, ''),
          el('label', { class: 'onay-etiket', for: 'gevset-onay' }, kutu, ' Bu değişikliğin emniyeti azalttığını anlıyorum ve onaylıyorum.'),
          el('div', { class: 'onay-dugmeler' }, gonder, vazgec),
        );
      }
      const kalan = onayIc.querySelector('.onay-kalan');
      if (kalan !== null) yaz(kalan, `Jeton tek kullanımlıktır; ${Math.ceil(em.kalanMs() / 1000)} s içinde gönderilmezse düşer ve iki adım baştan yapılır.`);
    };

    // ---- 3. Son işlemler ----
    const islemler = kart('Son emniyet istekleri · sonuç');
    const islemListe = el('ul', { class: 'islem-liste', 'aria-live': 'polite' });
    islemler.govde.append(islemListe);
    const islemCiz = (): void => {
      const l = komutlar.kayitlar().filter((k) => k.komut === 'emniyet_degistir').slice(0, 8);
      islemListe.replaceChildren(...(l.length > 0 ? l.map((k) => sonucSatiri(k)) : [el('li', { class: 'gunluk-bos' }, 'Bu oturumda emniyet isteği gönderilmedi.')]));
    };

    // ---- 4. Emniyet olayları ----
    const gunluk = olayGunlugu(b, 200, {
      suzgec: (o) =>
        o.onem === 'emniyet' ||
        o.tur === 'emniyet_girdisi_degisti' ||
        o.tur === 'gevsetme_reddedildi' ||
        o.tur === 'emniyet_rev_doydu' ||
        o.tur === 'atis_olayi_sonucu' ||
        (o.tur === 'uyari' && ATIS_UYARI_KODLARI.has(String(o.ayrinti?.['kod'] ?? ''))),
    });
    const olay = kart('Emniyet olayları', gunluk.sayac);
    olay.govde.classList.add('sifir', 'kaydir');
    olay.govde.append(gunluk.liste);

    let yerBagli = b.bilgi.durum === 'bagli';

    // ---- 6. Atış Kontrolü · Emniyet Zinciri ve Ateşleme ----
    const atisKaynak = kaynakIsareti();
    const zincirCip = el('span', { class: 'cip notr' }, '—');
    const engelCip = el('span', { class: 'cip notr' }, '—');
    const atisKart = kart('Atış Kontrolü · Emniyet Zinciri ve Ateşleme', atisKaynak.cip, zincirCip, engelCip);

    const zincirKutu = el('div', { class: 'zincir' });
    const zincirAdimlari = ATIS_ZINCIRI.map((z, i) => {
      const d = el('div', { class: `zincir-adim${z.ayri ? ' ayri' : ''}` }, el('div', { class: 'ad' }, z.ad), el('div', { class: 'aciklama' }, z.aciklama));
      if (z.ayri && !ATIS_ZINCIRI[i - 1]?.ayri) zincirKutu.append(el('div', { class: 'zincir-ayrac' }));
      zincirKutu.append(d);
      return d;
    });
    const zincirAlt = el('div', { class: 'aciklama-satiri' }, 'Sunucu henüz atış kontrol durumu bildirmedi.');

    const engelListe = el('div', { class: 'atis-engeller', role: 'list' }, el('span', { class: 'cip notr' }, 'Engel maskesi bekleniyor'));
    const engelRehber = el(
      'div',
      { class: 'aciklama-satiri atis-rehber' },
      'Ateşleme için: araç ARM, kip GUIDED, acil durdurma serbest, seçili tüpte fiş takılı ve pim çıkık olmalı.',
    );

    let seciliTup: 0 | 1 = 0;
    let sonCanliFcDurumu: number | null = null;
    let sonEngelMaskesi: number | null = null;

    const tupKutu = el('div', { class: 'tupler atis-tupler' });
    const tupKartlari = ([0, 1] as const).map((i) => {
      const ad = i === 0 ? 'f1' : 'f2';
      const secDugme = el(
        'button',
        { class: 'dugme atis-tup-sec', type: 'button', 'aria-pressed': i === 0 ? 'true' : 'false', 'data-tup': String(i) },
        i === 0 ? 'Seçili · f1' : 'Seç · f2',
      );
      const dolu = el('span', { class: 'cip notr' }, '—');
      const izin = el('span', null, '—');
      const sonuc = el('span', null, '—');
      const kok = el(
        'div',
        { class: `tup atis-tup${i === 0 ? ' secili' : ''}`, 'data-tup': String(i) },
        el('div', { class: 'tup-bas' }, el('span', { class: 'tup-ad' }, ad), secDugme, dolu),
        el('div', { class: 'satir' }, el('span', null, 'Süreli izin'), izin),
        el('div', { class: 'satir' }, el('span', null, 'Son tek seferlik olay'), sonuc),
      );
      const sec = (): void => {
        if (seciliTup === i) return;
        seciliTup = i;
        atisDenetimCiz();
        hedefTabloCiz();
      };
      secDugme.addEventListener('click', sec);
      kok.addEventListener('click', (ev) => {
        if (ev.target !== secDugme) sec();
      });
      tupKutu.append(kok);
      return { kok, secDugme, dolu, izin, sonuc };
    });

    // Hızlı araç hazırlığı (her biri tekil 2 adımlı jetonla)
    const aracHazirlikDurum = el('span', { class: 'kart-not sabit' }, 'Araç: — · Kip: —');
    const hazirArmDugme = el('button', { class: 'dugme emniyet-azalt', type: 'button', 'data-komut': 'arm' }, 'Aracı Silahlandır (ARM)…');
    const hazirGuidedDugme = el('button', { class: 'dugme emniyet-azalt', type: 'button', 'data-komut': 'guided' }, 'GUIDED Kipine Geç…');

    // Ateşleme kontrol düğmeleri
    const fcArmDugme = el('button', { class: 'dugme emniyet-azalt', type: 'button', 'data-komut': 'fc_arm' }, 'Atış Silahlandır (FC_ARM · f1)…');
    const fcFireDugme = el('button', { class: 'dugme atis-atesle', type: 'button', 'data-komut': 'fc_fire' }, 'ATEŞLE (FC_FIRE · f1)…');
    const fcAbortDugme = el('button', { class: 'dugme emniyet-artir', type: 'button', 'data-komut': 'fc_abort' }, 'Atış İptal (FC_ABORT)');
    const fcDisarmDugme = el('button', { class: 'dugme emniyet-artir', type: 'button', 'data-komut': 'fc_disarm' }, 'Atış Silahsızlandır (FC_DISARM)');
    const fcResetDugme = el('button', { class: 'dugme emniyet-azalt', type: 'button', 'data-komut': 'fc_reset', disabled: true }, 'Arıza Sıfırla (FC_RESET · f1)…');

    const atisOnayIc = el('div', { class: 'onay-ic atis-onay' });
    const atisIleti = el('div', { class: 'onay-ileti', role: 'status' });
    const atisSonucListe = el('ul', { class: 'islem-liste', 'aria-live': 'polite' });
    let atisGosterilenJeton: string | null = null;
    let atisIletiNedenden = false;

    const atisJetonAl = async (komut: AtisGenisleticiKomut): Promise<void> => {
      atisIleti.textContent = '';
      atisIletiNedenden = false;
      const r = await em.atisJetonIste(komut, seciliTup);
      if ('hata' in r) {
        atisIleti.textContent = `UYGULANMADI — onay jetonu alınamadı: ${r.hata.ileti}`;
        atisIletiNedenden = false;
      }
    };
    const hazirlikJetonAl = async (komut: HazirlikKomutu): Promise<void> => {
      atisIleti.textContent = '';
      atisIletiNedenden = false;
      const r = await em.hazirlikJetonIste(komut);
      if ('hata' in r) {
        atisIleti.textContent = `UYGULANMADI — onay jetonu alınamadı: ${r.hata.ileti}`;
        atisIletiNedenden = false;
      }
    };
    const atisDaralt = (komut: AtisDaralticiKomut): void => {
      atisIleti.textContent = '';
      atisIletiNedenden = false;
      void em.atisDaralt(komut);
    };

    hazirArmDugme.addEventListener('click', () => void hazirlikJetonAl('arm'));
    hazirGuidedDugme.addEventListener('click', () => void hazirlikJetonAl('guided'));
    fcArmDugme.addEventListener('click', () => void atisJetonAl('fc_arm'));
    fcFireDugme.addEventListener('click', () => void atisJetonAl('fc_fire'));
    fcAbortDugme.addEventListener('click', () => atisDaralt('fc_abort'));
    fcDisarmDugme.addEventListener('click', () => atisDaralt('fc_disarm'));
    fcResetDugme.addEventListener('click', () => void atisJetonAl('fc_reset'));

    interface KilitSeritElemanlari {
      kok: HTMLElement;
      cip: HTMLElement;
      metin: HTMLElement;
      birakDugme: HTMLButtonElement;
    }

    const kilitSeridiOlustur = (ekSinif: string): KilitSeritElemanlari => {
      const cip = el('span', { class: 'cip notr' }, 'KİLİT YOK');
      const metin = el('span', { class: 'kilit-metin' }, "Hedef seçilmedi — tablodan 'Hedefe Kilitlen' ile aracı hedefe hizalayabilirsin.");
      const birakDugme = el('button', { class: 'dugme kilit-birak-dugme', type: 'button', hidden: true }, 'Kilidi Bırak');
      birakDugme.addEventListener('click', () => kilidiBirak());
      const kok = el('div', { class: `kilit-serit ${ekSinif}`, role: 'status', 'aria-live': 'polite' }, cip, metin, birakDugme);
      return { kok, cip, metin, birakDugme };
    };

    const atisKilitSerit = kilitSeridiOlustur('atis-kilit-serit');

    atisKart.govde.append(
      zincirKutu,
      zincirAlt,
      el('div', { class: 'atis-bolum-baslik' }, 'Aktif engeller · A4 §3.16'),
      engelListe,
      engelRehber,
      el('div', { class: 'atis-bolum-baslik' }, 'Fırlatıcı tüpleri · seçim ve sim yetkili durumu'),
      tupKutu,
      el('div', { class: 'atis-bolum-baslik' }, 'Hedef kilitlenme durumu · canlı telemetri'),
      atisKilitSerit.kok,
      el(
        'div',
        { class: 'atis-eylem-satir' },
        el('span', { class: 'etiket' }, 'Hızlı hazırlık (2 adım)'),
        hazirArmDugme,
        hazirGuidedDugme,
        aracHazirlikDurum,
      ),
      el(
        'div',
        { class: 'atis-eylem-satir' },
        el('span', { class: 'etiket' }, 'Ateşleme kontrolü'),
        fcArmDugme,
        fcFireDugme,
        fcAbortDugme,
        fcDisarmDugme,
        fcResetDugme,
      ),
      atisOnayIc,
      atisIleti,
      el('div', { class: 'aciklama-satiri' }, 'Son ateşleme / hazırlık istekleri (gösterge yalnız sunucu bildirince değişir)'),
      atisSonucListe,
    );

    const engelCiz = (): void => {
      const m = sonEngelMaskesi;
      if (m === null) {
        engelListe.replaceChildren(el('span', { class: 'cip notr' }, 'Engel maskesi bilinmiyor'));
        yaz(engelCip, 'BİLİNMİYOR');
        sinifSec(engelCip, ['iyi', 'uyari', 'kotu', 'notr'], 'notr');
        yaz(engelRehber, 'Ateşleme için: araç ARM, kip GUIDED, acil durdurma serbest, seçili tüpte fiş takılı ve pim çıkık olmalı.');
        return;
      }
      const aktif = aktifEngeller(m);
      const tupAd = seciliTup === 0 ? 'f1' : 'f2';
      const digerTupBitleri = seciliTup === 0 ? new Set([6, 8, 10]) : new Set([5, 7, 9]);
      const seciliEngeller = aktif.filter((e) => !digerTupBitleri.has(e.bit));
      if (aktif.length === 0) {
        engelListe.replaceChildren(el('span', { class: 'cip iyi', role: 'listitem' }, 'Engel yok — ateşleme önkoşulları açık'));
        yaz(engelCip, '0 engel');
        sinifSec(engelCip, ['iyi', 'uyari', 'kotu', 'notr'], 'iyi');
      } else {
        engelListe.replaceChildren(
          ...aktif.map((e) => {
            const diger = digerTupBitleri.has(e.bit);
            const sinif = e.kritik ? 'kotu' : diger ? 'notr' : 'uyari';
            return el(
              'span',
              { class: `cip ${sinif}`, role: 'listitem', title: `bit ${e.bit} ${e.ad}: ${e.aciklama}` },
              `${e.ad} · ${e.aciklama}`,
            );
          }),
        );
        yaz(engelCip, `${aktif.length} engel`);
        sinifSec(engelCip, ['iyi', 'uyari', 'kotu', 'notr'], seciliEngeller.some((e) => e.kritik) ? 'kotu' : seciliEngeller.length > 0 ? 'uyari' : 'iyi');
      }
      if (seciliEngeller.length === 0) {
        yaz(engelRehber, `Seçili tüp ${tupAd} için önkoşul engeli yok (FC_ARM → FC_FIRE sırasıyla iki adımlı onay uygulanabilir).`);
      } else {
        const eksik = seciliEngeller.map((e) => e.aciklama).join(', ');
        yaz(engelRehber, `Tüp ${tupAd} için eksik önkoşullar: ${eksik}. Ateşleme için: araç ARM, kip GUIDED, acil durdurma serbest, seçili tüpte fiş takılı ve pim çıkık olmalı.`);
      }
    };

    const atisDenetimCiz = (): void => {
      const tupAd = seciliTup === 0 ? 'f1' : 'f2';
      tupKartlari.forEach((t, i) => {
        const sec = i === seciliTup;
        t.kok.classList.toggle('secili', sec);
        t.secDugme.setAttribute('aria-pressed', String(sec));
        yaz(t.secDugme, sec ? `Seçili · ${i === 0 ? 'f1' : 'f2'}` : `Seç · ${i === 0 ? 'f1' : 'f2'}`);
      });
      yaz(fcArmDugme, `Atış Silahlandır (FC_ARM · ${tupAd})…`);
      yaz(fcFireDugme, `ATEŞLE (FC_FIRE · ${tupAd})…`);
      yaz(fcResetDugme, `Arıza Sıfırla (FC_RESET · ${tupAd})…`);

      const bagli = yerBagli;
      hazirArmDugme.disabled = !bagli || !em.komutVar('arm');
      hazirGuidedDugme.disabled = !bagli || !em.komutVar('set_mode_genisletici');
      fcArmDugme.disabled = !bagli || !em.komutVar('fc_arm');
      fcFireDugme.disabled = !bagli || !em.komutVar('fc_fire');
      // Daraltıcı komutlar soket kopukken de gönderilmeye çalışılır (A3-K104).
      fcAbortDugme.disabled = !em.komutVar('fc_abort');
      fcDisarmDugme.disabled = !em.komutVar('fc_disarm');
      fcResetDugme.disabled = !bagli || !em.komutVar('fc_reset') || sonCanliFcDurumu !== 5;

      engelCiz();

      // Kart içi onay kutusu: yalnız atış/hazırlık komutlarının jetonunu gösterir (diğer yer istasyonu
      // komutları alttaki Yer istasyonu komutu kartında onaylanır; çift onay kutusu çakışması olmaz).
      const j = em.jeton();
      const atisJeton =
        j !== null && j.tur === 'yer_istasyonu' && j.komut !== undefined && ATIS_PANEL_KOMUTLARI.has(j.komut) ? j : null;
      const digerYerJeton = j !== null && j.tur === 'yer_istasyonu' && atisJeton === null;
      if (atisJeton === null) {
        const bosAciklama = digerYerJeton
          ? 'Bekleyen onay aşağıdaki Yer istasyonu komutu kartındadır.'
          : 'Bekleyen ateşleme / hazırlık onayı yok. Genişletici düğmeler önce tek kullanımlık onay jetonu ister.';
        if (atisGosterilenJeton !== null || atisOnayIc.childElementCount === 0) {
          atisGosterilenJeton = null;
          atisOnayIc.replaceChildren(el('div', { class: 'aciklama-satiri' }, bosAciklama));
        } else {
          const ilk = atisOnayIc.firstElementChild;
          if (ilk !== null) yaz(ilk, bosAciklama);
        }
        let neden = '';
        for (const ad of ATIS_PANEL_KOMUTLARI) {
          const n = em.jetonNedeni('yer_istasyonu', ad);
          if (n !== '') {
            neden = n;
            break;
          }
        }
        if (neden !== '') {
          if (atisIleti.textContent === '' || atisIletiNedenden) {
            atisIleti.textContent = neden;
            atisIletiNedenden = true;
          }
        } else if (atisIletiNedenden) {
          atisIleti.textContent = '';
          atisIletiNedenden = false;
        }
      } else {
        if (atisGosterilenJeton !== atisJeton.jeton) {
          // Yeni jeton: onay kutusu her zaman işaretsiz başlar (W5-K53).
          atisGosterilenJeton = atisJeton.jeton;
          atisIleti.textContent = '';
          atisIletiNedenden = false;
          const atesMi = atisJeton.komut !== undefined && atisKomutuMu({ ad: atisJeton.komut });
          const kutu = el('input', { type: 'checkbox', id: 'atis-onay-kutu', class: 'onay-kutu' });
          const gonder = el(
            'button',
            { class: `dugme ${atesMi ? 'atis-atesle' : 'onay-gonder'}`, type: 'button', disabled: true },
            atesMi ? 'ATEŞLEME İSTEĞİNİ GÖNDER (2. adım)' : 'Gönder (2. adım)',
          );
          const vazgec = el('button', { class: 'dugme', type: 'button' }, 'Vazgeç');
          kutu.addEventListener('change', () => {
            gonder.disabled = !kutu.checked;
          });
          gonder.addEventListener('click', () => {
            if (atisJeton.komut === undefined) return;
            void em.yerGonder(atisJeton.komut, atisJeton.parametreler ?? {}, kutu.checked);
          });
          vazgec.addEventListener('click', () => em.vazgec());
          atisOnayIc.replaceChildren(
            el('div', { class: `onay-baslik${atesMi ? ' atis-uyari' : ''}` }, `Onay bekleniyor: ${atisJeton.ozet}`),
            ...(atesMi
              ? [el('div', { class: 'onay-ileti uyari' }, 'ATEŞLEME ONAYI: Bu komut seçili tüpten torpido fırlatma isteği gönderir. Emniyet kararı kart ve sunucudadır.')]
              : []),
            el('div', { class: 'onay-kalan aciklama-satiri' }, ''),
            el(
              'label',
              { class: 'onay-etiket', for: 'atis-onay-kutu' },
              kutu,
              atesMi
                ? ' Seçili tüpü ve hedef önkoşullarını doğruladım; ateşleme isteğinin gönderilmesini onaylıyorum.'
                : ' Bu komutun yetkiyi genişlettiğini anlıyorum ve onaylıyorum.',
            ),
            el('div', { class: 'onay-dugmeler' }, gonder, vazgec),
          );
        }
        const kalan = atisOnayIc.querySelector('.onay-kalan');
        if (kalan !== null) yaz(kalan, `Jeton tek kullanımlıktır; ${Math.ceil(em.kalanMs() / 1000)} s içinde gönderilmezse düşer ve iki adım baştan yapılır.`);
      }

      const l = komutlar.kayitlar().filter((x) => x.komut === 'yer_istasyonu_komut').slice(0, 4);
      atisSonucListe.replaceChildren(
        ...(l.length > 0 ? l.map((x) => sonucSatiri(x, true)) : [el('li', { class: 'gunluk-bos' }, 'Bu oturumda atış / hazırlık komutu gönderilmedi.')]),
      );
    };

    // ---- 7. Hedefler ve Torpido Durumu ----
    const fizikKaynak = kaynakIsareti();
    const hedefSayacCip = el('span', { class: 'cip notr' }, '—');
    const torpidoCip = el('span', { class: 'cip notr' }, 'Torpido yok');
    const hedefKart = kart('Hedefler ve Torpido Durumu', fizikKaynak.cip, hedefSayacCip, torpidoCip);

    const hedefKilitSerit = kilitSeridiOlustur('hedef-kilit-serit');
    const torpidoSerit = el('div', { class: 'torpido-serit' }, 'Uçuşta torpido yok.');
    const hedefGovde = el('tbody', null, el('tr', null, el('td', { colspan: '6', class: 'gunluk-bos' }, 'Senaryo hedefleri bekleniyor…')));
    const hedefAlt = el('div', { class: 'aciklama-satiri' }, 'Konum ve yaşam durumu yalnız sunucunun fizik/durum ve olay akışından gelir.');
    hedefKart.govde.append(
      hedefKilitSerit.kok,
      torpidoSerit,
      el(
        'table',
        { class: 'tablo hedef-tablo' },
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', null, 'Hedef'),
            el('th', null, 'NED Konum (K, D, Der.)'),
            el('th', null, 'Mesafe'),
            el('th', null, 'Bağıl kerteriz'),
            el('th', null, 'Durum'),
            el('th', null, 'Kilitlenme'),
          ),
        ),
        hedefGovde,
      ),
      hedefAlt,
    );

    interface KilitliHedef {
      ad: string;
      kimlik: number | null;
    }

    let senaryoHedefleri: SenaryoHedefi[] = [];
    let aracDurum: { n: number; e: number; d: number; yon: number } | null = null;
    let sonFizikKayittan = false;
    const canliHedefler = new Map<number, { n: number; e: number; d: number }>();
    let canliTorpidolar: CanliTorpido[] = [];
    const gorulenHedefKimlikleri = new Set<number>();
    const imhaIzleyici = new HedefImhaIzleyici();
    let fizikAlindi = false;
    let senaryoIstekNo = 0;
    let sonHedefOlayi = '';
    let sonRunId: string | null = null;
    let kilitliHedef: KilitliHedef | null = null;
    let kilitImhaMesaji = '';

    const hedefEslesir = (k: KilitliHedef, h: { ad: string; kimlik: number | null }): boolean =>
      (k.kimlik !== null && h.kimlik !== null && k.kimlik === h.kimlik) || k.ad === h.ad;

    function kilidiBirak(): void {
      kilitliHedef = null;
      kilitImhaMesaji = '';
      hedefTabloCiz();
    }

    const hedefeKilitlenIstegi = (h: { ad: string; kimlik: number | null; n: number; e: number; d: number }): void => {
      if (!yerBagli || aracDurum === null || sonFizikKayittan || !em.komutVar('guided_sp')) return;
      const p = hedefKilitParametreleri(aracDurum, h, seciliTup);
      kilitliHedef = { ad: h.ad, kimlik: h.kimlik };
      kilitImhaMesaji = '';
      void em.hedefeKilitlen(p.posNe, p.depth, p.yawRad);
      hedefTabloCiz();
    };

    const kilitSeritleriniCiz = (
      kilitliSatir: { ad: string; kimlik: number | null; n: number; e: number; d: number; imha: boolean } | null,
    ): void => {
      const seritler = [hedefKilitSerit, atisKilitSerit];
      let seritSinif: 'hazir' | 'hizalaniyor' | 'imha' | null = null;
      let cipMetin = 'KİLİT YOK';
      let cipSinif = 'cip notr';
      let aciklama = "Hedef seçilmedi — tablodan 'Hedefe Kilitlen' ile aracı hedefe hizalayabilirsin.";
      let birakGoster = false;

      if (kilitliHedef === null && kilitImhaMesaji !== '') {
        seritSinif = 'imha';
        cipMetin = 'İMHA EDİLDİ';
        cipSinif = 'cip iyi';
        aciklama = kilitImhaMesaji;
      } else if (kilitliHedef !== null) {
        birakGoster = true;
        if (kilitliSatir === null || aracDurum === null || sonFizikKayittan) {
          seritSinif = 'hizalaniyor';
          cipMetin = 'KİLİTLENİYOR…';
          cipSinif = 'cip uyari';
          aciklama = `${kilitliHedef.ad} · ${sonFizikKayittan ? 'Kayıttan izleme — canlı konum değil' : 'Canlı telemetri bekleniyor…'}`;
        } else {
          const hiz = hedefKilitHizalama(aracDurum, kilitliSatir);
          if (hiz.hazir) {
            seritSinif = 'hazir';
            cipMetin = 'KİLİTLİ · ATEŞE HAZIR';
            cipSinif = 'cip iyi kilit-hazir-cip';
            aciklama = `${kilitliSatir.ad} · Mesafe ${sayi(hiz.mesafeM, 1)} m · Sapma ${sayi(hiz.sapmaDerece, 1)}°`;
          } else {
            seritSinif = 'hizalaniyor';
            cipMetin = 'KİLİTLENİYOR…';
            cipSinif = 'cip uyari';
            const eylem =
              hiz.sapmaDerece > 5 && hiz.derinlikFarkiM > 0.45
                ? 'Araç hedefe dönüyor ve derinlik ayarlıyor'
                : hiz.derinlikFarkiM > 0.45
                  ? 'Araç derinlik ayarlıyor'
                  : 'Araç hedefe dönüyor';
            const derEk = hiz.derinlikFarkiM > 0.45 ? ` · Der. farkı ${sayi(hiz.derinlikFarkiM, 2)} m` : '';
            aciklama = `${kilitliSatir.ad} · ${eylem} · Sapma ${sayi(hiz.sapmaDerece, 1)}°${derEk}`;
          }
        }
      }

      for (const s of seritler) {
        sinifSec(s.kok, ['hazir', 'hizalaniyor', 'imha'], seritSinif);
        s.cip.className = cipSinif;
        yaz(s.cip, cipMetin);
        yaz(s.metin, aciklama);
        s.birakDugme.hidden = !birakGoster;
      }
    };

    interface HedefSatirVerisi {
      ad: string;
      kimlik: number | null;
      n: number;
      e: number;
      d: number;
      imha: boolean;
    }

    interface HedefSatirDom {
      tr: HTMLTableRowElement;
      kimlikKucuk: HTMLElement;
      konumTd: HTMLTableCellElement;
      mesafeTd: HTMLTableCellElement;
      kerterizTd: HTMLTableCellElement;
      durumCip: HTMLElement;
      kilitDugme: HTMLButtonElement;
      birakDugme: HTMLButtonElement;
      sonVeri: HedefSatirVerisi;
    }
    const hedefSatirDom = new Map<string, HedefSatirDom>();

    const hedefSatirAl = (h: HedefSatirVerisi): HedefSatirDom => {
      const mevcut = hedefSatirDom.get(h.ad);
      if (mevcut !== undefined) {
        mevcut.sonVeri = h;
        return mevcut;
      }
      const kimlikKucuk = el('small', { class: 'hedef-kimlik' }, '');
      const adTd = el('td', { class: 'sabit' }, h.ad, kimlikKucuk);
      const konumTd = el('td', { class: 'sabit' }, '—');
      const mesafeTd = el('td', { class: 'sabit' }, '—');
      const kerterizTd = el('td', { class: 'sabit' }, '—');
      const durumCip = el('span', { class: 'cip iyi' }, 'AKTİF');
      const kilitDugme = el('button', { class: 'dugme kilit-dugme', type: 'button' }, 'Hedefe Kilitlen');
      const birakDugme = el('button', { class: 'dugme kilit-birak-dugme', type: 'button', hidden: true }, 'Kilidi Bırak');
      const eylemTd = el('td', { class: 'hedef-eylem' }, kilitDugme, birakDugme);
      const tr = el('tr', null, adTd, konumTd, mesafeTd, kerterizTd, el('td', null, durumCip), eylemTd);
      const kayit: HedefSatirDom = { tr, kimlikKucuk, konumTd, mesafeTd, kerterizTd, durumCip, kilitDugme, birakDugme, sonVeri: h };
      kilitDugme.addEventListener('click', () => hedefeKilitlenIstegi(kayit.sonVeri));
      birakDugme.addEventListener('click', () => kilidiBirak());
      hedefSatirDom.set(h.ad, kayit);
      return kayit;
    };

    const hedefTabloCiz = (): void => {
      // Uçuşta olan torpidolar
      if (canliTorpidolar.length === 0) {
        torpidoSerit.classList.remove('etkin');
        yaz(torpidoSerit, 'Uçuşta torpido yok.');
        yaz(torpidoCip, 'Torpido yok');
        sinifSec(torpidoCip, ['vurgu', 'uyari', 'notr'], 'notr');
      } else {
        torpidoSerit.classList.add('etkin');
        torpidoSerit.replaceChildren(
          ...canliTorpidolar.map((tp) =>
            el(
              'div',
              { class: 'torpido-oge' },
              el('span', { class: 'cip uyari' }, `TORPİDO #${tp.id}`),
              el('span', { class: 'sabit' }, `K ${sayi(tp.n, 2)} · D ${sayi(tp.e, 2)} · Der. ${sayi(tp.d, 2)} m`),
              el('span', { class: 'sabit torpido-hiz' }, `${sayi(tp.hiz, 2)} m/s`),
            ),
          ),
        );
        yaz(torpidoCip, `${canliTorpidolar.length} torpido uçuşta`);
        sinifSec(torpidoCip, ['vurgu', 'uyari', 'notr'], 'uyari');
      }

      // Senaryo hedefleri + senaryoda adı olmayan canlı hedef gövdeleri
      const eslesenCanliId = new Set<number>();
      const satirVerileri: { ad: string; kimlik: number | null; n: number; e: number; d: number; imha: boolean }[] = [];
      for (let i = 0; i < senaryoHedefleri.length; i++) {
        const sh = senaryoHedefleri[i]!;
        let canli: { id: number; n: number; e: number; d: number } | null = null;
        if (sh.kimlik !== null && canliHedefler.has(sh.kimlik)) {
          const v = canliHedefler.get(sh.kimlik)!;
          canli = { id: sh.kimlik, ...v };
        } else if (senaryoHedefleri.length === 1 && canliHedefler.size === 1) {
          const ilk = canliHedefler.entries().next().value;
          if (ilk !== undefined) canli = { id: ilk[0], ...ilk[1] };
        } else {
          // Konum yakınlığıyla yedek eşleme (kimlik eşleşmediyse)
          let enYakin: { id: number; n: number; e: number; d: number; dist: number } | null = null;
          for (const [id, v] of canliHedefler) {
            if (eslesenCanliId.has(id)) continue;
            const dist = Math.hypot(v.n - sh.n, v.e - sh.e, v.d - sh.d);
            if (dist < 1.5 && (enYakin === null || dist < enYakin.dist)) enYakin = { id, ...v, dist };
          }
          if (enYakin !== null) canli = { id: enYakin.id, n: enYakin.n, e: enYakin.e, d: enYakin.d };
        }
        if (canli !== null) eslesenCanliId.add(canli.id);
        const olayImha = imhaIzleyici.imhaMi(sh.ad, sh.kimlik);
        const canlidanDustu =
          canli === null &&
          fizikAlindi &&
          ((sh.kimlik !== null && gorulenHedefKimlikleri.has(sh.kimlik)) ||
            (senaryoHedefleri.length === 1 && gorulenHedefKimlikleri.size > 0));
        const imha = canli === null && (olayImha || canlidanDustu);
        satirVerileri.push({
          ad: sh.ad,
          kimlik: canli?.id ?? sh.kimlik,
          n: canli?.n ?? sh.n,
          e: canli?.e ?? sh.e,
          d: canli?.d ?? sh.d,
          imha,
        });
      }
      for (const [id, v] of canliHedefler) {
        if (eslesenCanliId.has(id)) continue;
        satirVerileri.push({ ad: `hedef_${id}`, kimlik: id, n: v.n, e: v.e, d: v.d, imha: false });
      }

      // Kilitli hedef imha edildiyse kilidi otomatik serbest bırak.
      let kilitliSatir = kilitliHedef === null ? null : (satirVerileri.find((h) => hedefEslesir(kilitliHedef!, h)) ?? null);
      if (kilitliHedef !== null) {
        const kilitliImha =
          (kilitliSatir !== null && kilitliSatir.imha) ||
          (kilitliSatir === null &&
            (imhaIzleyici.imhaMi(kilitliHedef.ad, kilitliHedef.kimlik) ||
              (fizikAlindi && kilitliHedef.kimlik !== null && gorulenHedefKimlikleri.has(kilitliHedef.kimlik))));
        if (kilitliImha) {
          const imhaAd = kilitliSatir?.ad ?? kilitliHedef.ad;
          kilitliHedef = null;
          kilitliSatir = null;
          kilitImhaMesaji = `Kilitli hedef imha edildi! (${imhaAd})`;
        }
      }
      kilitSeritleriniCiz(kilitliSatir);

      const tupAd = seciliTup === 0 ? 'f1' : 'f2';
      const kilitlenebilirGenel = yerBagli && aracDurum !== null && !sonFizikKayittan && em.komutVar('guided_sp');

      if (satirVerileri.length === 0) {
        hedefSatirDom.clear();
        hedefGovde.replaceChildren(el('tr', null, el('td', { colspan: '6', class: 'gunluk-bos' }, 'Yüklü senaryoda hedef tanımı yok.')));
        yaz(hedefSayacCip, 'Hedef yok');
        sinifSec(hedefSayacCip, ['iyi', 'uyari', 'kotu', 'notr'], 'notr');
      } else {
        let aktifSayi = 0;
        let imhaSayi = 0;
        const etkinAdlar = new Set<string>();
        const siraliSatirlar: HTMLTableRowElement[] = [];
        for (const h of satirVerileri) {
          if (h.imha) imhaSayi++;
          else aktifSayi++;
          etkinAdlar.add(h.ad);
          const bagil = aracDurum !== null ? hedefBagilKonum(aracDurum, h) : null;
          const kerterizMetin =
            bagil === null
              ? '—'
              : Math.abs(bagil.kerterizDerece) < 0.5
                ? '0,0° (pruva)'
                : `${isaretli(bagil.kerterizDerece, 1)}° (${bagil.kerterizDerece > 0 ? 'sağ' : 'sol'})`;
          const nisanda = bagil !== null && !h.imha && Math.abs(bagil.kerterizDerece) <= 10;
          const kilitli = kilitliHedef !== null && !h.imha && hedefEslesir(kilitliHedef, h);

          const dom = hedefSatirAl(h);
          yaz(dom.kimlikKucuk, h.kimlik !== null ? ` #${h.kimlik}` : '');
          yaz(dom.konumTd, `${sayi(h.n, 2)}, ${sayi(h.e, 2)}, ${sayi(h.d, 2)} m`);
          yaz(dom.mesafeTd, bagil === null ? '—' : `${sayi(bagil.mesafeM, 2)} m`);
          yaz(dom.kerterizTd, kerterizMetin);
          dom.kerterizTd.classList.toggle('hedef-nisan', nisanda);
          yaz(dom.durumCip, h.imha ? 'İMHA EDİLDİ' : 'AKTİF');
          sinifSec(dom.durumCip, ['iyi', 'kotu'], h.imha ? 'kotu' : 'iyi');
          dom.tr.classList.toggle('hedef-imha', h.imha);
          dom.tr.classList.toggle('hedef-kilitli', kilitli);

          yaz(dom.kilitDugme, kilitli ? 'Kilitli · Yenile' : 'Hedefe Kilitlen');
          dom.kilitDugme.classList.toggle('etkin', kilitli);
          dom.kilitDugme.disabled = h.imha || !kilitlenebilirGenel;
          dom.kilitDugme.title = h.imha
            ? 'Hedef imha edildi'
            : kilitli
              ? `Seçili tüp ${tupAd} ofsetiyle hedef hizalamasını yenile (guided_sp)`
              : `Seçili tüp ${tupAd} ofsetiyle aracı hedefe hizala (guided_sp)`;
          dom.birakDugme.hidden = !kilitli;
          siraliSatirlar.push(dom.tr);
        }
        for (const ad of hedefSatirDom.keys()) {
          if (!etkinAdlar.has(ad)) hedefSatirDom.delete(ad);
        }
        const ayniSira =
          hedefGovde.children.length === siraliSatirlar.length &&
          siraliSatirlar.every((tr, i) => hedefGovde.children[i] === tr);
        if (!ayniSira) hedefGovde.replaceChildren(...siraliSatirlar);
        yaz(hedefSayacCip, imhaSayi > 0 ? `${aktifSayi} aktif · ${imhaSayi} imha` : `${aktifSayi} aktif`);
        sinifSec(hedefSayacCip, ['iyi', 'uyari', 'kotu', 'notr'], aktifSayi > 0 ? 'iyi' : 'kotu');
      }
      yaz(
        hedefAlt,
        sonHedefOlayi !== ''
          ? `Son olay: ${sonHedefOlayi}`
          : 'Konum ve yaşam durumu yalnız sunucunun fizik/durum ve olay akışından gelir.',
      );
    };

    const hedefleriSifirla = (): void => {
      canliHedefler.clear();
      canliTorpidolar = [];
      gorulenHedefKimlikleri.clear();
      imhaIzleyici.temizle();
      fizikAlindi = false;
      sonHedefOlayi = '';
      kilitliHedef = null;
      kilitImhaMesaji = '';
      hedefTabloCiz();
    };

    const senaryoHedefleriniOku = async (): Promise<void> => {
      const no = ++senaryoIstekNo;
      try {
        const s = await b.http.cozumlenmisSenaryo();
        if (no !== senaryoIstekNo) return;
        const h = (s['hedefler'] ?? {}) as Record<string, { kimlik?: unknown; konum?: unknown }>;
        senaryoHedefleri = Object.entries(h)
          .filter(([, v]) => Array.isArray(v?.konum) && v.konum.length === 3)
          .map(([ad, v]) => {
            const k = v.konum as number[];
            return {
              ad,
              kimlik: typeof v.kimlik === 'number' && Number.isFinite(v.kimlik) ? v.kimlik : null,
              n: Number(k[0]),
              e: Number(k[1]),
              d: Number(k[2]),
            };
          });
        hedefTabloCiz();
      } catch {
        if (no !== senaryoIstekNo) return;
        senaryoHedefleri = [];
        hedefTabloCiz();
      }
    };

    // ---- 5. Yer istasyonu komutu ----
    const yer = kart('Yer istasyonu komutu');
    const listeDurum = el('div', { class: 'aciklama-satiri' }, 'Komut listesi sunucudan alınıyor…');
    const secici = el('select', { class: 'denetim-girdi yer-secici', 'aria-label': 'Yer istasyonu komutu', disabled: true });
    const alanKutu = el('div', { class: 'yer-alanlar' });
    const yerOnay = el('div', { class: 'onay-ic' });
    const yerEylem = el('div', { class: 'onay-dugmeler' });
    const yerIleti = el('div', { class: 'onay-ileti', role: 'status' });
    const yerIslemListe = el('ul', { class: 'islem-liste', 'aria-live': 'polite' });
    const yerGunluk = olayGunlugu(b, 60, { suzgec: (o) => o.tur === 'yer_istasyonu_komutu' || o.tur === 'yer_istasyonu_yaniti' });
    yer.bas.append(yerGunluk.sayac);
    yer.govde.append(listeDurum, secici, alanKutu, yerOnay, yerEylem, yerIleti, el('div', { class: 'aciklama-satiri' }, 'Son yer istasyonu komutları'), yerIslemListe, yerGunluk.liste);
    yerGunluk.liste.classList.add('yer-gunluk');

    let katalog: KomutTanimi[] = [];
    let alanlar: { alan: FormAlani; girdi: HTMLInputElement | HTMLSelectElement }[] = [];
    let desteklenmiyor: string | null = null;
    let yerIletiNedenden = false;

    const seciliKomut = (): KomutTanimi | null => katalog.find((k) => k.ad === secici.value) ?? null;
    const metinler = (): Record<string, string> => {
      const m: Record<string, string> = {};
      for (const { alan, girdi: g } of alanlar) m[alan.ad] = g instanceof HTMLInputElement && g.type === 'checkbox' ? String(g.checked) : g.value;
      return m;
    };

    const alanlariCiz = (): void => {
      alanlar = [];
      desteklenmiyor = null;
      alanKutu.replaceChildren();
      yerIleti.textContent = '';
      yerIletiNedenden = false;
      const k = seciliKomut();
      if (k === null) return;
      const f = formAlanlari(k.parametreler);
      if ('desteklenmiyor' in f) {
        desteklenmiyor = f.desteklenmiyor;
        alanKutu.append(el('div', { class: 'onay-ileti uyari' }, `Bu komut bu formda gönderilemez: ${f.desteklenmiyor}.`));
        return;
      }
      for (const a of f.alanlar) {
        let g: HTMLInputElement | HTMLSelectElement;
        if (a.tur === 'secim') {
          g = el('select', { class: 'denetim-girdi', id: `yer-${a.ad}` }, ...(a.secenekler ?? []).map((s) => el('option', { value: s }, s)));
          if (!a.zorunlu) g.prepend(el('option', { value: '' }, '— verilmesin —'));
          g.value = a.zorunlu ? (a.secenekler?.[0] ?? '') : '';
        } else if (a.tur === 'mantik') {
          g = el('input', { type: 'checkbox', id: `yer-${a.ad}` });
        } else {
          g = el('input', { type: 'text', class: 'denetim-girdi genis', id: `yer-${a.ad}`, inputmode: a.tur === 'metin' ? 'text' : 'decimal', placeholder: a.tur === 'liste' ? 'virgülle ayrılmış' : '' });
        }
        alanKutu.append(
          el('label', { class: 'yer-alan', for: `yer-${a.ad}`, title: a.aciklama }, el('span', { class: 'yer-alan-ad' }, a.ad + (a.zorunlu ? ' *' : '')), g, el('small', { class: 'yer-alan-hata', 'data-alan': a.ad }, '')),
        );
        alanlar.push({ alan: a, girdi: g });
      }
    };

    let yerGosterilenJeton: string | null | undefined;
    const yerCiz = (): void => {
      const k = seciliKomut();
      const j = em.jeton();
      const buJeton = j !== null && j.tur === 'yer_istasyonu' && k !== null && j.komut === k.ad ? j : null;
      for (const { girdi: g } of alanlar) g.disabled = buJeton !== null; // jeton alındıktan sonra parametreler dondurulur
      const l = komutlar.kayitlar().filter((x) => x.komut === 'yer_istasyonu_komut').slice(0, 5);
      yerIslemListe.replaceChildren(...(l.length > 0 ? l.map((x) => sonucSatiri(x, true)) : [el('li', { class: 'gunluk-bos' }, 'Bu oturumda yer istasyonu komutu gönderilmedi.')]));
      const anahtar = buJeton?.jeton ?? null;
      if (anahtar !== yerGosterilenJeton || yerEylem.childElementCount === 0) {
        yerGosterilenJeton = anahtar;
        yerOnay.replaceChildren();
        yerEylem.replaceChildren();
        if (k === null || desteklenmiyor !== null) return;
        if (!yerBagli && !EmniyetIstekleri.kopukkenGonderilebilir(k)) {
          // Soket kopuk: nötr ve genişletici komutlar kapalıdır (değişmedi); düğme çizilmez.
          yerOnay.append(el('div', { class: 'onay-ileti uyari' }, 'Bağlantı yok: bu komut gönderilemez. Bağlantı yokken yalnız daraltıcı (tek adımlı) komutlar seçilip gönderilebilir.'));
          return;
        }
        if (!EmniyetIstekleri.ikiAdimli(k)) {
          const gonder = el('button', { class: 'dugme', type: 'button' }, 'Gönder');
          gonder.addEventListener('click', () => yerGonder(false));
          yerEylem.append(gonder);
        } else if (buJeton === null) {
          const jetonDugme = el('button', { class: 'dugme', type: 'button' }, 'Onay jetonu iste (1. adım)');
          jetonDugme.addEventListener('click', () => void yerJetonIste());
          yerEylem.append(jetonDugme);
          yerOnay.append(el('div', { class: 'aciklama-satiri' }, 'Bu komut izni genişletir: iki adım gerekir (onay jetonu, sonra onay kutusu).'));
        } else {
          const kutu = el('input', { type: 'checkbox', id: 'yer-onay', class: 'onay-kutu' });
          const gonder = el('button', { class: 'dugme', type: 'button', disabled: true }, 'Gönder (2. adım)');
          const vazgec = el('button', { class: 'dugme', type: 'button' }, 'Vazgeç');
          kutu.addEventListener('change', () => {
            gonder.disabled = !kutu.checked;
          });
          gonder.addEventListener('click', () => yerGonder(kutu.checked));
          vazgec.addEventListener('click', () => em.vazgec());
          yerOnay.append(
            el('div', { class: 'onay-baslik' }, `Onay bekleniyor: ${buJeton.ozet}`),
            el('div', { class: 'onay-kalan aciklama-satiri' }, ''),
            el('label', { class: 'onay-etiket', for: 'yer-onay' }, kutu, ' Bu komutun yetkiyi genişlettiğini anlıyorum ve onaylıyorum.'),
          );
          yerEylem.append(gonder, vazgec);
        }
      }
      const kalan = yerOnay.querySelector('.onay-kalan');
      if (kalan !== null && buJeton !== null) yaz(kalan, `Jeton tek kullanımlıktır; ${Math.ceil(em.kalanMs() / 1000)} s içinde gönderilmezse düşer ve iki adım baştan yapılır.`);
      const yerNeden = k !== null && EmniyetIstekleri.ikiAdimli(k) ? em.jetonNedeni('yer_istasyonu', k.ad) : '';
      if (buJeton === null && yerNeden !== '') {
        if (yerIleti.textContent === '' || yerIletiNedenden) {
          yerIleti.textContent = yerNeden;
          yerIletiNedenden = true;
        }
      } else if (yerIletiNedenden) {
        yerIleti.textContent = '';
        yerIletiNedenden = false;
      }
    };

    const parametreOku = (): Record<string, unknown> | null => {
      const r = parametreleriOku(alanlar.map((x) => x.alan), metinler());
      for (const h of alanKutu.querySelectorAll('.yer-alan-hata')) h.textContent = '';
      if ('hatalar' in r) {
        for (const [ad, ileti] of Object.entries(r.hatalar)) {
          const h = alanKutu.querySelector(`.yer-alan-hata[data-alan="${ad}"]`);
          if (h !== null) h.textContent = ileti;
        }
        yerIleti.textContent = 'UYGULANMADI — parametrelerde hata var; komut gönderilmedi.';
        yerIletiNedenden = false;
        return null;
      }
      yerIleti.textContent = '';
      yerIletiNedenden = false;
      return r.parametreler;
    };

    async function yerJetonIste(): Promise<void> {
      const k = seciliKomut();
      const p = parametreOku();
      if (k === null || p === null) return;
      const r = await em.yerJetonIste(k.ad, p);
      if ('hata' in r) {
        yerIleti.textContent = `UYGULANMADI — onay jetonu alınamadı: ${r.hata.ileti}`;
        yerIletiNedenden = false;
      }
    }

    function yerGonder(onayVerildi: boolean): void {
      const k = seciliKomut();
      const j = em.jeton();
      // Jetonlu komutta parametreler jeton alınırken dondurulmuştur; gönderilen onlardır.
      const p = j !== null && j.tur === 'yer_istasyonu' && j.komut === k?.ad ? (j.parametreler ?? {}) : parametreOku();
      if (k === null || p === null) return;
      void em.yerGonder(k.ad, p, onayVerildi);
    }

    secici.addEventListener('change', () => {
      alanlariCiz();
      yerGosterilenJeton = undefined;
      yerCiz();
    });
    // Komut listesi WebSocket'ten BAĞIMSIZ, HTTP ile alınır (Sol dar denetimi 2026-12-01, bulgu (d3); K21):
    // sayfa açılır açılmaz istenir; alınamazsa artan aralıkla (en çok 5 s) yeniden denenir. Soket hiç
    // bağlanamasa da daraltıcı komut (ör. silahsızlandırma) seçilip gönderilebilir.
    let listeMetni = '';
    let listeIstegi = 0;
    let listeDeneme = 0;
    let listeZamanlayici: ReturnType<typeof setTimeout> | null = null;
    /** Soket durumuna göre seçilebilirlik: kopukken yalnız tek adımlı daraltıcı komutlar açık. */
    const seciciGuncelle = (ilkSecim: boolean): void => {
      for (const o of Array.from(secici.options)) {
        const k = katalog.find((x) => x.ad === o.value);
        o.disabled = !yerBagli && (k === undefined || !EmniyetIstekleri.kopukkenGonderilebilir(k));
      }
      if (ilkSecim && !yerBagli) {
        // Liste soket kopukken geldi: seçim ilk seçilebilir (daraltıcı) komuta alınır.
        const ilk = katalog.find((k) => EmniyetIstekleri.kopukkenGonderilebilir(k));
        if (ilk !== undefined) secici.value = ilk.ad;
      }
      if (listeMetni !== '') {
        listeDurum.textContent = listeMetni + (yerBagli ? '' : ' BAĞLANTI YOK: yalnız daraltıcı (tek adımlı) komutlar seçilebilir; nötr ve genişletici komutlar kapalı.');
        listeDurum.classList.toggle('uyari', !yerBagli);
      }
    };
    const katalogYukle = async (): Promise<void> => {
      const no = ++listeIstegi;
      if (listeZamanlayici !== null) clearTimeout(listeZamanlayici);
      listeZamanlayici = null;
      const r = await em.yerKomutlari();
      if (no !== listeIstegi) return; // daha yeni bir istek var
      if ('hata' in r) {
        listeDeneme++;
        const yeniden = r.hata.kod !== 'erisim_reddedildi';
        if (listeMetni === '') {
          listeDurum.textContent = `Komut listesi alınamadı: ${r.hata.ileti}${yeniden ? ' Yeniden deneniyor…' : ''}`;
          listeDurum.classList.add('uyari');
        }
        // Liste daha önce alındıysa eldeki liste korunur (sunucunun son bildirdiği).
        if (yeniden) listeZamanlayici = setTimeout(() => void katalogYukle(), Math.min(5000, 500 * 2 ** Math.min(listeDeneme - 1, 4)));
        return;
      }
      listeDeneme = 0;
      const oncekiSecim = secici.value;
      const ilkListe = listeMetni === '';
      katalog = r.komutlar;
      listeMetni = `Sunucunun listesi: ${katalog.length} komut.`;
      secici.replaceChildren(
        ...katalog.map((k) => {
          const f = formAlanlari(k.parametreler);
          const atesNot = atisKomutuMu(k) ? ' · ATEŞLEME' : '';
          const etiket = `${k.ad} — ${k.sinif === 'daraltici' ? 'daraltıcı' : k.sinif === 'genisletici' ? 'genişletici · iki adım' : 'nötr'}${atesNot}${'desteklenmiyor' in f ? ' · form yok' : ''}`;
          return el('option', { value: k.ad }, etiket);
        }),
      );
      secici.disabled = katalog.length === 0;
      // Yeniden alınan listede önceki seçim duruyorsa korunur.
      if (!ilkListe && katalog.some((k) => k.ad === oncekiSecim)) secici.value = oncekiSecim;
      seciciGuncelle(ilkListe);
      alanlariCiz();
      yerGosterilenJeton = undefined;
      yerCiz();
      atisDenetimCiz();
      hedefTabloCiz();
    };
    void katalogYukle();
    if (yerBagli) void senaryoHedefleriniOku();
    // Bağlantı kurulunca (ya da yeniden kurulunca) liste ve senaryo yeniden alınır; sunucunun listesi esastır.
    // Soket durumu değişince seçilebilirlik ve gönder düğmesi yeniden çizilir.
    b.durumDinle((bi) => {
      const bagli = bi.durum === 'bagli';
      if (bagli === yerBagli) return;
      yerBagli = bagli;
      seciciGuncelle(false);
      yerGosterilenJeton = undefined;
      yerCiz();
      atisDenetimCiz();
      hedefTabloCiz();
      if (bagli) {
        void katalogYukle();
        void senaryoHedefleriniOku();
      }
    });

    // ---- Yerleşim ----
    for (const [k, a] of [
      [atisKart, 'atis'],
      [girdi, 'girdi'],
      [onay, 'onay'],
      [hedefKart, 'hedef'],
      [islemler, 'islem'],
      [olay, 'olay'],
      [yer, 'yer'],
    ] as const) {
      k.kok.style.gridArea = a;
      icerik.append(k.kok);
    }

    // ---- Veri: yalnız sunucunun bildirdikleri ----
    const FARK_METNI: Record<string, string> = { esit: 'eşit', bilinmiyor: 'bilinmiyor', gecersiz: 'geçersiz', fark: 'FARK' };
    b.abone(
      'emniyet/girdiler',
      (c) => {
        const y = c.yuk;
        girdiKaynak.cerceve(c);
        const g = girdiGosterimi(y, c.gecersiz);
        g.satirlar.forEach((gs, i) => {
          const s = satirlar[i]!;
          yaz(s.yetkili, gs.yetkili.metin);
          yaz(s.kartD, gs.kart.metin);
          sinifSec(s.yetkili, SINIFLAR, gs.yetkili.sinif);
          sinifSec(s.kartD, SINIFLAR, gs.kart.sinif);
          yaz(s.fark, FARK_METNI[gs.fark] ?? gs.fark);
          sinifSec(s.fark, ['fark-cip'], gs.fark === 'fark' || gs.fark === 'gecersiz' ? 'fark-cip' : null);
        });
        yaz(farkCip, g.ozet.metin);
        sinifSec(farkCip, ['iyi', 'kotu', 'notr', 'uyari'], g.ozet.sinif);
        yaz(revEl, `rev ${y.emniyet_rev === null ? '—' : tamsayi(y.emniyet_rev)}${y.emniyet_rev_doydu === 1 ? ' · DOYDU (gevşetme kabul edilmez)' : ''}`);
        yaz(
          girdiAlt,
          kayittanMi(c)
            ? 'KAYITTAN İZLEME: bu tablo kayıttaki değerleri gösteriyor; sunucunun şu anki emniyet durumu DEĞİLDİR. İstek düğmeleri canlı sunucuya gider.'
            : `son değişim: ${y.son_degisim_adimi === null ? 'yok' : `adım ${tamsayi(y.son_degisim_adimi)}`} · alım zamanı sunucu saatiyle`,
        );
        girdiAlt.classList.toggle('uyari', kayittanMi(c));
      },
      10,
      () => {
        // İzleme bitti, kayıttan kalan çerçeve atıldı: kayıttaki değer canlı gibi kalmasın.
        girdiKaynak.yok();
        for (const s of satirlar) {
          yaz(s.yetkili, '—');
          yaz(s.kartD, '—');
          sinifSec(s.yetkili, SINIFLAR, null);
          sinifSec(s.kartD, SINIFLAR, null);
          yaz(s.fark, '—');
          sinifSec(s.fark, ['fark-cip'], null);
        }
        yaz(farkCip, '—');
        sinifSec(farkCip, ['iyi', 'kotu', 'notr', 'uyari'], 'notr');
        yaz(revEl, 'rev —');
        yaz(girdiAlt, 'İzleme bitti; sunucu henüz canlı emniyet durumu bildirmedi.');
        girdiAlt.classList.toggle('uyari', true);
      },
    );

    b.abone(
      'atis/durum',
      (c) => {
        const y = c.yuk;
        atisKaynak.cerceve(c);
        const fcGecersiz = y.fc_durumu !== null && (ATIS_ZINCIRI.find((z) => z.kod === y.fc_durumu) === undefined || c.gecersiz.includes('fc_durumu'));
        const etkin = fcGecersiz ? undefined : ATIS_ZINCIRI.find((z) => z.kod === y.fc_durumu);
        const gosterilenFc = etkin?.kod ?? null;
        // A3-K112: kayıttan izleme çerçevesi canlı komut düğmesini (`fcResetDugme`) açıp kapatmaz.
        if (!kayittanMi(c)) sonCanliFcDurumu = gosterilenFc;
        zincirAdimlari.forEach((d, i) => {
          const on = ATIS_ZINCIRI[i]!.kod === gosterilenFc;
          d.classList.toggle('etkin', on);
          d.classList.toggle('kotu', on && ATIS_ZINCIRI[i]!.kod === 5);
        });
        yaz(zincirCip, fcGecersiz ? `GEÇERSİZ (${y.fc_durumu})` : etkin ? etkin.ad : 'BİLİNMİYOR');
        sinifSec(
          zincirCip,
          ['iyi', 'uyari', 'kotu', 'notr', 'vurgu'],
          fcGecersiz ? 'kotu' : etkin === undefined ? 'notr' : gosterilenFc === 0 ? 'iyi' : gosterilenFc === 5 ? 'kotu' : 'uyari',
        );
        yaz(
          zincirAlt,
          kayittanMi(c)
            ? `KAYITTAN İZLEME · son olay kimliği: ${y.kart_son_olay_kimligi === null ? 'yok' : tamsayi(y.kart_son_olay_kimligi)} · ${simZamani(c.baslik.t_ns)}`
            : `kartın son olay kimliği: ${y.kart_son_olay_kimligi === null ? 'yok' : tamsayi(y.kart_son_olay_kimligi)} · alım zamanı ${simZamani(c.baslik.t_ns)}`,
        );
        zincirAlt.classList.toggle('uyari', kayittanMi(c));

        sonEngelMaskesi = c.gecersiz.includes('engel_maskesi') ? null : y.engel_maskesi;

        const tupListesi = Array.isArray(y.tupler) ? y.tupler : [];
        tupKartlari.forEach((g, i) => {
          const t = tupListesi.find((x) => x.tup === i);
          if (t === undefined) {
            yaz(g.dolu, 'YOK');
            sinifSec(g.dolu, ['vurgu', 'notr', 'kotu'], 'notr');
            yaz(g.izin, '—');
            yaz(g.sonuc, '—');
            return;
          }
          const dizin = tupListesi.indexOf(t);
          const tg = tupGosterimi(t, (alan) => c.gecersiz.includes(`tupler[${dizin}].${alan}`));
          yaz(g.dolu, tg.dolu.metin);
          sinifSec(g.dolu, ['vurgu', 'notr', 'kotu'], tg.dolu.cip);
          const izinMetin =
            tg.izin === 'geçersiz'
              ? 'geçersiz'
              : tg.izin === 'geçerli'
                ? `AÇIK${t.izin_kalan_ns !== null ? ` · ${sure_ns(t.izin_kalan_ns)}` : ''}`
                : 'KAPALI';
          yaz(g.izin, izinMetin);
          g.izin.classList.toggle('atis-izin-acik', tg.izin === 'geçerli');
          const sonuc = OLAY_SONUCU[t.son_olay_sonucu];
          yaz(g.sonuc, sonuc === undefined || c.gecersiz.includes(`tupler[${dizin}].son_olay_sonucu`) ? 'geçersiz' : sonuc.replaceAll('_', ' '));
        });
        atisDenetimCiz();
      },
      10,
      () => {
        atisKaynak.yok();
        sonEngelMaskesi = null;
        for (const d of zincirAdimlari) {
          d.classList.toggle('etkin', false);
          d.classList.toggle('kotu', false);
        }
        yaz(zincirCip, 'BİLİNMİYOR');
        sinifSec(zincirCip, ['iyi', 'uyari', 'kotu', 'notr', 'vurgu'], 'notr');
        yaz(zincirAlt, 'İzleme bitti; kart henüz canlı atış durumu bildirmedi.');
        zincirAlt.classList.toggle('uyari', true);
        for (const g of tupKartlari) {
          yaz(g.dolu, '—');
          sinifSec(g.dolu, ['vurgu', 'notr', 'kotu'], 'notr');
          yaz(g.izin, '—');
          g.izin.classList.toggle('atis-izin-acik', false);
          yaz(g.sonuc, '—');
        }
        atisDenetimCiz();
      },
    );

    b.abone(
      'kart/durum',
      (c) => {
        const y = c.yuk;
        const silah = c.gecersiz.includes('silahli') ? 'geçersiz' : y.silahli === 1 ? 'ARM' : y.silahli === 0 ? 'DISARMED' : '—';
        const kip = c.gecersiz.includes('kip') || y.kip === null ? '—' : (OTOPILOT_KIPLERI[y.kip] ?? String(y.kip));
        yaz(aracHazirlikDurum, `Araç: ${silah} · Kip: ${kip}`);
      },
      5,
      () => {
        yaz(aracHazirlikDurum, 'Araç: — · Kip: —');
      },
    );

    b.abone(
      'fizik/durum',
      (c) => {
        fizikKaynak.cerceve(c);
        sonFizikKayittan = kayittanMi(c);
        fizikAlindi = true;
        canliHedefler.clear();
        const torpidolar: CanliTorpido[] = [];
        for (const g of c.yuk.govdeler) {
          if (g.tur === 0) {
            const eu = euler(g.q_nb);
            aracDurum = { n: g.p_n[0]!, e: g.p_n[1]!, d: g.p_n[2]!, yon: eu?.yon ?? 0 };
          } else if (g.tur === 1) {
            const [vn, ve, vd] = aracNedHizi(g.q_nb, g.nu);
            torpidolar.push({
              id: g.govde_id,
              n: g.p_n[0]!,
              e: g.p_n[1]!,
              d: g.p_n[2]!,
              hiz: Math.hypot(vn, ve, vd),
            });
          } else if (g.tur === 2) {
            canliHedefler.set(g.govde_id, { n: g.p_n[0]!, e: g.p_n[1]!, d: g.p_n[2]! });
            gorulenHedefKimlikleri.add(g.govde_id);
          }
        }
        canliTorpidolar = torpidolar;
        hedefTabloCiz();
      },
      10,
      () => {
        fizikKaynak.yok();
        sonFizikKayittan = false;
        aracDurum = null;
        hedefleriSifirla();
      },
    );

    b.abone('calistirma/durum', (c) => {
      if (sonRunId === null) {
        sonRunId = c.yuk.run_id;
        return;
      }
      if (c.yuk.run_id !== sonRunId) {
        sonRunId = c.yuk.run_id;
        hedefleriSifirla();
        if (yerBagli && sonRunId !== '') void senaryoHedefleriniOku();
      }
    });

    b.olaylar((o) => {
      if (o.kaynak_kayit) return;
      const imhaSonuc = imhaIzleyici.olayIsle(o);
      if (imhaSonuc === 'sifirlandi') sonHedefOlayi = '';
      if (o.tur === 'senaryo_yuklendi') {
        const acilisSirasi = b.bilgi.merhaba?.son_olay_sirasi;
        if (o.gecmisten && acilisSirasi !== undefined && !siraYeni(o.sira, acilisSirasi)) {
          hedefTabloCiz();
          return;
        }
        hedefleriSifirla();
        if (yerBagli) void senaryoHedefleriniOku();
        return;
      }
      if (imhaSonuc === 'sifirlandi') {
        hedefTabloCiz();
        return;
      }
      if (o.tur === 'uyari') {
        const kod = String(o.ayrinti?.['kod'] ?? '');
        if (!ATIS_UYARI_KODLARI.has(kod)) return;
        const ileti = typeof o.ayrinti?.['ileti'] === 'string' ? o.ayrinti['ileti'] : kod;
        sonHedefOlayi = ileti;
        hedefTabloCiz();
      } else if (o.tur === 'atis_olayi_sonucu') {
        const tup = o.ayrinti?.['tup'] ? `tüp ${String(o.ayrinti['tup'])} · ` : '';
        const sonuc = o.ayrinti?.['sonuc'] ? String(o.ayrinti['sonuc']) : '';
        if (sonuc !== '') {
          sonHedefOlayi = `Atış olayı: ${tup}${sonuc}`;
          hedefTabloCiz();
        }
      }
    });

    const hepsiniCiz = (): void => {
      onayCiz();
      islemCiz();
      yerCiz();
      atisDenetimCiz();
    };
    em.dinle(hepsiniCiz);
    komutlar.dinle(hepsiniCiz);
    // Jeton geri sayımı: yalnız jeton varken ekranı tazeler.
    setInterval(() => {
      if (em.jeton() !== null) hepsiniCiz();
    }, 500);
    hepsiniCiz();
    hedefTabloCiz();
  },
  { gecmisOlay: 100 },
);
