// Sonar haritası saf hesaplarının birim testleri (DOM'suz).
// Açı birimi (grad, 400 grad = 2π rad) ve dönüş yönü (pruvadan saat yönünde / sancağa)
// `web/src/paneller/sonar.ts` (satır 162, 171-172) ve `katalog.ts` (satır 1231) ile aynıdır.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AZAMI_ESLEME_YASI_NS,
  gorevTaramaDesenleri,
  goruntuSiddeti,
  KonumTamponu,
  nedHucreIndisi,
  ping1dTabanNoktasi3b,
  Ping360BeklemeKuyrugu,
  ping360Menzil,
  ping360OrnekMenzili,
  ping360OrnekNed,
  ping360OrnekNed3b,
  senaryodanSonarMontajlari,
  SonarIzgara,
  tabanDerinligi,
  VARSAYILAN_PING1D_MONTAJ,
  VARSAYILAN_PING360_MONTAJ,
  yondenKuaterniyon,
  type IzgaraGeometri,
  type KonumCikti,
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

test('bekleme kuyruğu sonraki konum örneği gelince önceki ve sonrakinden en yakınını seçer', () => {
  const konum = new KonumTamponu(16);
  const kuyruk = new Ping360BeklemeKuyrugu(8, 16, 120);
  const secilenler: { t_ns: bigint; kuzey: number; aci: number }[] = [];
  const isleyici = (poz: Readonly<KonumCikti>, aciGrad: number): void => {
    secilenler.push({ t_ns: poz.t_ns, kuzey: poz.kuzey, aci: aciGrad });
  };

  konum.ekle(9_930_000_000n, 1, 0, 2, 0);
  konum.ekle(9_970_000_000n, 2, 0, 2, 0);

  // 10,000 s satırı: henüz sonraki konum gelmedi, erken eşlenmemeli.
  kuyruk.ekle(10_000_000_000n, 50, 10, new Uint8Array([150]), 1000);
  assert.equal(kuyruk.bosalt(konum, 1000, isleyici), 0);
  assert.equal(kuyruk.boyut, 1);
  assert.equal(secilenler.length, 0);

  // 10,010 s konumu gelince 9,970 s (30 ms) yerine 10,010 s (10 ms) seçilir.
  konum.ekle(10_010_000_000n, 3, 0, 2, 0);
  assert.equal(kuyruk.bosalt(konum, 1010, isleyici), 1);
  assert.equal(kuyruk.boyut, 0);
  assert.equal(kuyruk.eslenemeyen, 0);
  assert.equal(secilenler.length, 1);
  assert.equal(secilenler[0]!.t_ns, 10_010_000_000n);
  assert.equal(secilenler[0]!.kuzey, 3);
  assert.equal(secilenler[0]!.aci, 50);

  // Önceki örneğin daha yakın olduğu durum: 10,020 s satırı → 10,010 s (10 ms) vs 10,050 s (30 ms).
  kuyruk.ekle(10_020_000_000n, 60, 10, new Uint8Array([120]), 1020);
  assert.equal(kuyruk.bosalt(konum, 1020, isleyici), 0);
  konum.ekle(10_050_000_000n, 4, 0, 2, 0);
  assert.equal(kuyruk.bosalt(konum, 1050, isleyici), 1);
  assert.equal(secilenler.length, 2);
  assert.equal(secilenler[1]!.t_ns, 10_010_000_000n);
  assert.equal(secilenler[1]!.kuzey, 3);
});

