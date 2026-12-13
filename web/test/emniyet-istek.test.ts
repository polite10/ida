// W5-web-emniyet: emniyet girdisi ve yer istasyonu istekleri (src/a3/emniyet-istek.ts).
// Sahte A3 sunucusuna karşı; istek ve yanıt gövdeleri a3-kanallar.json şemalarına karşı
// doğrulanır. Beklemeler olaya göredir (W5-K43): kanal çerçevesi, kayıt aşaması, bağlantı durumu.
//
// Kabul 1'in dört testi (adları aynen):
//   "azaltan yön jetonsuz gönderilemez"
//   "süresi dolmuş jetonla istek yinelenmez"
//   "bağlantı kopukken acil durdurma UYGULANMADI gösterir" → Sol akşam incelemesi 2026-12-01 bulgu 2 (K21) ile
//     davranış bilerek değişti; yerine "soket kopukken acil durdurma isteği HTTP ile gider…" ve
//     "sunucuya ulaşılamıyorken acil durdurma yine denenir…" testleri geçti.
//   "gösterge sunucu verisi gelmeden değişmez"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { EmniyetIstekleri, JETON_PAYI_MS, atisKomutuMu, normalleYaw, secimHatasi, sonucMetni, yonu, type Secim } from '../src/a3/emniyet-istek';
import { sahteSunucuBaslat } from '../arac/sahte-a3/sunucu';
import { A3Baglanti } from '../src/a3/baglanti';
import { A3Http, GONDERILEMEDI, KISITLAYAN_DENEME } from '../src/a3/http';
import { KomutYoneticisi, type KomutKaydi } from '../src/a3/komut';
import { euler } from '../src/ortak/bicim';
import {
  HedefImhaIzleyici,
  girdiGosterimi,
  hedefBagilKonum,
  hedefImhaCoz,
  hedefKilitHizalama,
  hedefKilitParametreleri,
} from '../src/ortak/emniyet';
import { JETON, KATALOG_YOLU, kosul, kur, semayaUy, type Kurulum } from './yardimci-komut';

const acik: Kurulum[] = [];
after(async () => {
  for (const k of acik) await k.kapat();
});

interface Ortam extends Kurulum {
  em: EmniyetIstekleri;
  saat: { t: number };
  /** `emniyet/girdiler` çerçevesi sayacı (olaya göre bekleme). */
  cerceve: { n: number };
  acil(): number | undefined;
  rev(): number;
  /** POST isteği sayısı (yola göre). */
  post(yol: string): number;
  ag: { hata: boolean; deneme: number };
}

async function yeni(): Promise<Ortam> {
  const ag = { hata: false, deneme: 0 };
  const k = await kur({
    fetchHatasi: () => {
      if (ag.hata) ag.deneme++;
      return ag.hata;
    },
  });
  acik.push(k);
  const saat = { t: 1_000_000 };
  const em = new EmniyetIstekleri(k.baglanti, k.komutlar, () => saat.t);
  const cerceve = { n: 0 };
  k.baglanti.abone('emniyet/girdiler', () => cerceve.n++, 10);
  const b = await k.komutlar.gonder('baslat');
  assert.equal(b.asama, 'uygulandi', b.ileti);
  await k.durumBekle('kosuyor');
  await kosul(() => k.baglanti.son('emniyet/girdiler') !== undefined, 5000, 'ilk emniyet/girdiler çerçevesi');
  return {
    ...k,
    em,
    saat,
    cerceve,
    ag,
    acil: () => k.baglanti.son('emniyet/girdiler')?.yuk.acil_durdurma,
    rev: () => Number(k.baglanti.son('emniyet/girdiler')?.yuk.emniyet_rev),
    post: (yol) => k.istekler.filter((i) => i.yontem === 'POST' && i.yol === yol).length,
  };
}

/** Birkaç yeni `emniyet/girdiler` çerçevesi gelsin (gecikmiş bir etkinin ortaya çıkması için olay bekler). */
async function cerceveBekle(o: Ortam, n = 3): Promise<void> {
  const hedef = o.cerceve.n + n;
  await kosul(() => o.cerceve.n >= hedef, 5000, `${n} yeni emniyet/girdiler çerçevesi`);
}

const ACIL_BAS: Secim = { girdi: 'acil_durdurma', hedef: 'basili' };
const ACIL_KALDIR: Secim = { girdi: 'acil_durdurma', hedef: 'serbest' };

test('seçim ve yön tablosu (A3-K89)', () => {
  assert.equal(yonu(ACIL_BAS), 'artiran');
  assert.equal(yonu(ACIL_KALDIR), 'azaltan');
  assert.equal(yonu({ girdi: 'silahlandirma_fisi', tup: 'f1', hedef: 'cikarilmis' }), 'artiran');
  assert.equal(yonu({ girdi: 'silahlandirma_fisi', tup: 'f1', hedef: 'takili' }), 'azaltan');
  assert.equal(yonu({ girdi: 'emniyet_pimi', tup: 'f2', hedef: 'takili' }), 'artiran');
  assert.equal(yonu({ girdi: 'emniyet_pimi', tup: 'f2', hedef: 'cikarilmis' }), 'azaltan');
  assert.equal(secimHatasi(ACIL_BAS), null);
  assert.notEqual(secimHatasi({ girdi: 'acil_durdurma', tup: 'f1', hedef: 'basili' }), null, 'acil durdurma tüp almaz');
  assert.notEqual(secimHatasi({ girdi: 'emniyet_pimi', hedef: 'takili' }), null, 'pim tüp ister');
  assert.notEqual(secimHatasi({ girdi: 'emniyet_pimi', tup: 'f1', hedef: 'basili' }), null, 'pim hedefi takili/cikarilmis');
});

test('atış isteği komutu ad ya da A1 eşlemesinden ayırt edilir ve her koşulda iki adımlıdır', () => {
  assert.equal(atisKomutuMu({ ad: 'fc_fire' }), true);
  assert.equal(atisKomutuMu({ ad: 'baska_bir_ad', a1: { mesaj: 'IDA_CMD_FC', tur: 'IDAW_FC_OP_FIRE' } }), true, 'ad değişse de A1 eşlemesi yakalar');
  assert.equal(atisKomutuMu({ ad: 'fc_arm', a1: { mesaj: 'IDA_CMD_FC', tur: 'IDAW_FC_OP_ARM' } }), false);
  assert.equal(atisKomutuMu({ ad: 'disarm', a1: { mesaj: 'IDA_CMD_SIMPLE', tur: 'IDAW_CMD_TYPE_DISARM' } }), false);
  // Savunma derinliği: katalogda daraltıcı/onaysız gelse bile atış komutu iki adımlıdır ve kopukken kapalıdır.
  const sahteAtis = { ad: 'fc_fire', sinif: 'daraltici' as const, onay: false, parametreler: {}, sonuc: null, bilesik: false };
  assert.equal(EmniyetIstekleri.ikiAdimli(sahteAtis), true);
  assert.equal(EmniyetIstekleri.kopukkenGonderilebilir(sahteAtis), false);
});

