// A3 araç sağlığı telemetrisi, ariza/etkin (kanal 15).

import type { YukArizaEtkinArizalarOge } from '../a3/katalog';
import { tamsayi } from '../ortak/bicim';
import { el, kart, yaz } from '../ortak/dom';
import { panelBaslat } from '../ortak/kabuk';

const SAGLIK_SENSORLERI = new Set(['baro0', 'batarya0', 'sizinti0']);
const ITICI_HEDEFI = /^(?:t[1-8](?:,t[1-8])*|itici_[1-8])$/;
const BASLIKLAR = ['Kimlik', 'Sınıf', 'Tür', 'Hedef', 'Kaynak', 'Başlangıç adımı', 'Bitiş adımı'];

function sinifAdi(ariza: YukArizaEtkinArizalarOge): string | null {
  if (ariza.sinif === 0 && SAGLIK_SENSORLERI.has(ariza.hedef)) return 'Sensör';
  if (ariza.sinif === 1 && ITICI_HEDEFI.test(ariza.hedef)) return 'Aktüatör';
  if (ariza.sinif === 2 && (ariza.hedef === 'batarya' || ariza.hedef === 'bara')) return 'Güç';
  return null;
}

panelBaslat('ariza', ({ baglanti, icerik }) => {
  const liste = kart('Etkin araç arızaları');
  const bilgi = el('div', { role: 'status' }, 'Bağlantı bekleniyor.');
  const govde = el('tbody');
  const tablo = el(
    'table',
    { class: 'tablo', hidden: true, 'aria-label': 'Etkin araç arızaları' },
    el('thead', null, el('tr', null, ...BASLIKLAR.map((ad) => el('th', { scope: 'col' }, ad)))),
    govde,
  );
  liste.govde.append(bilgi, el('div', { style: 'overflow-x:auto' }, tablo));
  icerik.append(liste.kok);

  let bagli = false;
  let runId: string | null = null;
  const temizle = (ileti: string): void => {
    govde.replaceChildren();
    tablo.hidden = true;
    yaz(bilgi, ileti);
  };

  baglanti.durumDinle(({ durum }) => {
    const guncel = durum === 'bagli';
    if (bagli === guncel) return;
    bagli = guncel;
    if (!bagli) runId = null;
    temizle(bagli ? 'Arıza verisi bekleniyor.' : 'Bağlantı bekleniyor.');
  });

  baglanti.abone('calistirma/durum', ({ yuk }) => {
    if (runId !== null && runId !== yuk.run_id) temizle('Arıza verisi bekleniyor.');
    runId = yuk.run_id;
  });

  baglanti.abone('ariza/etkin', ({ yuk }) => {
    if (!bagli) return;
    const satirlar: HTMLTableRowElement[] = [];
    for (const ariza of yuk.arizalar) {
      const sinif = sinifAdi(ariza);
      if (sinif === null) continue;
      const kaynak = ariza.kaynak === 0 ? 'Senaryo' : ariza.kaynak === 1 ? 'Elle' : '—';
      satirlar.push(
        el(
          'tr',
          null,
          el('td', { class: 'sabit' }, ariza.fault_id),
          el('td', null, sinif),
          el('td', { class: 'sabit' }, ariza.tur),
          el('td', { class: 'sabit' }, ariza.hedef),
          el('td', null, kaynak),
          el('td', { class: 'sayi' }, tamsayi(ariza.baslangic_adimi)),
          el('td', { class: 'sayi' }, ariza.bitis_adimi === null ? 'Süresiz' : tamsayi(ariza.bitis_adimi)),
        ),
      );
    }
    govde.replaceChildren(...satirlar);
    tablo.hidden = satirlar.length === 0;
    yaz(bilgi, tablo.hidden ? 'Bu panelde gösterilecek etkin araç arızası yok.' : '');
  });
});
