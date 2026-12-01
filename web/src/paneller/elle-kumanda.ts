// "Elle kumanda" bölümü (W5-gorev-yukleme, web tarafı): altı eksenden ileri, yan, dikey ve yön için
// kaydırıcılar; "gönder" basılıyken ≤ 20 Hz `manual`, bırakılınca bir kez sıfır eksen. Mantık
// `a3/elle-istek.ts`'tedir; bu dosya yalnız görünümdür.
//
//  - Etkinlik yalnız sunucunun bildirdiğinden çıkar (W5-K44): bağlantı, çalıştırma "koşuyor", kartın
//    kipi MANUAL ve komut listesinde `manual` bulunması. Etkin değilken düğme nedenini söyler.
//  - Bu bölüm yalnız `manual` gönderir. Silahlandırma, acil durdurma ve öteki emniyet denetimleri
//    burada atlanmaz ve bu bölümde bunlara ait hiçbir düğme ya da kısayol yoktur; araç silahsızken
//    ya da acil durdurma etkinken itki üretilmemesi çekirdeğin kapılarından gelir.
//  - Boşluk tuşu yalnız bu bölümün "gönder" düğmesini basılı tutmanın klavye karşılığıdır ve
//    varsayılan kapalıdır; metin alanı, seçici ve öteki düğmelerdeyken çalışmaz.

import type { ElleDurumu, ElleKumandaIstegi } from '../a3/elle-istek';
import { EKSENLER, eksenDizisi, GONDERIM_HIZLARI, type EksenAdi } from '../a3/elle-istek';
import { nedenMetni, type YerKatalogu } from '../a3/gorev-istek';
import { OTOPILOT_KIPLERI } from '../ortak/bicim';
import { el, sinifSec, yaz } from '../ortak/dom';