test('hedef bağıl kerteriz ve imha olayı ayrıştırıcısı', () => {
  // Araç orijinde, kuzeye (0 rad) bakıyor; hedef kuzey-doğuda (+10, +10) → +45° (sağ)
  const b1 = hedefBagilKonum({ n: 0, e: 0, d: 3, yon: 0 }, { n: 10, e: 10, d: 3 });
  assert.ok(Math.abs(b1.kerterizDerece - 45) < 1e-6);
  assert.ok(Math.abs(b1.yatayM - Math.SQRT2 * 10) < 1e-6);
  // Araç doğuya (+π/2) bakıyor; hedef kuzeyde (+10, 0) → -90° (sol)
  const b2 = hedefBagilKonum({ n: 0, e: 0, d: 3, yon: Math.PI / 2 }, { n: 10, e: 0, d: 3 });
  assert.ok(Math.abs(b2.kerterizDerece + 90) < 1e-6);
  // İmha olayı ayrıştırma
  assert.deepEqual(
    hedefImhaCoz({ kod: 'hedef_imha', ileti: 'Hedef h1 (kimlik=100) torpido isabetiyle imha edildi [N=6.00, E=21.00, D=3.20 m]' }),
    { ad: 'h1', kimlik: 100 },
  );
  // Ö-3: geçmiş olaylarda önceki çalıştırmanın `hedef_imha` olayı, ardından gelen `senaryo_yuklendi`
  // ya da `hazirlaniyor` geçişiyle sıfırlanır; kayıttan izleme olayları canlı durumu kirletmez.
  const iz = new HedefImhaIzleyici();
  assert.equal(iz.olayIsle({ tur: 'uyari', ayrinti: { kod: 'hedef_imha', ileti: 'Hedef h1 (kimlik=100) imha edildi' } }), 'imha');
  assert.equal(iz.imhaMi('h1', 100), true);
  assert.equal(iz.olayIsle({ tur: 'senaryo_yuklendi', ayrinti: { ad: 'yeni' } }), 'sifirlandi');
  assert.equal(iz.imhaMi('h1', 100), false, 'senaryo_yuklendi sonrası eski imha temizlenir');
  iz.olayIsle({ tur: 'uyari', ayrinti: { kod: 'hedef_imha', ileti: 'Hedef h1 (kimlik=100) imha edildi' } });
  assert.equal(iz.olayIsle({ tur: 'calistirma_durumu_degisti', ayrinti: { onceki: 'yuklendi', sonraki: 'hazirlaniyor' } }), 'sifirlandi');
  assert.equal(iz.imhaMi('h1', 100), false, 'yeni çalıştırma başlarken eski imha temizlenir');
  assert.equal(iz.olayIsle({ tur: 'uyari', kaynak_kayit: true, ayrinti: { kod: 'hedef_imha', ileti: 'Hedef h1 (kimlik=100) imha edildi' } }), null);
  assert.equal(iz.imhaMi('h1', 100), false, 'kayıttan izleme olayı canlı imha durumunu değiştirmez');
});

test('sonuç metni: beş aşama ayrı ve açık yazılır (W5-K51)', () => {
  const k = (a: Partial<KomutKaydi>): KomutKaydi => ({
    yerel: 1, komut: 'emniyet_degistir', etiket: 'x', asama: 'gonderiliyor', komut_no: null, hata_kodu: null, ileti: 'neden', uygulama_adimi: null,
    gonderildi: 0, sonuc_zamani: null, gonderildi_mi: true, ozet: '', ...a,
  });
  assert.equal(sonucMetni(k({})).baslik, 'GÖNDERİLİYOR');
  assert.match(sonucMetni(k({ asama: 'kuyrukta' })).baslik, /^KUYRUKTA/);
  assert.equal(sonucMetni(k({ asama: 'uygulandi', uygulama_adimi: 5 })).baslik, 'UYGULANDI');
  const g = sonucMetni(k({ asama: 'reddedildi', gonderildi_mi: false }));
  assert.equal(g.baslik, 'UYGULANMADI');
  assert.match(g.ayrinti, /gönderilmedi: neden/);
  assert.match(sonucMetni(k({ asama: 'reddedildi' })).ayrinti, /sunucu reddetti: neden/);
  const b = sonucMetni(k({ asama: 'bilinmiyor' }));
  assert.equal(b.baslik, 'SONUÇ BİLİNMİYOR');
  assert.match(b.ayrinti, /uygulanmış olabilir/);
});

test('acil durdurmaya bas: tek adım; gövde onay, jeton ve revizyon bağı taşımaz; sunucu uygulayınca gösterge değişir', async () => {
  const o = await yeni();
  assert.equal(o.acil(), 0);
  const r = await o.em.artir(ACIL_BAS);
  assert.equal(r.asama, 'uygulandi', r.ileti);
  await kosul(() => o.acil() === 1, 3000, 'kanalda acil_durdurma = 1 (sunucudan)');
  const ist = o.istekler.filter((i) => i.yontem === 'POST' && i.yol === '/emniyet/degistir');
  assert.equal(ist.length, 1);
  semayaUy('istek_emniyet_degistir', ist[0]!.govde, 'acil durdurma isteği');
  semayaUy('yanit_kuyrukta', ist[0]!.yanit, 'acil durdurma yanıtı');
  const g = ist[0]!.govde as Record<string, unknown>;
  for (const yasak of ['onay', 'onay_jetonu', 'beklenen_emniyet_rev']) assert.equal(g[yasak], undefined, `artıran istek ${yasak} taşımaz`);
  assert.equal(g.girdi, 'acil_durdurma');
  assert.equal(g.hedef_durum, 'basili');
  assert.equal(g.tup, undefined);
  const e = (await o.baglanti.http.istek('GET', '/emniyet')) as { yetkili: { acil_durdurma: string } };
  assert.equal(e.yetkili.acil_durdurma, 'basili');
  assert.equal(o.post('/emniyet/onay_jetonu'), 0, 'artıran yön jeton istemez');
});

test('artıran yön revizyon çakışmasıyla reddedilmez ve yinelenmez (A3-K92, K119; W5-K52 ikinci cümle)', async () => {
  const o = await yeni();
  o.sunucu.test.emniyetRevArtir(); // başka bir kısıtlama revizyonu artırdı; panel haberdar değil
  const r = await o.em.artir({ girdi: 'silahlandirma_fisi', tup: 'f2', hedef: 'cikarilmis' });
  assert.equal(r.asama, 'uygulandi', r.ileti);
  assert.equal(o.post('/emniyet/degistir'), 1, 'tek istek: yeniden gönderme yok');
});

test('gösterge sunucu verisi gelmeden değişmez', async () => {
  const o = await yeni();
  o.sunucu.test.komutlariTut(true); // sunucu isteği kabul eder ama uygulamaz
  const kayitlar: KomutKaydi[] = [];
  o.komutlar.dinle((l) => {
    if (l[0] !== undefined) kayitlar.push({ ...l[0] });
  });
  // Ekranın kullandığı türetim (`girdiGosterimi`): tıklamadan sunucunun bildirmesine kadar her örnek "serbest" kalmalı.
  const gosterilen = (): string | undefined => {
    const c = o.baglanti.son('emniyet/girdiler');
    return c === undefined ? undefined : girdiGosterimi(c.yuk, c.gecersiz).satirlar[0]?.yetkili.metin;
  };
  const ornekler: (string | undefined)[] = [];
  const ornekle = (): void => void ornekler.push(gosterilen());
  o.baglanti.abone('emniyet/girdiler', ornekle, 10);
  o.komutlar.dinle(ornekle);
  const bekleyen = o.em.artir(ACIL_BAS) as Promise<KomutKaydi>;
  ornekle(); // isteğin gönderilmesinden hemen sonra
  await kosul(() => kayitlar.some((x) => x.komut === 'emniyet_degistir' && x.asama === 'kuyrukta'), 3000, 'kayıt kuyrukta');
  assert.equal(o.acil(), 0, 'kuyruğa alınır alınmaz (kanal çerçevesi gelmeden) gösterge değişmedi');
  await cerceveBekle(o, 3);
  assert.equal(o.acil(), 0, 'sunucu uygulamadan gösterge değişmedi');
  assert.equal(gosterilen(), 'serbest');
  assert.deepEqual([...new Set(ornekler)], ['serbest'], 'sunucu bildirene kadar hiçbir an başka bir gösterge değeri görülmedi');
  const e = (await o.baglanti.http.istek('GET', '/emniyet')) as { yetkili: { acil_durdurma: string } };
  assert.equal(e.yetkili.acil_durdurma, 'serbest', 'sunucunun yetkili durumu da değişmedi');
  const ara = o.komutlar.kayitlar()[0]!;
  assert.match(sonucMetni(ara).baslik, /^KUYRUKTA/);
  o.sunucu.test.komutlariTut(false);
  const son = await bekleyen;
  assert.equal(son.asama, 'uygulandi');
  await kosul(() => o.acil() === 1, 3000, 'sunucu bildirince gösterge değişti');
});

