// Ping1D eko şeridi (echogram) saf hesaplarının birim testleri (DOM'suz).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  akisBekleniyorMu,
  akisVeriYokDurumu,
  degerdenPiksele,
  EkoGecmisHalkasi,
  eksenCentikAdimi,
  eksenCentikleri,
  ekoSiddetUygula,
  ikiPingArasiKisaMi,
  KayanAzami,
  KISA_BOSLUK_UST_SINIR_S,
  kisaBoslukEsigiS,
  otomatikMenzilPenceresi,
  paletParlaklik,
  paletRgbaLut,
  paletRgbTablosu,
  pikseldenDegere,
  pikseldenSutuna,
  ping1dAkisDurumu,
  ping1dPencereIlerle,
  ping1dTabanGecerli,
  PingAralikOrtalamasi,
  profilOrnekIndisi,
  sagKenarIlerlet,
  satirBosMu,
  selaleDoldurmaAraligi,
  sutunGeriS,
  sutunMerkezX,
  tahminiProfilMenzili,
  VARSAYILAN_PROFIL_MENZIL_M,
  VARSAYILAN_SONAR_PALETI,
  veriBosluguOlcutu,
  zamanCentikAdimi,
  zamanSutunu,
  type EkoPaletAdi,
} from '../src/paneller/sonar-eko-hesap';

function yakin(gercek: number, beklenen: number, pay = 1e-9): void {
  assert.ok(Math.abs(gercek - beklenen) <= pay, `beklenen ${beklenen} ± ${pay}, gelen ${gercek}`);
}