test('yaş sınırı dışındaki satır işlenmez ve eslenemeyen sayacında sayılır', () => {
  // 25 Hz konum akışı (40 ms aralık) → gözlenen yaş sınırı = 3 × 40 ms = 120 ms.
  const konum = new KonumTamponu(16);
  const kuyruk = new Ping360BeklemeKuyrugu(8, 16, 120);
  let islenen = 0;
  const isleyici = (): void => {
    islenen++;
  };

  konum.ekle(1_000_000_000n, 1, 0, 2, 0);
  konum.ekle(1_040_000_000n, 2, 0, 2, 0);
  konum.ekle(1_080_000_000n, 3, 0, 2, 0);
  assert.equal(konum.gozlenenAralikNs(), 40_000_000);
  assert.equal(konum.eslemeYasSiniriNs(), 120_000_000);

  // Konum akışı kesildi; 220 ms sonraki satır bekleme sınırı dolunca reddedilir.
  kuyruk.ekle(1_300_000_000n, 0, 10, new Uint8Array([100]), 1000);
  assert.equal(kuyruk.bosalt(konum, 1050, isleyici), 0);
  assert.equal(kuyruk.boyut, 1);
  assert.equal(kuyruk.eslenemeyen, 0);

  assert.equal(kuyruk.bosalt(konum, 1120, isleyici), 0);
  assert.equal(kuyruk.boyut, 0);
  assert.equal(islenen, 0);
  assert.equal(kuyruk.eslenemeyen, 1);

  // Yavaş konum akışı (300 ms aralık): yaş sınırı 0,5 s üst sınırıyla kırpılır.
  const yavas = new KonumTamponu(16);
  const yavasKuyruk = new Ping360BeklemeKuyrugu(8, 16, 120);
  yavas.ekle(1_000_000_000n, 1, 0, 2, 0);
  yavas.ekle(1_300_000_000n, 2, 0, 2, 0);
  yavas.ekle(1_600_000_000n, 3, 0, 2, 0);
  assert.equal(yavas.eslemeYasSiniriNs(), AZAMI_ESLEME_YASI_NS);

  // 600 ms uzaktaki satır 0,5 s üst sınırının dışında kalır.
  yavasKuyruk.ekle(2_200_000_000n, 0, 10, new Uint8Array([100]), 2000);
  assert.equal(yavasKuyruk.bosalt(yavas, 2120, isleyici), 0);
  assert.equal(islenen, 0);
  assert.equal(yavasKuyruk.eslenemeyen, 1);
});

test('bekleme kuyruğu taşınca en eski satır düşer ve eslenemeyen sayacına yazılır', () => {
  const konum = new KonumTamponu(16);
  const kuyruk = new Ping360BeklemeKuyrugu(3, 16, 120);
  const acilar: number[] = [];
  const isleyici = (_poz: Readonly<KonumCikti>, aciGrad: number): void => {
    acilar.push(aciGrad);
  };

  kuyruk.ekle(100_000_000n, 10, 10, new Uint8Array([80]), 1000);
  kuyruk.ekle(120_000_000n, 20, 10, new Uint8Array([80]), 1001);
  kuyruk.ekle(140_000_000n, 30, 10, new Uint8Array([80]), 1002);
  assert.equal(kuyruk.boyut, 3);
  assert.equal(kuyruk.eslenemeyen, 0);
  assert.equal(kuyruk.tasan, 0);

  // 4. ve 5. satır: en eski iki satır (10 ve 20 grad) düşer.
  kuyruk.ekle(160_000_000n, 40, 10, new Uint8Array([80]), 1003);
  kuyruk.ekle(180_000_000n, 50, 10, new Uint8Array([80]), 1004);
  assert.equal(kuyruk.boyut, 3);
  assert.equal(kuyruk.eslenemeyen, 2);
  assert.equal(kuyruk.tasan, 2);

  konum.ekle(140_000_000n, 1, 0, 2, 0);
  konum.ekle(160_000_000n, 2, 0, 2, 0);
  konum.ekle(180_000_000n, 3, 0, 2, 0);
  konum.ekle(200_000_000n, 4, 0, 2, 0);
  assert.equal(kuyruk.bosalt(konum, 1010, isleyici), 3);
  assert.equal(kuyruk.boyut, 0);
  assert.equal(kuyruk.eslenemeyen, 2);
  assert.deepEqual(acilar, [30, 40, 50]);
});

