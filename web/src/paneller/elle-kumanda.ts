// "Elle kumanda" bölümü (W5-gorev-yukleme, web tarafı): altı eksenden ileri, yan, dikey ve yön için
// kaydırıcılar; "gönder" basılıyken ≤ 20 Hz `manual`, bırakılınca hemen sıfır eksen (süre sınırlı,
// yeniden denemeli, sonucu izlenir). Mantık `a3/elle-istek.ts`'tedir; bu dosya yalnız görünümdür.
//
//  - Bırakma yolları: tuş/işaretçi bırakma (düğmede ve pencere düzeyinde), işaretçi iptali, yakalamanın
//    kaybı, düğmenin odağı yitirmesi, odağın bölümden çıkması, pencere odağının gitmesi, sekmenin
//    gizlenmesi, bölümün daraltılması ve sayfadan çıkış (`pagehide`: `fetch` `keepalive` ile son sıfır).
//    Sıfırın doğrulanmadığı her durumda bu bölüm "SIFIR KOMUTU DOĞRULANMADI" yazar.
//
//  - Etkinlik yalnız sunucunun bildirdiğinden çıkar (W5-K44): bağlantı, çalıştırma "koşuyor", kartın
//    kipi MANUAL ve komut listesinde `manual` bulunması. Etkin değilken düğme nedenini söyler.
//  - Akış kendiliğinden sürmez: sunucu acil durdurmanın etkin olduğunu, kartın silahsızlandığını ya da
//    kipin MANUAL dışına çıktığını bildirirse ya da akış kesilirse (gönderim aralığı 500 ms'yi aşarsa)
//    akış sonlanır ve yerel basış da biter; koşul düzelse bile yeniden başlaması için tuşun/işaretçinin
//    bırakılıp YENİDEN basılması gerekir (tutulan tuş itkiyi geri getirmez).
//  - Bu bölüm yalnız `manual` gönderir. Silahlandırma, acil durdurma ve öteki emniyet denetimleri
//    burada atlanmaz ve bu bölümde bunlara ait hiçbir düğme ya da kısayol yoktur; araç silahsızken
//    ya da acil durdurma etkinken itki üretilmemesi çekirdeğin kapılarından gelir.
//  - Boşluk tuşu yalnız bu bölümün "gönder" düğmesini basılı tutmanın klavye karşılığıdır ve
//    varsayılan kapalıdır; yalnız klavye odağı BU BÖLÜMÜN içindeyken çalışır (üst gezinme
//    bağlantısında, başka panelde ya da belgede odak varken çalışmaz); metin alanı, seçici ve öteki
//    düğmelerdeyken de çalışmaz.

import type { ElleDurumu, ElleKumandaIstegi, SifirDurumu } from '../a3/elle-istek';
import { EKSENLER, eksenDizisi, GONDERIM_HIZLARI, NEDEN_BIRLESTIRILDI, SIFIR_DOGRULANMADI, type EksenAdi } from '../a3/elle-istek';
import { nedenMetni, type YerKatalogu } from '../a3/gorev-istek';
import { OTOPILOT_KIPLERI } from '../ortak/bicim';
import { el, sinifSec, yaz } from '../ortak/dom';

