// Kullanım (web/): node arac/uret-parametreler.mjs [--denetle]
import { readFileSync, writeFileSync } from 'node:fs';

const kaynakDizin = new URL('../../core/src/', import.meta.url);
const liste = 'param/param_listesi.inc';
const hedef = new URL('../src/a3/parametre-tablosu.ts', import.meta.url);
const oku = (yol) => readFileSync(new URL(yol, kaynakDizin), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, '');
const kaynaklar = oku(liste).trim().split(/\r?\n/).filter((s) => s.trim()).map((s) => {
  const yol = /^\s*#include "([a-z_]+\/[a-z_]+\.def)"\s*$/.exec(s)?.[1];
  if (yol === undefined) throw new Error(`${liste}: ${s}`);
  return yol;
});

// A4 §3.9 ve A4-K118; ayrıca kontrolün acil durdurmadan kalkış parametresi.
const saltOkunurAdlar = new Set(['T_det_stale', 'FC_APPLY_BY_NS', 'FC_HOLD_NS', 'KON_ACIL_RAMPA']);
const satirlar = [];
let sonKimlik = 0;

function sabitOku(sabit, tip) {
  const desen = tip === 'F32' ? /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?f$/i
    : tip === 'U32' ? /^(?:0x[\da-f]+|\d+)u$/i : /^-?\d+$/;
  if (!desen.test(sabit)) throw new Error(`Bilinmeyen ${tip} sabiti: ${sabit}`);
  const deger = Number(sabit.replace(tip === 'F32' ? /f$/i : /u$/i, ''));
  const gecerli = tip === 'F32' ? Number.isFinite(Math.fround(deger))
    : tip === 'I32' ? deger >= -0x8000_0000 && deger <= 0x7fff_ffff : deger >= 0 && deger <= 0xffff_ffff;
  if (!gecerli) throw new Error(`Geçersiz ${tip} sabiti: ${sabit}`);
  return deger;
}

for (const yol of kaynaklar) {
  for (const satir of oku(yol).trim().split(/\r?\n/).filter((s) => s.trim())) {
    const eslesme = /^\s*IDA_PARAM\(([^()]+)\)\s*$/.exec(satir);
    const alanlar = eslesme?.[1].split(',').map((alan) => alan.trim());
    if (alanlar?.length !== 8) throw new Error(`${yol}: ${satir}`);
    const [kimlikHam, ad, tip, sinif, altHam, ustHam, varsayilanHam] = alanlar;
    const kimlik = sabitOku(kimlikHam, 'U32');
    if (kimlik <= sonKimlik || kimlik > 0xffff || !/^[a-z_]\w{0,15}$/i.test(ad) ||
        !['F32', 'I32', 'U32'].includes(tip) || !['A', 'B', 'C'].includes(sinif)) {
      throw new Error(`${yol}: geçersiz parametre tanımı: ${satir}`);
    }
    sonKimlik = kimlik;
    const alt = sabitOku(altHam, tip);
    const ust = sabitOku(ustHam, tip);
    const varsayilan = sabitOku(varsayilanHam, tip);
    if (alt > varsayilan || varsayilan > ust) throw new Error(`${yol}: varsayılan değer aralık dışında: ${ad}`);
    const saltOkunur = sinif === 'C' || yol.startsWith('atis/') || saltOkunurAdlar.has(ad);
    satirlar.push(`  { kimlik: 0x${kimlik.toString(16).padStart(4, '0')}, ad: ${JSON.stringify(ad)}, tip: '${tip}', sinif: '${sinif}', alt: ${alt}, ust: ${ust}, varsayilan: ${varsayilan}, saltOkunur: ${saltOkunur} },`);
  }
}

if (satirlar.length === 0) throw new Error(`${liste}: parametre bulunamadı`);
const metin = `// ÜRETİLDİ — elle değiştirme. Üreten: web/arac/uret-parametreler.mjs
// Kaynak: core/src/${liste} ve içerdiği *_param.def dosyaları.

export type ParamTipi = 'I32' | 'U32' | 'F32';

export interface ParamTanimi {
  readonly kimlik: number;
  readonly ad: string;
  readonly tip: ParamTipi;
  readonly sinif: 'A' | 'B' | 'C';
  readonly alt: number;
  readonly ust: number;
  readonly varsayilan: number;
  readonly saltOkunur: boolean;
}

export const PARAMETRELER: readonly ParamTanimi[] = [
${satirlar.join('\n')}
];
`;

if (process.argv.includes('--denetle')) {
  if (readFileSync(hedef, 'utf8') !== metin) throw new Error('Parametre tablosu güncel değil. node arac/uret-parametreler.mjs çalıştırın.');
} else {
  writeFileSync(hedef, metin);
}
