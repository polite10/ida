// Harita panelinin yanında duran "Görev yükle" ve "Elle kumanda" bölümlerinin kapsayıcısı
// (W5-gorev-yukleme, web tarafı). Kapalı gelir; açılınca iki bölüm de kendi başlığıyla daraltılabilir.
// Yer istasyonu komutları var olan yoldan (`Panel.emniyet`, `Panel.komutlar`) gider; bu dosya yeni bir
// gönderim yolu açmaz ve emniyet girdilerine (silahlandırma, acil durdurma, atış) dokunmaz.

import { ELLE_KOMUTU, ElleKumandaIstegi } from '../a3/elle-istek';
import { YerKatalogu, YerYanitIzleyici } from '../a3/gorev-istek';
import { OTOPILOT_KIPLERI } from '../ortak/bicim';
import { el } from '../ortak/dom';
import type { Panel } from '../ortak/kabuk';
import { elleKumandaBolumu } from './elle-kumanda';
import { gorevYukleBolumu } from './gorev-yukle';

export interface GorevKumandaPaneli {
  kok: HTMLElement;
  /**
   * Panel belgeden çıkarılacaksa: açık akışı bırakır (sıfır eksen işi başlar), belge ve pencere
   * dinleyicilerini, zamanlayıcıları ve abonelikleri kaldırır.
   */
  kapat(): void;
}

export function gorevKumandaPaneli(p: Pick<Panel, 'baglanti' | 'komutlar' | 'emniyet'>): GorevKumandaPaneli {
  const katalog = new YerKatalogu(p.baglanti, () => p.emniyet.yerKomutlari());
  const iz = new YerYanitIzleyici(p.baglanti);
  const elle = new ElleKumandaIstegi(
    p.baglanti,
    () => (katalog.alinan() === null ? null : katalog.tanim(ELLE_KOMUTU) !== null),
    undefined,
    (kod) => OTOPILOT_KIPLERI[kod] ?? null,
  );

  const bolum = (baslik: string, ic: HTMLElement): HTMLDetailsElement => el('details', { class: 'gk-bolum' }, el('summary', null, baslik), ic);

  const elleGorunum = elleKumandaBolumu(elle, katalog);
  const gorevGorunum = gorevYukleBolumu({ baglanti: p.baglanti, komutlar: p.komutlar, emniyet: p.emniyet, katalog, iz });
  const elleBolum = bolum('Elle kumanda', elleGorunum.kok);
  const panel = el(
    'details',
    { class: 'gk-panel yuzen' },
    el('summary', { class: 'gk-ust' }, 'Görev yükle · Elle kumanda'),
    bolum('Görev yükle', gorevGorunum.kok),
    elleBolum,
  );
  // Panel ya da "Elle kumanda" bölümü kapatılırsa açık akış durdurulur ve hemen sıfır eksen gider.
  elleBolum.addEventListener('toggle', () => {
    if (!elleBolum.open) elle.birak();
  });
  panel.addEventListener('toggle', () => {
    if (!panel.open) elle.birak();
  });
  let kapali = false;
  return {
    kok: panel,
    kapat(): void {
      if (kapali) return;
      kapali = true;
      // Sıra: önce görünüm (açık akışı bırakır ve dinleyicileri kaldırır), sonra istek sınıfları.
      // `elle` bilerek hemen kapatılmaz: bırakmanın başlattığı sıfır eksen işi (yeniden deneme,
      // sonuç izleme) sürsün diye abonelikleri iş bitene kadar kalır; iş sürmüyorsa hemen kapanır.
      elleGorunum.kapat();
      gorevGorunum.kapat();
      const elleKapat = (): void => {
        if (elle.durum().sifirlaniyor) return;
        clearInterval(bekci);
        elle.kapat();
        iz.kapat();
        katalog.kapat();
      };
      const bekci = setInterval(elleKapat, 250);
      elleKapat();
    },
  };
}
