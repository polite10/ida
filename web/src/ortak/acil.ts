// Ortak durum şeridindeki "ACİL DURDUR" düğmesi (her panelde, tek adım).
//
// W5-K51: düğmeye basmak göstergeyi değiştirmez. Gösterilen acil durdurma durumu YALNIZ
// sunucunun `emniyet/girdiler` çerçevesinden gelir; isteğin sonucu (UYGULANDI / UYGULANMADI /
// SONUÇ BİLİNMİYOR) ayrı satırda yazılır. Kısayol yoktur (W5-K53): düğme yalnız tıklanır.
// İstek mantığı `a3/emniyet-istek.ts`'tedir; bu dosya yalnız görünümdür.
//
// Kayıttan izleme (A3-K112): izleme sırasında `emniyet/girdiler` kayıttan yayınlanır
// (`kaynak_kayit`). O çerçeve CANLI durum değildir; şerit onu "sunucu: …" diye göstermez,
// "KAYITTAN" diye ayrı işaretler ve canlı renklerini (basılı = kırmızı, serbest = yeşil) kullanmaz.
// Düğme her durumda basılabilir kalır: basmak izleme sırasında da isteği gönderir; sunucu
// reddederse sonuç satırı UYGULANMADI yazar.
//
// WebSocket kopukken (Sol akşam incelemesi 2026-12-01, bulgu 2; K21): basış telemetri soketinin
// durumuna bakmadan isteği HEMEN HTTP ile gönderir (`EmniyetIstekleri.artir`). Sonuç canlı olaydan
// ya da `GET /komutlar/{komut_no}` sorgusundan doğrulanır; doğrulanamazsa satır "GÖNDERİLDİ, SONUÇ
// DOĞRULANMADI" yazar, "UYGULANDI" yazmaz. Gösterge yine yalnız sunucu çerçevesinden değişir: soket
// kopukken "BAYAT" kalır.
//
// İstemci kimliği (Sol dar denetimi 2026-12-01, bulgu (c); K21): kimlik sayfa açılışında soketten bağımsız
// alınır; basışta yine yoksa kayıt kısa aralıklarla, sınırlı sayıda yeniden denenir ve alınır alınmaz istek
// gider (`A3Http.kisitlayanKomut`). Hiçbir deneme kimlik getirmezse istek HİÇ gönderilmemiştir: satır
// "ACİL DURDURMA GÖNDERİLEMEDİ: …" yazar ("gönderildi / kuyrukta / uygulandı" yazmaz) ve düğme basılabilir
// kalır; yeniden basmak yeni bir deneme zinciri başlatır.

import type { A3Baglanti } from '../a3/baglanti';
import { kayittanMi } from '../a3/cerceve';
import { EmniyetIstekleri, sonucMetni } from '../a3/emniyet-istek';
import type { KomutYoneticisi } from '../a3/komut';
import { el, sinifSec, yaz } from './dom';
import { girdiGosterimi } from './emniyet';