const IMLEC = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ' '}${Math.abs(v).toFixed(2)}`;

function silahliYazisi(s: number | null): string {
  return s === 0 ? 'hayır' : s === 1 ? 'evet' : 'bilinmiyor';
}

/** Sıfır eksen işinin ekran metni ve rengi. */
function sifirYazisi(z: SifirDurumu): { metin: string; sinif: 'kotu' | 'uyari' | 'iyi' | null } {
  const no = z.komut_no !== null ? ` (komut #${z.komut_no})` : '';
  const ek = z.ayrinti !== '' ? ` ${z.ayrinti}.` : '';
  switch (z.asama) {
    case 'yok':
      return { metin: '', sinif: null };
    case 'gonderiliyor':
      return { metin: `Sıfır eksen gönderiliyor… (${z.deneme}. deneme)${ek}`, sinif: 'uyari' };
    case 'kuyrukta':
      return { metin: `Sıfır eksen${no}: sunucu kuyruğa aldı (202); kartın uyguladığı henüz bildirilmedi.${ek}`, sinif: 'uyari' };
    case 'sunucu_isledi':
      return { metin: `Sıfır eksen${no}: sunucu işledi; karta iletildiği henüz bildirilmedi.${ek}`, sinif: 'uyari' };
    case 'karta_iletildi':
      return { metin: `Sıfır eksen${no}: karta iletildi; kartın yanıtı bekleniyor.${ek}`, sinif: 'uyari' };
    case 'kart_kabul':
      return z.suruyor
        ? { metin: `Sıfır eksen${no}: kart kabul etti; pekiştirme sıfırı gönderiliyor…`, sinif: 'uyari' }
        : { metin: `Sıfır eksen${no}: KART KABUL ETTİ (yer istasyonu yanıtı).`, sinif: 'iyi' };
    case 'gonderilmedi':
      return { metin: `Sıfır eksen gönderilmedi: ${z.ayrinti}.`, sinif: 'uyari' };
    case 'kosu_yok':
      return { metin: `Sıfır eksen uygulanmadı: ${z.ayrinti}. Bu koşuda manual komutu artık uygulanmaz.`, sinif: 'uyari' };
    case 'ezildi':
      return {
        metin: `SIFIR KOMUTU DOĞRULANMADI${no} — EZİLDİ (COALESCED): ${z.ayrinti}. Kartta daha yeni manual komutu geçerlidir; "Sıfır eksen gönder" ile yeniden deneyin, gerekirse ACİL DURDUR.`,
        sinif: 'kotu',
      };
    default:
      return {
        metin: `SIFIR KOMUTU DOĞRULANMADI${no} — ${z.ayrinti}. Kartın son manual komutu geçerli kalmış olabilir; "Sıfır eksen gönder" ile yeniden deneyin, gerekirse ACİL DURDUR.`,
        sinif: 'kotu',
      };
  }
}

export interface ElleKumandaBolumu {
  kok: HTMLElement;
  /** Dinleyicileri, zamanlayıcıları ve abonelikleri kaldırır (bölüm belgeden çıkarılacaksa). */
  kapat(): void;
}

