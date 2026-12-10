// Sonar haritası saf hesaplarının birim testleri (DOM'suz).
// Açı birimi (grad, 400 grad = 2π rad) ve dönüş yönü (pruvadan saat yönünde / sancağa)
// `web/src/paneller/sonar.ts` (satır 162, 171-172) ve `katalog.ts` (satır 1231) ile aynıdır.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  goruntuSiddeti,
  KonumTamponu,
  nedHucreIndisi,
  ping360Menzil,
  ping360OrnekMenzili,
  ping360OrnekNed,
  SonarIzgara,
  tabanDerinligi,
  type IzgaraGeometri,
} from '../src/paneller/sonar-harita-hesap';

const IZGARA: IzgaraGeometri = {
  merkezKuzey: 0,
  merkezDogu: 0,
  hucreBoyuM: 0.25,
  satir: 480,
  sutun: 480,
};

function yakin(gercek: number, beklenen: number, pay = 1e-9): void {
  assert.ok(Math.abs(gercek - beklenen) <= pay, `beklenen ${beklenen} ± ${pay}, gelen ${gercek}`);
}

test('pruva kuzeye bakarken demet 0° → kuzeyde, demet 90° (100 grad, sancak) → doğuda', () => {
  // Aracı (0,125; 0,125) hücre merkezine koy: sınırda kayan nokta yuvarlaması olmaz.
  // Merkez hücre: satır = floor((60 - 0,125) / 0,25) = 239, sütun = floor((0,125 + 60) / 0,25) = 240.
  const aracN = 0.125;
  const aracE = 0.125;
  const pruvaKuzey = 0;

  // Demet 0° (0 grad): pruva doğrultusu = kuzey (+N). 10 m ilerisi 40 hücre kuzeyde (satır 199, sütun 240).
  const p0 = ping360OrnekNed(aracN, aracE, pruvaKuzey, 0, 9, 10, 10);
  yakin(p0.kuzey, aracN + 10);
  yakin(p0.dogu, aracE);
  const idx0 = nedHucreIndisi(p0.kuzey, p0.dogu, IZGARA);
  assert.equal(Math.floor(idx0 / IZGARA.sutun), 239 - 40);
  assert.equal(idx0 % IZGARA.sutun, 240);

  // Demet 90° (100 grad): sonar.ts:162, 171-172'de x = R + p·sin(t), y = R − p·cos(t) olduğundan
  // artan açı pruvadan saat yönünde (sancağa) döner. Pruva kuzeydeyken 90° demet doğuyu (+E) gösterir.
  const p90 = ping360OrnekNed(aracN, aracE, pruvaKuzey, 100, 9, 10, 10);
  yakin(p90.kuzey, aracN);
  yakin(p90.dogu, aracE + 10);
  const idx90 = nedHucreIndisi(p90.kuzey, p90.dogu, IZGARA);
  assert.equal(Math.floor(idx90 / IZGARA.sutun), 239);
  assert.equal(idx90 % IZGARA.sutun, 240 + 40);
});

test('pruva doğuya bakarken demet 0° → doğuda, demet 90° (100 grad, sancak) → güneyde', () => {
  const aracN = 0.125;
  const aracE = 0.125;
  const pruvaDogu = Math.PI / 2;

  // Demet 0° (0 grad): pruva doğrultusu = doğu (+E). 10 m ilerisi 40 hücre doğuda (satır 239, sütun 280).
  const p0 = ping360OrnekNed(aracN, aracE, pruvaDogu, 0, 9, 10, 10);
  yakin(p0.kuzey, aracN);
  yakin(p0.dogu, aracE + 10);
  const idx0 = nedHucreIndisi(p0.kuzey, p0.dogu, IZGARA);
  assert.equal(Math.floor(idx0 / IZGARA.sutun), 239);
  assert.equal(idx0 % IZGARA.sutun, 240 + 40);

  // Demet 90° (100 grad): doğuya bakan araçta sancak (saat yönünde +90°) güneydir (−N).
  // 10 m güney = satır 239 + 40 = 279, sütun 240.
  const p90 = ping360OrnekNed(aracN, aracE, pruvaDogu, 100, 9, 10, 10);
  yakin(p90.kuzey, aracN - 10);
  yakin(p90.dogu, aracE);
  const idx90 = nedHucreIndisi(p90.kuzey, p90.dogu, IZGARA);
  assert.equal(Math.floor(idx90 / IZGARA.sutun), 239 + 40);
  assert.equal(idx90 % IZGARA.sutun, 240);
});

