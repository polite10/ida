// W5-web-emniyet: ortak durum şeridindeki "ACİL DURDUR" düğmesi (src/ortak/acil.ts), gerçek bir tarayıcı
// olmadan, küçük bir sahte belge (DOM) üzerinde: emniyet-istek.test.ts veri katmanını, bu dosya ekranda
// yazılan metni sınar. Sahte belge yalnız `el`, `yaz` ve `sinifSec` yardımcılarının dokunduğu işlemleri
// (createElement, setAttribute, append, textContent, classList.toggle, addEventListener) taşır; sayfa
// düzeni, stil ve `emniyet` panelinin kendisi burada sınanmaz.
// Beklemeler olaya göredir (W5-K43): kanal çerçevesi, şerit metni, bağlantı durumu.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KISITLAYAN_DENEME } from '../src/a3/http';
import type { KomutAyari } from '../src/a3/komut';
import { acilDurdurmaSeridi } from '../src/ortak/acil';
import { kosul } from './yardimci-komut';
import { bellekKur, KALDIR, kapi } from './yardimci-emniyet';

class SahteDugum {
  className = '';
  readonly cocuklar: (SahteDugum | string)[] = [];
  private readonly ozellikler = new Map<string, string>();
  private readonly siniflar = new Set<string>();
  private readonly dinleyiciler = new Map<string, (() => void)[]>();

  constructor(readonly etiket: string) {}

  readonly classList = {
    toggle: (s: string, zorla?: boolean): boolean => {
      const ac = zorla ?? !this.siniflar.has(s);
      if (ac) this.siniflar.add(s);
      else this.siniflar.delete(s);
      return ac;
    },
  };

  setAttribute(ad: string, deger: string): void {
    this.ozellikler.set(ad, deger);
  }

  getAttribute(ad: string): string | null {
    return this.ozellikler.get(ad) ?? null;
  }

  append(...c: (SahteDugum | string)[]): void {
    this.cocuklar.push(...c);
  }

  get textContent(): string {
    return this.cocuklar.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
  }

  set textContent(v: string) {
    this.cocuklar.length = 0;
    if (v !== '') this.cocuklar.push(v);
  }

  addEventListener(tur: string, f: () => void): void {
    this.dinleyiciler.set(tur, [...(this.dinleyiciler.get(tur) ?? []), f]);
  }

  /** Kullanıcı tıklaması. */
  tikla(): void {
    for (const f of this.dinleyiciler.get('click') ?? []) f();
  }

  sinifVar(s: string): boolean {
    return this.siniflar.has(s) || this.className.split(/\s+/).includes(s);
  }

  bul(sinif: string): SahteDugum {
    const r = this.ara(sinif);
    assert.ok(r !== null, `şeritte "${sinif}" öğesi yok`);
    return r;
  }

  private ara(sinif: string): SahteDugum | null {
    if (this.sinifVar(sinif)) return this;
    for (const c of this.cocuklar) {
      if (typeof c === 'string') continue;
      const r = c.ara(sinif);
      if (r !== null) return r;
    }
    return null;
  }
}

(globalThis as unknown as { document: unknown }).document = { createElement: (etiket: string) => new SahteDugum(etiket) };

async function yeni(komutAyari?: KomutAyari, baslangic?: { kayitHata?: boolean }) {
  const k = await bellekKur(komutAyari, baslangic);
  const kok = acilDurdurmaSeridi(k.baglanti, k.em, k.komutlar).kok as unknown as SahteDugum;
  return { ...k, dugme: kok.bul('acil-dugme'), gosterge: kok.bul('acil-durum'), sonuc: kok.bul('acil-sonuc') };
}

test('ACİL DURDUR: gösterge sunucu verisi gelmeden değişmez', async (t) => {
  const o = await yeni();
  t.after(o.kapat);
  assert.equal(o.dugme.textContent, 'ACİL DURDUR');
  const ornekler: string[] = [];
  o.komutlar.dinle(() => ornekler.push(o.gosterge.textContent));
  o.dugme.tikla();
  ornekler.push(o.gosterge.textContent);
  await kosul(() => o.sonuc.textContent.startsWith('KUYRUKTA'), 3000, 'şeritte KUYRUKTA');
  o.uygulandi(); // Sonuç olayı da tek başına göstergeyi değiştiremez.
  assert.ok(o.sonuc.textContent.startsWith('UYGULANDI'));
  assert.equal(o.gosterge.textContent, 'sunucu: serbest');
  assert.deepEqual([...new Set(ornekler)], ['sunucu: serbest']);
  o.bildir(1, 2);
  assert.equal(o.gosterge.textContent, 'sunucu: BASILI');
  assert.equal(o.post('/emniyet/degistir'), 1);
  assert.equal(o.post('/emniyet/onay_jetonu'), 0);
});