export function acilDurdurmaSeridi(b: A3Baglanti, em: EmniyetIstekleri, komutlar: KomutYoneticisi): { kok: HTMLElement } {
  const dugme = el(
    'button',
    { class: 'dugme acil-dugme', type: 'button', title: 'Sanal acil durdurmayı basar (emniyeti artırır; tek adım). Gösterge, sunucu uyguladığını bildirince değişir.' },
    'ACİL DURDUR',
  );
  const durum = el('span', { class: 'acil-durum', role: 'status' });
  const sonuc = el('span', { class: 'acil-sonuc', role: 'alert', 'aria-live': 'assertive' });
  const kok = el(
    'div',
    { class: 'acil-serit', role: 'group', 'aria-label': 'Acil durdurma' },
    el('span', { class: 'etiket' }, 'Acil durdurma'),
    dugme,
    durum,
    sonuc,
  );

  const durumGuncelle = (): void => {
    const c = b.son('emniyet/girdiler');
    const bayat = b.bilgi.durum !== 'bagli';
    const izleme = b.izlemede();
    if (c === undefined) {
      yaz(durum, izleme ? 'kayıttan izleme: canlı durum bildirilmiyor' : 'sunucu: durum henüz gelmedi');
      sinifSec(durum, ['iyi', 'uyari', 'kotu'], 'uyari');
      return;
    }
    const satir = girdiGosterimi(c.yuk, c.gecersiz).satirlar[0]!;
    const metin = satir.yetkili.metin;
    if (kayittanMi(c)) {
      // Kayıttaki değer: canlı durum gibi gösterilmez, canlı renkleri almaz.
      yaz(durum, `KAYITTAN (canlı durum değil): kayıtta ${metin}${bayat ? ' · BAYAT (bağlantı yok)' : ''}`);
      sinifSec(durum, ['iyi', 'uyari', 'kotu'], 'uyari');
      return;
    }
    if (izleme) {
      // İzleme sürerken sunucu canlı emniyet çerçevesi yayınlamaz: eldeki değer izleme öncesindendir.
      yaz(durum, `sunucu (izleme öncesi son canlı değer): ${metin}${bayat ? ' · BAYAT (bağlantı yok)' : ''}`);
      sinifSec(durum, ['iyi', 'uyari', 'kotu'], 'uyari');
      return;
    }
    yaz(durum, `sunucu: ${metin}${bayat ? ' · BAYAT (bağlantı yok)' : ''}`);
    sinifSec(durum, ['iyi', 'uyari', 'kotu'], bayat || satir.yetkili.sinif === 'gecersiz' || satir.yetkili.sinif === 'bilinmiyor' || satir.yetkili.sinif === 'yok' ? 'uyari' : satir.yetkili.sinif === 'kisitlayan' ? 'kotu' : 'iyi');
  };

  const sonucGuncelle = (): void => {
    const k = komutlar.kayitlar().find((x) => x.komut === 'emniyet_degistir' && x.ozet.startsWith('Acil durdurma'));
    if (k === undefined) {
      yaz(sonuc, '');
      return;
    }
    const m = sonucMetni(k);
    if (m.baslik === 'GÖNDERİLEMEDİ') {
      // İstek sunucuya hiç gitmedi (istemci kimliği alınamadı; Sol dar denetimi 2026-12-01, bulgu (c)):
      // şeritte en açık biçimde yazılır. Düğme basılabilir kalır; yeniden basmak yeni deneme başlatır.
      yaz(sonuc, `ACİL DURDURMA GÖNDERİLEMEDİ: ${k.ileti} — acil durdurma İSTENMEDİ, sunucuda hiçbir şey değişmedi. YENİDEN BASIN.`);
      sinifSec(sonuc, ['iyi', 'uyari', 'kotu', 'vurgu'], 'kotu');
      return;
    }
    yaz(sonuc, `${m.baslik} — ${k.ozet} — ${m.ayrinti}`);
    sinifSec(sonuc, ['iyi', 'uyari', 'kotu', 'vurgu'], m.sinif);
  };

  dugme.addEventListener('click', () => {
    void em.artir({ girdi: 'acil_durdurma', hedef: 'basili' });
  });
  // Dördüncü bağımsız değişken: izlemeden çıkışta kayıttan kalan çerçeve atılınca ("değer yok") yeniden çiz.
  b.abone('emniyet/girdiler', () => durumGuncelle(), 10, () => durumGuncelle());
  // İzlemeye giriş/çıkış göstergenin kaynağını değiştirir.
  let sonIzleme = b.izlemede();
  b.abone('calistirma/durum', () => {
    const i = b.izlemede();
    if (i === sonIzleme) return;
    sonIzleme = i;
    durumGuncelle();
  });
  b.durumDinle(() => durumGuncelle());
  komutlar.dinle(() => sonucGuncelle());
  durumGuncelle();
  return { kok };
}