test('eksen çentik adımı ve çentikleri "güzel" değerler üretir', () => {
  assert.equal(eksenCentikAdimi(2), 0.5);
  assert.equal(eksenCentikAdimi(5), 1);
  assert.equal(eksenCentikAdimi(10), 2);
  assert.equal(eksenCentikAdimi(20), 5);
  assert.equal(eksenCentikAdimi(50), 10);

  assert.deepEqual(eksenCentikleri(0, 5, 1), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(eksenCentikleri(0, 2, 0.5), [0, 0.5, 1, 1.5, 2]);
  assert.deepEqual(eksenCentikleri(0, 10, 2), [0, 2, 4, 6, 8, 10]);
  assert.deepEqual(eksenCentikleri(5, 5, 1), []);
  assert.deepEqual(eksenCentikleri(0, 10, 0), []);

  assert.equal(zamanCentikAdimi(30), 5);
  assert.equal(zamanCentikAdimi(60), 10);
  assert.equal(zamanCentikAdimi(120), 20);
  assert.equal(zamanCentikAdimi(300), 60);
});

test('otomatik menzil penceresi histerezisle sıçramasız büyür ve küçülür', () => {
  // İlk seçim: 2,0 m → 2,0 × 1,25 = 2,5 → en küçük kapsayan güzel adım 5 m.
  assert.equal(otomatikMenzilPenceresi(2.0, 0), 5);
  // 0 veya geçersiz gözlemde varsayılan 5 m.
  assert.equal(otomatikMenzilPenceresi(0, 0), 5);
  assert.equal(otomatikMenzilPenceresi(Number.NaN, 10), 10);

  // 5 m penceredeyken 4,3 m (≤ 5 × 0,88 = 4,4 m) büyüme tetiklemez.
  assert.equal(otomatikMenzilPenceresi(4.3, 5), 5);
  // 4,5 m (> 4,4 m) hemen 10 m'ye büyütür (4,5 × 1,25 = 5,625 → 10 m).
  assert.equal(otomatikMenzilPenceresi(4.5, 5), 10);

  // Histerezis ölü bandı: 10 m penceredeyken bir alt adım 5 m; küçülme eşiği 5 × 0,72 = 3,6 m.
  // 4,4 m, 4,0 m, 3,7 m değerlerinde 10 m'de sabit kalır (5 ↔ 10 sıçraması yok).
  assert.equal(otomatikMenzilPenceresi(4.4, 10), 10);
  assert.equal(otomatikMenzilPenceresi(4.0, 10), 10);
  assert.equal(otomatikMenzilPenceresi(3.7, 10), 10);

  // 3,5 m (< 3,6 m) olunca 5 m'ye daralır (3,5 × 1,25 = 4,375 → 5 m).
  assert.equal(otomatikMenzilPenceresi(3.5, 10), 5);

  // Üst sınır kırpması: 95 m → 100 m.
  assert.equal(otomatikMenzilPenceresi(95, 50), 100);
});

test('beş denizcilik sonar paletinin boyutu, RGBA uyumu, varsayılanı ve tekdüzelik özellikleri', () => {
  assert.equal(VARSAYILAN_SONAR_PALETI, 'kehribar');
  const paletler: readonly EkoPaletAdi[] = ['kehribar', 'derin_siyan', 'termal', 'iskandil', 'gri'];
  for (const ad of paletler) {
    const rgb = paletRgbTablosu(ad);
    const lut = paletRgbaLut(ad);
    assert.equal(rgb.length, 256);
    assert.equal(lut.length, 256);
    for (let i = 0; i < 256; i++) {
      const c = rgb[i]!;
      assert.ok(c.r >= 0 && c.r <= 255 && c.g >= 0 && c.g <= 255 && c.b >= 0 && c.b <= 255);
      const beklenen = ((255 << 24) | (c.b << 16) | (c.g << 8) | c.r) >>> 0;
      assert.equal(lut[i], beklenen);
    }
  }

  // İskandil uçları: koyu lacivert (mavi baskın, karanlık) → parlak kırmızı (kırmızı baskın).
  const isk = paletRgbTablosu('iskandil');
  assert.ok(isk[0]!.b > isk[0]!.r && paletParlaklik(isk[0]!) < 20);
  assert.ok(isk[255]!.r > 200 && isk[255]!.r > isk[255]!.g * 2 && isk[255]!.r > isk[255]!.b * 2);
  for (let i = 1; i <= 185; i++) {
    assert.ok(
      paletParlaklik(isk[i]!) >= paletParlaklik(isk[i - 1]!),
      `iskandil parlaklık i=${i} düştü`,
    );
  }
  for (let i = 1; i < 256; i++) {
    assert.ok(isk[i]!.r >= isk[i - 1]!.r, `iskandil R kanalı i=${i} düştü`);
  }

  // Kehribar, Derin Siyan, Termal ve Akustik Gri: zifiri gölgeden parlak tepeye tam tekdüze artan parlaklık.
  for (const ad of ['kehribar', 'derin_siyan', 'termal', 'gri'] as const) {
    const t = paletRgbTablosu(ad);
    assert.ok(paletParlaklik(t[0]!) < 15, `${ad}[0] çok parlak`);
    assert.ok(paletParlaklik(t[255]!) > 240, `${ad}[255] yeterince parlak değil`);
    for (let i = 1; i < 256; i++) {
      assert.ok(
        paletParlaklik(t[i]!) >= paletParlaklik(t[i - 1]!),
        `${ad} parlaklık i=${i} düştü`,
      );
    }
  }
});

test('veri boşluğu ölçütü: ping aralığı çarpanı, alt/üst sınırlar ve null durumu', () => {
  // Hiç veri gelmediyse yok = true.
  const ilk = veriBosluguOlcutu(null, 5000, 0);
  assert.equal(ilk.yok, true);
  assert.equal(ilk.gecenS, 0);

  // 20 Hz (50 ms aralık) → 4× = 200 ms, alt sınır 1500 ms geçerli.
  const taze = veriBosluguOlcutu(10_000, 11_200, 50);
  assert.equal(taze.yok, false);
  assert.equal(taze.esikMs, 1500);
  yakin(taze.gecenS, 1.2);

  const bos = veriBosluguOlcutu(10_000, 12_500, 50);
  assert.equal(bos.yok, true);
  yakin(bos.gecenS, 2.5);

  // Yavaş akış (600 ms aralık) → 4× = 2400 ms.
  assert.equal(veriBosluguOlcutu(10_000, 12_000, 600).yok, false);
  assert.equal(veriBosluguOlcutu(10_000, 12_500, 600).yok, true);

  // Çok yavaş akış (5000 ms aralık) → üst sınır 6000 ms ile kırpılır.
  const ust = veriBosluguOlcutu(10_000, 16_100, 5000);
  assert.equal(ust.esikMs, 6000);
  assert.equal(ust.yok, true);

  assert.equal(satirBosMu(new Uint8Array(0)), true);
  assert.equal(satirBosMu(new Uint8Array([0, 0, 0])), true);
  assert.equal(satirBosMu(new Uint8Array([0, 1, 0])), false);
});

test('menzil↔piksel dönüşümleri tersinirdir ve profil indisi sınırlarını korur', () => {
  const ustPx = 14;
  const yukPx = 220;
  for (const [ustM, altM] of [
    [0, 5],
    [0, 20],
    [2, 12],
  ] as const) {
    for (const m of [ustM, (ustM + altM) / 2, ustM + (altM - ustM) * 0.73, altM]) {
      const py = degerdenPiksele(m, ustM, altM, ustPx, yukPx);
      const geri = pikseldenDegere(py, ustM, altM, ustPx, yukPx);
      yakin(geri, m, 1e-12);
    }
  }
  assert.equal(Number.isNaN(degerdenPiksele(2, 5, 5, 0, 100)), true);
  assert.equal(Number.isNaN(pikseldenDegere(50, 0, 10, 0, 0)), true);

  // Profil indisi ve yardımcı kontroller
  assert.equal(profilOrnekIndisi(0, 10, 200), 0);
  assert.equal(profilOrnekIndisi(5, 10, 200), 100);
  assert.equal(profilOrnekIndisi(9.99, 10, 200), 199);
  assert.equal(profilOrnekIndisi(-0.1, 10, 200), -1);
  assert.equal(profilOrnekIndisi(10, 10, 200), -1);

  assert.equal(ekoSiddetUygula(15, 20, 1), -1);
  assert.equal(ekoSiddetUygula(20, 20, 1), 20);
  assert.equal(ekoSiddetUygula(160, 0, 2), 255);

  yakin(tahminiProfilMenzili(4, 5), 6);
  yakin(tahminiProfilMenzili(null, 7.5), 7.5);
  yakin(tahminiProfilMenzili(null, 0), 5);

  assert.equal(ping1dTabanGecerli(2.4, 1), true);
  assert.equal(ping1dTabanGecerli(2.4, 0), false);
  assert.equal(ping1dTabanGecerli(null, 1), false);
  assert.equal(ping1dTabanGecerli(-0.2, 1), false);
});

test('EkoGecmisHalkasi sarım, ikili arama ve pencere azamisi doğru çalışır', () => {
  const halka = new EkoGecmisHalkasi(4, 8);
  assert.equal(halka.boyut, 0);
  assert.equal(halka.enYakinDizin(1, 0.5), -1);

  halka.ekle(1.0, 2.0, 0.9, 1.0, 3.0, true, new Uint8Array([10, 20, 30]));
  halka.ekle(2.0, 2.5, 0.9, 1.5, 3.75, true, new Uint8Array([40, 50, 60]));
  halka.ekle(3.0, 3.0, 0.9, 2.0, 4.5, true, new Uint8Array([70, 80, 90]));
  halka.ekle(4.0, 4.0, 0.9, 2.5, 6.0, true, new Uint8Array([100, 110, 120]));
  // 5. ekleme 1,0 s kaydını ezer → [2, 3, 4, 5].
  halka.ekle(5.0, 3.2, 0.4, 3.0, 4.8, true, new Uint8Array([130, 140, 150]));
  assert.equal(halka.boyut, 4);

  const idx3 = halka.enYakinDizin(3.1, 0.5);
  assert.ok(idx3 >= 0);
  yakin(halka.zamanS[idx3]!, 3.0);
  assert.equal(halka.profiller[idx3 * halka.azamiOrnek + 1], 80);

  // Çok uzak zaman → -1.
  assert.equal(halka.enYakinDizin(1.0, 0.5), -1);

  // Menzil ve derinlik pencere azamisi
  yakin(halka.pencereAzamiM(2.5, 'menzil'), 4.0, 1e-5);
  // Derinlik: t=3 → 2+3=5, t=4 → 2,5+4=6,5, t=5 → 3+3,2=6,2 → azami 6,5
  yakin(halka.pencereAzamiM(2.5, 'derinlik'), 6.5, 1e-5);

  halka.temizle();
  assert.equal(halka.boyut, 0);
  assert.equal(halka.sonDizin(), -1);
});

test('Ping1D pencere izleme kuralı: ilk ping, önceki pingten gelen pencere ve geçersiz önceki ping', () => {
  // İlk ping: varsayılan 5,0 m ile örneklenir; 2,0 m taban tespiti sonraki pingi 3,0 m yapar.
  const p1 = ping1dPencereIlerle(VARSAYILAN_PROFIL_MENZIL_M, true, 2.0);
  yakin(p1.buPingPencereM, 5.0);
  yakin(p1.sonrakiPencereM, 3.0);

  // İkinci ping: birinci pingin 3,0 m penceresiyle alınır (kendi 4,0 m mesafesiyle değil).
  const p2 = ping1dPencereIlerle(p1.sonrakiPencereM, true, 4.0);
  yakin(p2.buPingPencereM, 3.0);
  yakin(p2.sonrakiPencereM, 6.0);

  // Geçersiz (yankısız) ping: bu ping önceki 6,0 m ile alınır; sonraki ping 2× genişleyerek 12,0 m olur.
  const p3 = ping1dPencereIlerle(p2.sonrakiPencereM, false, null);
  yakin(p3.buPingPencereM, 6.0);
  yakin(p3.sonrakiPencereM, 12.0);

  // Geçersiz başlangıç penceresi (0 / NaN) → varsayılan 5,0 m ile başlar, geçersiz sonuçta 10,0 m olur.
  const p0 = ping1dPencereIlerle(0, false, null);
  yakin(p0.buPingPencereM, 5.0);
  yakin(p0.sonrakiPencereM, 10.0);

  // Alt ve üst sınır kırpmaları (0,5 m ve 100 m; sonar_kumesi.cpp:72-73).
  const alt = ping1dPencereIlerle(5.0, true, 0.1);
  yakin(alt.sonrakiPencereM, 0.5);
  const ust = ping1dPencereIlerle(80.0, false, null);
  yakin(ust.buPingPencereM, 80.0);
  yakin(ust.sonrakiPencereM, 100.0);
});

test('VERİ YOK / TABAN YOK ölçütü: çalışma durumu × profil alımı × taban geçerliliği', () => {
  const KOSUYOR = 3;
  const DURAKLATILDI = 4;
  const BITTI = 5;
  const IZLEME = 8;

  // Akış beklentisi: yalnız bağlı + (koşuyor veya kayıtta oynatılıyor)
  assert.equal(akisBekleniyorMu(true, KOSUYOR, false, KOSUYOR, IZLEME), true);
  assert.equal(akisBekleniyorMu(true, DURAKLATILDI, false, KOSUYOR, IZLEME), false);
  assert.equal(akisBekleniyorMu(true, BITTI, false, KOSUYOR, IZLEME), false);
  assert.equal(akisBekleniyorMu(true, IZLEME, true, KOSUYOR, IZLEME), true);
  assert.equal(akisBekleniyorMu(true, IZLEME, false, KOSUYOR, IZLEME), false);
  assert.equal(akisBekleniyorMu(false, KOSUYOR, false, KOSUYOR, IZLEME), false);

  // 1) Koşuyor × profil geliyor × taban geçerli → rozet gizli
  const k1 = ping1dAkisDurumu({ akisBekleniyor: true, beklemeGecenMs: 200, gozlenenAralikMs: 50, profilGeldi: true, tabanGecerli: true });
  assert.equal(k1.rozet, 'gizli');
  assert.equal(k1.veriYok, false);
  assert.equal(k1.tabanYok, false);

  // 2) Koşuyor × profil geliyor × taban geçersiz → TABAN YOK (VERİ YOK değil)
  const k2 = ping1dAkisDurumu({ akisBekleniyor: true, beklemeGecenMs: 200, gozlenenAralikMs: 50, profilGeldi: true, tabanGecerli: false });
  assert.equal(k2.rozet, 'taban_yok');
  assert.equal(k2.veriYok, false);
  assert.equal(k2.tabanYok, true);

  // 3) Koşuyor × profil gelmiyor (eşik aşıldı) × taban geçerli/geçersiz → VERİ YOK
  const k3a = ping1dAkisDurumu({ akisBekleniyor: true, beklemeGecenMs: 2500, gozlenenAralikMs: 50, profilGeldi: true, tabanGecerli: true });
  assert.equal(k3a.rozet, 'veri_yok');
  assert.equal(k3a.veriYok, true);
  yakin(k3a.gecenS, 2.5);
  const k3b = ping1dAkisDurumu({ akisBekleniyor: true, beklemeGecenMs: 2500, gozlenenAralikMs: 50, profilGeldi: true, tabanGecerli: false });
  assert.equal(k3b.rozet, 'veri_yok');

  // 4) Duraklatıldı / bitti / kopuk (akisBekleniyor = false): tüm kombinasyonlarda rozet gizli
  for (const profilGeldi of [false, true]) {
    for (const tabanGecerli of [false, true]) {
      for (const beklemeGecenMs of [100, 10_000]) {
        const d = ping1dAkisDurumu({ akisBekleniyor: false, beklemeGecenMs, gozlenenAralikMs: 50, profilGeldi, tabanGecerli });
        assert.equal(d.rozet, 'gizli');
        assert.equal(d.veriYok, false);
        assert.equal(d.tabanYok, false);
      }
    }
  }

  // Ping360 ortak akış ölçütü: duraklatma/bitişte yok = false, koşarken eşik aşılınca true.
  assert.equal(akisVeriYokDurumu(false, 5000, 50).yok, false);
  assert.equal(akisVeriYokDurumu(true, 1000, 50).yok, false);
  assert.equal(akisVeriYokDurumu(true, 2000, 50).yok, true);
});

test('KayanAzami: sıralı ekleme, geç gelen ping ve pencereden çıkan azami', () => {
  const ka = new KayanAzami(16);
  assert.equal(ka.azami(), 0);

  // Sıralı ekleme
  ka.ekle(10.0, 5.0, 5.0);
  ka.ekle(12.0, 3.0, 7.0);
  yakin(ka.azami(), 5.0);

  // Geç gelen ping (daha büyük): 11,0 s'de 8,0 m → yeni azami 8,0 m olur.
  ka.ekle(11.0, 8.0, 7.0);
  yakin(ka.azami(), 8.0);

  // Geç gelen ama gölgede kalan ping (11,5 s'de 2,0 m < 12,0 s'deki 3,0 m) → kuyruğu bozmaz.
  ka.ekle(11.5, 2.0, 7.0);
  yakin(ka.azami(), 8.0);

  // Geç gelen orta değer (11,2 s'de 4,5 m: 8,0'dan küçük ama 3,0'dan büyük).
  ka.ekle(11.2, 4.5, 7.0);
  yakin(ka.azami(), 8.0);

  // Pencereden çıkan azami: 11,0 s çıkınca 11,2 s'deki 4,5 m öne çıkar; 11,2 s çıkınca 3,0 m kalır.
  ka.kirp(11.1);
  yakin(ka.azami(), 4.5);
  ka.kirp(11.5);
  yakin(ka.azami(), 3.0);
  ka.kirp(12.5);
  assert.equal(ka.azami(), 0);
  assert.equal(ka.boyut, 0);

  // Pencere dışına düşmüş geç ping eklenmez.
  ka.ekle(20.0, 4.0, 15.0);
  ka.ekle(10.0, 99.0, 15.0);
  yakin(ka.azami(), 4.0);
});

test('zaman↔sütun eşlemesi çizim ve imleç için aynıdır ve sağ kenar gerilemez', () => {
  const pencereS = 60;
  const selaleGenSutun = 900;
  const plotSol = 54;
  const plotGen = 720;

  // Sağ kenar tek yönde ilerler: 100,2 s → 100,1 s geç ping sağ kenarı geriye almaz. (Zamanlar pencereden
  // (60 s) büyük seçilir: aşağıdaki "pencere dışı" sütun numarası negatif olmasın; negatif sütun geçersiz
  // girdidir ve `gecGeldi` taşımaz.)
  const col102 = zamanSutunu(100.2, pencereS, selaleGenSutun);
  const col101 = zamanSutunu(100.1, pencereS, selaleGenSutun);
  assert.ok(col101 < col102);

  const a1 = sagKenarIlerlet(-1, col102, selaleGenSutun);
  assert.equal(a1.yeniSagSutunNo, col102);
  assert.equal(a1.gecGeldi, false);

  const a2 = sagKenarIlerlet(a1.yeniSagSutunNo, col101, selaleGenSutun);
  assert.equal(a2.yeniSagSutunNo, col102); // sağ kenar gerilemedi
  assert.equal(a2.gecGeldi, true);
  assert.equal(a2.gorunur, true);
  assert.equal(a2.pencereAsti, false);

  // Pencere dışındaki çok eski ping görünür değildir ve sağ kenarı değiştirmez.
  const cokEski = col102 - selaleGenSutun;
  const a3 = sagKenarIlerlet(col102, cokEski, selaleGenSutun);
  assert.equal(a3.yeniSagSutunNo, col102);
  assert.equal(a3.gecGeldi, true);
  assert.equal(a3.gorunur, false);

  // Çizim (sutunMerkezX) ile imleç (pikseldenSutuna) birebir aynı sütunu verir.
  const sagSutun = col102;
  const solSutun = sagSutun - selaleGenSutun + 1;
  for (const col of [solSutun, solSutun + 17, sagSutun - 120, col101, sagSutun]) {
    const px = sutunMerkezX(col, sagSutun, selaleGenSutun, plotSol, plotGen);
    assert.equal(pikseldenSutuna(px, sagSutun, selaleGenSutun, plotSol, plotGen), col);
  }
  // Sağ kenardaki sütun 0 s geri, sol sütun ≈ 60 s geri.
  yakin(sutunGeriS(sagSutun, sagSutun, pencereS, selaleGenSutun), 0);
  yakin(sutunGeriS(solSutun, sagSutun, pencereS, selaleGenSutun), ((selaleGenSutun - 1) / selaleGenSutun) * pencereS);
  // Plot alanı dışı piksel → -1.
  assert.equal(pikseldenSutuna(plotSol - 1, sagSutun, selaleGenSutun, plotSol, plotGen), -1);
  assert.equal(pikseldenSutuna(plotSol + plotGen + 1, sagSutun, selaleGenSutun, plotSol, plotGen), -1);

  // EkoGecmisHalkasi kopyala (Dondur anlık görüntüsü): kaynak değişince kopya etkilenmez.
  const kaynak = new EkoGecmisHalkasi(4, 8);
  const kopya = new EkoGecmisHalkasi(4, 8);
  kaynak.ekle(1.0, 2.0, 0.9, 1.0, 5.0, true, new Uint8Array([11, 22, 33]));
  kopya.kopyala(kaynak);
  kaynak.ekle(2.0, 4.0, 0.9, 1.5, 3.0, true, new Uint8Array([44, 55, 66]));
  assert.equal(kopya.boyut, 1);
  assert.equal(kaynak.boyut, 2);
  assert.equal(kopya.profiller[1], 22);
});

test('şelale kısa boşluk ölçütü ve doldurulacak sütun aralığı', () => {
  const dtSutun60 = 60 / 900; // 0,06667 s (60 s pencere, 900 sütun)

  // 1) Kısa boşluk eşiği: min(1 s, max(3 × ortalama ping aralığı, 2 × sütun süresi))
  // 10 Hz (0,10 s) → max(0,30, 0,1333) = 0,30 s
  yakin(kisaBoslukEsigiS(0.1, dtSutun60), 0.3);
  assert.equal(ikiPingArasiKisaMi(0.25, 0.1, dtSutun60), true);
  assert.equal(ikiPingArasiKisaMi(0.3, 0.1, dtSutun60), true);
  assert.equal(ikiPingArasiKisaMi(0.31, 0.1, dtSutun60), false);

  // 25 Hz (0,04 s) → 3×0,04 = 0,12 s < 2×sütun (0,1333 s) → sütun terimi baskın
  yakin(kisaBoslukEsigiS(0.04, dtSutun60), 2 * dtSutun60);
  assert.equal(ikiPingArasiKisaMi(0.13, 0.04, dtSutun60), true);
  assert.equal(ikiPingArasiKisaMi(0.15, 0.04, dtSutun60), false);

  // Yavaş akış (2 Hz → 0,50 s) → 3×0,50 = 1,50 s → 1,0 s üst sınırı ile kırpılır
  yakin(kisaBoslukEsigiS(0.5, dtSutun60), KISA_BOSLUK_UST_SINIR_S);
  assert.equal(ikiPingArasiKisaMi(1.0, 0.5, dtSutun60), true);
  assert.equal(ikiPingArasiKisaMi(1.05, 0.5, dtSutun60), false);

  // Bilinmeyen ortalama (0) → 2 × sütun süresi; negatif veya NaN süre daima false
  yakin(kisaBoslukEsigiS(0, dtSutun60), 2 * dtSutun60);
  assert.equal(ikiPingArasiKisaMi(-0.05, 0.1, dtSutun60), false);
  assert.equal(ikiPingArasiKisaMi(Number.NaN, 0.1, dtSutun60), false);

  // 2) İlk ping → doldurma yok, yalnız kendi sütunu
  const ilk = selaleDoldurmaAraligi(-1, Number.NaN, 150, 10.0, 0.1, dtSutun60);
  assert.equal(ilk.basSutunNo, 150);
  assert.equal(ilk.sonSutunNo, 150);
  assert.equal(ilk.dolduruldu, false);

  // 3) Aralık = 1 sütun → doldurma yok
  const bitisik = selaleDoldurmaAraligi(150, 10.0, 151, 10.07, 0.1, dtSutun60);
  assert.equal(bitisik.basSutunNo, 151);
  assert.equal(bitisik.sonSutunNo, 151);
  assert.equal(bitisik.dolduruldu, false);
  assert.equal(bitisik.kisaBosluk, true);

  // 4) Aynı sütun (uzun pencere: sütun süresi > ping aralığı) → doldurma yok
  const dtSutun300 = 300 / 900;
  const ayni = selaleDoldurmaAraligi(30, 10.0, 30, 10.1, 0.1, dtSutun300);
  assert.equal(ayni.basSutunNo, 30);
  assert.equal(ayni.sonSutunNo, 30);
  assert.equal(ayni.dolduruldu, false);

  // 5) 2–3 sütun kısa süre → aradaki boş sütunlar yeni ping ile doldurulur
  const ikiSutun = selaleDoldurmaAraligi(150, 10.0, 152, 10.14, 0.1, dtSutun60);
  assert.equal(ikiSutun.basSutunNo, 151);
  assert.equal(ikiSutun.sonSutunNo, 152);
  assert.equal(ikiSutun.dolduruldu, true);
  assert.equal(ikiSutun.kisaBosluk, true);

  const ucSutun = selaleDoldurmaAraligi(150, 10.0, 153, 10.22, 0.1, dtSutun60);
  assert.equal(ucSutun.basSutunNo, 151);
  assert.equal(ucSutun.sonSutunNo, 153);
  assert.equal(ucSutun.dolduruldu, true);

  // Sol pencere kırpması: önceki sütun pencere dışındaysa doldurma enSolSutunNo ile başlar
  const kirpili = selaleDoldurmaAraligi(99, 6.6, 102, 6.8, 0.1, dtSutun60, 101);
  assert.equal(kirpili.basSutunNo, 101);
  assert.equal(kirpili.sonSutunNo, 102);
  assert.equal(kirpili.dolduruldu, true);

  // 6) Uzun süre (gerçek veri kesintisi: > eşik) → doldurma yok, boşluk korunur
  const uzun = selaleDoldurmaAraligi(150, 10.0, 170, 11.35, 0.1, dtSutun60);
  assert.equal(uzun.basSutunNo, 170);
  assert.equal(uzun.sonSutunNo, 170);
  assert.equal(uzun.dolduruldu, false);
  assert.equal(uzun.kisaBosluk, false);

  // Orta uzunlukta kesinti (0,50 s > 0,30 s eşiği) → doldurma yok
  const ortaKesinti = selaleDoldurmaAraligi(150, 10.0, 158, 10.5, 0.1, dtSutun60);
  assert.equal(ortaKesinti.basSutunNo, 158);
  assert.equal(ortaKesinti.sonSutunNo, 158);
  assert.equal(ortaKesinti.dolduruldu, false);
  assert.equal(ortaKesinti.kisaBosluk, false);

  // 7) Geç gelen ping (eski sütun veya eski zaman) → yalnız kendi sütunu, doldurma yok
  const gecSutun = selaleDoldurmaAraligi(152, 10.14, 151, 10.07, 0.1, dtSutun60);
  assert.equal(gecSutun.basSutunNo, 151);
  assert.equal(gecSutun.sonSutunNo, 151);
  assert.equal(gecSutun.dolduruldu, false);
  assert.equal(gecSutun.kisaBosluk, false);

  // Aynı sütuna düşen ama daha eski zamanlı geç ping → yalnız kendi sütunu
  const gecAyni = selaleDoldurmaAraligi(152, 10.14, 152, 10.135, 0.1, dtSutun60);
  assert.equal(gecAyni.basSutunNo, 152);
  assert.equal(gecAyni.sonSutunNo, 152);
  assert.equal(gecAyni.dolduruldu, false);
  assert.equal(gecAyni.kisaBosluk, false);

  // 8) PingAralikOrtalamasi: kayan ortalama, uzun kesintileri dışlama ve sarım
  const ort = new PingAralikOrtalamasi(4);
  assert.equal(ort.boyut, 0);
  assert.equal(ort.ortalamaS(), 0);
  ort.ekle(0.1);
  ort.ekle(0.1);
  ort.ekle(0.2);
  // Geçersiz / uzun kesintiler (> 1,0 s) ortalamayı bozmaz
  ort.ekle(0);
  ort.ekle(-0.2);
  ort.ekle(Number.NaN);
  ort.ekle(2.5);
  assert.equal(ort.boyut, 3);
  yakin(ort.ortalamaS(), (0.1 + 0.1 + 0.2) / 3);
  ort.ekle(0.2);
  ort.ekle(0.2);
  ort.ekle(0.2);
  yakin(ort.ortalamaS(), 0.2);
  const ortKopya = new PingAralikOrtalamasi(4);
  ortKopya.kopyala(ort);
  ort.temizle();
  assert.equal(ort.boyut, 0);
  assert.equal(ort.ortalamaS(), 0);
  yakin(ortKopya.ortalamaS(), 0.2);
});