test('geçersiz kestirim tampona girmez; geçersizlik sürerken satırlar eski geçerli pozla işlenmez', () => {
  const konum = new KonumTamponu(16);
  const kuyruk = new Ping360BeklemeKuyrugu(8, 16, 120);
  const islenenKuzey: number[] = [];
  const isleyici = (poz: Readonly<KonumCikti>): void => {
    islenenKuzey.push(poz.kuzey);
  };

  konum.ekle(1_000_000_000n, 1, 0, 2, 0);
  konum.ekle(1_040_000_000n, 2, 0, 2, 0);
  assert.equal(konum.boyut, 2);

  // `kestirim_gecerli = 0` anı: tampona örnek girmez, geçersizlik penceresi açılır.
  konum.gecersizIsaretle(1_080_000_000n);
  assert.equal(konum.boyut, 2);
  assert.equal(konum.gecersizAraliktaMiNs(1_090_000_000n), true);

  // Eski geçerli 1,040 s konumundan yalnızca 50 ms sonra (yaş sınırı 120 ms içinde) olmasına karşın
  // geçersizlik sürerken gelen satır işlenmez ve sayılır.
  kuyruk.ekle(1_090_000_000n, 0, 10, new Uint8Array([200]), 1000);
  assert.equal(kuyruk.bosalt(konum, 1000, isleyici), 0);
  assert.equal(kuyruk.boyut, 0);
  assert.equal(kuyruk.eslenemeyen, 1);
  assert.equal(konum.enYakin(1_090_000_000n), null);

  // Kestirim yeniden geçerli olur: 1,160 s.
  konum.ekle(1_160_000_000n, 5, 0, 2, 0);
  assert.equal(konum.boyut, 3);
  // Geçersizlik penceresi [1,080; 1,160) hâlâ reddedilir.
  assert.equal(konum.enYakin(1_100_000_000n), null);
  // Yeni geçerli örnek sonrası normal işlenir.
  kuyruk.ekle(1_170_000_000n, 0, 10, new Uint8Array([200]), 1100);
  konum.ekle(1_200_000_000n, 6, 0, 2, 0);
  assert.equal(kuyruk.bosalt(konum, 1120, isleyici), 1);
  assert.deepEqual(islenenKuzey, [5]);
});

test('sıfırlama (temizle) sonrası konum tamponu ve bekleme kuyruğu tamamen boşalır', () => {
  const konum = new KonumTamponu(8);
  const kuyruk = new Ping360BeklemeKuyrugu(2, 16, 120);

  konum.ekle(1_000_000_000n, 1, 2, 3, 0.1);
  konum.ekle(1_040_000_000n, 2, 3, 3, 0.2);
  konum.gecersizIsaretle(1_080_000_000n);
  kuyruk.ekle(1_000_000_000n, 0, 10, new Uint8Array([50]), 100);
  kuyruk.ekle(1_010_000_000n, 1, 10, new Uint8Array([50]), 101);
  kuyruk.ekle(1_020_000_000n, 2, 10, new Uint8Array([50]), 102);
  assert.equal(kuyruk.boyut, 2);
  assert.equal(kuyruk.eslenemeyen, 1);

  konum.temizle();
  kuyruk.temizle();

  assert.equal(konum.boyut, 0);
  assert.equal(konum.gozlenenAralikNs(), 0);
  assert.equal(konum.enYakin(1_040_000_000n), null);
  assert.equal(konum.gecersizAraliktaMiNs(1_090_000_000n), false);
  assert.equal(kuyruk.boyut, 0);
  assert.equal(kuyruk.eslenemeyen, 0);
  assert.equal(kuyruk.tasan, 0);
});

