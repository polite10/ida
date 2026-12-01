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

export function gorevKumandaPaneli(p: Pick<Panel, 'baglanti' | 'komutlar' | 'emniyet'>): HTMLElement {
  const katalog = new YerKatalogu(p.baglanti, () => p.emniyet.yerKomutlari());
  const iz = new YerYanitIzleyici(p.baglanti);
  const elle = new ElleKumandaIstegi(
    p.baglanti,
    () => (katalog.alinan() === null ? null : katalog.tanim(ELLE_KOMUTU) !== null),
    undefined,
    (kod) => OTOPILOT_KIPLERI[kod] ?? null,
  );

  const bolum = (baslik: string, ic: HTMLElement): HTMLDetailsElement => el('details', { class: 'gk-bolum' }, el('summary', null, baslik), ic);

  const elleBolum = bolum('Elle kumanda', elleKumandaBolumu(elle, katalog));
  const panel = el(
    'details',
    { class: 'gk-panel yuzen' },
    el('summary', { class: 'gk-ust' }, 'Görev yükle · Elle kumanda'),
    bolum('Görev yükle', gorevYukleBolumu({ baglanti: p.baglanti, komutlar: p.komutlar, emniyet: p.emniyet, katalog, iz })),
    elleBolum,
  );
  // Panel ya da "Elle kumanda" bölümü kapatılırsa açık akış durdurulur ve bir kez sıfır eksen gider.
  elleBolum.addEventListener('toggle', () => {
    if (!elleBolum.open) void elle.birak();
  });
  panel.addEventListener('toggle', () => {
    if (!panel.open) void elle.birak();
  });
  return panel;
}