// Sol akşam incelemesi 2026-12-01, bulgu 2 (K21). Beklenti sözleşmeden: kısıtlayan istek tek adımlıdır ve
// bayat çalıştırma kimliği / revizyon yüzünden reddedilmez (A3-K92, K119; A3-K54'ün 1.0.1 ve 1.0.2 notları);
// nihai sonuç `GET /komutlar/{komut_no}` ile de öğrenilir (A3-K60). Önceki beklenti ("kopuk bağlantıda hiç
// istek başlatılmaz, UYGULANMADI") bilerek değişti.
test('ACİL DURDUR: soket kopukken istek HTTP ile gider; sonuç HTTP sorgusundan UYGULANDI, gösterge bayat kalır', async (t) => {
  const o = await yeni();
  t.after(o.kapat);
  o.baglanti.kapat(); // telemetri soketi kapalı; HTTP taşıması hâlâ yanıt veriyor
  assert.notEqual(o.baglanti.bilgi.durum, 'bagli');
  o.dugme.tikla();
  await kosul(() => o.post('/emniyet/degistir') === 1, 3000, 'soket kopukken POST /emniyet/degistir gitti');
  const g = o.istekler.find((i) => i.yol === '/emniyet/degistir')!.govde;
  assert.equal(g.girdi, 'acil_durdurma');
  assert.equal(g.hedef_durum, 'basili');
  assert.ok('beklenen_run_id' in g, 'beklenen_run_id şemada zorunlu (A3-K54, 1.0.2 notu)');
  for (const yasak of ['onay', 'onay_jetonu', 'beklenen_emniyet_rev']) assert.equal(g[yasak], undefined, `kısıtlayan istek ${yasak} taşımaz`);
  await kosul(() => o.sonuc.textContent.startsWith('UYGULANDI'), 3000, 'şeritte UYGULANDI (HTTP sorgusundan)');
  assert.ok(o.istekler.some((i) => /^\/komutlar\/\d+$/.test(i.yol)), 'sonuç GET /komutlar/{komut_no} ile soruldu');
  // Gösterge yalnız sunucu çerçevesinden değişir: soket kopukken eski değer BAYAT işaretiyle kalır.
  assert.match(o.gosterge.textContent, /^sunucu: serbest.*BAYAT/);
  assert.equal(o.post('/emniyet/degistir'), 1, 'istek yinelenmedi');
  assert.equal(o.post('/emniyet/onay_jetonu'), 0);
});

test('ACİL DURDUR: soket kopukken sonuç doğrulanamazsa GÖNDERİLDİ, SONUÇ DOĞRULANMADI yazar (UYGULANDI yazmaz)', async (t) => {
  const o = await yeni({ sureMs: 400, yoklamaMs: 50 });
  t.after(o.kapat);
  o.sorgu.durum = 'kuyrukta'; // sunucu isteği aldı ama uyguladığını bildirmiyor
  o.baglanti.kapat();
  const gorulen: string[] = [];
  o.komutlar.dinle(() => gorulen.push(o.sonuc.textContent));
  o.dugme.tikla();
  await kosul(() => o.sonuc.textContent.startsWith('GÖNDERİLDİ, SONUÇ DOĞRULANMADI'), 3000, 'şeritte GÖNDERİLDİ, SONUÇ DOĞRULANMADI');
  assert.ok(!gorulen.some((m) => m.startsWith('UYGULANDI')), 'hiçbir anda UYGULANDI yazılmadı');
  assert.equal(o.post('/emniyet/degistir'), 1, 'istek yinelenmedi');
});