test('KonumTamponu ikili arama sınır durumları (boş, tek örnek, tam eşit, aralık dışı, büyük zaman damgası)', () => {
  const tampon = new KonumTamponu(4);
  const cikti: KonumCikti = { t_ns: 0n, kuzey: 0, dogu: 0, derinlik: 0, pruvaRad: 0, farkNs: 0 };

  // Boş tampon
  assert.equal(tampon.enYakin(0n), null);
  assert.equal(tampon.enYakinYaz(0n, 1_000_000, cikti), false);

  // Büyük 64-bit başlangıç zamanı (~1e18 ns; doğrudan Number'a çevrilseydi hassasiyet kaybolurdu)
  const taban = 1_700_000_000_000_000_000n;

  // Tek örnek: tam eşit ve sol/sağ aralık dışı
  tampon.ekle(taban, 10, 20, 3, 0.5);
  assert.equal(tampon.enYakinYaz(taban, 100, cikti), true);
  assert.equal(cikti.t_ns, taban);
  assert.equal(cikti.kuzey, 10);
  assert.equal(cikti.farkNs, 0);

  assert.equal(tampon.enYakinYaz(taban - 50n, 100, cikti), true);
  assert.equal(cikti.farkNs, 50);
  assert.equal(tampon.enYakinYaz(taban - 50n, 40, cikti), false);

  assert.equal(tampon.enYakinYaz(taban + 50n, 100, cikti), true);
  assert.equal(cikti.farkNs, 50);
  assert.equal(tampon.enYakinYaz(taban + 50n, 40, cikti), false);

  // Çoklu örnek ve halka sarımı
  tampon.ekle(taban + 100n, 11, 21, 3, 0.6);
  tampon.ekle(taban + 200n, 12, 22, 3, 0.7);
  tampon.ekle(taban + 300n, 13, 23, 3, 0.8);
  tampon.ekle(taban + 400n, 14, 24, 3, 0.9); // taban ezildi: [+100, +200, +300, +400]

  // Tam eşit zamanlar (sol kenar, orta, sağ kenar)
  assert.equal(tampon.enYakinYaz(taban + 100n, 10, cikti), true);
  assert.equal(cikti.kuzey, 11);
  assert.equal(cikti.farkNs, 0);
  assert.equal(tampon.enYakinYaz(taban + 300n, 10, cikti), true);
  assert.equal(cikti.kuzey, 13);
  assert.equal(cikti.farkNs, 0);
  assert.equal(tampon.enYakinYaz(taban + 400n, 10, cikti), true);
  assert.equal(cikti.kuzey, 14);
  assert.equal(cikti.farkNs, 0);

  // Aralık dışı sol ve sağ
  assert.equal(tampon.enYakinYaz(taban + 20n, 100, cikti), true);
  assert.equal(cikti.t_ns, taban + 100n);
  assert.equal(cikti.farkNs, 80);
  assert.equal(tampon.enYakinYaz(taban + 20n, 50, cikti), false);

  assert.equal(tampon.enYakinYaz(taban + 480n, 100, cikti), true);
  assert.equal(cikti.t_ns, taban + 400n);
  assert.equal(cikti.farkNs, 80);
  assert.equal(tampon.enYakinYaz(taban + 480n, 50, cikti), false);

  // Eşit uzaklıkta daha yeni örnek
  assert.equal(tampon.enYakinYaz(taban + 250n, 100, cikti), true);
  assert.equal(cikti.t_ns, taban + 300n);
  assert.equal(cikti.farkNs, 50);

  // Aynı zaman damgalı yinelenen örnekler: en yeni (son eklenen) yeğlenir
  const ayni = new KonumTamponu(4);
  ayni.ekle(taban + 100n, 1, 0, 1, 0);
  ayni.ekle(taban + 100n, 2, 0, 1, 0);
  ayni.ekle(taban + 300n, 3, 0, 1, 0);
  assert.equal(ayni.enYakinYaz(taban + 100n, 10, cikti), true);
  assert.equal(cikti.kuzey, 2);
  assert.equal(ayni.enYakinYaz(taban + 50n, 100, cikti), true);
  assert.equal(cikti.kuzey, 2);
});

