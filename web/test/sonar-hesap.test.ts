// Ping360 akustik görüntüleme, A-Scan gidiş-dönüş süresi, dB kalibrasyonu ve
// dönüş telafili 400-ışınlık tamponun saf birim testleri (DOM'suz).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aciSar2Pi,
  aciSarPi,
  aScanZamanCentikleri,
  dalgaCephesiFazi,
  dbToU8,
  egikMenzilZemin,
  ekrandanKutupsala,
  kalicilikCarpani,
  menzilUcusSuresinden,
  PING360_DB_MAX,
  PING360_DB_MIN,
  ping360GoruntuSiddeti,
  Ping360IsinTamponu,
  ping360SiddetLut,
  polarGeometriHesapla,
  PolarPikselTablosu,
  u8ToDb,
  ucusSuresiMs,
  zeminMenzildenEgik,
} from '../src/paneller/sonar-hesap';

function yakin(gercek: number, beklenen: number, pay = 1e-6): void {
  assert.ok(Math.abs(gercek - beklenen) <= pay, `beklenen ${beklenen} ± ${pay}, gelen ${gercek}`);
}

test('A-Scan gidiş-dönüş uçuş süresi (2000·r/c) ve kalibreli dB ölçeği (-95 … -15 dB)', () => {
  // c = 1500 m/s, r = 15 m → gidiş-dönüş 30 m / 1500 = 20,0 ms
  yakin(ucusSuresiMs(15, 1500), 20.0);
  yakin(ucusSuresiMs(25, 1481), (2000 * 25) / 1481);
  yakin(menzilUcusSuresinden(20.0, 1500), 15.0);
  yakin(menzilUcusSuresinden(ucusSuresiMs(18.7, 1520), 1520), 18.7);
  assert.equal(ucusSuresiMs(-1, 1500), 0);
  assert.equal(ucusSuresiMs(10, 0), 0);

  // Kalibreli dB dönüşümü
  yakin(u8ToDb(0), PING360_DB_MIN);
  yakin(u8ToDb(255), PING360_DB_MAX);
  yakin(u8ToDb(127.5), -55);
  assert.equal(dbToU8(-95), 0);
  assert.equal(dbToU8(-15), 255);
  assert.equal(dbToU8(-55), 128);

  // A-Scan zaman çentikleri
  const centikler = aScanZamanCentikleri(33.7, 6);
  assert.ok(centikler.length >= 4 && centikler[0] === 0);
  assert.ok(centikler[centikler.length - 1]! <= 33.7 + 1e-6);
});

test('eğik menzil düzeltmesi (r_zemin = √(max(0, r² − h²))) ve ters dönüşüm', () => {
  // Su kolonu içi (r ≤ h) sıfır döner
  assert.equal(egikMenzilZemin(2.0, 3.0), 0);
  assert.equal(egikMenzilZemin(3.0, 3.0), 0);
  // 3-4-5 üçgeni: eğik 5 m, irtifa 3 m → yatay zemin 4 m
  yakin(egikMenzilZemin(5.0, 3.0), 4.0);
  yakin(zeminMenzildenEgik(4.0, 3.0), 5.0);
  // h = 0 iken özdeşlik
  yakin(egikMenzilZemin(12.5, 0), 12.5);
  yakin(zeminMenzildenEgik(12.5, 0), 12.5);
});

test('Ping360 görüntü işleme (kazanç dB, eşik, gamma): ham u8 == 0 akustik gölgeleri daima 0 kalır', () => {
  // Özdeşlik (0 dB, eşik 0, gamma 1)
  assert.equal(ping360GoruntuSiddeti(0, 0, 0, 1), 0);
  assert.equal(ping360GoruntuSiddeti(128, 0, 0, 1), 128);
  assert.equal(ping360GoruntuSiddeti(255, 0, 0, 1), 255);

  // Yüksek kazanç (+30 dB) ve düşük gamma (0.5) altında bile saf gölge u8 == 0 yükselmez!
  assert.equal(ping360GoruntuSiddeti(0, 30, 0, 0.5), 0);
  const lut = ping360SiddetLut(24, 0, 0.6);
  assert.equal(lut[0], 0);
  assert.ok(lut[40]! > 40, 'pozitif kazanç zayıf taban yankılarını belirginleştirir');

  // Eşik altı kesilir
  assert.equal(ping360GoruntuSiddeti(25, 12, 30, 1), 0);
  assert.ok(ping360GoruntuSiddeti(40, 12, 30, 1) > 0);
});