test('ızgara dışı ve sonlu olmayan konumlar -1 döner', () => {
  assert.equal(nedHucreIndisi(60.01, 0, IZGARA), -1);
  assert.equal(nedHucreIndisi(-60.0, 0, IZGARA), -1);
  assert.equal(nedHucreIndisi(0, -60.01, IZGARA), -1);
  assert.equal(nedHucreIndisi(0, 60.0, IZGARA), -1);
  assert.equal(nedHucreIndisi(Number.NaN, 0, IZGARA), -1);
  assert.equal(nedHucreIndisi(0, Number.POSITIVE_INFINITY, IZGARA), -1);
});

test('en büyük ve ortalama birleştirme', () => {
  const iz = new SonarIzgara({ merkezKuzey: 0, merkezDogu: 0, hucreBoyuM: 1, satir: 20, sutun: 20 });
  // Araç (0,5; 0,5), pruva kuzey, 0 grad, 1 örnek, menzil 5 m → (5,5; 0,5) → satır 4, sütun 10 (indis 90).
  const hedefIndis = nedHucreIndisi(5.5, 0.5, iz.geometri);
  assert.equal(hedefIndis, 4 * 20 + 10);

  iz.satirBiriktir(0.5, 0.5, 0, 0, 5, new Uint8Array([40]));
  assert.equal(iz.hucreDegeri(hedefIndis, 'en_buyuk'), 40);
  assert.equal(iz.hucreDegeri(hedefIndis, 'ortalama'), 40);
  assert.equal(iz.doluHucreSayisi, 1);

  iz.satirBiriktir(0.5, 0.5, 0, 0, 5, new Uint8Array([100]));
  assert.equal(iz.hucreDegeri(hedefIndis, 'en_buyuk'), 100);
  yakin(iz.hucreDegeri(hedefIndis, 'ortalama'), 70);
  assert.equal(iz.doluHucreSayisi, 1);

  iz.satirBiriktir(0.5, 0.5, 0, 0, 5, new Uint8Array([70]));
  assert.equal(iz.hucreDegeri(hedefIndis, 'en_buyuk'), 100);
  yakin(iz.hucreDegeri(hedefIndis, 'ortalama'), 70);
  assert.equal(iz.eklenenSatir, 3);
  assert.equal(iz.hucreDegeri(0, 'en_buyuk'), -1);
  assert.equal(iz.hucreDegeri(0, 'ortalama'), -1);
});