// Sol akşam incelemesi 2026-12-01, bulgu 2 (K21): kısıtlayan istek WebSocket durumuna bağlı değildir.
// Beklentiler sözleşmeden: A3-K92 (tek adım; onay, jeton, beklenen_emniyet_rev yok), A3-K50 (Ida-Istemci,
// istek_kimligi), A3-K54'ün 1.0.2 notu (beklenen_run_id şemada zorunlu, kısıtlayan istekte karar için
// kullanılmaz), A3-K56/K57 (202, nihai sonuç ayrı), A3-K60 (GET /komutlar/{komut_no}).
test('soket kopukken acil durdurma isteği HTTP ile gider ve sonuç HTTP komut sorgusundan doğrulanır', async () => {
  const o = await yeni();
  o.baglanti.kapat(); // panelin telemetri soketi kapandı; sunucu ve HTTP ayakta
  assert.notEqual(o.baglanti.bilgi.durum, 'bagli');
  const once = o.istekler.length;
  const r = await o.em.artir(ACIL_BAS);
  const sonra = o.istekler.slice(once);
  const ist = sonra.filter((i) => i.yontem === 'POST' && i.yol === '/emniyet/degistir');
  assert.equal(ist.length, 1, 'soket kopukken tek POST /emniyet/degistir');
  assert.equal(ist[0]!.http, 202);
  assert.match(ist[0]!.baslik['ida-istemci'] ?? '', /^\d+$/);
  semayaUy('istek_emniyet_degistir', ist[0]!.govde, 'soket kopukken acil durdurma isteği');
  semayaUy('yanit_kuyrukta', ist[0]!.yanit, 'acil durdurma yanıtı');
  const g = ist[0]!.govde as Record<string, unknown>;
  assert.equal(g.girdi, 'acil_durdurma');
  assert.equal(g.hedef_durum, 'basili');
  for (const yasak of ['onay', 'onay_jetonu', 'beklenen_emniyet_rev', 'tup']) assert.equal(g[yasak], undefined, `kısıtlayan istek ${yasak} taşımaz`);
  // Canlı olay gelemez (soket kapalı): nihai sonuç HTTP komut sorgusundan.
  assert.equal(r.asama, 'uygulandi', r.ileti);
  assert.ok(sonra.some((i) => i.yontem === 'GET' && i.yol === `/komutlar/${r.komut_no}`), 'sonuç GET /komutlar/{komut_no} ile soruldu');
  assert.equal(sonucMetni(r).baslik, 'UYGULANDI');
  // Sunucunun yetkili durumu: acil durdurma uygulandı.
  const e = (await o.baglanti.http.istek('GET', '/emniyet')) as { yetkili: { acil_durdurma: string } };
  assert.equal(e.yetkili.acil_durdurma, 'basili');
  assert.equal(o.post('/emniyet/onay_jetonu'), 0, 'kısıtlayan yön jeton istemez');
  // Gevşeten yön etkilenmez: soket kopukken jeton alınamaz, gevşetme gönderilmez.
  assert.ok('hata' in (await o.em.jetonIste(ACIL_KALDIR)));
  assert.equal((await o.em.gevset(ACIL_KALDIR, true)).gonderildi_mi, false);
  assert.equal(o.post('/emniyet/degistir'), 1, 'gevşetme gönderilmedi');
  // Yer istasyonu: `daraltici` tek adımlı komut da soket kopukken gider (A3-K104); nötr komut gitmez (değişmedi).
  const l = await o.em.yerKomutlari();
  assert.ok('komutlar' in l);
  const d = await o.em.yerGonder('disarm', {});
  assert.equal(d.gonderildi_mi, true);
  assert.equal(d.asama, 'uygulandi', d.ileti);
  const n = await o.em.yerGonder('mission_ctl', { action: 'PAUSE' });
  assert.equal(n.gonderildi_mi, false, 'nötr komut bağlantı yokken gönderilmez');
  assert.equal(n.hata_kodu, 'sunucuya_ulasilamadi');
  assert.equal(o.post('/yer_istasyonu/komut'), 1);
});

// Eski ad: "bağlantı kopukken acil durdurma UYGULANMADI gösterir" (W5-web-emniyet kabul 1). Davranış bulgu 2
// ile bilerek değişti: istek artık denenir; sunucuya ulaşılamıyorsa sonuç bilinmez, "UYGULANDI" yazılmaz.
test('sunucuya ulaşılamıyorken acil durdurma yine denenir; SONUÇ BİLİNMİYOR yazar, UYGULANDI yazmaz', async () => {
  const o = await yeni();
  await o.sunucu.kapat(); // sunucu gitti: WebSocket düşer, HTTP ulaşmaz
  await kosul(() => o.baglanti.bilgi.durum !== 'bagli', 5000, 'bağlantı durumu kopuk');
  const r = await o.em.artir(ACIL_BAS);
  assert.equal(r.asama, 'bilinmiyor');
  assert.equal(r.gonderildi_mi, true, 'istek denendi (yerel engel yok)');
  assert.equal(sonucMetni(r).baslik, 'SONUÇ BİLİNMİYOR');
  assert.equal(o.acil(), 0, 'gösterge değişmedi');
});

