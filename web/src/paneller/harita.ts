// Panel 3 — Harita (08 §2.4): NED yerel düzlemde ızgara (Canvas 2B), yer
// gerçeği izi, kart kestirimi izi, yol noktaları, hedef, ölçek ve kuzey;
// yakınlaştırma ve kaydırma. Coğrafi altlık (MapLibre) sonraki dilimdir.
//
// Yol noktaları ve hedefler yüklü çözümlenmiş senaryodan (`GET
// /senaryo/cozumlenmis`, A3-K80; A5 `gorev.ogeler`, `hedefler`) okunur;
// hedeflerin anlık konumu `fizik/durum` gövdelerinden (tür = hedef) gelir.
// Görev ilerlemesi `kart/durum`'dan gelir (A3 1.0.4): `gorev_durumu` ve `gorev_ogesi`
// kartın A1 `IDA_STATUS` iletisindeki `mission_state` ve `mission_item` değerleridir;
// `gorev_ogesi` senaryodaki `gorev.ogeler` dizisinin sıfır tabanlı sırasıdır. Panel
// planı senaryodan, ilerlemeyi karttan okur; ikisini yalnız sıra numarası bağlar.

import { kayittanMi } from '../a3/cerceve';
import { A3Hatasi } from '../a3/http';
import { siraYeni } from '../a3/sira';
import { aracNedHizi, euler, sayi, simZamani, tamsayi, yonDerece } from '../ortak/bicim';
import { el, kanvasBoyutla, kart, okuma, renk, yaz } from '../ortak/dom';
import { HedefImhaIzleyici } from '../ortak/emniyet';
import { panelBaslat } from '../ortak/kabuk';
import { kaynakIsareti } from '../ortak/kaynak';
import { gorevKumandaPaneli } from './gorev-kumanda-paneli';

interface YolNoktasi {
  no: number;
  n: number;
  e: number;
  d: number;
}

interface YolKumesi {
  x: number;
  y: number;
  ilk: number;
  nolar: number[];
  dEnAz: number;
  dEnCok: number;
}

interface GorevOgesi {
  tur: string | null;
  derinlik: number | null;
  nokta?: YolNoktasi;
}

/** `gorev_durumu` (A4 `IDA_MS_*`) → panel metni. */
const GOREV_DURUM_ADLARI: Readonly<Record<number, string>> = {
  0: 'Boşta',
  1: 'Yüklendi',
  2: 'Yürütülüyor',
  3: 'Duraklatıldı',
  4: 'Tamamlandı',
  5: 'İptal edildi',
};
const GOREV_YURUTULUYOR = 2;
const GOREV_DURAKLATILDI = 3;
const GOREV_TAMAMLANDI = 4;
const GOREV_IPTAL_EDILDI = 5;

/** A5 `gorev.ogeler[i].item_type` (A1 Tablo 3.6a) → panel metni; bilinmeyen tür olduğu gibi yazılır. */
const GOREV_OGE_TURLERI: Readonly<Record<string, string>> = {
  WAYPOINT: 'yol noktası',
  DIVE_TO: 'dalış',
  SURFACE: 'yüzeye çıkış',
  HOLD: 'bekleme',
  SCAN_LINES: 'hat taraması',
  SCAN_POINT: 'nokta taraması',
  WAIT_GNSS: 'GNSS bekleme',
};
/** `depth` alanı hedef derinliği olan türler (A1 Tablo 3.6a; SURFACE ve WAIT_GNSS'te alan 0'dır). */
const DERINLIK_HEDEFLI: ReadonlySet<string> = new Set(['WAYPOINT', 'DIVE_TO', 'HOLD', 'SCAN_LINES', 'SCAN_POINT']);

const YOL_BIRLES_PX = 14;
const YOL_ETIKET_ADET = 3;
const YOL_AZAMI_ETIKET = 24;

function yolEtiketi(nolar: readonly number[]): string {
  if (nolar.length <= YOL_ETIKET_ADET) return nolar.join(', ');
  return `${nolar.slice(0, YOL_ETIKET_ADET).join(', ')}… (+${nolar.length - YOL_ETIKET_ADET})`;
}

interface Hedef {
  ad: string;
  kimlik: number | null;
  n: number;
  e: number;
  d: number;
}

/** Büyüyen nokta dizisi (n, e çiftleri). */
class Iz {
  veri = new Float64Array(4096);
  boy = 0;
  ekle(n: number, e: number, enAz: number): boolean {
    if (this.boy >= 2) {
      const dn = n - this.veri[this.boy - 2]!;
      const de = e - this.veri[this.boy - 1]!;
      if (dn * dn + de * de < enAz * enAz) return false;
    }
    if (this.boy + 2 > this.veri.length) {
      if (this.veri.length >= 400_000) {
        // ~200 000 nokta üstünde eski yarıyı at (bellek sınırı)
        this.veri.copyWithin(0, this.veri.length / 2);
        this.boy -= this.veri.length / 2;
      } else {
        const v = new Float64Array(this.veri.length * 2);
        v.set(this.veri);
        this.veri = v;
      }
    }
    this.veri[this.boy++] = n;
    this.veri[this.boy++] = e;
    return true;
  }
  temizle(): void {
    this.boy = 0;
  }
  uzunluk(): number {
    let s = 0;
    for (let i = 2; i < this.boy; i += 2) s += Math.hypot(this.veri[i]! - this.veri[i - 2]!, this.veri[i + 1]! - this.veri[i - 1]!);
    return s;
  }
}

function guzelAdim(hamMetre: number): number {
  const us = Math.pow(10, Math.floor(Math.log10(hamMetre)));
  const k = hamMetre / us;
  return (k < 1.5 ? 1 : k < 3.5 ? 2 : k < 7.5 ? 5 : 10) * us;
}