// Sol dar denetimi 2026-12-01, bulgu (c) (K21). Beklenti sözleşmeden: durum değiştiren istek `Ida-Istemci`
// kimliği olmadan kabul edilmez (A3-K50); kimlik alınamıyorsa acil durdurma isteği HİÇ oluşmamıştır. Panel bunu
// "gönderildi / kuyrukta / uygulandı" gibi göstermez (W5-K51); kısıtlayan istek tek adımlıdır, yeniden basmak
// engellenmez (A3-K92).
test('ACİL DURDUR: istemci kimliği hiç alınamazsa ACİL DURDURMA GÖNDERİLEMEDİ yazar; UYGULANDI/KUYRUKTA yazmaz; yeniden basınca gider', async (t) => {
  const o = await yeni(undefined, { kayitHata: true });
  t.after(o.kapat);
  o.baglanti.kapat(); // soket yok; arka plan kimlik alımı da durdu (deneme sayısı belirli olsun)
  assert.equal(o.baglanti.http.istemciVar(), false, 'panelin istemci kimliği yok');
  const gorulen: string[] = [];
  o.komutlar.dinle(() => gorulen.push(o.sonuc.textContent));
  const once = o.ag.kayitDeneme;
  o.dugme.tikla();
  await kosul(() => o.sonuc.textContent.startsWith('ACİL DURDURMA GÖNDERİLEMEDİ: sunucuya ulaşılamıyor'), 5000, 'şeritte ACİL DURDURMA GÖNDERİLEMEDİ');
  assert.equal(o.ag.kayitDeneme - once, KISITLAYAN_DENEME, 'kayıt sınırlı sayıda yeniden denendi');
  assert.equal(o.post('/emniyet/degistir'), 0, 'acil durdurma isteği hiç oluşmadı');
  assert.match(o.sonuc.textContent, /YENİDEN BASIN/);
  assert.ok(o.sonuc.sinifVar('kotu'), 'sonuç satırı hata sınıfında');
  for (const m of gorulen) {
    assert.doesNotMatch(m, /UYGULANDI|KUYRUKTA|GÖNDERİLDİ/, `"${m}": gönderildi/uygulandı izlenimi yok`);
  }
  assert.match(o.gosterge.textContent, /^sunucu: serbest.*BAYAT/, 'gösterge değişmedi');
  // Kullanıcı yeniden basabilir: kayıt bu kez alınır, acil durdurma isteği gider.
  o.ag.kayitHata = false;
  o.dugme.tikla();
  await kosul(() => o.post('/emniyet/degistir') === 1, 3000, 'yeniden basışta POST /emniyet/degistir');
  await kosul(() => o.sonuc.textContent.startsWith('UYGULANDI'), 3000, 'şeritte UYGULANDI (HTTP sorgusundan)');
  assert.equal(o.post('/emniyet/degistir'), 1, 'asıl istek yinelenmedi');
});

test('ACİL DURDUR: kimlik yokken kayıt ilk denemelerde düşerse yeniden denenir ve ardından istek gider', async (t) => {
  const o = await yeni(undefined, { kayitHata: true });
  t.after(o.kapat);
  o.baglanti.kapat();
  const once = o.ag.kayitDeneme;
  o.dugme.tikla();
  await kosul(() => o.ag.kayitDeneme - once >= 2, 3000, 'iki kayıt denemesi düştü');
  assert.equal(o.post('/emniyet/degistir'), 0);
  assert.ok(o.sonuc.textContent.startsWith('GÖNDERİLİYOR'), o.sonuc.textContent);
  o.ag.kayitHata = false; // sonraki kayıt denemesi başarılı
  await kosul(() => o.post('/emniyet/degistir') === 1, 3000, 'kayıt alınınca POST /emniyet/degistir');
  const g = o.istekler.find((i) => i.yol === '/emniyet/degistir')!.govde;
  assert.equal(g.girdi, 'acil_durdurma');
  assert.equal(g.hedef_durum, 'basili');
  await kosul(() => o.sonuc.textContent.startsWith('UYGULANDI'), 3000, 'şeritte UYGULANDI (HTTP sorgusundan)');
  assert.equal(o.post('/emniyet/degistir'), 1, 'asıl istek bir kez gitti');
});