const IMLEC = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ' '}${Math.abs(v).toFixed(2)}`;

function silahliYazisi(s: number | null): string {
  return s === 0 ? 'hayır' : s === 1 ? 'evet' : 'bilinmiyor';
}

export function elleKumandaBolumu(istek: ElleKumandaIstegi, katalog: YerKatalogu): HTMLElement {
  const degerler: Record<EksenAdi, number> = { ileri: 0, yan: 0, dikey: 0, yon: 0 };
  const okumalar = new Map<EksenAdi, HTMLElement>();
  const girdiler = new Map<EksenAdi, HTMLInputElement>();

  const eksenSatiri = (e: (typeof EKSENLER)[number]): HTMLElement => {
    const girdi = el('input', { type: 'range', min: '-1', max: '1', step: '0.05', value: '0', class: 'gk-kaydirici', 'aria-label': `${e.etiket} (−1 ile 1 arası; + ${e.arti}, − ${e.eksi})` });
    const oku = el('span', { class: 'gk-deger' }, IMLEC(0));
    const sifir = el('button', { class: 'dugme gk-mini', type: 'button', title: `${e.etiket} eksenini 0 yap` }, '0');
    girdi.addEventListener('input', () => {
      degerler[e.ad] = Number(girdi.value);
      yaz(oku, IMLEC(degerler[e.ad]));
    });
    sifir.addEventListener('click', () => {
      girdi.value = '0';
      degerler[e.ad] = 0;
      yaz(oku, IMLEC(0));
    });
    okumalar.set(e.ad, oku);
    girdiler.set(e.ad, girdi);
    return el(
      'div',
      { class: 'gk-eksen' },
      el('span', { class: 'gk-eksen-ad', title: `+ ${e.arti} · − ${e.eksi}` }, e.etiket),
      girdi,
      oku,
      sifir,
      el('small', { class: 'gk-eksen-yon' }, `− ${e.eksi} · + ${e.arti}`),
    );
  };

  const hizSecici = el(
    'select',
    { class: 'denetim-girdi gk-hiz', 'aria-label': 'Gönderim sıklığı' },
    ...GONDERIM_HIZLARI.map((h) => el('option', { value: String(h) }, `${h} Hz`)),
  );
  hizSecici.value = '10';
  const hz = (): number => Number(hizSecici.value);

  const tumunuSifirla = el('button', { class: 'dugme', type: 'button', title: 'Dört kaydırıcıyı da 0 yapar (komut göndermez)' }, 'Kaydırıcıları sıfırla');
  const sifirGonder = el('button', { class: 'dugme', type: 'button', title: 'Tek bir sıfır eksen komutu gönderir (akışı durdurmaz)' }, 'Sıfır eksen gönder');
  const gonderDugme = el(
    'button',
    { class: 'dugme gk-ana-dugme gk-tut', type: 'button', 'aria-describedby': 'gk-elle-neden' },
    'Basılı tut: gönder',
  );
  const klavye = el('input', { type: 'checkbox', id: 'gk-klavye' });

  const durumCip = el('span', { class: 'cip notr' }, '—');
  const neden = el('div', { class: 'onay-ileti', id: 'gk-elle-neden', role: 'status', 'aria-live': 'polite' });
  const kartSatiri = el('div', { class: 'aciklama-satiri' });
  const sayac = el('div', { class: 'aciklama-satiri' });
  const durma = el('div', { class: 'onay-ileti uyari' });
  const sifirSatiri = el('div', { class: 'onay-ileti' });
  const yaniti = el('div', { class: 'aciklama-satiri' });
  const yerel = el('div', { class: 'onay-ileti uyari', role: 'status' });

  const kok = el(
    'div',
    { class: 'gk-bolum-ic' },
    el(
      'div',
      { class: 'aciklama-satiri' },
      'Yalnız `manual` komutu gönderir; araç MANUAL kipindeyken ve çalıştırma koşarken etkindir (kip kartın bildirdiğidir). Silahlandırma ve acil durdurma denetimlerini atlamaz: itkinin üretilmesi kartın ve çekirdeğin kapılarındadır.',
    ),
    el('div', { class: 'gk-durum-satiri' }, el('span', { class: 'etiket' }, 'Etkinlik'), durumCip),
    neden,
    kartSatiri,
    ...EKSENLER.map(eksenSatiri),
    el('div', { class: 'gk-satir' }, el('span', { class: 'gk-etiket' }, 'Sıklık'), hizSecici, el('span', { class: 'denetim-birim' }, 'üst sınır 20 Hz')),
    el('div', { class: 'gk-dugmeler' }, gonderDugme, sifirGonder, tumunuSifirla),
    el('label', { class: 'onay-etiket', for: 'gk-klavye' }, klavye, ' Boşluk tuşu da "gönder" olsun (yalnız bu bölüm; metin alanında çalışmaz)'),
    yerel,
    durma,
    sifirSatiri,
    sayac,
    yaniti,
  );

  // ---- Gönderim: basılı tut ----
  let basili = false;
  let klavyeBasili = false;
  const bas = (): void => {
    if (basili) return;
    yerel.textContent = '';
    const r = istek.ac(() => eksenDizisi(degerler), hz());
    if (!r.tamam) {
      yaz(yerel, `Gönderilmedi: ${r.neden}.`);
      return;
    }
    basili = true;
  };
  const birak = (): void => {
    if (!basili) return;
    basili = false;
    klavyeBasili = false;
    void istek.birak();
  };

  gonderDugme.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      gonderDugme.setPointerCapture(e.pointerId);
    } catch {
      /* yakalama yoksa pointerup/pointercancel yine bırakır */
    }
    bas();
  });
  gonderDugme.addEventListener('pointerup', birak);
  gonderDugme.addEventListener('pointercancel', birak);
  gonderDugme.addEventListener('lostpointercapture', birak);
  gonderDugme.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      bas();
    }
  });
  gonderDugme.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') birak();
  });
  gonderDugme.addEventListener('blur', birak);
  gonderDugme.addEventListener('contextmenu', (e) => e.preventDefault());
  // Pencere odağı ya da görünürlüğü giderse (zamanlayıcılar kısılır) akış durur ve sıfır gider.
  window.addEventListener('blur', birak);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) birak();
  });

  const klavyeHedefiUygun = (t: EventTarget | null): boolean => {
    if (!(t instanceof HTMLElement)) return true;
    if (t.isContentEditable) return false;
    if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t instanceof HTMLButtonElement) return false;
    if (t instanceof HTMLInputElement && t.type !== 'range') return false;
    return true;
  };
  const bolumGorunur = (): boolean => kok.isConnected && kok.closest('details:not([open])') === null;
  document.addEventListener('keydown', (e) => {
    if (!klavye.checked || !bolumGorunur() || e.code !== 'Space' || e.repeat || basili || !klavyeHedefiUygun(e.target)) return;
    e.preventDefault();
    klavyeBasili = true;
    bas();
    if (!basili) klavyeBasili = false;
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && klavyeBasili) birak();
  });
  klavye.addEventListener('change', () => {
    klavye.blur(); // odak onay kutusunda kalırsa Boşluk onu değiştirir
    if (!klavye.checked && klavyeBasili) birak();
  });

  sifirGonder.addEventListener('click', () => {
    yerel.textContent = '';
    const e = istek.etkinlik();
    if (!e.etkin) {
      yaz(yerel, `Sıfır eksen gönderilmedi: ${e.neden}.`);
      return;
    }
    void istek.sifirGonder().then((ok) => {
      if (!ok) yaz(yerel, 'Sıfır eksen gönderilemedi (ayrıntı aşağıda).');
    });
  });
  tumunuSifirla.addEventListener('click', () => {
    for (const e of EKSENLER) {
      const g = girdiler.get(e.ad);
      const o = okumalar.get(e.ad);
      if (g !== undefined) g.value = '0';
      if (o !== undefined) yaz(o, IMLEC(0));
      degerler[e.ad] = 0;
    }
  });

  // ---- Görünüm ----
  const ciz = (): void => {
    const d: ElleDurumu = istek.durum();
    const k = istek.kart();
    yaz(durumCip, d.gonderiyor ? 'GÖNDERİLİYOR (bu pencere)' : d.sifirlaniyor ? 'SIFIR EKSEN GİDİYOR' : d.etkin ? 'ETKİN' : 'ETKİN DEĞİL');
    sinifSec(durumCip, ['iyi', 'uyari', 'kotu', 'notr', 'vurgu'], d.gonderiyor || d.sifirlaniyor ? 'vurgu' : d.etkin ? 'iyi' : 'notr');
    yaz(neden, d.etkin || d.gonderiyor ? '' : `Neden: ${d.neden}.`);
    const kipAdi = k.kip === null ? 'bilinmiyor' : (OTOPILOT_KIPLERI[k.kip] ?? String(k.kip));
    yaz(
      kartSatiri,
      `Sunucunun bildirdiği · kart kipi: ${kipAdi}${k.kip !== null && !k.taze ? ' (bayat)' : ''} · kart silahlı: ${silahliYazisi(k.silahli)} · çalıştırma: ${istek.calismaDurumu() ?? 'bilinmiyor'}`,
    );
    const etkin = d.etkin || d.gonderiyor;
    gonderDugme.setAttribute('aria-disabled', etkin ? 'false' : 'true');
    gonderDugme.classList.toggle('kapali', !etkin);
    gonderDugme.classList.toggle('basili', d.gonderiyor);
    gonderDugme.title = etkin ? 'Basılı tuttuğunuz sürece manual komutu gönderir; bırakınca bir kez sıfır eksen gider' : `Şu an kullanılamaz: ${d.neden}`;
    sifirGonder.setAttribute('aria-disabled', d.etkin ? 'false' : 'true');
    sifirGonder.classList.toggle('kapali', !d.etkin);
    sifirGonder.title = d.etkin ? 'Tek bir sıfır eksen komutu gönderir (akışı durdurmaz)' : `Şu an kullanılamaz: ${d.neden}`;
    yaz(
      sayac,
      `bu basışta: gönderilen ${d.gonderilen} · sunucu kuyruğa aldı ${d.kabul} · reddedilen ${d.reddedilen} · atlanan ${d.atlanan} · emülatör/kuyruk düşürdü ${d.dusen}`,
    );
    yaz(durma, d.durmaNedeni !== '' ? `Akış durdu: ${d.durmaNedeni}.${d.sonHata !== '' ? ` ${d.sonHata}` : ''}` : d.sonHata !== '' ? d.sonHata : '');
    if (d.sifirlaniyor) {
      yaz(sifirSatiri, 'Havadaki istekler bitince sıfır eksen gönderilecek…');
      sinifSec(sifirSatiri, ['kotu', 'uyari'], null);
    } else if (d.sifirGitti === true) {
      yaz(sifirSatiri, 'Son sıfır eksen: sunucu kuyruğa aldı (202). Kartın uyguladığı bu satırdan anlaşılmaz.');
      sinifSec(sifirSatiri, ['kotu', 'uyari'], null);
    } else if (d.sifirGitti === false) {
      yaz(sifirSatiri, 'SIFIR EKSEN GÖNDERİLEMEDİ — kartın son manual komutu geçerli kalmış olabilir. "Sıfır eksen gönder" ile yeniden deneyin.');
      sinifSec(sifirSatiri, ['kotu', 'uyari'], 'kotu');
    } else {
      yaz(sifirSatiri, '');
    }
    const ky = d.kartYaniti;
    yaz(yaniti, ky === null ? '' : `Kartın son yanıtı: ${ky.sonuc}${ky.ack !== null ? ` · ${ky.ack}` : ''}${ky.reason !== null ? ` · ${nedenMetni(ky.reason)}` : ''}`);
  };

  let bekliyor = false;
  const planla = (): void => {
    if (bekliyor) return;
    bekliyor = true;
    requestAnimationFrame(() => {
      bekliyor = false;
      ciz();
    });
  };
  istek.dinle(() => {
    if (!istek.durum().gonderiyor) {
      basili = false;
      klavyeBasili = false;
    }
    planla();
  });
  katalog.dinle(planla);
  // Kipin tazeliği zamana bağlıdır: çerçeve gelmese de ekran tazelenir.
  setInterval(planla, 500);
  ciz();
  return kok;
}