test('sonucu doğrulanamayan kısıtlayan istek GÖNDERİLDİ, SONUÇ DOĞRULANMADI diye yazılır', () => {
  const k: KomutKaydi = {
    yerel: 1, komut: 'emniyet_degistir', etiket: 'x', asama: 'bilinmiyor', komut_no: 7, hata_kodu: 'zaman_asimi', ileti: 'neden.', uygulama_adimi: null,
    gonderildi: 0, sonuc_zamani: 1, gonderildi_mi: true, ozet: '',
  };
  const m = sonucMetni(k);
  assert.equal(m.baslik, 'GÖNDERİLDİ, SONUÇ DOĞRULANMADI');
  assert.match(m.ayrinti, /komut #7/);
  assert.doesNotMatch(`${m.baslik} ${m.ayrinti}`, /UYGULANDI/);
});

test('bağlıyken yanıt gelmezse SONUÇ BİLİNMİYOR yazar ve istek yinelenmez', async () => {
  const o = await yeni();
  o.ag.hata = true; // POST'lar ağ hatasıyla düşer; WebSocket açık kalır
  const r = await o.em.artir(ACIL_BAS);
  assert.equal(r.asama, 'bilinmiyor');
  assert.equal(sonucMetni(r).baslik, 'SONUÇ BİLİNMİYOR');
  assert.equal(o.acil(), 0);
  await cerceveBekle(o, 3);
  assert.equal(o.ag.deneme, 1, 'istek kendiliğinden yinelenmedi');
});

test('azaltan yön jetonsuz gönderilemez', async () => {
  const o = await yeni();
  await o.em.artir(ACIL_BAS);
  await kosul(() => o.acil() === 1, 3000, 'acil durdurma basılı');
  // 1. jeton hiç alınmadı: istek gitmez
  const r1 = await o.em.gevset(ACIL_KALDIR, true);
  assert.equal(r1.asama, 'reddedildi');
  assert.equal(r1.hata_kodu, 'jeton_yok');
  assert.equal(r1.gonderildi_mi, false);
  // 2. jeton var ama onay kutusu işaretsiz: istek gitmez, jeton korunur
  const j = await o.em.jetonIste(ACIL_KALDIR);
  assert.ok('jeton' in j, JSON.stringify(j));
  const r2 = await o.em.gevset(ACIL_KALDIR, false);
  assert.equal(r2.hata_kodu, 'onay_yok');
  assert.equal(r2.gonderildi_mi, false);
  assert.ok(o.em.jeton() !== null, 'onaysız deneme jetonu tüketmez');
  // 3. jeton başka bir işlem içindi: istek gitmez, jeton düşer
  const r3 = await o.em.gevset({ girdi: 'silahlandirma_fisi', tup: 'f1', hedef: 'takili' }, true);
  assert.equal(r3.hata_kodu, 'jeton_uyusmuyor');
  assert.equal(o.em.jeton(), null);
  assert.equal(o.post('/emniyet/degistir'), 1, 'yalnız ilk (artıran) istek gitti; hiçbir gevşetme gönderilmedi');
  assert.equal(o.acil(), 1);
  // Sunucu da jetonsuz gevşetmeyi reddeder (sahte sunucunun sözleşme davranışı)
  await assert.rejects(
    o.baglanti.http.komut('/emniyet/degistir', { beklenen_run_id: (await o.durum()).run_id, girdi: 'acil_durdurma', hedef_durum: 'serbest' }),
    (h: { kod?: string }) => h.kod === 'onay_gerekli',
  );
  // artıran yön için gevset, azaltan yön için artir reddedilir
  assert.equal((await o.em.artir(ACIL_KALDIR)).hata_kodu, 'yon_yanlis');
});

test('iki adımlı gevşetme: jeton → onay → sunucu uygular; jeton tek kullanımlıktır', async () => {
  const o = await yeni();
  await o.em.artir(ACIL_BAS);
  await kosul(() => o.acil() === 1, 3000, 'basılı');
  const j = await o.em.jetonIste(ACIL_KALDIR);
  assert.ok('jeton' in j);
  if (!('jeton' in j)) return;
  const jetonIstegi = o.istekler.find((i) => i.yol === '/emniyet/onay_jetonu')!;
  semayaUy('istek_onay_jetonu_emniyet', jetonIstegi.govde, 'jeton isteği');
  semayaUy('yanit_onay_jetonu', jetonIstegi.yanit, 'jeton yanıtı');
  assert.equal(o.acil(), 1, 'jeton almak durumu değiştirmez');
  const r = await o.em.gevset(ACIL_KALDIR, true);
  assert.equal(r.asama, 'uygulandi', r.ileti);
  await kosul(() => o.acil() === 0, 3000, 'sunucu bildirince serbest');
  const istek = o.istekler.filter((i) => i.yol === '/emniyet/degistir').at(-1)!;
  semayaUy('istek_emniyet_degistir', istek.govde, 'gevşetme isteği');
  const g = istek.govde as Record<string, unknown>;
  assert.equal(g.onay, true);
  assert.equal(g.onay_jetonu, j.jeton.jeton);
  assert.equal(g.beklenen_emniyet_rev, j.jeton.emniyet_rev);
  assert.equal(o.em.jeton(), null, 'jeton tüketildi');
  const tekrar = await o.em.gevset(ACIL_KALDIR, true);
  assert.equal(tekrar.hata_kodu, 'jeton_yok');
  assert.equal(o.post('/emniyet/degistir'), 2, 'tekrar gönderim yok');
  assert.equal(o.post('/emniyet/onay_jetonu'), 1, 'yeni jeton kendiliğinden istenmedi');
});

test('süresi dolmuş jetonla istek yinelenmez', async () => {
  const o = await yeni();
  await o.em.artir(ACIL_BAS);
  await kosul(() => o.acil() === 1, 3000, 'basılı');
  // (a) istemci saati: jeton ömründen payı düşüldükten sonra düşer; istek gitmez
  const j = await o.em.jetonIste(ACIL_KALDIR);
  assert.ok('jeton' in j);
  o.saat.t += 10_000 - JETON_PAYI_MS;
  assert.equal(o.em.jeton(), null);
  assert.match(o.em.jetonNedeni(), /süresi doldu/);
  const r = await o.em.gevset(ACIL_KALDIR, true);
  assert.equal(r.hata_kodu, 'jeton_yok');
  assert.equal(r.gonderildi_mi, false);
  assert.equal(o.post('/emniyet/degistir'), 1);
  assert.equal(o.post('/emniyet/onay_jetonu'), 1, 'süre dolunca yeni jeton kendiliğinden istenmedi');
  // (b) sunucu tarafı: istemci jetonu geçerli sanır, sunucu süresi dolmuş sayar → ret, yineleme yok
  const j2 = await o.em.jetonIste(ACIL_KALDIR);
  assert.ok('jeton' in j2);
  o.sunucu.test.jetonlariSonlandir();
  const r2 = await o.em.gevset(ACIL_KALDIR, true);
  assert.equal(r2.asama, 'reddedildi');
  assert.equal(r2.hata_kodu, 'onay_jetonu_gecersiz');
  assert.equal(r2.gonderildi_mi, true);
  assert.equal(sonucMetni(r2).baslik, 'UYGULANMADI');
  await cerceveBekle(o, 3);
  assert.equal(o.post('/emniyet/degistir'), 2, 'ikinci istek yalnız bir kez gitti');
  assert.equal(o.post('/emniyet/onay_jetonu'), 2, 'ret sonrası yeni jeton istenmedi');
  assert.equal(o.em.jeton(), null);
  assert.equal(o.acil(), 1, 'acil durdurma basılı kaldı');
});

test('revizyon çakışması: jeton düşer; sunucu reddederse istek yinelenmez', async () => {
  const o = await yeni();
  await o.em.artir(ACIL_BAS);
  await kosul(() => o.acil() === 1, 3000, 'basılı');
  // (a) kanal revizyonu artınca istemci jetonu kendisi düşürür
  const j = await o.em.jetonIste(ACIL_KALDIR);
  assert.ok('jeton' in j);
  o.sunucu.test.emniyetRevArtir();
  await kosul(() => o.em.jeton() === null, 3000, 'jeton revizyon artışıyla düştü');
  assert.match(o.em.jetonNedeni(), /revizyonu değişti/);
  // (b) haber gelmeden gönderilen istek: sunucu girişte reddeder
  const j2 = await o.em.jetonIste(ACIL_KALDIR);
  assert.ok('jeton' in j2);
  o.sunucu.test.emniyetRevArtir();
  const r = await o.em.gevset(ACIL_KALDIR, true);
  assert.equal(r.hata_kodu, 'emniyet_rev_uyusmuyor');
  assert.equal(o.post('/emniyet/degistir'), 2);
  // (c) sunucu kuyruğa aldıktan sonra uygulama sınırında reddeder
  const j3 = await o.em.jetonIste(ACIL_KALDIR);
  assert.ok('jeton' in j3);
  o.sunucu.test.komutlariTut(true);
  const bekleyen = o.em.gevset(ACIL_KALDIR, true) as Promise<KomutKaydi>;
  await kosul(() => o.komutlar.kayitlar()[0]?.asama === 'kuyrukta', 3000, 'gevşetme kuyrukta');
  o.sunucu.test.emniyetRevArtir();
  o.sunucu.test.komutlariTut(false);
  const r3 = await bekleyen;
  assert.equal(r3.asama, 'reddedildi');
  assert.equal(r3.hata_kodu, 'emniyet_rev_uyusmuyor');
  await cerceveBekle(o, 3);
  assert.equal(o.post('/emniyet/degistir'), 3, 'yineleme yok');
  assert.equal(o.post('/emniyet/onay_jetonu'), 3, 'yeni jeton kendiliğinden istenmedi');
  assert.equal(o.acil(), 1);
});

test('bağlantı kopunca jeton düşer; toparlanınca geri gelmez', async () => {
  const o = await yeni();
  await o.em.artir(ACIL_BAS);
  await kosul(() => o.acil() === 1, 3000, 'basılı');
  const j = await o.em.jetonIste(ACIL_KALDIR);
  assert.ok('jeton' in j);
  o.sunucu.baglantilariKopar();
  await kosul(() => o.em.jeton() === null, 5000, 'jeton bağlantı kopunca düştü');
  assert.match(o.em.jetonNedeni(), /Bağlantı koptu/);
  await kosul(() => o.baglanti.bilgi.durum === 'bagli', 8000, 'yeniden bağlandı');
  assert.equal(o.em.jeton(), null);
  const r = await o.em.gevset(ACIL_KALDIR, true);
  assert.equal(r.hata_kodu, 'jeton_yok');
  assert.equal(o.post('/emniyet/degistir'), 1);
});

test('fiş ve pim: tüp zorunlu; artıran tek adım, azaltan iki adım', async () => {
  const o = await yeni();
  const fisCikar = await o.em.artir({ girdi: 'silahlandirma_fisi', tup: 'f1', hedef: 'cikarilmis' });
  assert.equal(fisCikar.asama, 'uygulandi', fisCikar.ileti);
  const pimTak = await o.em.artir({ girdi: 'emniyet_pimi', tup: 'f2', hedef: 'takili' });
  assert.equal(pimTak.asama, 'uygulandi', pimTak.ileti);
  const eksik = await o.em.artir({ girdi: 'emniyet_pimi', hedef: 'takili' });
  assert.equal(eksik.hata_kodu, 'gecersiz_istek');
  assert.equal(eksik.gonderildi_mi, false);
  const pimCikar: Secim = { girdi: 'emniyet_pimi', tup: 'f2', hedef: 'cikarilmis' };
  const j = await o.em.jetonIste(pimCikar);
  assert.ok('jeton' in j);
  const r = await o.em.gevset(pimCikar, true);
  assert.equal(r.asama, 'uygulandi', r.ileti);
  await kosul(() => o.baglanti.son('emniyet/girdiler')?.yuk.emniyet_pimi[1] === 0, 3000, 'pim f2 çıkarılmış (sunucudan)');
  const g = o.istekler.filter((i) => i.yol === '/emniyet/degistir').at(-1)!.govde as Record<string, unknown>;
  assert.equal(g.tup, 'f2');
  semayaUy('istek_emniyet_degistir', g, 'pim gevşetme isteği');
});

test('yer istasyonu: liste sunucudan gelir, fc_fire iki adımlı onayla korunur; daraltıcı tek adımlı', async () => {
  const o = await yeni();
  const l = await o.em.yerKomutlari();
  assert.ok('komutlar' in l, JSON.stringify(l));
  if (!('komutlar' in l)) return;
  semayaUy('a1_komut_listesi', { surum: '1.0', komutlar: l.komutlar }, 'komut listesi');
  assert.ok(l.komutlar.some((k) => k.ad === 'arm'));
  assert.ok(l.komutlar.some((k) => k.ad === 'fc_fire'), 'fc_fire sunucu kataloğundan alınır');
  assert.deepEqual(l.gizlenen, []);
  // fc_fire jetonsuz asla gönderilemez
  const f = await o.em.atisGonder('fc_fire', 0, true);
  assert.equal(f.hata_kodu, 'jeton_yok');
  assert.equal(f.gonderildi_mi, false);
  // fc_fire jetonlu ama onay kutusu işaretsizse gönderilemez, jeton tüp uyuşmazsa düşer
  const jf = await o.em.atisJetonIste('fc_fire', 0);
  assert.ok('jeton' in jf, JSON.stringify(jf));
  assert.equal((await o.em.atisGonder('fc_fire', 0, false)).hata_kodu, 'onay_yok');
  assert.equal((await o.em.atisGonder('fc_fire', 1, true)).hata_kodu, 'jeton_uyusmuyor');
  assert.equal(o.em.jeton(), null);
  assert.equal(o.post('/yer_istasyonu/komut'), 0);
  // listede olmayan komut gönderilmez
  const y = await o.em.yerGonder('olmayan_komut', {});
  assert.equal(y.hata_kodu, 'komut_listede_yok');
  // genişletici: jetonsuz gönderilmez
  const jetonsuz = await o.em.yerGonder('arm', {}, true);
  assert.equal(jetonsuz.hata_kodu, 'jeton_yok');
  assert.equal(o.post('/yer_istasyonu/komut'), 0);
  const j = await o.em.yerJetonIste('arm', {});
  assert.ok('jeton' in j, JSON.stringify(j));
  const ji = o.istekler.find((i) => i.yol === '/yer_istasyonu/onay_jetonu')!;
  semayaUy('istek_onay_jetonu_yer_istasyonu', ji.govde, 'yer istasyonu jeton isteği');
  assert.equal((await o.em.yerGonder('arm', {}, false)).hata_kodu, 'onay_yok');
  // jeton başka parametre içinse düşer ve gönderilmez
  assert.equal((await o.em.yerGonder('set_mode_genisletici', { mode: 'GUIDED' }, true)).hata_kodu, 'jeton_uyusmuyor');
  assert.equal(o.post('/yer_istasyonu/komut'), 0);
  const j2 = await o.em.yerJetonIste('arm', {});
  assert.ok('jeton' in j2);
  const olaylar: string[] = [];
  o.baglanti.olaylar((e) => {
    if (e.tur === 'yer_istasyonu_komutu') olaylar.push(String(e.ayrinti?.durum));
  });
  const r = await o.em.yerGonder('arm', {}, true);
  assert.equal(r.asama, 'uygulandi', r.ileti);
  const gk = o.istekler.find((i) => i.yol === '/yer_istasyonu/komut')!;
  semayaUy('istek_yer_istasyonu_komut', gk.govde, 'yer istasyonu komutu');
  assert.equal((gk.govde as Record<string, unknown>).onay, true);
  await kosul(() => olaylar.includes('karta_iletildi'), 3000, 'yer_istasyonu_komutu olayı');
  // daraltıcı: tek adım, onay ve revizyon bağı yok; sunucu revizyonu artırır
  const rev0 = o.rev();
  const d = await o.em.atisDaralt('fc_disarm');
  assert.equal(d.asama, 'uygulandi', d.ileti);
  const gd = o.istekler.filter((i) => i.yol === '/yer_istasyonu/komut').at(-1)!.govde as Record<string, unknown>;
  assert.equal(gd.onay, undefined);
  assert.equal(gd.onay_jetonu, undefined);
  assert.equal(gd.beklenen_emniyet_rev, undefined);
  await kosul(() => o.rev() > rev0, 3000, 'daraltıcı komut revizyonu artırdı (sunucudan)');
});

test('atış kontrol akışı: hazırlık → FC_ARM → FC_ABORT → FC_ARM → FC_FIRE → torpido ve hedef imha', async () => {
  const o = await yeni();
  const l = await o.em.yerKomutlari();
  assert.ok('komutlar' in l);
  o.baglanti.abone('atis/durum', () => {}, 10);
  o.baglanti.abone('fizik/durum', () => {}, 10);
  const uyarilar: string[] = [];
  o.baglanti.olaylar((e) => {
    if (e.tur === 'uyari') uyarilar.push(String(e.ayrinti?.['kod'] ?? ''));
  });
  // Kestirim hazır olsun (t >= 1 s; sahte dünyada hız 8x yaparak hızlı ilerleyelim)
  await o.komutlar.gonder('hiz', { carpan: 8 });
  await kosul(() => {
    const m = o.baglanti.son('atis/durum')?.yuk.engel_maskesi;
    return m !== undefined && m !== null && ((m >>> 2) & 1) === 0;
  }, 5000, 'kestirim hazır (EST engeli kalktı)');

  // Tekil 2 adımlı önkoşullar: ARM, GUIDED, f1 fiş takılı, f1 pim çıkarılmış
  assert.ok('jeton' in (await o.em.hazirlikJetonIste('arm')));
  assert.equal((await o.em.hazirlikGonder('arm', true)).asama, 'uygulandi');
  assert.ok('jeton' in (await o.em.hazirlikJetonIste('guided')));
  assert.equal((await o.em.hazirlikGonder('guided', true)).asama, 'uygulandi');
  const fisTak: Secim = { girdi: 'silahlandirma_fisi', tup: 'f1', hedef: 'takili' };
  assert.ok('jeton' in (await o.em.jetonIste(fisTak)));
  assert.equal((await o.em.gevset(fisTak, true)).asama, 'uygulandi');
  const pimCikar: Secim = { girdi: 'emniyet_pimi', tup: 'f1', hedef: 'cikarilmis' };
  assert.ok('jeton' in (await o.em.jetonIste(pimCikar)));
  assert.equal((await o.em.gevset(pimCikar, true)).asama, 'uygulandi');
  await kosul(() => {
    const m = o.baglanti.son('atis/durum')?.yuk.engel_maskesi;
    // f1 için genel ve f1 bitleri temiz olmalı
    return m !== undefined && m !== null && (m & ((1 << 0) | (1 << 1) | (1 << 2) | (1 << 4) | (1 << 5) | (1 << 7) | (1 << 9))) === 0;
  }, 5000, 'f1 önkoşul engelleri kalktı');

  // FC_ARM → ARMED (1), ardından tek adımlı FC_ABORT → SAFE (0)
  assert.ok('jeton' in (await o.em.atisJetonIste('fc_arm', 0)));
  assert.equal((await o.em.atisGonder('fc_arm', 0, true)).asama, 'uygulandi');
  await kosul(() => o.baglanti.son('atis/durum')?.yuk.fc_durumu === 1, 3000, 'fc_durumu = ARMED');
  assert.equal((await o.em.atisDaralt('fc_abort')).asama, 'uygulandi');
  await kosul(() => o.baglanti.son('atis/durum')?.yuk.fc_durumu === 0, 3000, 'FC_ABORT sonrası SAFE');

  // Yeniden FC_ARM (f1=0) → K-3: yanlış tüp (f2=1) ile FC_FIRE reddedilir, ardından doğru tüp (f1=0) ateşler
  const yanitlar: { komut: string; sonuc: string }[] = [];
  o.baglanti.olaylar((e) => {
    if (e.tur === 'yer_istasyonu_yaniti') yanitlar.push({ komut: String(e.ayrinti?.['komut'] ?? ''), sonuc: String(e.ayrinti?.['sonuc'] ?? '') });
  });
  assert.ok('jeton' in (await o.em.atisJetonIste('fc_arm', 0)));
  assert.equal((await o.em.atisGonder('fc_arm', 0, true)).asama, 'uygulandi');
  await kosul(() => o.baglanti.son('atis/durum')?.yuk.fc_durumu === 1, 3000, 'yeniden ARMED');
  // K-3: f1 silahlıyken f2 için fc_fire → kart reddeder, tüp f2 dolu kalır, torpido fırlatılmaz
  assert.ok('jeton' in (await o.em.atisJetonIste('fc_fire', 1)));
  assert.equal((await o.em.atisGonder('fc_fire', 1, true)).asama, 'uygulandi');
  await kosul(() => yanitlar.some((y) => y.komut === 'fc_fire' && y.sonuc === 'ret'), 3000, 'yanlış tüp fc_fire reddedildi');
  assert.equal(o.baglanti.son('atis/durum')?.yuk.tupler[1]?.dolu, 1, 'yanlış tüp boşalmadı');
  assert.equal(o.baglanti.son('atis/durum')?.yuk.fc_durumu, 1, 'fc_durumu ARMED kaldı');
  assert.equal(uyarilar.includes('torpido_firlatildi'), false, 'yanlış tüple torpido fırlatılmadı');
  // Doğru tüp (f1=0) ile FC_FIRE → tüp f1 boşalır, torpido fırlatılır ve hedef imha olur
  assert.ok('jeton' in (await o.em.atisJetonIste('fc_fire', 0)));
  const ates = await o.em.atisGonder('fc_fire', 0, true);
  assert.equal(ates.asama, 'uygulandi', ates.ileti);
  const atesIstek = o.istekler.filter((i) => i.yol === '/yer_istasyonu/komut').at(-1)!;
  semayaUy('istek_yer_istasyonu_komut', atesIstek.govde, 'fc_fire isteği');
  assert.equal((atesIstek.govde as Record<string, unknown>).onay, true);

  await kosul(() => o.baglanti.son('atis/durum')?.yuk.tupler[0]?.dolu === 0, 5000, 'tüp f1 boşaldı');
  await kosul(() => uyarilar.includes('torpido_firlatildi'), 5000, 'torpido_firlatildi uyarısı');
  await kosul(() => uyarilar.includes('hedef_imha'), 5000, 'hedef_imha uyarısı');
  await kosul(() => {
    const g = o.baglanti.son('fizik/durum')?.yuk.govdeler ?? [];
    return !g.some((x) => x.tur === 2);
  }, 5000, 'imha edilen hedef fizik/durum.govdeler[] içinden düştü');
});

test('yer istasyonu: yanıtsız istek SONUÇ BİLİNMİYOR olur ve yinelenmez', async () => {
  const o = await yeni();
  const l = await o.em.yerKomutlari();
  assert.ok('komutlar' in l);
  const j = await o.em.yerJetonIste('arm', {});
  assert.ok('jeton' in j);
  o.ag.hata = true;
  const r = await o.em.yerGonder('arm', {}, true);
  assert.equal(r.asama, 'bilinmiyor');
  assert.equal(o.em.jeton(), null, 'jeton tüketildi');
  await cerceveBekle(o, 3);
  assert.equal(o.ag.deneme, 1);
});

// ---- Sol dar denetimi 2026-12-01, bulgu (c) ve (d3) (K21): soket HİÇ bağlanmamış panel ----
// Beklentiler sözleşmeden: A3 §2 ve A3-K50 (istemci kimliği `POST /istemciler` ile alınır; durum değiştiren
// istek `Ida-Istemci` taşır, yoksa 400), A3-K92 (kısıtlayan istek tek adım), A3-K104 (katalogda `daraltici`
// komut tek adımlıdır; onay ve revizyon bağı istemez), §3.9 (503 `mesgul`: istek uygulanmadı).

/** WebSocket'i hiç açılamayan panel: bağlantı durumu hiçbir zaman `bagli` olmaz; HTTP gerçek sahte sunucuya gider. */
class AcilamayanWS {
  constructor() {
    throw new Error('WebSocket açılamıyor (benzetim)');
  }
}

interface Soketsiz {
  baglanti: A3Baglanti;
  komutlar: KomutYoneticisi;
  em: EmniyetIstekleri;
  istekler: { yontem: string; yol: string; baslik: Record<string, string>; govde: unknown; http: number; yanit: unknown }[];
  durumlar: Set<string>;
  post(yol: string): number;
  emniyet(): Promise<{ yetkili: { acil_durdurma: string } }>;
}

/** `kayit(n)`: n'inci `POST /istemciler` denemesinin kaderi (`ag` = taşıma hatası, 503 = sunucu `mesgul`, `gec` = sunucuya gider). */
async function soketsiz(t: { after(f: () => Promise<void>): void }, kayit: (n: number) => 'ag' | 503 | 'gec' = () => 'gec'): Promise<Soketsiz> {
  const sunucu = await sahteSunucuBaslat({ port: 0, jeton: JETON, katalogYolu: KATALOG_YOLU, statik: null, elle: true, kip: 'sil' });
  const taban = `http://127.0.0.1:${sunucu.port}`;
  // Koşuyu başka bir istemci (ikinci operatör) başlatır: sınanan panelin kimliği bu yüzden alınmış olmaz.
  const op = new A3Http(taban, JETON);
  const d0 = (await op.durum()) as unknown as { run_id: string | null; durum_rev: number };
  await op.calistirma('baslat', { run_id: d0.run_id === '' ? null : d0.run_id, durum_rev: d0.durum_rev });
  for (let i = 0; ((await op.durum()) as unknown as { durum: string }).durum !== 'kosuyor'; i++) {
    assert.ok(i < 300, 'koşu başlamadı');
    await new Promise((r) => setTimeout(r, 10));
  }
  const istekler: Soketsiz['istekler'] = [];
  let kayitNo = 0;
  const sarili: typeof fetch = async (girdi, init) => {
    const yol = new URL(String(girdi)).pathname.replace('/api/v1', '');
    const yontem = init?.method ?? 'GET';
    const baslik: Record<string, string> = {};
    for (const [k, v] of Object.entries((init?.headers as Record<string, string> | undefined) ?? {})) baslik[k.toLowerCase()] = v;
    const govde: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    if (yontem === 'POST' && yol === '/istemciler') {
      const kader = kayit(++kayitNo);
      if (kader === 'ag') {
        istekler.push({ yontem, yol, baslik, govde, http: 0, yanit: null });
        throw new TypeError('fetch failed (benzetim)');
      }
      if (kader === 503) {
        const y = { sonuc: 'ret', hata: { kod: 'mesgul', ileti: 'istemci oturumu sınırı dolu' } };
        istekler.push({ yontem, yol, baslik, govde, http: 503, yanit: y });
        return new Response(JSON.stringify(y), { status: 503 });
      }
    }
    const yanit = await fetch(girdi, init);
    const metin = await yanit.clone().text();
    istekler.push({ yontem, yol, baslik, govde, http: yanit.status, yanit: metin === '' ? null : JSON.parse(metin) });
    return yanit;
  };
  const baglanti = new A3Baglanti({ taban, jeton: JETON, fetchIslevi: sarili, WebSocketSinifi: AcilamayanWS as unknown as typeof WebSocket, ilkGecikmeMs: 50, azamiGecikmeMs: 200 });
  const komutlar = new KomutYoneticisi(baglanti, { yoklamaMs: 50 });
  const em = new EmniyetIstekleri(baglanti, komutlar);
  const durumlar = new Set<string>();
  baglanti.durumDinle((b) => durumlar.add(b.durum));
  t.after(async () => {
    em.kapat();
    komutlar.kapat();
    baglanti.kapat();
    await sunucu.kapat();
  });
  return {
    baglanti, komutlar, em, istekler, durumlar,
    post: (yol) => istekler.filter((i) => i.yontem === 'POST' && i.yol === yol).length,
    emniyet: () => op.istek('GET', '/emniyet'),
  };
}

test('istemci kimliği soket bağlanmadan, sayfa açılışında HTTP ile alınır; ilk deneme düşerse arka planda yeniden denenir', async (t) => {
  const o = await soketsiz(t, (n) => (n === 1 ? 'ag' : 'gec'));
  assert.equal(o.baglanti.http.istemciVar(), false);
  o.baglanti.baslat(); // sayfa açılışı
  await kosul(() => o.baglanti.http.istemciVar(), 5000, 'istemci kimliği alındı (soket yok)');
  assert.ok(!o.durumlar.has('bagli'), 'soket hiç bağlanmadı');
  const kayitlar = o.istekler.filter((i) => i.yontem === 'POST' && i.yol === '/istemciler');
  assert.equal(kayitlar.length, 2, 'ilk deneme düştü, ikincisi arka planda yapıldı');
  semayaUy('istek_istemci', kayitlar[1]!.govde, 'istemci kaydı isteği');
  semayaUy('yanit_istemci', kayitlar[1]!.yanit, 'istemci kaydı yanıtı');
  // Basış: kimlik elde olduğu için tek POST hemen gider; yeni kayıt isteği açılmaz.
  const r = await o.em.artir(ACIL_BAS);
  assert.equal(o.post('/istemciler'), 2, 'basışta yeni kayıt isteği yok');
  const ist = o.istekler.filter((i) => i.yontem === 'POST' && i.yol === '/emniyet/degistir');
  assert.equal(ist.length, 1);
  assert.equal(ist[0]!.http, 202);
  assert.equal(ist[0]!.baslik['ida-istemci'], String((kayitlar[1]!.yanit as { istemci_id: number }).istemci_id));
  semayaUy('istek_emniyet_degistir', ist[0]!.govde, 'soket hiç bağlanmamışken acil durdurma isteği');
  assert.equal(r.asama, 'uygulandi', r.ileti);
  assert.equal((await o.emniyet()).yetkili.acil_durdurma, 'basili');
  assert.ok(!o.durumlar.has('bagli'));
});

test('kimlik yokken basışta kayıt yeniden denenir (503 mesgul, ağ hatası) ve ardından acil durdurma gider', async (t) => {
  // Sayfa açılışındaki deneme (1) ve basıştaki ilk iki deneme (2, 3) düşer; 4. deneme kimliği getirir.
  const o = await soketsiz(t, (n) => (n === 1 || n === 2 ? 503 : n === 3 ? 'ag' : 'gec'));
  o.baglanti.baslat();
  await kosul(() => o.post('/istemciler') === 1, 3000, 'açılıştaki kayıt denemesi');
  assert.equal(o.baglanti.http.istemciVar(), false);
  const r = await o.em.artir(ACIL_BAS); // arka plan yeniden denemesinden (500 ms) önce basılır
  const kayitlar = o.istekler.filter((i) => i.yontem === 'POST' && i.yol === '/istemciler');
  assert.deepEqual(kayitlar.map((i) => i.http), [503, 503, 0, 200], 'kayıt üç kez düştü, dördüncüde alındı');
  const ist = o.istekler.filter((i) => i.yontem === 'POST' && i.yol === '/emniyet/degistir');
  assert.equal(ist.length, 1, 'acil durdurma isteği bir kez gitti');
  assert.equal(ist[0]!.http, 202);
  assert.equal(ist[0]!.baslik['ida-istemci'], String((kayitlar[3]!.yanit as { istemci_id: number }).istemci_id));
  semayaUy('istek_emniyet_degistir', ist[0]!.govde, 'yeniden denenen kaydın ardından acil durdurma isteği');
  assert.ok(o.istekler.indexOf(ist[0]!) > o.istekler.indexOf(kayitlar[3]!), 'istek, kimlik alındıktan sonra gitti');
  assert.equal(r.asama, 'uygulandi', r.ileti);
  assert.equal((await o.emniyet()).yetkili.acil_durdurma, 'basili');
  assert.ok(!o.durumlar.has('bagli'), 'soket hiç bağlanmadı');
});

test('kimlik hiç alınamazsa kısıtlayan istek GÖNDERİLEMEDİ diye kapanır; sunucuda hiçbir şey değişmez', async (t) => {
  const o = await soketsiz(t, () => 503);
  const r = await o.em.artir(ACIL_BAS); // `baslat` çağrılmadı: arka plan alımı yok, yalnız basışın denemeleri
  assert.equal(o.post('/istemciler'), KISITLAYAN_DENEME);
  assert.equal(o.post('/emniyet/degistir'), 0);
  assert.equal(r.asama, 'reddedildi');
  assert.equal(r.gonderildi_mi, false);
  assert.equal(r.hata_kodu, GONDERILEMEDI);
  const m = sonucMetni(r);
  assert.equal(m.baslik, 'GÖNDERİLEMEDİ');
  assert.match(m.ayrinti, /mesgul/);
  assert.doesNotMatch(`${m.baslik} ${m.ayrinti}`, /UYGULANDI|KUYRUKTA|GÖNDERİLDİ/);
  assert.equal((await o.emniyet()).yetkili.acil_durdurma, 'serbest');
});

test('soket hiç bağlanmamışken komut kataloğu HTTP ile gelir; yalnız tek adımlı daraltıcı komutlar seçilip gönderilebilir', async (t) => {
  const o = await soketsiz(t);
  o.baglanti.baslat();
  const l = await o.em.yerKomutlari();
  assert.ok('komutlar' in l, JSON.stringify(l));
  if (!('komutlar' in l)) return;
  assert.ok(!o.durumlar.has('bagli'), 'liste soket bağlanmadan alındı');
  semayaUy('a1_komut_listesi', { surum: '1.0', komutlar: l.komutlar }, 'komut listesi');
  const secilebilir = l.komutlar.filter((k) => EmniyetIstekleri.kopukkenGonderilebilir(k));
  // A3-K104: seçilebilenler tam olarak katalogda `daraltici` ve onaysız olanlar.
  assert.deepEqual(secilebilir.map((k) => k.ad).sort(), l.komutlar.filter((k) => k.sinif === 'daraltici' && !k.onay).map((k) => k.ad).sort());
  assert.ok(secilebilir.some((k) => k.ad === 'disarm'), 'silahsızlandırma seçilebilir');
  assert.ok(secilebilir.some((k) => k.ad === 'fc_disarm'));
  for (const k of l.komutlar.filter((x) => x.sinif !== 'daraltici')) {
    assert.equal(EmniyetIstekleri.kopukkenGonderilebilir(k), false, `${k.ad} (${k.sinif}) soket kopukken kapalı`);
  }
  assert.equal(EmniyetIstekleri.kopukkenGonderilebilir({ ad: 'x', sinif: 'daraltici', onay: true, parametreler: {}, sonuc: null, bilesik: false }), false, 'onay isteyen komut kapalı');
  // Daraltıcı gider; nötr ve genişletici gitmez, jeton da istenmez.
  const dr = await o.em.yerGonder('disarm', {});
  assert.equal(dr.gonderildi_mi, true);
  assert.equal(dr.asama, 'uygulandi', dr.ileti);
  const gd = o.istekler.find((i) => i.yontem === 'POST' && i.yol === '/yer_istasyonu/komut')!;
  assert.equal(gd.http, 202);
  semayaUy('istek_yer_istasyonu_komut', gd.govde, 'soket hiç bağlanmamışken daraltıcı komut');
  for (const yasak of ['onay', 'onay_jetonu', 'beklenen_emniyet_rev']) assert.equal((gd.govde as Record<string, unknown>)[yasak], undefined);
  const n = await o.em.yerGonder('mission_ctl', { action: 'PAUSE' });
  assert.equal(n.gonderildi_mi, false);
  assert.equal(n.hata_kodu, 'sunucuya_ulasilamadi');
  assert.ok('hata' in (await o.em.yerJetonIste('arm', {})), 'genişletici için jeton alınamaz');
  assert.equal((await o.em.yerGonder('arm', {}, true)).gonderildi_mi, false);
  assert.equal(o.post('/yer_istasyonu/komut'), 1);
  assert.equal(o.post('/yer_istasyonu/onay_jetonu'), 0);
});

test('sahte sunucu: aynı sınırda sonradan gelen kısıtlama önce uygulanır, gevşetme reddedilir', async () => {
  const o = await yeni();
  const j = await o.em.jetonIste(ACIL_KALDIR);
  assert.ok('jeton' in j);
  o.sunucu.test.komutlariTut(true);
  const gevsek = o.em.gevset(ACIL_KALDIR, true);
  await kosul(() => o.komutlar.kayitlar()[0]?.asama === 'kuyrukta', 3000, 'gevşetme kuyrukta');
  const kisit = o.em.artir(ACIL_BAS);
  await kosul(() => o.komutlar.kayitlar()[0]?.asama === 'kuyrukta', 3000, 'kısıtlama kuyrukta');
  o.sunucu.test.komutlariTut(false);
  assert.equal((await gevsek).hata_kodu, 'kisitlama_hakim');
  assert.equal((await kisit).asama, 'uygulandi');
  await kosul(() => o.acil() === 1, 3000, 'kısıtlayan değer kanalda');
});

test('sahte sunucu: nötr komut revizyonu artırmaz ve bayat run_id ile kabul edilmez', async () => {
  const o = await yeni();
  const l = await o.em.yerKomutlari();
  assert.ok('komutlar' in l);
  const once = await o.baglanti.http.istek<{ emniyet_rev: number }>('GET', '/emniyet');
  const r = await o.em.yerGonder('param_get', { param_id: 1 });
  assert.equal(r.asama, 'uygulandi', r.ileti);
  const sonra = await o.baglanti.http.istek<{ emniyet_rev: number }>('GET', '/emniyet');
  assert.equal(sonra.emniyet_rev, once.emniyet_rev);
  await assert.rejects(o.baglanti.http.komut('/yer_istasyonu/komut', {
    beklenen_run_id: '19990101-000000-000000', komut: 'param_get', parametreler: { param_id: 1 },
  }), (h: { kod?: string }) => h.kod === 'beklenen_durum_uyusmuyor');
});

test('hedefeKilitlen: yaw (-π, π] normalizasyonu, tüp ofseti ve sahte sunucuda guided_sp hizalaması', async () => {
  // 1. normalleYaw sınır ve sarmalama değerleri
  assert.equal(normalleYaw(0), 0);
  assert.equal(normalleYaw(-0), 0);
  assert.equal(normalleYaw(Math.PI), Math.PI);
  assert.equal(normalleYaw(-Math.PI), Math.PI, '-π → +π (exclusiveMinimum: -π)');
  assert.equal(normalleYaw(3 * Math.PI), Math.PI);
  assert.equal(normalleYaw(-3 * Math.PI), Math.PI);
  assert.ok(Math.abs(normalleYaw(2 * Math.PI)) < 1e-12);
  assert.ok(Math.abs(normalleYaw(-2 * Math.PI)) < 1e-12);
  assert.ok(Math.abs(normalleYaw(Math.PI / 2) - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(normalleYaw(-Math.PI / 2) + Math.PI / 2) < 1e-12);

  // 2. Tüp ofseti ve derinlik hesabı + hizalama eşikleri
  const pF1 = hedefKilitParametreleri({ n: 0, e: 0 }, { n: 10, e: 0, d: 3.2 }, 0);
  const pF2 = hedefKilitParametreleri({ n: 0, e: 0 }, { n: 10, e: 0, d: 3.2 }, 1);
  assert.deepEqual(pF1.posNe, [0, 0]);
  assert.ok(Math.abs(pF1.depth - 3.1) < 1e-9);
  assert.ok(pF1.yawRad < 0, 'f1 (+0,10 m sancak) için pruva hafif sola telafi edilir');
  assert.ok(pF2.yawRad > 0, 'f2 (-0,10 m iskele) için pruva hafif sağa telafi edilir');
  assert.ok(Math.abs(pF1.yawRad + pF2.yawRad) < 1e-12);
  // Çok yakın hedefte (<= 0,5 m) arcsin ofseti uygulanmaz; sığ hedefte derinlik >= 0,35 m
  const pYakin = hedefKilitParametreleri({ n: 0, e: 0 }, { n: -0.3, e: 0, d: 0.2 }, 0);
  assert.equal(pYakin.depth, 0.35);
  assert.equal(pYakin.yawRad, Math.PI, 'tam güneydeki hedefte yaw +π olur');

  assert.equal(hedefKilitHizalama({ n: 0, e: 0, d: 3.0, yon: 0 }, { n: 10, e: 0, d: 3.2 }).hazir, true);
  assert.equal(hedefKilitHizalama({ n: 0, e: 0, d: 3.0, yon: (6 * Math.PI) / 180 }, { n: 10, e: 0, d: 3.2 }).hazir, false, '6° sapma hazır değil');
  assert.equal(hedefKilitHizalama({ n: 0, e: 0, d: 2.5, yon: 0 }, { n: 10, e: 0, d: 3.2 }).hazir, false, '0,70 m derinlik farkı hazır değil');

  // 3. Sahte A3 sunucusu üzerinden uçtan uca guided_sp gönderimi ve araç yönelimi
  const o = await yeni();
  const l = await o.em.yerKomutlari();
  assert.ok('komutlar' in l);
  o.baglanti.abone('fizik/durum', () => {}, 10);
  await kosul(() => o.baglanti.son('fizik/durum') !== undefined, 3000, 'ilk fizik/durum çerçevesi');

  // Sonlu olmayan değerler yerel olarak engellenir (HTTP isteği gitmez)
  const gecersiz = await o.em.hedefeKilitlen([0, 0], Number.NaN, 0);
  assert.equal(gecersiz.asama, 'reddedildi');
  assert.equal(gecersiz.gonderildi_mi, false);
  assert.equal(o.post('/yer_istasyonu/komut'), 0);

  // -Math.PI ve negatif derinlik normalize edilerek şemadan geçer
  const sinir = await o.em.hedefeKilitlen([1, 2], -0.5, -Math.PI);
  assert.equal(sinir.asama, 'uygulandi', sinir.ileti);
  const sinirIstek = o.istekler.filter((i) => i.yol === '/yer_istasyonu/komut').at(-1)!;
  semayaUy('istek_yer_istasyonu_komut', sinirIstek.govde, 'guided_sp sınır isteği');
  const sp = (sinirIstek.govde as { komut: string; parametreler: { mask: string[]; vel_ned: number[]; depth: number; yaw: number } });
  assert.equal(sp.komut, 'guided_sp');
  assert.deepEqual(sp.parametreler.mask, ['VEL_NE', 'DEPTH', 'YAW']);
  assert.deepEqual(sp.parametreler.vel_ned, [0, 0, 0]);
  assert.equal(sp.parametreler.depth, 0);
  assert.equal(sp.parametreler.yaw, Math.PI, '-π sunucuya +π olarak gönderilir');

  // Sahte sunucudaki hedefe (6, 21, 3.2) kilitlen → sahte araç yumuşakça dönüp derinliğini ayarlar
  await o.komutlar.gonder('hiz', { carpan: 8 });
  const ilkFizik = o.baglanti.son('fizik/durum')!.yuk.govdeler.find((g) => g.tur === 0)!;
  const hedef = o.baglanti.son('fizik/durum')!.yuk.govdeler.find((g) => g.tur === 2)!;
  const kParam = hedefKilitParametreleri(
    { n: ilkFizik.p_n[0]!, e: ilkFizik.p_n[1]! },
    { n: hedef.p_n[0]!, e: hedef.p_n[1]!, d: hedef.p_n[2]! },
    0,
  );
  const kilit = await o.em.hedefeKilitlen(kParam.posNe, kParam.depth, kParam.yawRad);
  assert.equal(kilit.asama, 'uygulandi', kilit.ileti);

  await kosul(() => {
    const f = o.baglanti.son('fizik/durum');
    const a = f?.yuk.govdeler.find((g) => g.tur === 0);
    const h = f?.yuk.govdeler.find((g) => g.tur === 2);
    if (a === undefined || h === undefined) return false;
    const eu = euler(a.q_nb);
    if (eu === null) return false;
    return hedefKilitHizalama(
      { n: a.p_n[0]!, e: a.p_n[1]!, d: a.p_n[2]!, yon: eu.yon },
      { n: h.p_n[0]!, e: h.p_n[1]!, d: h.p_n[2]! },
    ).hazir;
  }, 6000, 'sahte araç guided_sp ile hedefe hizalandı (|kerteriz| ≤ 5°, |Δd| ≤ 0,45 m)');
});

test('W5-K53: kısayol, toplu eylem ve depolama yok; jeton yalnız bellekte (kaynak denetimi)', () => {
  const dosyalar = ['src/a3/emniyet-istek.ts', 'src/ortak/acil.ts', 'src/paneller/emniyet.ts'];
  for (const d of dosyalar) {
    const kaynak = readFileSync(d, 'utf8')
      .split('\n')
      .filter((satir) => !/^\s*(\/\/|\*|\/\*)/.test(satir)) // yorum satırlarını at
      .join('\n');
    assert.doesNotMatch(kaynak, /keydown|keyup|keypress|accesskey|addEventListener\(\s*'key/i, `${d}: klavye kısayolu yok`);
    assert.doesNotMatch(kaynak, /localStorage|sessionStorage|indexedDB|document\.cookie|history\.(push|replace)State|location\.(hash|search|href)\s*=/, `${d}: jeton depolamaya ya da adrese yazılmaz`);
    assert.doesNotMatch(kaynak, /\.checked\s*=\s*true|checked:\s*true|setAttribute\(\s*'checked'/, `${d}: onay kutusu önceden işaretli gelmez`);
    assert.doesNotMatch(kaynak, /\b(hepsini|tümünü|toplu)\b/i, `${d}: toplu eylem düğmesi yok`);
    assert.doesNotMatch(kaynak, /\b(confirm|alert|prompt)\s*\(/, `${d}: tarayıcı onay kutusu yok`);
  }
});
