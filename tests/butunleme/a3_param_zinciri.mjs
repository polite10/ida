// AB-277 (A4 1.1, A1 1.1): `param_apply` / `param_save` zincirinin sonraki yazmaya sızmaması, gerçek
// `ida_sim` ile, A3 REST üzerinden (SIL, kartsız; ağ geçidi -> köprü -> gerçek çekirdek).
//
// Beklenenler belgelenmiş karardan gelir (docs/gorevler/W5-param-zincir-2.md): zincir 0. adımda
// PARAM_DISCARD ile başlar (adım numaraları: DISCARD 0, SET 1…n, COMMIT n + 1, SAVE n + 2); ilk
// ACCEPTED olmayan adımda durulur; yarım kalan zincirin bekleyen değeri sonraki ilgisiz zincire sızmaz.
// Düzenek: yerleşik `bos` senaryosu, `--a3-bekle` (çalıştırma `baslat` ile); Node >= 22 (yerleşik fetch).
// Atışla ilgili hiçbir komut gönderilmez; yalnız `arm` / `disarm` (itici silahı) ve parametre komutları.
//
// Kullanım: node a3_param_zinciri.mjs <ida_sim> <depo kökü>
// Çıkış: 0 geçti, 1 kaldı.

import { spawn } from 'node:child_process';

const [idaSim, kok] = process.argv.slice(2);
const hatalar = [];
const dogrula = (kosul, ne) => {
  if (!kosul) {
    hatalar.push(ne);
    console.log(`  KALDI ${ne}`);
  } else {
    console.log(`  GEÇTİ ${ne}`);
  }
};
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

// Parametre kimlikleri (core/src/**/*_param.def): hepsi F32, A sınıfı; MAN_TAU_Z B sınıfı.
const LIM_PQ = 0x0546; // 0 – 5, varsayılan 0,8
const LIM_R = 0x0547; // 0 – 5, varsayılan 0,6
const REF_DEP_RATE = 0x0548; // 0,01 – 5, varsayılan 0,25
const REF_YAW_RATE = 0x0549; // 0,01 – 5, varsayılan 0,35
const MAN_TAU_Z = 0x0562; // B sınıfı, 0 – 1000, varsayılan 80
const GECERSIZ_KIMLIK = 0xfff0;
const f = (id, value) => ({ param_id: id, param_type: 'F32', value });
const f32 = Math.fround;

