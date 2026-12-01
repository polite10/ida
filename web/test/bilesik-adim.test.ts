// AB-277 (A1 1.1, A4 1.1): bileşik komut `adim` numaraları ve etiketleri. Beklenen sıra belgelenmiş karardan
// gelir: param_apply = DISCARD (0), SET (1…n), COMMIT (n + 1); param_save = DISCARD (0), SET (1…n),
// COMMIT (n + 1), SAVE (n + 2); mission_upload = BEGIN (0), ITEM (1…n), END (n + 1) (değişmedi).
// Katalog dosyadan (protocol/komutlar.json) okunur.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import type { KomutTanimi } from '../src/a3/emniyet-istek';
import { adimEtiketi, type YerIzi } from '../src/a3/gorev-istek';
import type { KomutKaydi } from '../src/a3/komut';
import { paramApplyIstegi, paramSaveIstegi, paramSonucu } from '../src/a3/param-istek';

interface KatalogKomutu extends KomutTanimi {
  a1: { mesaj: string[]; tur: string[] };
  sonuc: { properties: { adim: { maximum: number } } };
  parametreler: { properties: Record<string, { maxItems?: number }> };
}

const KATALOG = (JSON.parse(readFileSync(resolve(process.cwd(), '..', 'protocol', 'komutlar.json'), 'utf8')) as { komutlar: KatalogKomutu[] }).komutlar;
const komut = (ad: string): KatalogKomutu => KATALOG.find((k) => k.ad === ad)!;
const etiketler = (ad: string, tekrar: number, adet: number): (string | null)[] =>
  Array.from({ length: adet }, (_, adim) => adimEtiketi(komut(ad), ad, adim, tekrar));

test('katalog: yinelenen dizin ve sıra (DISCARD ilk adım)', () => {
  assert.deepEqual(komut('param_apply').a1.tur, ['IDAW_CMD_TYPE_PARAM_DISCARD', 'IDAW_CMD_TYPE_PARAM_SET', 'IDAW_CMD_TYPE_PARAM_COMMIT']);
  assert.deepEqual(komut('param_save').a1.tur, ['IDAW_CMD_TYPE_PARAM_DISCARD', 'IDAW_CMD_TYPE_PARAM_SET', 'IDAW_CMD_TYPE_PARAM_COMMIT', 'IDAW_CMD_TYPE_PARAM_SAVE']);
  assert.deepEqual(komut('mission_upload').a1.tur, ['IDAW_CMD_TYPE_MISSION_BEGIN', 'IDAW_CMD_TYPE_MISSION_ITEM', 'IDAW_CMD_TYPE_MISSION_END']);
  assert.deepEqual(komut('param_apply').a1.mesaj, ['IDA_CMD_SIMPLE', 'IDA_CMD_PARAM_SET', 'IDA_CMD_SIMPLE']);
  assert.deepEqual(komut('param_save').a1.mesaj, ['IDA_CMD_SIMPLE', 'IDA_CMD_PARAM_SET', 'IDA_CMD_SIMPLE', 'IDA_CMD_SIMPLE']);
});

test('katalog: `adim` üst sınırı son adımın sırasıdır (en çok 997 değer)', () => {
  const n = komut('param_apply').parametreler.properties.params!.maxItems!;
  assert.equal(n, 997);
  assert.equal(komut('param_apply').sonuc.properties.adim.maximum, 1 + n); // COMMIT
  assert.equal(komut('param_save').sonuc.properties.adim.maximum, 1 + n + 1); // SAVE
  assert.equal(komut('mission_upload').sonuc.properties.adim.maximum, 129); // BEGIN + 128 ITEM + END (değişmedi)
});

test('adim etiketleri: param_apply [2 değer]', () => {
  assert.deepEqual(etiketler('param_apply', 2, 5), [
    'PARAM_DISCARD',
    "PARAM_SET · 0. öğe (0'dan)",
    "PARAM_SET · 1. öğe (0'dan)",
    'PARAM_COMMIT',
    null, // aralık dışı
  ]);
});

test('adim etiketleri: param_save [1 değer] ve boş param_save', () => {
  assert.deepEqual(etiketler('param_save', 1, 5), ['PARAM_DISCARD', "PARAM_SET · 0. öğe (0'dan)", 'PARAM_COMMIT', 'PARAM_SAVE', null]);
  assert.deepEqual(etiketler('param_save', 0, 4), ['PARAM_DISCARD', 'PARAM_COMMIT', 'PARAM_SAVE', null]);
});