export function elleKumandaBolumu(istek: ElleKumandaIstegi, katalog: YerKatalogu): ElleKumandaBolumu {
  const kaldir: (() => void)[] = [];
  /** Belge/pencere dinleyicisi ekler; `kapat()` kaldırır. */
  const dinle = (hedef: EventTarget, tur: string, f: (e: Event) => void): void => {
    hedef.addEventListener(tur, f);
    kaldir.push(() => hedef.removeEventListener(tur, f));
  };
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
  const sifirGonder = el('button', { class: 'dugme', type: 'button', title: 'Akış açıksa durdurur ve sıfır eksen komutu gönderir (yeniden denemeli; sonucu aşağıda)' }, 'Sıfır eksen gönder');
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
      'Yalnız `manual` komutu gönderir; araç MANUAL kipinde ve silahlıyken, acil durdurma serbestken ve çalıştırma koşarken etkindir (hepsi sunucunun bildirdiğidir). Akış kesilirse yeniden basmanız gerekir. Silahlandırma ve acil durdurma denetimlerini atlamaz: itkinin üretilmesi kartın ve çekirdeğin kapılarındadır.',
    ),
    el('div', { class: 'gk-durum-satiri' }, el('span', { class: 'etiket' }, 'Etkinlik'), durumCip),
    neden,
    kartSatiri,
    ...EKSENLER.map(eksenSatiri),
    el('div', { class: 'gk-satir' }, el('span', { class: 'gk-etiket' }, 'Sıklık'), hizSecici, el('span', { class: 'denetim-birim' }, 'üst sınır 20 Hz')),
    el('div', { class: 'gk-dugmeler' }, gonderDugme, sifirGonder, tumunuSifirla),
    el('label', { class: 'onay-etiket', for: 'gk-klavye' }, klavye, ' Boşluk tuşu da "gönder" olsun (yalnız odak bu bölümdeyken; metin alanında çalışmaz)'),
    yerel,
    durma,
    sifirSatiri,
    sayac,
    yaniti,
  );

  // ---- Gönderim: basılı tut ----
  let basili = false;
  let klavyeBasili = false;
  /** Etkin işaretçi basışının kimliği ve pencere düzeyindeki bırakma dinleyicilerini kaldıran işlev. */
  let isaretci: { kimlik: number; birak: () => void } | null = null;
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
    if (isaretci !== null) {
      isaretci.birak();
      isaretci = null;
    }
    if (!basili) return;
    basili = false;
    klavyeBasili = false;
    istek.birak();
  };

  gonderDugme.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      gonderDugme.setPointerCapture(e.pointerId);
    } catch {
      /* yakalanamadı: bırakma aşağıda pencere düzeyinde izlenir */
    }
    bas();
    if (!basili) return;
    // Yakalama başarısız olsa ya da sonradan düşse de bırakma kaçmasın: bu işaretçinin bırakılması ve
    // iptali basış boyunca pencere düzeyinde de dinlenir (yakalama aşamasında; başka öğe durdursa da).
    const kimlik = e.pointerId;
    const pencere = (p: Event): void => {
      if ((p as PointerEvent).pointerId === kimlik) birak();
    };
    window.addEventListener('pointerup', pencere, true);
    window.addEventListener('pointercancel', pencere, true);
    isaretci = {
      kimlik,
      birak: () => {
        window.removeEventListener('pointerup', pencere, true);
        window.removeEventListener('pointercancel', pencere, true);
      },
    };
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
  // Klavye odağı bölümün dışına çıkarsa (Sekme tuşu, başka öğeye tıklama) basış biter.
  kok.addEventListener('focusout', (e) => {
    const yeni = e.relatedTarget;
    if (!(yeni instanceof Node) || !kok.contains(yeni)) birak();
  });
  // Pencere odağı ya da görünürlüğü giderse (zamanlayıcılar kısılır) akış durur ve sıfır gider.
  dinle(window, 'blur', birak);
  dinle(document, 'visibilitychange', () => {
    if (document.hidden) birak();
  });
  // Sayfadan çıkış: zamanlayıcı ve yeniden deneme çalışmaz; tek sıfır `keepalive` ile hemen gönderilir.
  dinle(window, 'pagehide', () => {
    basili = false;
    klavyeBasili = false;
    if (isaretci !== null) {
      isaretci.birak();
      isaretci = null;
    }
    istek.sayfaKapaniyor();
  });

  const klavyeHedefiUygun = (t: EventTarget | null): boolean => {
    if (!(t instanceof HTMLElement)) return true;
    if (t.isContentEditable) return false;
    if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t instanceof HTMLButtonElement) return false;
    if (t instanceof HTMLInputElement && t.type !== 'range') return false;
    return true;
  };
  const bolumGorunur = (): boolean => kok.isConnected && kok.closest('details:not([open])') === null;
  /** Klavye odağı bu bölümün içinde mi (gövde, gezinme bağlantısı ya da başka bölüm değil). */
  const odakBolumde = (): boolean => {
    const a = document.activeElement;
    return a !== null && a !== document.body && kok.contains(a);
  };
  dinle(document, 'keydown', (olay) => {
    const e = olay as KeyboardEvent;
    if (!klavye.checked || !bolumGorunur() || e.code !== 'Space' || e.repeat || basili) return;
    if (!odakBolumde() || !(e.target instanceof Node) || !kok.contains(e.target) || !klavyeHedefiUygun(e.target)) return;
    e.preventDefault();
    klavyeBasili = true;
    bas();
    if (!basili) klavyeBasili = false;
  });
  dinle(document, 'keyup', (olay) => {
    if ((olay as KeyboardEvent).code === 'Space' && klavyeBasili) birak();
  });
  klavye.addEventListener('change', () => {
    if (!klavye.checked && klavyeBasili) birak();
    // Odak onay kutusunda kalırsa Boşluk onu değiştirir: odak bölümün ilk kaydırıcısına alınır.
    if (klavye.checked) girdiler.get('ileri')?.focus();
  });

  sifirGonder.addEventListener('click', () => {
    // Sıfır eksen nötrleştiren komuttur: etkinlik koşulu aranmaz. İstek, akışla aynı hız ve bütçe
    // kapısından geçer; sunucunun reddedeceği bilinen durumda gönderilmez ve nedeni aşağıda yazar.
    yerel.textContent = '';
    basili = false;
    klavyeBasili = false;
    istek.sifirGonder();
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
      `Sunucunun bildirdiği · kart kipi: ${kipAdi}${k.kip !== null && !k.taze ? ' (bayat)' : ''} · kart silahlı: ${silahliYazisi(k.silahli)} · acil durdurma: ${k.acil === true ? 'ETKİN' : k.acil === false ? 'serbest' : 'bilinmiyor'} · çalıştırma: ${istek.calismaDurumu() ?? 'bilinmiyor'}`,
    );
    const etkin = d.etkin || d.gonderiyor;
    gonderDugme.setAttribute('aria-disabled', etkin ? 'false' : 'true');
    gonderDugme.classList.toggle('kapali', !etkin);
    gonderDugme.classList.toggle('basili', d.gonderiyor);
    gonderDugme.title = etkin ? 'Basılı tuttuğunuz sürece manual komutu gönderir; bırakınca bir kez sıfır eksen gider' : `Şu an kullanılamaz: ${d.neden}`;
    yaz(
      sayac,
      `bu basışta: gönderilen ${d.gonderilen} · sunucu kuyruğa aldı ${d.kabul} · reddedilen ${d.reddedilen} · atlanan ${d.atlanan} · emülatör/kuyruk düşürdü ${d.dusen}`,
    );
    yaz(durma, d.durmaNedeni !== '' ? `Akış durdu: ${d.durmaNedeni}.${d.sonHata !== '' ? ` ${d.sonHata}` : ''}` : d.sonHata !== '' ? d.sonHata : '');
    const sy = sifirYazisi(d.sifir);
    yaz(sifirSatiri, sy.metin);
    sinifSec(sifirSatiri, ['kotu', 'uyari', 'iyi'], sy.sinif);
    sifirSatiri.setAttribute('data-sifir', d.sifir.asama);
    sifirSatiri.setAttribute('data-dogrulanmadi', SIFIR_DOGRULANMADI.has(d.sifir.asama) ? 'evet' : 'hayir');
    const ky = d.kartYaniti;
    // COALESCED (neden 15) ağ geçidinin yerel sonucudur: istek karta gitmeden daha yeni bir manual
    // isteğiyle ezildi. "Kartın yanıtı" diye gösterilmez (Sol akşam incelemesi, bulgu 3).
    yaz(
      yaniti,
      ky === null
        ? ''
        : ky.reason === NEDEN_BIRLESTIRILDI
          ? `Son yanıt AĞ GEÇİDİNDEN (kartın yanıtı değil): ${ky.sonuc}${ky.ack !== null ? ` · ${ky.ack}` : ''} · ${nedenMetni(ky.reason)}. İstek karta gönderilmeden daha yeni bir manual isteğiyle birleştirildi.`
          : `Kartın son yanıtı: ${ky.sonuc}${ky.ack !== null ? ` · ${ky.ack}` : ''}${ky.reason !== null ? ` · ${nedenMetni(ky.reason)}` : ''}`,
    );
  };

  let cizimIstegi: number | null = null;
  let kapali = false;
  const planla = (): void => {
    if (cizimIstegi !== null || kapali) return;
    cizimIstegi = requestAnimationFrame(() => {
      cizimIstegi = null;
      ciz();
    });
  };
  kaldir.push(
    istek.dinle(() => {
      if (!istek.durum().gonderiyor) {
        // Akış sunucu durumu yüzünden durduysa (kip, koşu, ret) yerel basış da biter.
        basili = false;
        klavyeBasili = false;
        if (isaretci !== null) {
          isaretci.birak();
          isaretci = null;
        }
      }
      planla();
    }),
  );
  kaldir.push(katalog.dinle(planla));
  // Kipin tazeliği zamana bağlıdır: çerçeve gelmese de ekran tazelenir.
  const tazele = setInterval(planla, 500);
  kaldir.push(() => clearInterval(tazele));
  ciz();
  return {
    kok,
    kapat(): void {
      if (kapali) return;
      // Açık akış varsa önce bırakılır (sıfır eksen işi istek sınıfında sürer).
      birak();
      kapali = true;
      if (cizimIstegi !== null) cancelAnimationFrame(cizimIstegi);
      cizimIstegi = null;
      for (const k of kaldir) k();
      kaldir.length = 0;
    },
  };
}