const sim = spawn(idaSim, ['--senaryo', 'bos', '--kok', kok, '--a3-port', '0', '--a3-bekle', '--sure', '1800', '--gunluk', '1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let stdout = '';
let stderr = '';
sim.stderr.on('data', (d) => { stderr += d.toString(); });
const sonlandir = () => { try { sim.kill(); } catch { /* süreç zaten bitti */ } };
const zamanAsimi = setTimeout(() => { console.log('ZAMAN AŞIMI'); sonlandir(); process.exit(1); }, 150_000);
process.on('exit', sonlandir);

let taban = null;
let jeton = null;
let istemci = null;
let sonOlay = 0;
const olaylar = [];

const adres = await new Promise((coz, red) => {
  const t = setTimeout(() => red(new Error('A3 açılış adresi gelmedi: ' + stderr)), 20_000);
  sim.stdout.on('data', (d) => {
    stdout += d.toString();
    const m = /(http:\/\/127\.0\.0\.1:\d+)\/#erisim=([0-9a-f]{64})/.exec(stdout);
    if (m) { clearTimeout(t); coz([m[1], m[2]]); }
  });
  sim.on('exit', (k) => red(new Error(`ida_sim erken çıktı (${k}): ${stderr}`)));
});
[taban, jeton] = adres;

async function istek(yontem, yol, govde, kimlikli = true, istekKimligiAlani = kimlikli) {
  const baslik = { Authorization: `Bearer ${jeton}` };
  if (kimlikli) baslik['Ida-Istemci'] = String(istemci);
  const o = { method: yontem, headers: baslik };
  if (govde !== undefined) {
    baslik['Content-Type'] = 'application/json';
    const k = new Uint8Array(12);
    crypto.getRandomValues(k);
    const istekKimligi = Array.from(k, (x) => x.toString(16).padStart(2, '0')).join('');
    o.body = JSON.stringify(istekKimligiAlani ? { istek_kimligi: istekKimligi, ...govde } : govde);
  }
  const r = await fetch(`${taban}/api/v1${yol}`, o);
  const metin = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${yontem} ${yol}: ${metin}`);
  return JSON.parse(metin);
}

async function yanitBekle(komutNo) {
  const t0 = Date.now();
  for (;;) {
    for (;;) {
      const y = await istek('GET', `/olaylar?sonra=${sonOlay}&en_cok=1000`, undefined, false);
      const l = y.olaylar ?? [];
      for (const o of l) { olaylar.push(o); sonOlay = Math.max(sonOlay, o.sira); }
      if (l.length < 1000) break;
    }
    const o = olaylar.find((x) => x.tur === 'yer_istasyonu_yaniti' && x.ayrinti?.komut_no === komutNo);
    if (o) return o.ayrinti;
    if (Date.now() - t0 > 30_000) throw new Error(`komut ${komutNo} için nihai yanıt gelmedi`);
    await bekle(30);
  }
}

async function yer(komut, parametreler = {}, onayli = false) {
  const d = await istek('GET', '/durum');
  const runId = d.run_id ?? null;
  let govde = { beklenen_run_id: runId, komut, parametreler };
  if (onayli) {
    const j = await istek('POST', '/yer_istasyonu/onay_jetonu', { beklenen_run_id: runId, komut, parametreler }, true, false);
    govde = { ...govde, onay: true, onay_jetonu: j.onay_jetonu, beklenen_emniyet_rev: j.emniyet_rev };
  }
  const y = await istek('POST', '/yer_istasyonu/komut', govde);
  return yanitBekle(y.komut_no);
}
const oku = async (id) => (await yer('param_get', { param_id: id })).veri.value;

try {
  istemci = (await istek('POST', '/istemciler', { ad: 'param-zinciri' }, false)).istemci_id;
  const d0 = await istek('GET', '/durum');
  await istek('POST', '/calistirma/baslat', { beklenen_run_id: d0.run_id ?? null, beklenen_durum_rev: d0.durum_rev });
  for (let i = 0; i < 100 && (await istek('GET', '/durum')).durum !== 'kosuyor'; i++) await bekle(100);
  await bekle(1000);

  console.log('A. sızıntı kapandı (AB-277):');
  dogrula(f32(await oku(LIM_PQ)) === f32(0.8) && f32(await oku(LIM_R)) === f32(0.6), 'başlangıç: LIM_PQ 0,8, LIM_R 0,6 (varsayılanlar)');
  let a = await yer('param_apply', { params: [f(LIM_PQ, 0.7), f(GECERSIZ_KIMLIK, 1.0)] });
  dogrula(a.sonuc === 'ret' && a.veri.ack === 'REJECTED' && a.veri.reason === 5 && a.veri.adim === 2,
    `geçerli SET + geçersiz kimlik: REJECTED / PARAM_INVALID, adim 2 (DISCARD 0, SET 1, geçersiz SET 2) [${a.veri.ack}/${a.veri.reason}/${a.veri.adim}]`);
  dogrula(f32(await oku(LIM_PQ)) === f32(0.8), 'yarım zincirden hemen sonra LIM_PQ hâlâ 0,8 (commit gönderilmedi)');
  a = await yer('param_apply', { params: [f(LIM_R, 0.5)] });
  dogrula(a.sonuc === 'kabul' && a.veri.ack === 'ACCEPTED' && a.veri.adim === null, 'ilgisiz param_apply kabul edildi, adim null');
  dogrula(f32(await oku(LIM_R)) === f32(0.5), 'ilgisiz yazma uygulandı: LIM_R 0,5');
  dogrula(f32(await oku(LIM_PQ)) === f32(0.8), 'SIZINTI YOK: ilgisiz yazmadan sonra LIM_PQ hâlâ 0,8 (eski ikilide 0,7 olurdu)');
  a = await yer('param_apply', { params: [f(LIM_PQ, 0.65), { param_id: REF_DEP_RATE, param_type: 'U32', value: 3 }] });
  dogrula(a.sonuc === 'ret' && a.veri.reason === 5 && a.veri.adim === 2, 'ikinci yarım zincir (yanlış tip): REJECTED / PARAM_INVALID, adim 2');
  a = await yer('param_save', { params: [] });
  dogrula(a.sonuc === 'kabul' && a.veri.adim === null && a.veri.save_gen >= 1, `ilgisiz boş param_save kabul (save_gen ${a.veri.save_gen})`);
  dogrula(f32(await oku(LIM_PQ)) === f32(0.8), 'SIZINTI YOK: boş param_save sonrası LIM_PQ hâlâ 0,8');

  console.log('B. olağan zincirler ve adim numaraları (DISCARD 0, SET 1…n, COMMIT n + 1, SAVE n + 2):');
  a = await yer('param_apply', { params: [f(REF_DEP_RATE, 0.2), f(REF_YAW_RATE, 0.3)] });
  dogrula(a.sonuc === 'kabul' && a.veri.adim === null, 'param_apply [iki geçerli değer] kabul');
  dogrula(f32(await oku(REF_DEP_RATE)) === f32(0.2) && f32(await oku(REF_YAW_RATE)) === f32(0.3), 'geri okuma: yeni değerler');
  a = await yer('param_save', { params: [f(REF_DEP_RATE, 0.22)] });
  dogrula(a.sonuc === 'kabul' && a.veri.adim === null && Number.isInteger(a.veri.save_gen) && a.veri.save_len > 0, 'param_save [bir değer] kabul, kayıt bilgisi var');
  const gen1 = a.veri.save_gen;
  a = await yer('param_save', { params: [] });
  dogrula(a.sonuc === 'kabul' && a.veri.save_gen === gen1 + 1, 'boş param_save kabul, kuşak bir artar');
  a = await yer('param_apply', { params: [f(GECERSIZ_KIMLIK, 1.0)] });
  dogrula(a.sonuc === 'ret' && a.veri.adim === 1, 'param_apply [geçersiz kimlik]: adim 1');
  a = await yer('param_apply', { params: [f(REF_DEP_RATE, 9.0)] });
  dogrula(a.sonuc === 'ret' && a.veri.reason === 5 && a.veri.adim === 1, 'param_apply [aralık dışı]: PARAM_INVALID, adim 1');
  a = await yer('param_apply', { params: [{ param_id: REF_DEP_RATE, param_type: 'I32', value: 1 }] });
  dogrula(a.sonuc === 'ret' && a.veri.reason === 5 && a.veri.adim === 1, 'param_apply [yanlış tip]: PARAM_INVALID, adim 1');
  a = await yer('param_save', { params: [f(REF_DEP_RATE, 0.23), f(GECERSIZ_KIMLIK, 1.0)] });
  dogrula(a.sonuc === 'ret' && a.veri.reason === 5 && a.veri.adim === 2, 'param_save [geçerli, geçersiz]: PARAM_INVALID, adim 2');
  dogrula(f32(await oku(REF_DEP_RATE)) === f32(0.22), 'reddedilen param_save değeri uygulamadı: REF_DEP_RATE 0,22');

  console.log('C. silahlıyken (EMNİYET: B sınıfı reddi değişmez; DISCARD kabul edilir ama hiçbir şey uygulamaz):');
  a = await yer('arm', {}, true);
  dogrula(a.sonuc === 'kabul' && a.veri.ack === 'ACCEPTED', 'arm kabul');
  await bekle(300);
  const anlik = async () => {
    const d = [];
    for (const id of [LIM_PQ, LIM_R, REF_DEP_RATE, REF_YAW_RATE, MAN_TAU_Z]) d.push(f32(await oku(id)));
    return d;
  };
  const once = await anlik();
  a = await yer('param_apply', { params: [f(MAN_TAU_Z, 70.0)] });
  dogrula(a.sonuc === 'ret' && a.veri.reason === 2 && a.veri.adim === 1, `silahlıyken B sınıfı: REJECTED / ARMED, adim 1 [${a.veri.reason}/${a.veri.adim}]`);
  a = await yer('param_apply', { params: [f(LIM_R, 0.45), f(MAN_TAU_Z, 71.0)] });
  dogrula(a.sonuc === 'ret' && a.veri.reason === 2 && a.veri.adim === 2, 'silahlıyken [A sınıfı, B sınıfı]: ARMED, adim 2 (DISCARD ve ilk SET kabul edildi)');
  dogrula(f32(await oku(LIM_R)) === f32(0.5), "reddedilen zincirin A sınıfı SET'i uygulanmadı: LIM_R 0,5");
  a = await yer('param_save', { params: [] });
  dogrula(a.sonuc === 'ret' && a.veri.reason === 2 && a.veri.adim === 2, 'silahlıyken boş param_save: DISCARD (0) ve COMMIT (1) kabul, SAVE (2) ARMED');
  a = await yer('param_apply', { params: [f(REF_DEP_RATE, 0.21)] });
  dogrula(a.sonuc === 'kabul' && a.veri.adim === null, 'silahlıyken A sınıfı param_apply kabul (DISCARD silahlıyken kabul edilir)');
  const sonra = await anlik();
  dogrula(sonra[0] === once[0] && sonra[1] === once[1] && sonra[3] === once[3] && sonra[4] === once[4],
    'SIZINTI YOK: silahlıyken hiçbir ilgisiz değer değişmedi (LIM_PQ, LIM_R, REF_YAW_RATE, MAN_TAU_Z)');
  dogrula(sonra[2] === f32(0.21), 'yalnız istenen değer değişti: REF_DEP_RATE 0,21');
  a = await yer('disarm', {});
  dogrula(a.sonuc === 'kabul', 'disarm kabul');
} catch (h) {
  hatalar.push('beklenmeyen hata: ' + (h instanceof Error ? h.message : String(h)));
  console.log('  KALDI ' + hatalar[hatalar.length - 1]);
} finally {
  clearTimeout(zamanAsimi);
  sonlandir();
}

if (hatalar.length > 0) {
  console.log(`\nKALDI: ${hatalar.length} denetim`);
  process.exit(1);
}
console.log('\nGEÇTİ');
process.exit(0);