function lejantSvg(tur: 'gercek' | 'kestirim' | 'yol' | 'hedef' | 'torpido'): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('width', '22');
  s.setAttribute('height', '10');
  s.setAttribute('viewBox', '0 0 22 10');
  const p = document.createElementNS(ns, 'path');
  if (tur === 'hedef') {
    p.setAttribute('d', 'M11 1 L15 5 L11 9 L7 5 Z');
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', renk('--veri-hedef'));
    p.setAttribute('stroke-width', '1.6');
  } else if (tur === 'torpido') {
    p.setAttribute('d', 'M2 5 H15 M12 2 L19 5 L12 8 Z');
    p.setAttribute('fill', '#ff9f1c');
    p.setAttribute('stroke', '#ff9f1c');
    p.setAttribute('stroke-width', '1.4');
  } else {
    p.setAttribute('d', 'M1 5 H21');
    p.setAttribute('stroke', renk(tur === 'gercek' ? '--veri-gercek' : tur === 'kestirim' ? '--veri-kestirim' : '--veri-yol'));
    p.setAttribute('stroke-width', tur === 'yol' ? '1.2' : '2');
    if (tur !== 'gercek') p.setAttribute('stroke-dasharray', tur === 'yol' ? '2 3' : '5 3');
  }
  s.append(p);
  return s;
}