test('demet ayak izi yayılımı (beam-footprint splatting) uzak menzilde açısal yarıkları kapatır', () => {
  const iz = new SonarIzgara({ merkezKuzey: 0, merkezDogu: 0, hucreBoyuM: 0.25, satir: 240, sutun: 240 });
  // r = 20 m, adimGrad = 4 → Δθ = 4·2π/400 = 0,06283 rad → w_arc = 1,257 m (~5 hücre genişliği)
  const tekKutu = new Uint8Array([180]);
  const bolge = iz.satirBiriktir(0, 0, 0, 0, 20, tekKutu, 1, undefined, { adimGrad: 4 });
  assert.ok(bolge.degisen >= 4, `uzak menzil yayılımı en az 4 yanal hücreyi kapsamalı, gelen ${bolge.degisen}`);
  assert.ok(bolge.maxSutun > bolge.minSutun, 'yayılım doğu-batı sütunlarına açılmalı');
  // Merkez ve hemen sol/sağ komşu hücrelerin tümü dolu olmalı (tekerlek teli yarığı yok)
  const merkezIdx = nedHucreIndisi(20.0, 0.0, iz.geometri);
  const solIdx = nedHucreIndisi(20.0, -0.35, iz.geometri);
  const sagIdx = nedHucreIndisi(20.0, 0.35, iz.geometri);
  assert.equal(iz.hucreDegeri(merkezIdx, 'mozaik'), 180);
  assert.equal(iz.hucreDegeri(solIdx, 'mozaik'), 180);
  assert.equal(iz.hucreDegeri(sagIdx, 'mozaik'), 180);
});

test('menzil-ağırlıklı mozaik kipi: yakın geçiş keskinleştirir, uzak geçiş bozmaz, akustik gölgeler korunur', () => {
  const iz = new SonarIzgara({ merkezKuzey: 0, merkezDogu: 0, hucreBoyuM: 1, satir: 60, sutun: 60 });
  const hedefKuzey = 20.5;
  const hedefDogu = 0.5;
  const idx = nedHucreIndisi(hedefKuzey, hedefDogu, iz.geometri);
  assert.ok(idx >= 0);

  // 1) Önce 20 m uzaktan bulanık bir geçiş (şiddet = 80)
  iz.satirBiriktir(0.5, 0.5, 0, 0, 20, new Uint8Array([80]));
  yakin(iz.hucreDegeri(idx, 'mozaik'), 80, 1e-6);

  // 2) Ardından 3 m yakından yüksek çözünürlüklü geçiş (kaya ön yüzü = 220):
  //    w_yakin = 1/(9+4) = 0,0769 >> w_uzak = 1/(400+4) = 0,00247 → yakın gözlem hızla baskın olur!
  iz.satirBiriktir(17.5, 0.5, 0, 0, 3, new Uint8Array([220]));
  const yakinSonrasi = iz.hucreDegeri(idx, 'mozaik');
  assert.ok(yakinSonrasi > 210, `yakın geçiş kaya sırtını keskinleştirmeli (>210), gelen ${yakinSonrasi}`);

  // 3) Sonra tekrar 20 m uzaktan bulanık geçiş (şiddet = 40): yakından ölçülmüş 220'lik kayayı bozmaz!
  iz.satirBiriktir(0.5, 0.5, 0, 0, 20, new Uint8Array([40]));
  const uzakSonrasi = iz.hucreDegeri(idx, 'mozaik');
  assert.ok(uzakSonrasi > 205, `uzak geçiş yakın yüksek çözünürlüklü kayayı silmemeli (>205), gelen ${uzakSonrasi}`);

  // 4) Akustik gölge koruma: gölge hücresinde (idx2) tek bir parlak benek sıçraması (210)
  //    `en_buyuk` kipinde kalıcı 210 bırakırken, `mozaik` kipinde ardışık gölge (0) gözlemleriyle
  //    hızla koyu gölgeye geri döner!
  const golgeIdx = nedHucreIndisi(5.5, 0.5, iz.geometri);
  // 2 kutulu satır: r_0 = 5 m (gölge hücresi), r_1 = 15 m (kaya = 180; satır tümü sıfır değil)
  iz.satirBiriktir(0.5, 0.5, 0, 0, 15, new Uint8Array([210, 180]));
  for (let k = 0; k < 12; k++) {
    iz.satirBiriktir(0.5, 0.5, 0, 0, 15, new Uint8Array([0, 180]));
  }
  assert.equal(iz.hucreDegeri(golgeIdx, 'en_buyuk'), 210, 'en_buyuk tek benek sıçramasında takılı kalır');
  const mozaikGolge = iz.hucreDegeri(golgeIdx, 'mozaik');
  assert.ok(mozaikGolge < 30, `mozaik kipi akustik gölgeyi korumalı (<30), gelen ${mozaikGolge}`);
});