test('soket kopukken gevşetme (acil durdurmayı bırakma) gönderilmez: jeton alınamaz', async (t) => {
  const o = await yeni();
  t.after(o.kapat);
  o.baglanti.kapat();
  assert.ok('hata' in await o.em.jetonIste(KALDIR));
  assert.equal((await o.em.gevset(KALDIR, true)).gonderildi_mi, false);
  assert.equal(o.post('/emniyet/onay_jetonu'), 0);
  assert.equal(o.post('/emniyet/degistir'), 0);
});

test('ACİL DURDUR: bağlıyken yanıt kaybolursa SONUÇ BİLİNMİYOR yazar ve istek yinelenmez', async (t) => {
  const o = await yeni();
  t.after(o.kapat);
  o.ag.yanitKayip = true;
  o.dugme.tikla();
  await kosul(() => o.sonuc.textContent.startsWith('SONUÇ BİLİNMİYOR'), 3000, 'şeritte SONUÇ BİLİNMİYOR');
  assert.equal(o.gosterge.textContent, 'sunucu: serbest');
  o.bildir(0);
  assert.equal(o.post('/emniyet/degistir'), 1);
});

test('bellek: azaltan yön jetonsuz gönderilemez', async (t) => {
  const o = await yeni();
  t.after(o.kapat);
  const r = await o.em.gevset(KALDIR, true);
  assert.equal(r.hata_kodu, 'jeton_yok');
  assert.equal(r.gonderildi_mi, false);
  assert.equal(o.post('/emniyet/degistir'), 0);
});

test('bellek: süresi dolmuş jetonla istek yinelenmez', async (t) => {
  const o = await yeni();
  t.after(o.kapat);
  assert.ok('jeton' in await o.em.jetonIste(KALDIR));
  o.saat.t += 10000;
  const dolmus = await o.em.gevset(KALDIR, true);
  assert.equal(dolmus.gonderildi_mi, false);
  assert.equal(o.post('/emniyet/degistir'), 0);
  // Sunucu ret verirse de otomatik yeni jeton ya da yeniden gönderim yoktur.
  assert.ok('jeton' in await o.em.jetonIste(KALDIR));
  const r = await o.em.gevset(KALDIR, true);
  assert.equal(r.hata_kodu, 'onay_jetonu_gecersiz');
  assert.equal(o.em.jeton(), null);
  o.bildir(0);
  assert.equal((await o.em.gevset(KALDIR, true)).gonderildi_mi, false);
  assert.equal(o.post('/emniyet/degistir'), 1);
  assert.equal(o.post('/emniyet/onay_jetonu'), 2);
});

test('bellek: jeton yanıtını beklerken bağlantı koparsa geç yanıt onayı geri getirmez', async (t) => {
  const o = await yeni();
  t.after(o.kapat);
  const gecikme = kapi<void>();
  o.jeton.beklet = gecikme.soz;
  const bekleyen = o.em.jetonIste(KALDIR);
  await kosul(() => o.post('/emniyet/onay_jetonu') === 1, 3000, 'jeton isteği alındı');
  o.baglanti.kapat();
  gecikme.ac();
  assert.ok('hata' in await bekleyen);
  assert.equal(o.em.jeton(), null);
  assert.equal((await o.em.gevset(KALDIR, true)).gonderildi_mi, false);
});

for (const neden of ['vazgec', 'yeni_istek', 'revizyon', 'sure'] as const) {
  test(`bellek: bekleyen jeton yanıtı ${neden} sonrasında etkinleşmez`, async (t) => {
    const o = await yeni();
    t.after(o.kapat);
    const gecikme = kapi<void>();
    o.jeton.beklet = gecikme.soz;
    const eski = o.em.jetonIste(KALDIR);
    await kosul(() => o.post('/emniyet/onay_jetonu') === 1, 3000, 'ilk jeton isteği alındı');
    if (neden === 'vazgec') o.em.vazgec();
    if (neden === 'revizyon') o.bildir(0, 2);
    if (neden === 'sure') o.saat.t += 10000;
    if (neden === 'yeni_istek') {
      o.jeton.beklet = null;
      o.jeton.kod = 'b'.repeat(32);
      assert.ok('jeton' in await o.em.jetonIste(KALDIR));
    }
    gecikme.ac();
    assert.ok('hata' in await eski);
    assert.equal(o.em.jeton()?.jeton ?? null, neden === 'yeni_istek' ? 'b'.repeat(32) : null);
    assert.equal(o.post('/emniyet/degistir'), 0);
  });
}