test('dönüş telafili 400-ışınlık akustik halka tamponu: kesiksiz dönüş, çift doğrusal örnekleme ve dalga cephesi', () => {
  const tampon = new Ping360IsinTamponu();
  assert.equal(tampon.doluIsinSayisi, 0);

  // Araç kuzeye (pruva = 0) bakarken 0 grad (kuzey) yönünde 10 m'de parlak kaya, arkasında gölge (0)
  const ornek0 = new Uint8Array(100);
  for (let i = 0; i < 100; i++) {
    const r = (20 * (2 * i + 1)) / 199;
    if (r >= 9 && r <= 11) ornek0[i] = 220;
    else if (r > 11 && r <= 15) ornek0[i] = 0; // akustik gölge
    else ornek0[i] = 40;
  }
  const slot0 = tampon.ekle({
    aci_grad: 0,
    t_ns: 1_000_000_000n,
    rMax: 20,
    sesHizi: 1500,
    darbeUs: 200,
    frekansKhz: 750,
    pruvaRad: 0,
    alimMs: 1000,
    ornekler: ornek0,
  });
  assert.equal(slot0, 0);
  assert.equal(tampon.sonIsin.dolu, true);
  assert.equal(tampon.sonIsin.frekansKhz, 750);
  assert.equal(tampon.sonIsin.darbeUs, 200);

  // Adım 2 grad sonra 2. ışın → aradaki yuva 1 ara değerlemeyle doldurulur, gölge (0) korunur
  const slot2 = tampon.ekle({
    aci_grad: 2,
    t_ns: 1_050_000_000n,
    rMax: 20,
    sesHizi: 1500,
    darbeUs: 200,
    frekansKhz: 750,
    pruvaRad: 0,
    alimMs: 1050,
    ornekler: ornek0,
  });
  assert.equal(slot2, 2);
  assert.equal(tampon.dolu[1], 1, 'adım=2 iken ara yuva doldurulur (siyah tekerlek teli yok)');

  // Kaya noktası parlak, arkasındaki gölge saf 0
  const kayaV = tampon.orneklePiksel(0.5, 10.0, 1050);
  const golgeV = tampon.orneklePiksel(0.5, 13.0, 1050);
  assert.ok(kayaV > 200, `kaya yankısı yüksek olmalı, gelen ${kayaV}`);
  assert.equal(golgeV, 0, 'kaya arkasındaki gölge çift doğrusal örneklemede 0 kalmalı');

  // Araç 90° sağa (doğuya, pruva = +π/2) döndüğünde iskele 90° (-90° = ekran yuvası 300)
  // dönüş telafisiyle dünya kuzeyindeki (yuva 0) aynı kayayı kesiksiz görür!
  const pruvaDoguOfset = (aciSar2Pi(Math.PI / 2) * 400) / (2 * Math.PI); // 100
  const iskele90EkranYuvasi = 300;
  const donmusKaya = tampon.orneklePiksel(iskele90EkranYuvasi + pruvaDoguOfset, 10.0, 1050);
  assert.ok(donmusKaya > 200, 'araç dönünce kuzeydeki kaya iskele 90° konumunda kesiksiz görünmeli');

  // Dalga cephesi animasyonu: dalga henüz 5 m'deyken 10 m'deki yeni kaya henüz aydınlanmamıştır
  const dalgaOncesi = tampon.orneklePiksel(2.0, 10.0, 1060, 5.0, true);
  const dalgaSonrasi = tampon.orneklePiksel(2.0, 10.0, 1060, 12.0, true);
  assert.ok(dalgaSonrasi > 200 && dalgaOncesi < dalgaSonrasi);

  // Kalıcılık ve dalga fazı
  yakin(kalicilikCarpani(0), 1.0);
  assert.ok(kalicilikCarpani(40) > 0.5 && kalicilikCarpani(40) < 0.8);
  yakin(dalgaCephesiFazi(50, 100), 0.5);
  assert.equal(dalgaCephesiFazi(120, 100), -1);
  yakin(aciSarPi(Math.PI * 1.5), -Math.PI * 0.5);

  tampon.temizle();
  assert.equal(tampon.doluIsinSayisi, 0);
  assert.equal(tampon.sonIsin.dolu, false);
});

test('360°, ±75° FLS ve 180° ileri kip geometrileri ile piksel tablosu tutarlıdır', () => {
  for (const kip of ['tam360', 'fls150', 'ileri180'] as const) {
    const geo = polarGeometriHesapla(600, 320, kip);
    assert.ok(geo.R > 40);
    // Pruva doğrultusu (ekran yukarısı, orta yarıçap) her üç kipte de maske içindedir
    const pruva = ekrandanKutupsala(geo.cx, geo.cy - geo.R * 0.5, geo);
    assert.equal(pruva.icinde, true);
    yakin(pruva.rNorm, 0.5, 1e-6);
    yakin(pruva.ekranAciRad, 0, 1e-6);

    // Kıç (ekran aşağısı) yalnız 360° kipinde maske içindedir
    const kic = ekrandanKutupsala(geo.cx, geo.cy + geo.R * 0.5, geo);
    assert.equal(kic.icinde, kip === 'tam360');

    // ±80° (FLS ±75° dışında ama 180° içinde)
    const aci80 = (80 * Math.PI) / 180;
    const p80 = ekrandanKutupsala(geo.cx + geo.R * 0.5 * Math.sin(aci80), geo.cy - geo.R * 0.5 * Math.cos(aci80), geo);
    assert.equal(p80.icinde, kip !== 'fls150');

    const tablo = new PolarPikselTablosu();
    assert.equal(tablo.guncelle(200, 120, kip), true);
    assert.ok(tablo.etkinAdet > 1000);
    // Aynı boyut ve kipte önbellek yeniden hesaplanmaz
    assert.equal(tablo.guncelle(200, 120, kip), false);
  }
});