test('haritalama menzil kesmesi ve eğik menzil düzeltmesi (su kolonu dışlama + zemin izdüşümü)', () => {
  const iz = new SonarIzgara({ merkezKuzey: 0, merkezDogu: 0, hucreBoyuM: 1, satir: 60, sutun: 60 });
  // n = 3, sonMenzil = 25 m → r_0 = 5 m, r_1 = 15 m, r_2 = 25 m.
  // Kesme = 20 m → r_2 (25 m) haritaya yazılmaz; egikIrtifa = 3 m → r_0 = 5 m → r_zemin = 4 m!
  iz.satirBiriktir(0.5, 0.5, 0, 0, 25, new Uint8Array([190, 140, 250]), 3, undefined, {
    azamiMenzilM: 20,
    egikIrtifaM: 3.0,
  });
  const zemin4Idx = nedHucreIndisi(4.5, 0.5, iz.geometri);
  const kesilen25Idx = nedHucreIndisi(25.5, 0.5, iz.geometri);
  assert.equal(iz.hucreDegeri(zemin4Idx, 'mozaik'), 190, 'eğik 5 m, h=3 m → zemin 4 m hücresine yazılmalı');
  assert.equal(iz.hucreDegeri(kesilen25Idx, 'mozaik'), -1, 'menzil kesmesi (20 m) ötesi yazılmamalı');

  // Su kolonu içi (r ≤ h): r = 2 m, h = 3 m → hiçbir hücreye yazılmaz
  const iz2 = new SonarIzgara({ merkezKuzey: 0, merkezDogu: 0, hucreBoyuM: 1, satir: 20, sutun: 20 });
  const b = iz2.satirBiriktir(0.5, 0.5, 0, 0, 2, new Uint8Array([150]), 1, undefined, { egikIrtifaM: 3.0 });
  assert.equal(b.degisen, 0);
  assert.equal(iz2.doluHucreSayisi, 0);
});

test('6-DoF yönelim, sensör montaj ofseti ve konum/açı/kuaterniyon ara değerlemesi', () => {
  // Senaryodan montaj okuma ve varsayılanlara düşüş
  const varsayilan = senaryodanSonarMontajlari({});
  assert.deepEqual(varsayilan.ping360, VARSAYILAN_PING360_MONTAJ);
  assert.deepEqual(varsayilan.ping1d, VARSAYILAN_PING1D_MONTAJ);

  const ozel = senaryodanSonarMontajlari({
    arac: {
      sensorler: {
        ping360_0: { tur: 'ping360', montaj: { konum: [0.25, -0.05, -0.18] } },
        ping1d0: { tur: 'ping1d', montaj: { konum: [-0.1, 0.12, 0.2] } },
      },
    },
  });
  assert.deepEqual(ozel.ping360, [0.25, -0.05, -0.18]);
  assert.deepEqual(ozel.ping1d, [-0.1, 0.12, 0.2]);

  // Pruva doğu (+π/2): +0,12 m ileri montaj ofseti doğuya (+E) yansır; 0 grad ileri ışın +E uzanır
  const qDogu = yondenKuaterniyon(Math.PI / 2);
  const p3b = ping360OrnekNed3b(10, 20, qDogu, [0.12, 0, -0.2], 0, 5.0, 3.0);
  assert.ok(p3b !== null);
  yakin(p3b.kuzey, 10, 1e-6);
  yakin(p3b.dogu, 20 + 0.12 + 4.0, 1e-6);

  // Ping1D 3B taban noktası: düz duruşta +0,14 m montaj z ofseti derinliğe eklenir
  const p1d = ping1dTabanNoktasi3b(1, 2, 3.0, [1, 0, 0, 0], [-0.08, 0.08, 0.14], 4.0);
  assert.ok(p1d !== null);
  yakin(p1d.kuzey, 0.92, 1e-6);
  yakin(p1d.dogu, 2.08, 1e-6);
  yakin(p1d.derinlik, 7.14, 1e-6);

  // KonumTamponu.araDegerleYaz: doğrusal konum + ±π sınırından en kısa yay pruva ara değerlemesi
  const tampon = new KonumTamponu(8);
  const cikti: KonumCikti = { t_ns: 0n, kuzey: 0, dogu: 0, derinlik: 0, pruvaRad: 0, farkNs: 0 };
  const aci1 = (170 * Math.PI) / 180;
  const aci2 = (-170 * Math.PI) / 180;
  tampon.ekle(1_000_000_000n, 0, 0, 2.0, aci1, yondenKuaterniyon(aci1));
  tampon.ekle(1_040_000_000n, 4, 8, 3.0, aci2, yondenKuaterniyon(aci2));

  assert.equal(tampon.araDegerleYaz(1_020_000_000n, 100_000_000, cikti), true);
  yakin(cikti.kuzey, 2.0, 1e-6);
  yakin(cikti.dogu, 4.0, 1e-6);
  yakin(cikti.derinlik, 2.5, 1e-6);
  // +170° ile -170° arası en kısa orta açı ±180° (π rad) olmalı, 0° değil!
  yakin(Math.abs(cikti.pruvaRad), Math.PI, 1e-5);
  assert.ok(cikti.qw !== undefined && Math.hypot(cikti.qw, cikti.qx!, cikti.qy!, cikti.qz!) > 0.999);

  // Ping360BeklemeKuyrugu.bosalt(..., true) ara değerlemeli pozu iletir
  const kuyruk = new Ping360BeklemeKuyrugu(4, 16, 120);
  let gelenN = -1;
  kuyruk.ekle(1_010_000_000n, 0, 10, new Uint8Array([100]), 1000);
  assert.equal(
    kuyruk.bosalt(
      tampon,
      1010,
      (poz) => {
        gelenN = poz.kuzey;
      },
      true,
    ),
    1,
  );
  yakin(gelenN, 1.0, 1e-6);
});

