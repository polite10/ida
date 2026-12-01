// Sahte A3 sunucusunun kayıt deposu ve izleme komut tabloları (W5-kayit-izleme; yalnız geliştirme).
//
// A3 §4.13'ün en yalın karşılığı: iki sabit örnek kayıt (biri kapanmış, biri kapanmamış), çalışan
// koşunun kaydı için dinamik üçüncü bir giriş (kapanmamış; silinemez, A3-K111) ve `izleme/*` komutları
// için durum ve şema tabloları. Kayıt dosyaları GERÇEK MCAP DEĞİLDİR: içerik "SAHTE KAYIT" metnidir.
// İzleme sırasında öteki kanallar kayıttan yeniden yayınlanmaz (yalnız `calistirma/durum`, olaylar);
// durum makinesi `dunya.ts` içindedir.

import { createHash } from 'node:crypto';

import { A3_SURUMU } from '../../src/a3/katalog';

export const RUN_ID_DESENI = /^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$/;

/** Tablo 4.7a `izleme/baslat` sütunu (A3-K69) ve izlemedeki komutlar. */
export const IZLEME_KOMUT_DURUMLARI: Record<string, readonly string[]> = {
  izleme_baslat: ['bos', 'yuklendi', 'bitti', 'durduruldu', 'hata'],
  izleme_oynat: ['izleme'],
  izleme_duraklat: ['izleme'],
  izleme_ara: ['izleme'],
  izleme_hiz: ['izleme'],
  izleme_bitir: ['izleme'],
};

export const IZLEME_KOMUT_SEMALARI: Record<string, string> = {
  izleme_baslat: 'istek_izleme_baslat',
  izleme_oynat: 'istek_izleme',
  izleme_duraklat: 'istek_izleme',
  izleme_ara: 'istek_izleme_ara',
  izleme_hiz: 'istek_izleme_hiz',
  izleme_bitir: 'istek_izleme',
};

/** İzleme sürerken reddedilen canlı çalıştırma komutları (A3-K69: 409 `izleme_etkin`). */
export const IZLEME_ENGELLI_KOMUTLAR: readonly string[] = ['baslat', 'duraklat', 'surdur', 'adimla', 'hiz', 'durdur', 'sifirla'];

interface KayitOzeti {
  run_id: string;
  dosya: string;
  boyut_bayt: number;
  baslangic_utc: string;
  sure_ns: number | null;
  kademe: 'olaylar' | 'telemetri' | 'tam';
  kip: string;
  gecerli: boolean | null;
  tekrar_guvencesi: 'yok' | 'izleme' | 'fizik' | 'girdi';
  kapanmis: boolean;
  a6_surumu: string;
}

interface SahteKayit {
  ozet: KayitOzeti;
  ust_veri: Record<string, Record<string, string>>;
  ekler: { ad: string; media_type: string; boyut_bayt: number }[];
  icerik: Buffer;
}

export interface CanliKosu {
  run_id: string | null;
  durum: string;
  kip: string;
}

const CANLI_DURUMLAR = ['hazirlaniyor', 'kosuyor', 'duraklatildi'];

function sha(m: string): string {
  return 'sha256:' + createHash('sha256').update(m).digest('hex');
}

