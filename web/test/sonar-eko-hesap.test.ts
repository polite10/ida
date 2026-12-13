// Ping1D eko şeridi (echogram) saf hesaplarının birim testleri (DOM'suz).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  degerdenPiksele,
  EkoGecmisHalkasi,
  eksenCentikAdimi,
  eksenCentikleri,
  ekoSiddetUygula,
  otomatikMenzilPenceresi,
  paletParlaklik,
  paletRgbaLut,
  paletRgbTablosu,
  pikseldenDegere,
  ping1dTabanGecerli,
  profilOrnekIndisi,
  satirBosMu,
  tahminiProfilMenzili,
  veriBosluguOlcutu,
  zamanCentikAdimi,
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

test('üç renk paletinin boyutu, uç renkleri, RGBA uyumu ve tekdüzelik özellikleri', () => {
  const paletler: readonly EkoPaletAdi[] = ['iskandil', 'kehribar', 'gri'];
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
  // İskandil: koyu lacivertten sarıya (0..185) tekdüze artan parlaklık; tüm aralıkta tekdüze artan R kanalı.
  for (let i = 1; i <= 185; i++) {
    assert.ok(
      paletParlaklik(isk[i]!) >= paletParlaklik(isk[i - 1]!),
      `iskandil parlaklık i=${i} düştü`,
    );
  }
  for (let i = 1; i < 256; i++) {
    assert.ok(isk[i]!.r >= isk[i - 1]!.r, `iskandil R kanalı i=${i} düştü`);
  }

  // Kehribar ve Gri: koyu uçtan beyaza tam aralıkta tekdüze artan parlaklık.
  for (const ad of ['kehribar', 'gri'] as const) {
    const t = paletRgbTablosu(ad);
    assert.ok(paletParlaklik(t[0]!) < 15);
    assert.ok(paletParlaklik(t[255]!) > 245);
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