test('adim etiketleri: mission_upload değişmedi', () => {
  assert.deepEqual(etiketler('mission_upload', 2, 5), ['MISSION_BEGIN', "MISSION_ITEM · 0. öğe (0'dan)", "MISSION_ITEM · 1. öğe (0'dan)", 'MISSION_END', null]);
});

const kayit = { yerel: 1, komut: 'yer_istasyonu_komut', etiket: 'x', asama: 'uygulandi', komut_no: 7, hata_kodu: null, ileti: '', uygulama_adimi: null, gonderildi: 0, sonuc_zamani: null, gonderildi_mi: true, ozet: '' } as unknown as KomutKaydi;
const iz = (komutAdi: string, adim: number | null, sonuc: 'kabul' | 'ret'): YerIzi => ({
  komut_no: 7,
  komut: komutAdi,
  asamalar: [],
  yanit: { sonuc, ack: sonuc === 'ret' ? 'REJECTED' : 'ACCEPTED', reason: sonuc === 'ret' ? 5 : 0, adim, adimGecersiz: false, adimEksik: false, saveGen: null, saveLen: null, saveCrc: null, veri: { adim }, sira: 1 },
});
const REF_DEP_RATE = 0x0548;
const REF_YAW_RATE = 0x0549;

test('param_apply sonucu: başarısız adım sayısı DISCARD kadar kayar ve doğru parametreyi gösterir', () => {
  const istek = paramApplyIstegi([
    { param_id: REF_DEP_RATE, param_type: 'F32', value: 0.2 },
    { param_id: REF_YAW_RATE, param_type: 'F32', value: 0.3 },
  ]);
  const k = komut('param_apply');
  // adim 0: DISCARD reddedildi (parametre gösterilmez)
  let s = paramSonucu(kayit, iz('param_apply', 0, 'ret'), istek, k, 0);
  assert.equal(s.adim, 0);
  assert.match(s.ayrinti, /Başarısız adım 0 \(PARAM_DISCARD\)/);
  assert.doesNotMatch(s.ayrinti, /REF_/);
  // adim 1: ilk SET; adim 2: ikinci SET
  s = paramSonucu(kayit, iz('param_apply', 1, 'ret'), istek, k, 0);
  assert.match(s.ayrinti, /Başarısız adım 1 \(PARAM_SET · 0\. öğe \(0'dan\)\) · REF_DEP_RATE/);
  s = paramSonucu(kayit, iz('param_apply', 2, 'ret'), istek, k, 0);
  assert.match(s.ayrinti, /Başarısız adım 2 \(PARAM_SET · 1\. öğe \(0'dan\)\) · REF_YAW_RATE/);
  // adim 3: COMMIT (parametre gösterilmez); 4: aralık dışı (3 = son adım)
  s = paramSonucu(kayit, iz('param_apply', 3, 'ret'), istek, k, 0);
  assert.match(s.ayrinti, /Başarısız adım 3 \(PARAM_COMMIT\)/);
  assert.doesNotMatch(s.ayrinti, /REF_/);
  s = paramSonucu(kayit, iz('param_apply', 4, 'ret'), istek, k, 0);
  assert.equal(s.adim, null);
  assert.match(s.ayrinti, /Başarısız adım bilgisi eksik veya geçersiz/);
  // hepsi kabul
  s = paramSonucu(kayit, iz('param_apply', null, 'kabul'), istek, k, 0);
  assert.equal(s.kabul, true);
});

test('param_save sonucu: son adım SAVE = n + 2', () => {
  const k = komut('param_save');
  const bos = paramSaveIstegi();
  let s = paramSonucu(kayit, iz('param_save', 2, 'ret'), bos, k, 0);
  assert.equal(s.adim, 2);
  assert.match(s.ayrinti, /Başarısız adım 2 \(PARAM_SAVE\)/);
  s = paramSonucu(kayit, iz('param_save', 3, 'ret'), bos, k, 0);
  assert.equal(s.adim, null, 'boş param_save için 3 aralık dışıdır (DISCARD 0, COMMIT 1, SAVE 2)');
});