/** `YYYYMMDD-hhmmss-xxxxxx` → ISO 8601 UTC (A3-K63: kimlik UTC başlangıç anını taşır). */
function runIdUtc(runId: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-/.exec(runId);
  return m === null ? '1970-01-01T00:00:00Z' : `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
}

function icerikUret(runId: string, bayt: number): Buffer {
  const baslik = `İDA SAHTE KAYIT (gerçek MCAP değildir) ${runId}\n`;
  return Buffer.from(baslik.repeat(Math.ceil(bayt / Buffer.byteLength(baslik)))).subarray(0, bayt);
}

function ornek(runId: string, ek: Partial<KayitOzeti> & { sure_ns: number | null; kapanmis: boolean; bayt: number }): SahteKayit {
  const icerik = icerikUret(runId, ek.bayt);
  const ozet: KayitOzeti = {
    run_id: runId,
    dosya: `${runId}.mcap`,
    boyut_bayt: icerik.length,
    baslangic_utc: runIdUtc(runId),
    sure_ns: ek.sure_ns,
    kademe: ek.kademe ?? 'telemetri',
    kip: ek.kip ?? 'sil',
    gecerli: ek.gecerli === undefined ? true : ek.gecerli,
    tekrar_guvencesi: ek.tekrar_guvencesi ?? 'fizik',
    kapanmis: ek.kapanmis,
    a6_surumu: '1.0',
  };
  const ust_veri: Record<string, Record<string, string>> = {
    ida_kayit: {
      a6_surumu: '1.0',
      a3_surumu: A3_SURUMU,
      run_id: runId,
      kip: ozet.kip,
      kayit_kademesi: ozet.kademe,
      tohum: '20261121',
      senaryo_ozeti: sha('senaryo ' + runId),
      senaryo_kaynak_ozetleri: JSON.stringify({ 'z1.toml': sha('z1.toml') }),
      sim_surumu: 'sahte-a3 (sahte veri)',
      platform: 'macos-arm64',
      baslangic_utc: ozet.baslangic_utc,
    },
  };
  if (ozet.kapanmis) {
    ust_veri.ida_kayit_kapanis = {
      bitis_durumu: 'bitti',
      son_sim_t_ns: String(ozet.sure_ns ?? 0),
      gecerli: String(ozet.gecerli === true),
      kayit_eksik: 'false',
      tekrar_guvencesi: ozet.tekrar_guvencesi,
    };
  }
  return { ozet, ust_veri, ekler: [{ ad: 'cozumlenmis_senaryo.json', media_type: 'application/json', boyut_bayt: 1832 }], icerik };
}

export class SahteKayitDeposu {
  private readonly kayitlar = new Map<string, SahteKayit>();

  constructor() {
    for (const k of [
      ornek('20261130-101500-a1b2c3', { sure_ns: 138_400_000_000, kapanmis: true, bayt: 6144 }),
      // Kapanmamış (kurtarılan) kayıt: süresi önek kadardır, yalnız izleme güvencesi (A6 §5).
      ornek('20261129-181200-0d4e5f', { sure_ns: 42_000_000_000, kapanmis: false, bayt: 3072, kademe: 'olaylar', kip: 'hil_1x', gecerli: null, tekrar_guvencesi: 'izleme' }),
    ]) {
      this.kayitlar.set(k.ozet.run_id, k);
    }
  }

  /** Çalışan koşunun kaydı: kapanmamış, silinemez (A3-K111); koşu bitince listeden çıkar (sahte). */
  private canli(c: CanliKosu): SahteKayit | null {
    if (c.run_id === null || !CANLI_DURUMLAR.includes(c.durum)) return null;
    return ornek(c.run_id, { sure_ns: null, kapanmis: false, bayt: 4096, kip: c.kip, gecerli: null, tekrar_guvencesi: 'yok' });
  }

  liste(c: CanliKosu): KayitOzeti[] {
    const canli = this.canli(c);
    return [...(canli === null ? [] : [canli.ozet]), ...[...this.kayitlar.values()].map((k) => k.ozet)];
  }

  bul(runId: string, c: CanliKosu): SahteKayit | undefined {
    if (!RUN_ID_DESENI.test(runId)) return undefined; // dizin dışına çıkış yok: biçim dışı kimlik "yok" sayılır
    const canli = this.canli(c);
    if (canli !== null && canli.ozet.run_id === runId) return canli;
    return this.kayitlar.get(runId);
  }

  /** `izleme/baslat` için kaydın süresi (ns); kayıt yoksa ya da süresi bilinmiyorsa null. */
  sure(runId: string): number | null {
    return this.kayitlar.get(runId)?.ozet.sure_ns ?? null;
  }

  /** `sil`: 'silindi', çalışan koşunun kaydı için 'etkin', yoksa 'yok'. */
  sil(runId: string, c: CanliKosu): 'silindi' | 'etkin' | 'yok' {
    if (!RUN_ID_DESENI.test(runId)) return 'yok';
    if (this.canli(c)?.ozet.run_id === runId) return 'etkin';
    return this.kayitlar.delete(runId) ? 'silindi' : 'yok';
  }
}