test('boş (sıfır) satır haritayı değiştirmez; etkin satırdaki sıfır kutu en büyüğü korur', () => {
  const iz = new SonarIzgara({ merkezKuzey: 0, merkezDogu: 0, hucreBoyuM: 1, satir: 20, sutun: 20 });
  // n = 2, menzil = 3 m → r_0 = 1 m → (1,5; 0,5), r_1 = 3 m → (3,5; 0,5).
  const idx0 = nedHucreIndisi(1.5, 0.5, iz.geometri);
  const idx1 = nedHucreIndisi(3.5, 0.5, iz.geometri);
  assert.notEqual(idx0, idx1);

  iz.satirBiriktir(0.5, 0.5, 0, 0, 3, new Uint8Array([120, 200]));
  assert.equal(iz.eklenenSatir, 1);

  // Yüzeyde boş tarama: tümü sıfır satır ne en büyüğü ne ortalamayı değiştirir.
  const bosKirli = iz.satirBiriktir(0.5, 0.5, 0, 0, 3, new Uint8Array([0, 0]));
  assert.equal(bosKirli.degisen, 0);
  assert.equal(iz.eklenenSatir, 1);
  assert.equal(iz.hucreDegeri(idx0, 'en_buyuk'), 120);
  assert.equal(iz.hucreDegeri(idx0, 'ortalama'), 120);
  assert.equal(iz.hucreDegeri(idx1, 'en_buyuk'), 200);
  assert.equal(iz.hucreDegeri(idx1, 'ortalama'), 200);

  // Etkin sualtı satırında tek kutu sıfır (gölge): en büyük korunur, ortalama düşer.
  iz.satirBiriktir(0.5, 0.5, 0, 0, 3, new Uint8Array([0, 180]));
  assert.equal(iz.eklenenSatir, 2);
  assert.equal(iz.hucreDegeri(idx0, 'en_buyuk'), 120);
  yakin(iz.hucreDegeri(idx0, 'ortalama'), 60);
  assert.equal(iz.hucreDegeri(idx1, 'en_buyuk'), 200);
  yakin(iz.hucreDegeri(idx1, 'ortalama'), 190);
});

test('KonumTamponu zaman damgasına en yakın örneği seçer ve halka sarımında doğru çalışır', () => {
  const tampon = new KonumTamponu(4);
  assert.equal(tampon.enYakin(100n), null);

  tampon.ekle(100n, 1, 10, 2, 0.1);
  tampon.ekle(200n, 2, 20, 2.5, 0.2);
  tampon.ekle(300n, 3, 30, 3, 0.3);
  tampon.ekle(400n, 4, 40, 3.5, 0.4);
  assert.equal(tampon.boyut, 4);

  assert.equal(tampon.enYakin(200n)?.kuzey, 2);
  assert.equal(tampon.enYakin(230n)?.kuzey, 2);
  assert.equal(tampon.enYakin(260n)?.kuzey, 3);
  // Eşit uzaklıkta daha yeni örnek yeğlenir
  assert.equal(tampon.enYakin(250n)?.kuzey, 3);

  // Halka sarımı: 100n ve 200n ezilir, [300n, 400n, 500n, 600n] kalır
  tampon.ekle(500n, 5, 50, 4, 0.5);
  tampon.ekle(600n, 6, 60, 4.5, 0.6);
  assert.equal(tampon.boyut, 4);
  assert.equal(tampon.enYakin(100n)?.t_ns, 300n);
  assert.equal(tampon.enYakin(100n, 150n), null);
  assert.equal(tampon.enYakin(540n, 100n)?.t_ns, 500n);

  tampon.temizle();
  assert.equal(tampon.boyut, 0);
  assert.equal(tampon.enYakin(500n), null);
});

test('A3 §3.4 örnek menzili, Ping1D taban derinliği ve görüntü eşiği/kazancı', () => {
  const ayar = { n_ornek: 500, ornek_periyodu: 3241, ses_hizi_mps: 1481 };
  const rMax = ping360Menzil(ayar);
  assert.ok(rMax !== null);
  yakin(ping360OrnekMenzili(499, 500, rMax), rMax, 1e-12);
  yakin(ping360OrnekMenzili(0, 500, rMax), (1481 * 1 * 3241 * 25e-9) / 4, 1e-12);

  yakin(tabanDerinligi(3.0, 3.2)!, 6.2);
  assert.equal(tabanDerinligi(3.0, null), null);
  assert.equal(tabanDerinligi(3.0, -0.1), null);

  assert.equal(goruntuSiddeti(15, 20, 1), -1);
  assert.equal(goruntuSiddeti(20, 20, 1), 20);
  assert.equal(goruntuSiddeti(150, 0, 2), 255);
});