test('SCAN_LINES şerit geometrisi ve SCAN_POINT istasyonları görev öğelerinden doğru çıkarılır', () => {
  // scenarios/tarama-kayalik-sil.toml: K 6, D -14, hat boyu 24 m, aralık 10 m, 4 hat, ilk rota 0 rad
  const desen = gorevTaramaDesenleri([
    { item_type: 'DIVE_TO', frame: 'NONE', p: [0.2, 0.2, 0, 0], north_m: 0, east_m: 0, depth: 4.5 },
    { item_type: 'SCAN_LINES', frame: 'LOCAL', p: [24, 10, 4, 0], north_m: 6, east_m: -14, depth: 4.5 },
    { item_type: 'SCAN_POINT', frame: 'LOCAL', p: [45, 0.8, 0, 0], north_m: 6, east_m: 10, depth: 6.0 },
  ]);

  assert.equal(desen.seritler.length, 1);
  const s = desen.seritler[0]!;
  assert.equal(s.seritSayisi, 4);
  assert.equal(s.hatBoyuM, 24);
  assert.equal(s.hatAraligiM, 10);
  // Başlangıç (K 6, D -14), ilk şerit sonu (K 30, D -14), son şerit sonu (K 6, D +16)
  yakin(s.noktalar[0]!.kuzey, 6, 1e-6);
  yakin(s.noktalar[0]!.dogu, -14, 1e-6);
  yakin(s.noktalar[1]!.kuzey, 30, 1e-6);
  yakin(s.noktalar[1]!.dogu, -14, 1e-6);
  const son = s.noktalar[s.noktalar.length - 1]!;
  yakin(son.kuzey, 6, 1e-6);
  yakin(son.dogu, 16, 1e-6);
  // Yarım daire dönüşler K 30 + 5 = 35 m ve K 6 - 5 = 1 m uzanır
  const maxN = Math.max(...s.noktalar.map((p) => p.kuzey));
  const minN = Math.min(...s.noktalar.map((p) => p.kuzey));
  yakin(maxN, 35, 1e-6);
  yakin(minN, 1, 1e-6);

  assert.equal(desen.noktalar.length, 1);
  assert.equal(desen.noktalar[0]!.n, 6);
  assert.equal(desen.noktalar[0]!.e, 10);
  assert.equal(desen.noktalar[0]!.sureS, 45);
  yakin(desen.noktalar[0]!.toleransM, 0.8, 1e-6);
});