panelBaslat(
  'harita',
  ({ baglanti: b, komutlar, emniyet, icerik }) => {
    const gorevOzeti = el('div', { class: 'harita-gorev-ozeti', role: 'status' }, 'Görev planı · Bağlantı yok');
    const kanvas = el('canvas', { class: 'harita-kanvas', 'aria-label': 'NED yerel düzlem haritası' });
    const kok = el('div', { class: 'harita-kok' }, kanvas);
    icerik.append(gorevOzeti, kok);

    // ---- Denetimler ----
    const arti = el('button', { class: 'dugme', type: 'button', title: 'Yakınlaştır' }, '+');
    const eksi = el('button', { class: 'dugme', type: 'button', title: 'Uzaklaştır' }, '−');
    const sigdir = el('button', { class: 'dugme', type: 'button', title: 'Senaryoyu ve izi sığdır' }, 'Sığdır');
    const takip = el('button', { class: 'dugme', type: 'button', 'aria-pressed': 'false', title: 'Aracı ortada tut' }, 'Aracı izle');
    const temizle = el('button', { class: 'dugme', type: 'button', title: 'İzleri temizle (yalnız bu pencerede)' }, 'İzleri sil');
    kok.append(
      el(
        'div',
        { class: 'harita-ust' },
        el('div', { class: 'dugme-grubu yuzen' }, arti, eksi),
        el('div', { class: 'yuzen', style: 'display:flex' }, sigdir),
        el('div', { class: 'yuzen', style: 'display:flex' }, takip),
        el('div', { class: 'yuzen', style: 'display:flex' }, temizle),
      ),
    );

    // Kayıttan izleme (A3-K112): araç kutusundaki konum ve harita izi kayıttan gelir; başlıkta işaretlenir.
    // Kutu hem yer gerçeğini (fizik/durum) hem kart kestirimini (kart/durum) gösterir: iki kanalın
    // birleşik durumu tek rozeti sürer (biri kayıttansa rozet açık kalır, iki kanal birbirini ezmez).
    const aracKaynak = kaynakIsareti();
    let fizikKaynak: 'canli' | 'kayittan' | 'yok' | null = null;
    let kartKaynak: 'canli' | 'kayittan' | 'yok' | null = null;
    const aracKaynakGuncelle = (): void => {
      if (fizikKaynak === 'kayittan' || kartKaynak === 'kayittan') aracKaynak.kayittan();
      else if (fizikKaynak === 'canli' || kartKaynak === 'canli') aracKaynak.gizle();
      else if (fizikKaynak === 'yok' || kartKaynak === 'yok') aracKaynak.yok();
    };
    const bilgi = kart('Araç', aracKaynak.cip);
    bilgi.kok.classList.add('harita-bilgi', 'yuzen');
    const oKuzey = okuma('Kuzey', 'm');
    const oDogu = okuma('Doğu', 'm');
    const oDerinlik = okuma('Derinlik', 'm');
    const oYon = okuma('Yön', '°');
    const oHiz = okuma('Hız', 'm/s');
    const oFark = okuma('Kestirim farkı', 'm');
    const izNot = el('div', { class: 'kart-not', style: 'margin-top:10px' }, '—');
    bilgi.govde.append(el('div', { class: 'okumalar' }, oKuzey.kok, oDogu.kok, oDerinlik.kok, oYon.kok, oHiz.kok, oFark.kok), izNot);
    kok.append(bilgi.kok);

    const lejant = el(
      'div',
      { class: 'harita-lejant yuzen' },
      el('div', { class: 'lejant-oge' }, lejantSvg('gercek'), 'yer gerçeği izi'),
      el('div', { class: 'lejant-oge' }, lejantSvg('kestirim'), 'kart kestirimi izi'),
      el('div', { class: 'lejant-oge' }, lejantSvg('yol'), 'görev yol noktaları'),
      el('div', { class: 'lejant-oge' }, lejantSvg('hedef'), 'hedef (senaryo)'),
      el('div', { class: 'lejant-oge' }, lejantSvg('torpido'), 'torpido'),
    );
    const imlec = el('div', { class: 'harita-imlec yuzen sabit' }, 'K —  D —');
    kok.append(lejant, imlec);
    // W5-gorev-yukleme: görev yükleme ve elle kumanda (yer istasyonu `mission_upload`, `manual`).
    // Harita paneli belge boyunca yaşar; panel aynı belgede kaldırılacak olursa `gorevKumanda.kapat()` çağrılır.
    const gorevKumanda = gorevKumandaPaneli({ baglanti: b, komutlar, emniyet });
    kok.append(gorevKumanda.kok);

    // ---- Durum ----
    const gercekIz = new Iz();
    const kestirimIz = new Iz();
    let gorevPlani: GorevOgesi[] | null = null;
    let gorevDurumu: number | null = null;
    let gorevOgesi: number | null = null;
    let yolNoktalari: YolNoktasi[] = [];
    let hedefler: Hedef[] = [];
    let bagli = false;
    let senaryoIstekNo = 0;
    const canliHedef = new Map<number, { n: number; e: number; d: number }>();
    const canliTorpido = new Map<number, { n: number; e: number; d: number; yon: number; hiz: number }>();
    const torpidoIzleri = new Map<number, Iz>();
    const gorulenHedefIdler = new Set<number>();
    const imhaIzleyici = new HedefImhaIzleyici();
    let fizikGoruldu = false;
    let arac: { n: number; e: number; d: number; yon: number; hiz: number } | null = null;
    let kestirim: { n: number; e: number; yon: number | null } | null = null;
    let sonRun: string | null = null;
    let simT = 0n;

    const gorunum = { n: 7, e: 7, olcek: 14 };
    let takipEt = false;
    let ilkSigdirma = true;
    let kirli = true;

    const C = {
      gercek: renk('--veri-gercek'),
      kestirim: renk('--veri-kestirim'),
      hedef: renk('--veri-hedef'),
      yol: renk('--veri-yol'),
      metin: renk('--metin-2'),
      metin3: renk('--metin-3'),
      vurgu: renk('--vurgu'),
    };

    function senaryoGosteriminiTemizle(ileti: string): void {
      gorevPlani = null;
      yolNoktalari = [];
      hedefler = [];
      yaz(gorevOzeti, ileti);
      kirli = true;
    }

    /** Kartın yürüttüğü öğe (yalnız yürütülürken ya da duraklatılmışken; plan dışı sırada `undefined`). */
    function etkinOge(): GorevOgesi | undefined {
      return gorevOgesi !== null && (gorevDurumu === GOREV_YURUTULUYOR || gorevDurumu === GOREV_DURAKLATILDI)
        ? gorevPlani?.[gorevOgesi]
        : undefined;
    }

    /** Geride kalan öğe sayısı: plan sırasında bu sayıdan küçük sıradaki öğeler tamamlanmıştır. */
    function tamamlananSayisi(): number {
      if (gorevPlani === null || gorevDurumu === null) return 0;
      // Yürütülen, duraklatılan ya da görevin kesildiği öğeden öncekiler.
      if (gorevDurumu === GOREV_YURUTULUYOR || gorevDurumu === GOREV_DURAKLATILDI || gorevDurumu === GOREV_IPTAL_EDILDI) {
        return Math.min(gorevOgesi ?? 0, gorevPlani.length);
      }
      return 0;
    }

    function gorevOzetiniYaz(): void {
      if (gorevPlani === null) return; // plan okunmadı: bağlantı ve yükleme iletileri yerinde kalır
      const toplam = gorevPlani.length;
      const durumAdi = gorevDurumu === null ? null : (GOREV_DURUM_ADLARI[gorevDurumu] ?? null);
      if (toplam === 0) {
        yaz(gorevOzeti, durumAdi === null ? 'Görev planı yok' : `Görev planı yok · kart: ${durumAdi}`);
        return;
      }
      if (durumAdi === null || gorevOgesi === null) {
        yaz(gorevOzeti, `Görev planı · ${tamsayi(toplam)} öğe · İlerleme verisi yok`);
        return;
      }
      const parcalar = [durumAdi];
      if (gorevDurumu === GOREV_YURUTULUYOR || gorevDurumu === GOREV_DURAKLATILDI || gorevDurumu === GOREV_IPTAL_EDILDI) {
        parcalar.push(`öğe ${tamsayi(gorevOgesi + 1)} / ${tamsayi(toplam)}`);
        const oge = gorevPlani[gorevOgesi];
        if (oge === undefined) parcalar.push('senaryo planında yok');
        else {
          if (oge.tur !== null) parcalar.push(GOREV_OGE_TURLERI[oge.tur] ?? oge.tur);
          if (oge.tur !== null && DERINLIK_HEDEFLI.has(oge.tur) && oge.derinlik !== null) {
            parcalar.push(`hedef derinliği ${sayi(oge.derinlik, 1)} m`);
          }
        }
      } else if (gorevDurumu !== GOREV_TAMAMLANDI) parcalar.push(`${tamsayi(toplam)} öğe`);
      yaz(gorevOzeti, parcalar.join(' · '));
    }

    async function senaryoyuOku(): Promise<void> {
      const istekNo = ++senaryoIstekNo;
      senaryoGosteriminiTemizle('Görev planı alınıyor…');
      try {
        const s = await b.http.cozumlenmisSenaryo();
        if (istekNo !== senaryoIstekNo) return;
        const gorev = s['gorev'] as { ogeler?: Record<string, unknown>[] } | undefined;
        const ogeler = Array.isArray(gorev?.ogeler) ? gorev.ogeler : [];
        const noktalar: YolNoktasi[] = [];
        gorevPlani = ogeler.map((oge, i) => {
          const { north_m: n, east_m: e, depth, item_type: tur, frame } = oge ?? {};
          const derinlik = typeof depth === 'number' && Number.isFinite(depth) ? depth : null;
          const planOgesi: GorevOgesi = { tur: typeof tur === 'string' ? tur : null, derinlik };
          // Yerel haritada çizilemeyen öğelerin de A5 sırası korunur.
          if (frame === 'LOCAL' && derinlik !== null &&
              typeof n === 'number' && Number.isFinite(n) && typeof e === 'number' && Number.isFinite(e)) {
            planOgesi.nokta = { no: i + 1, n, e, d: derinlik };
            noktalar.push(planOgesi.nokta);
          }
          return planOgesi;
        });
        const h = (s['hedefler'] ?? {}) as Record<string, { kimlik?: unknown; konum?: number[] }>;
        hedefler = Object.entries(h)
          .filter(([, v]) => Array.isArray(v.konum) && v.konum.length === 3)
          .map(([ad, v]) => ({
            ad,
            kimlik: typeof v.kimlik === 'number' && Number.isFinite(v.kimlik) ? v.kimlik : null,
            n: v.konum![0]!,
            e: v.konum![1]!,
            d: v.konum![2]!,
          }));
        yolNoktalari = noktalar;
        gorevOzetiniYaz();
        if (ilkSigdirma) sigdirAyarla();
        kirli = true;
      } catch (h) {
        if (istekNo !== senaryoIstekNo) return;
        senaryoGosteriminiTemizle(h instanceof A3Hatasi && h.http === 404
          ? 'Görev planı bulunamadı'
          : 'Görev planı alınamadı');
      }
    }

    b.durumDinle((bi) => {
      const yeniBagli = bi.durum === 'bagli';
      if (yeniBagli === bagli) return;
      bagli = yeniBagli;
      if (bagli) void senaryoyuOku();
      else {
        senaryoIstekNo++;
        gorevDurumu = gorevOgesi = null;
        canliHedef.clear();
        canliTorpido.clear();
        torpidoIzleri.clear();
        gorulenHedefIdler.clear();
        imhaIzleyici.temizle();
        fizikGoruldu = false;
        senaryoGosteriminiTemizle('Görev planı · Bağlantı yok');
      }
    });

    b.olaylar((o) => {
      if (!bagli || o.kaynak_kayit) return;
      const imhaSonuc = imhaIzleyici.olayIsle(o);
      if (imhaSonuc !== null) kirli = true;
      if (o.tur !== 'senaryo_yuklendi') return;
      const acilisSirasi = b.bilgi.merhaba?.son_olay_sirasi;
      // Bağlantı açılışındaki GET bu sıraya kadar yüklenen senaryoları zaten kapsar.
      // Ancak `imhaIzleyici.olayIsle(o)` yukarıda eski çalıştırmanın imha kayıtlarını temizledi (Ö-3).
      if (o.gecmisten && acilisSirasi !== undefined && !siraYeni(o.sira, acilisSirasi)) return;
      gorevDurumu = gorevOgesi = null;
      canliHedef.clear();
      canliTorpido.clear();
      torpidoIzleri.clear();
      gorulenHedefIdler.clear();
      imhaIzleyici.temizle();
      fizikGoruldu = false;
      ilkSigdirma = true;
      void senaryoyuOku();
    });

    b.abone('calistirma/durum', (c) => {
      simT = c.baslik.t_ns;
      if (sonRun === null) {
        sonRun = c.yuk.run_id; // ilk planı bağlantı dinleyicisi okuyor
        return;
      }
      if (c.yuk.run_id !== sonRun) {
        sonRun = c.yuk.run_id;
        gercekIz.temizle();
        kestirimIz.temizle();
        canliHedef.clear();
        canliTorpido.clear();
        torpidoIzleri.clear();
        gorulenHedefIdler.clear();
        imhaIzleyici.temizle();
        fizikGoruldu = false;
        ilkSigdirma = true;
        gorevDurumu = gorevOgesi = null;
        gorevOzetiniYaz();
        kirli = true;
        if (bagli && sonRun !== '') void senaryoyuOku();
      }
    });

    b.abone(
      'fizik/durum',
      (c) => {
        fizikKaynak = kayittanMi(c) ? 'kayittan' : 'canli';
        aracKaynakGuncelle();
        fizikGoruldu = true;
        canliHedef.clear();
        canliTorpido.clear();
        for (const g of c.yuk.govdeler) {
          if (g.tur === 0) {
            const eu = euler(g.q_nb);
            const yon = eu?.yon ?? 0;
            const [vn, ve] = aracNedHizi(g.q_nb, g.nu); // gövde hızı → NED, tam yönelimle
            arac = { n: g.p_n[0]!, e: g.p_n[1]!, d: g.p_n[2]!, yon, hiz: Math.hypot(vn, ve) };
            gercekIz.ekle(arac.n, arac.e, 0.05);
          } else if (g.tur === 1) {
            const eu = euler(g.q_nb);
            const [vn, ve] = aracNedHizi(g.q_nb, g.nu);
            const hiz = Math.hypot(vn, ve);
            const yon = hiz > 0.05 ? Math.atan2(ve, vn) : (eu?.yon ?? 0);
            canliTorpido.set(g.govde_id, { n: g.p_n[0]!, e: g.p_n[1]!, d: g.p_n[2]!, yon, hiz });
            let tIz = torpidoIzleri.get(g.govde_id);
            if (tIz === undefined) {
              tIz = new Iz();
              torpidoIzleri.set(g.govde_id, tIz);
            }
            tIz.ekle(g.p_n[0]!, g.p_n[1]!, 0.05);
          } else if (g.tur === 2) {
            canliHedef.set(g.govde_id, { n: g.p_n[0]!, e: g.p_n[1]!, d: g.p_n[2]! });
            gorulenHedefIdler.add(g.govde_id);
          }
        }
        kirli = true;
      },
      25,
      () => {
        // İzleme bitti, kayıttan kalan çerçeve atıldı: kayıttaki araç konumu ve izi canlı gibi kalmasın.
        fizikKaynak = 'yok';
        aracKaynakGuncelle();
        arac = null;
        canliHedef.clear();
        canliTorpido.clear();
        torpidoIzleri.clear();
        gorulenHedefIdler.clear();
        imhaIzleyici.temizle();
        fizikGoruldu = false;
        gercekIz.temizle();
        bilgiGuncelle();
        kirli = true;
      },
    );

    b.abone(
      'kart/durum',
      (c) => {
        kartKaynak = kayittanMi(c) ? 'kayittan' : 'canli';
        aracKaynakGuncelle();
        // `gorev_durumu` null: kart henüz durum bildirmedi ("yok") ya da sunucu alanı taşımıyor
        // (`kanal_surumu` 1; A3-K19). Değer listesi dışındaki durum da veri sayılmaz (A3-K24).
        // `gorev_ogesi` yalnız durumla birlikte anlamlıdır.
        const yeniDurum = c.gecersiz.includes('gorev_durumu') ? null : c.yuk.gorev_durumu;
        const yeniOge = yeniDurum === null ? null : c.yuk.gorev_ogesi;
        if (gorevDurumu !== yeniDurum || gorevOgesi !== yeniOge) {
          gorevDurumu = yeniDurum;
          gorevOgesi = yeniOge;
          gorevOzetiniYaz();
          kirli = true;
        }
        const [n, e] = c.yuk.p_n;
        if (n == null || e == null) {
          if (kestirim !== null) kirli = true;
          kestirim = null;
          return;
        }
        const eu = euler(c.yuk.q_nb);
        kestirim = { n, e, yon: eu?.yon ?? null };
        kestirimIz.ekle(n, e, 0.05);
        kirli = true;
      },
      25,
      () => {
        kartKaynak = 'yok';
        aracKaynakGuncelle();
        kestirim = null;
        kestirimIz.temizle();
        gorevDurumu = gorevOgesi = null;
        gorevOzetiniYaz();
        bilgiGuncelle();
        kirli = true;
      },
    );

    // ---- Görünüm ----
    function sigdirAyarla(): void {
      const noktalar: [number, number][] = [];
      for (const y of yolNoktalari) noktalar.push([y.n, y.e]);
      for (const h of hedefler) noktalar.push([h.n, h.e]);
      if (arac) noktalar.push([arac.n, arac.e]);
      for (let i = 0; i < gercekIz.boy; i += 40) noktalar.push([gercekIz.veri[i]!, gercekIz.veri[i + 1]!]);
      if (noktalar.length === 0) return;
      let nMin = Infinity, nMax = -Infinity, eMin = Infinity, eMax = -Infinity;
      for (const [n, e] of noktalar) {
        nMin = Math.min(nMin, n);
        nMax = Math.max(nMax, n);
        eMin = Math.min(eMin, e);
        eMax = Math.max(eMax, e);
      }
      const r = kanvas.getBoundingClientRect();
      const kenar = 70;
      const g = Math.max(120, r.width - 2 * kenar - 270);
      const y = Math.max(120, r.height - 2 * kenar);
      gorunum.olcek = Math.max(0.5, Math.min(200, Math.min(g / Math.max(4, eMax - eMin), y / Math.max(4, nMax - nMin))));
      gorunum.n = (nMin + nMax) / 2;
      // bilgi kartına yer bırakmak için merkezi biraz sağa kaydır
      gorunum.e = (eMin + eMax) / 2 + 135 / gorunum.olcek;
      ilkSigdirma = false;
      kirli = true;
    }

    function yakinlas(carpan: number, px?: number, py?: number): void {
      const r = kanvas.getBoundingClientRect();
      const x = px ?? r.width / 2;
      const y = py ?? r.height / 2;
      const eOnce = gorunum.e + (x - r.width / 2) / gorunum.olcek;
      const nOnce = gorunum.n - (y - r.height / 2) / gorunum.olcek;
      gorunum.olcek = Math.max(0.2, Math.min(400, gorunum.olcek * carpan));
      gorunum.e = eOnce - (x - r.width / 2) / gorunum.olcek;
      gorunum.n = nOnce + (y - r.height / 2) / gorunum.olcek;
      kirli = true;
    }

    arti.addEventListener('click', () => yakinlas(1.4));
    eksi.addEventListener('click', () => yakinlas(1 / 1.4));
    sigdir.addEventListener('click', () => {
      takipEt = false;
      takip.setAttribute('aria-pressed', 'false');
      sigdirAyarla();
    });
    takip.addEventListener('click', () => {
      takipEt = !takipEt;
      takip.setAttribute('aria-pressed', String(takipEt));
      kirli = true;
    });
    temizle.addEventListener('click', () => {
      gercekIz.temizle();
      kestirimIz.temizle();
      torpidoIzleri.clear();
      kirli = true;
    });

    kanvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = kanvas.getBoundingClientRect();
        yakinlas(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
      },
      { passive: false },
    );
    kanvas.addEventListener('dblclick', (e) => {
      const r = kanvas.getBoundingClientRect();
      yakinlas(1.8, e.clientX - r.left, e.clientY - r.top);
    });
    let surukle: { x: number; y: number; n: number; e: number } | null = null;
    kanvas.addEventListener('pointerdown', (e) => {
      kanvas.setPointerCapture(e.pointerId);
      surukle = { x: e.clientX, y: e.clientY, n: gorunum.n, e: gorunum.e };
      kanvas.classList.add('surukleniyor');
    });
    kanvas.addEventListener('pointermove', (e) => {
      const r = kanvas.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const ee = gorunum.e + (px - r.width / 2) / gorunum.olcek;
      const nn = gorunum.n - (py - r.height / 2) / gorunum.olcek;
      yaz(imlec, `K ${sayi(nn, 2).padStart(7)}  D ${sayi(ee, 2).padStart(7)}  m`);
      if (surukle) {
        if (takipEt && (Math.abs(e.clientX - surukle.x) > 3 || Math.abs(e.clientY - surukle.y) > 3)) {
          takipEt = false;
          takip.setAttribute('aria-pressed', 'false');
        }
        gorunum.e = surukle.e - (e.clientX - surukle.x) / gorunum.olcek;
        gorunum.n = surukle.n + (e.clientY - surukle.y) / gorunum.olcek;
        kirli = true;
      }
    });
    const birak = (): void => {
      surukle = null;
      kanvas.classList.remove('surukleniyor');
    };
    kanvas.addEventListener('pointerup', birak);
    kanvas.addEventListener('pointercancel', birak);

    // ---- Çizim ----
    function ciz(): void {
      const { g, y, oran } = kanvasBoyutla(kanvas);
      const ctx = kanvas.getContext('2d');
      if (!ctx) return;
      const G = g / oran;
      const Y = y / oran;
      ctx.setTransform(oran, 0, 0, oran, 0, 0);
      if (takipEt && arac) {
        gorunum.n = arac.n;
        gorunum.e = arac.e;
      }
      const s = gorunum.olcek;
      const X = (e: number): number => G / 2 + (e - gorunum.e) * s;
      const Yy = (n: number): number => Y / 2 - (n - gorunum.n) * s;

      // zemin
      const zemin = ctx.createRadialGradient(G / 2, Y / 2, 0, G / 2, Y / 2, Math.max(G, Y) * 0.75);
      zemin.addColorStop(0, '#0b131b');
      zemin.addColorStop(1, '#070b10');
      ctx.fillStyle = zemin;
      ctx.fillRect(0, 0, G, Y);

      // ızgara
      const adim = guzelAdim(90 / s);
      const ince = adim / 5;
      const eSol = gorunum.e - G / 2 / s;
      const eSag = gorunum.e + G / 2 / s;
      const nAlt = gorunum.n - Y / 2 / s;
      const nUst = gorunum.n + Y / 2 / s;
      ctx.lineWidth = 1;
      if (ince * s > 14) {
        ctx.strokeStyle = 'rgba(140, 170, 200, 0.045)';
        ctx.beginPath();
        for (let e = Math.ceil(eSol / ince) * ince; e <= eSag; e += ince) {
          ctx.moveTo(Math.round(X(e)) + 0.5, 0);
          ctx.lineTo(Math.round(X(e)) + 0.5, Y);
        }
        for (let n = Math.ceil(nAlt / ince) * ince; n <= nUst; n += ince) {
          ctx.moveTo(0, Math.round(Yy(n)) + 0.5);
          ctx.lineTo(G, Math.round(Yy(n)) + 0.5);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(140, 170, 200, 0.11)';
      ctx.beginPath();
      for (let e = Math.ceil(eSol / adim) * adim; e <= eSag; e += adim) {
        ctx.moveTo(Math.round(X(e)) + 0.5, 0);
        ctx.lineTo(Math.round(X(e)) + 0.5, Y);
      }
      for (let n = Math.ceil(nAlt / adim) * adim; n <= nUst; n += adim) {
        ctx.moveTo(0, Math.round(Yy(n)) + 0.5);
        ctx.lineTo(G, Math.round(Yy(n)) + 0.5);
      }
      ctx.stroke();

      // eksen etiketleri (ızgara değerleri)
      ctx.font = '10.5px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillStyle = 'rgba(160, 180, 200, 0.45)';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      for (let e = Math.ceil(eSol / adim) * adim; e <= eSag; e += adim) {
        const x = X(e);
        if (x > 40 && x < G - 40) ctx.fillText(`D ${sayi(e, adim < 1 ? 1 : 0)}`, x + 4, 56);
      }
      ctx.textBaseline = 'bottom';
      for (let n = Math.ceil(nAlt / adim) * adim; n <= nUst; n += adim) {
        const yy = Yy(n);
        if (yy > 70 && yy < Y - 20) ctx.fillText(`K ${sayi(n, adim < 1 ? 1 : 0)}`, 8, yy - 3);
      }

      // orijin
      ctx.strokeStyle = 'rgba(200, 215, 230, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(X(0) - 7, Yy(0));
      ctx.lineTo(X(0) + 7, Yy(0));
      ctx.moveTo(X(0), Yy(0) - 7);
      ctx.lineTo(X(0), Yy(0) + 7);
      ctx.stroke();
      ctx.fillStyle = 'rgba(200, 215, 230, 0.45)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('O', X(0) + 5, Yy(0) + 4);

      // yol noktaları
      if (yolNoktalari.length > 0) {
        const etkin = etkinOge()?.nokta;
        const tamamlanan = tamamlananSayisi(); // `no` 1 tabanlı: no <= tamamlanan ise geride kaldı
        ctx.strokeStyle = C.yol;
        ctx.globalAlpha = 0.55;
        ctx.setLineDash([2, 4]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        yolNoktalari.forEach((p, i) => (i === 0 ? ctx.moveTo(X(p.e), Yy(p.n)) : ctx.lineTo(X(p.e), Yy(p.n))));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        if (arac && etkin) {
          // araçtan etkin hedefe
          ctx.strokeStyle = C.vurgu;
          ctx.globalAlpha = 0.7;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(X(arac.e), Yy(arac.n));
          ctx.lineTo(X(etkin.e), Yy(etkin.n));
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const kumeler: YolKumesi[] = [];
        const esikKare = YOL_BIRLES_PX * YOL_BIRLES_PX;
        for (const p of yolNoktalari) {
          const x = X(p.e);
          const yy = Yy(p.n);
          const { no } = p;
          let eslesen: YolKumesi | undefined;
          for (const k of kumeler) {
            const dx = x - k.x;
            const dy = yy - k.y;
            if (dx * dx + dy * dy <= esikKare) {
              eslesen = k;
              break;
            }
          }
          if (eslesen !== undefined) {
            eslesen.nolar.push(no);
            if (p.d < eslesen.dEnAz) eslesen.dEnAz = p.d;
            if (p.d > eslesen.dEnCok) eslesen.dEnCok = p.d;
          } else {
            kumeler.push({ x, y: yy, ilk: no, nolar: [no], dEnAz: p.d, dEnCok: p.d });
          }
        }
        let cizilenEtiket = 0;
        for (const k of kumeler) {
          const etkinKume = etkin !== undefined && k.nolar.includes(etkin.no);
          const tamamlandi = k.nolar.every((no) => no <= tamamlanan);
          const noktaRengi = etkinKume ? C.vurgu : C.yol;
          ctx.globalAlpha = tamamlandi ? 0.35 : 1;
          ctx.fillStyle = '#0b1218';
          ctx.strokeStyle = noktaRengi;
          ctx.lineWidth = etkinKume ? 2.5 : 1.4;
          ctx.beginPath();
          ctx.arc(k.x, k.y, etkinKume ? 11 : 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = noktaRengi;
          ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(etkinKume ? etkin.no : k.ilk), k.x, k.y + 0.5);
          if ((etkinKume || cizilenEtiket < YOL_AZAMI_ETIKET) && k.x >= -20 && k.x <= G + 20 && k.y >= -20 && k.y <= Y + 20) {
            const derinlik =
              Math.abs(k.dEnCok - k.dEnAz) < 0.05
                ? `${sayi(k.dEnAz, 1)} m`
                : `${sayi(k.dEnAz, 1)}–${sayi(k.dEnCok, 1)} m`;
            const etiket = k.nolar.length > 1 ? `${yolEtiketi(k.nolar)} · ${derinlik}` : derinlik;
            ctx.textAlign = 'left';
            ctx.font = '10.5px ui-monospace, Menlo, Consolas, monospace';
            ctx.fillStyle = etkinKume ? noktaRengi : C.metin3;
            ctx.textBaseline = 'bottom';
            ctx.fillText(etiket, k.x + 11, k.y - 9);
            cizilenEtiket++;
          }
        }
        ctx.globalAlpha = 1;
        ctx.textAlign = 'left';
        ctx.font = '10.5px ui-monospace, Menlo, Consolas, monospace';
      }

      // hedefler (senaryo konumu; canlı gövde konumu varsa onu kullan, imha edilenleri işaretle)
      const hedefCiz = (n: number, e: number, d: number, ad: string, imha: boolean): void => {
        const x = X(e);
        const yy = Yy(n);
        if (imha) {
          ctx.save();
          ctx.globalAlpha = 0.65;
          ctx.strokeStyle = '#f85149';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([3, 2]);
          ctx.beginPath();
          ctx.moveTo(x, yy - 9);
          ctx.lineTo(x + 9, yy);
          ctx.lineTo(x, yy + 9);
          ctx.lineTo(x - 9, yy);
          ctx.closePath();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x - 7, yy - 7);
          ctx.lineTo(x + 7, yy + 7);
          ctx.moveTo(x + 7, yy - 7);
          ctx.lineTo(x - 7, yy + 7);
          ctx.stroke();
          const etiket = `${ad} · İMHA`;
          ctx.fillStyle = '#f85149';
          ctx.textBaseline = 'middle';
          ctx.fillText(etiket, x + 14, yy);
          const genislik = ctx.measureText(ad).width;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(x + 14, yy);
          ctx.lineTo(x + 14 + genislik, yy);
          ctx.stroke();
          ctx.restore();
          return;
        }
        ctx.strokeStyle = C.hedef;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, yy - 9);
        ctx.lineTo(x + 9, yy);
        ctx.lineTo(x, yy + 9);
        ctx.lineTo(x - 9, yy);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, yy, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = C.hedef;
        ctx.fill();
        ctx.fillStyle = C.metin;
        ctx.textBaseline = 'middle';
        ctx.fillText(`${ad} · ${sayi(d, 1)} m`, x + 14, yy);
      };
      const cizilenCanliHedef = new Set<number>();
      for (const h of hedefler) {
        let canli: { id: number; n: number; e: number; d: number } | null = null;
        if (h.kimlik !== null && canliHedef.has(h.kimlik)) {
          const v = canliHedef.get(h.kimlik)!;
          canli = { id: h.kimlik, ...v };
        } else if (hedefler.length === 1 && canliHedef.size === 1) {
          const ilk = canliHedef.entries().next().value;
          if (ilk !== undefined) canli = { id: ilk[0], ...ilk[1] };
        }
        if (canli !== null) {
          cizilenCanliHedef.add(canli.id);
          hedefCiz(canli.n, canli.e, canli.d, h.ad, false);
        } else {
          const imha =
            imhaIzleyici.imhaMi(h.ad, h.kimlik) ||
            (fizikGoruldu && ((h.kimlik !== null && gorulenHedefIdler.has(h.kimlik)) || (hedefler.length === 1 && gorulenHedefIdler.size > 0)));
          hedefCiz(h.n, h.e, h.d, h.ad, imha);
        }
      }
      for (const [id, v] of canliHedef) {
        if (!cizilenCanliHedef.has(id)) hedefCiz(v.n, v.e, v.d, `gövde ${id}`, false);
      }

      // izler
      const izCiz = (iz: Iz, rk: string, kesik: boolean, kalinlik: number): void => {
        if (iz.boy < 4) return;
        ctx.strokeStyle = rk;
        ctx.lineWidth = kalinlik;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.setLineDash(kesik ? [6, 4] : []);
        ctx.beginPath();
        const v = iz.veri;
        ctx.moveTo(X(v[1]!), Yy(v[0]!));
        for (let i = 2; i < iz.boy; i += 2) ctx.lineTo(X(v[i + 1]!), Yy(v[i]!));
        ctx.stroke();
        ctx.setLineDash([]);
      };
      izCiz(gercekIz, C.gercek, false, 2);
      izCiz(kestirimIz, C.kestirim, true, 1.5);
      for (const tIz of torpidoIzleri.values()) izCiz(tIz, '#ffb703', false, 1.8);

      // uçuşta olan torpidolar (parlak ok)
      for (const [id, tp] of canliTorpido) {
        const tx = X(tp.e);
        const ty = Yy(tp.n);
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(tp.yon);
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(4.5, 6);
        ctx.lineTo(0, 3);
        ctx.lineTo(-4.5, 6);
        ctx.closePath();
        ctx.fillStyle = '#ff9f1c';
        ctx.shadowColor = 'rgba(255, 159, 28, 0.75)';
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#ffb703';
        ctx.font = '600 10.5px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`T#${id} · ${sayi(tp.hiz, 1)} m/s`, tx + 11, ty);
      }

      // araç simgeleri
      const aracCiz = (n: number, e: number, yon: number, rk: string, dolu: boolean): void => {
        const x = X(e);
        const yy = Yy(n);
        const boy = Math.max(15, 0.6 * s);
        ctx.save();
        ctx.translate(x, yy);
        ctx.rotate(yon); // ekranda kuzey yukarı, doğu sağ: pruva açısı saat yönünde
        ctx.beginPath();
        ctx.moveTo(0, -boy * 0.62);
        ctx.lineTo(boy * 0.4, boy * 0.42);
        ctx.lineTo(0, boy * 0.22);
        ctx.lineTo(-boy * 0.4, boy * 0.42);
        ctx.closePath();
        if (dolu) {
          ctx.fillStyle = rk;
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = 6;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          ctx.strokeStyle = rk;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        ctx.restore();
      };
      if (kestirim && arac) {
        ctx.strokeStyle = 'rgba(217, 89, 38, 0.6)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(X(arac.e), Yy(arac.n));
        ctx.lineTo(X(kestirim.e), Yy(kestirim.n));
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (kestirim) aracCiz(kestirim.n, kestirim.e, kestirim.yon ?? 0, C.kestirim, false);
      if (arac) aracCiz(arac.n, arac.e, arac.yon, C.gercek, true);

      // ölçek çubuğu
      const olcekM = guzelAdim(110 / s);
      const olcekPx = olcekM * s;
      const ox = G - 16 - olcekPx - 46;
      const oy = Y - 58;
      ctx.fillStyle = 'rgba(14,19,25,0.85)';
      ctx.fillRect(ox - 6, oy - 20, olcekPx + 12 + 40, 30);
      ctx.strokeStyle = C.metin;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ox, oy - 4);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + olcekPx, oy);
      ctx.lineTo(ox + olcekPx, oy - 4);
      ctx.stroke();
      ctx.fillStyle = C.metin;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
      ctx.fillText(`${sayi(olcekM, olcekM < 1 ? 1 : 0)} m`, ox + olcekPx + 6, oy + 4);

      // kuzey oku
      const kx = G - 300;
      const ky = 34;
      if (kx > 200) {
        ctx.strokeStyle = 'rgba(200,215,230,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(kx, ky, 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(kx, ky - 13);
        ctx.lineTo(kx + 5, ky + 4);
        ctx.lineTo(kx, ky + 1);
        ctx.lineTo(kx - 5, ky + 4);
        ctx.closePath();
        ctx.fillStyle = C.metin;
        ctx.fill();
        ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('K', kx, ky + 19);
      }
    }

    function bilgiGuncelle(): void {
      if (arac) {
        oKuzey.ayarla(sayi(arac.n, 2), kestirim ? `kart ${sayi(kestirim.n, 2)}` : 'kart —');
        oDogu.ayarla(sayi(arac.e, 2), kestirim ? `kart ${sayi(kestirim.e, 2)}` : 'kart —');
        oDerinlik.ayarla(sayi(arac.d, 2));
        oYon.ayarla(yonDerece(arac.yon), kestirim?.yon != null ? `kart ${yonDerece(kestirim.yon)}` : 'kart —');
        oHiz.ayarla(sayi(arac.hiz, 2));
        oFark.ayarla(kestirim ? sayi(Math.hypot(kestirim.n - arac.n, kestirim.e - arac.e), 2) : '—', 'yatay');
      } else {
        oKuzey.ayarla('—', kestirim ? `kart ${sayi(kestirim.n, 2)}` : 'kart —');
        oDogu.ayarla('—', kestirim ? `kart ${sayi(kestirim.e, 2)}` : 'kart —');
        oDerinlik.ayarla('—');
        oYon.ayarla('—', kestirim?.yon != null ? `kart ${yonDerece(kestirim.yon)}` : 'kart —');
        oHiz.ayarla('—');
        oFark.ayarla('—', 'yatay');
      }
      yaz(izNot, `iz ${sayi(gercekIz.uzunluk(), 1)} m · sim ${simZamani(simT)}`);
    }

    let sonCizim = 0;
    let sonBilgi = 0;
    const dongu = (t: number): void => {
      requestAnimationFrame(dongu);
      if (document.hidden) return;
      if (t - sonBilgi > 250) {
        sonBilgi = t;
        bilgiGuncelle();
      }
      if (!kirli || t - sonCizim < 33) return;
      sonCizim = t;
      kirli = false;
      ciz();
    };
    requestAnimationFrame(dongu);
    new ResizeObserver(() => {
      kirli = true;
    }).observe(kanvas);
  },
  { icerikSinifi: 'tam harita-panel' },
);
