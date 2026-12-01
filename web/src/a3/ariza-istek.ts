// A3 arıza enjeksiyonu istek katmanı (W5-ariza-enjeksiyon; A3 §3.6, A3-K81…K88).
//
// Dört A3 arıza ucu:
//   GET  /api/v1/arizalar/katalog
//   GET  /api/v1/arizalar/etkin
//   POST /api/v1/arizalar
//   POST /api/v1/arizalar/{fault_id}/kaldir
//
// Durum değiştiren iki uç `KomutYoneticisi.gonderGenel` üzerinden gider:
// 202 `kuyrukta` → `komut_sonucu` olayı (kaçarsa `GET /komutlar/{komut_no}`).
// İstemci iyimser gösterim yapmaz ve başarısız isteği kendiliğinden yinelemez.

import type { A3Baglanti } from './baglanti';
import { A3Hatasi } from './http';
import type { KomutKaydi, KomutYoneticisi } from './komut';

export type ArizaSinifiAdi = 'sensor' | 'aktuator' | 'guc' | 'baglanti' | 'protokol' | 'sistem';

export interface ArizaKatalogTuru {
  sinif: ArizaSinifiAdi;
  tur: string;
  hedef_turu: string;
  parametre_semasi: Record<string, unknown>;
}

export interface YanitArizaKatalogu {
  sonuc: 'kabul';
  turler: ArizaKatalogTuru[];
}

export interface EtkinArizaJson {
  fault_id: string;
  sinif: ArizaSinifiAdi;
  hedef: string;
  tur: string;
  kaynak: 'senaryo' | 'elle';
  baslangic_adimi: number;
  bitis_adimi: number | null;
}

export interface YanitArizaEtkin {
  sonuc: 'kabul';
  arizalar: EtkinArizaJson[];
}

export interface YanitKuyruktaAriza {
  sonuc: 'kuyrukta';
  komut_no: number;
  fault_id: string;
  yineleme?: boolean;
}

export interface ArizaEkleSonucu {
  kayit: KomutKaydi;
  faultId: string | null;
  hata: A3Hatasi | null;
}

export class ArizaIstekleri {
  constructor(
    private readonly baglanti: A3Baglanti,
    private readonly komutlar: KomutYoneticisi,
  ) {}

  katalog(): Promise<YanitArizaKatalogu> {
    return this.baglanti.http.istek<YanitArizaKatalogu>('GET', '/arizalar/katalog');
  }

  etkin(): Promise<YanitArizaEtkin> {
    return this.baglanti.http.istek<YanitArizaEtkin>('GET', '/arizalar/etkin');
  }

  /**
   * `POST /api/v1/arizalar`: `istek_ariza` gövdesiyle elle arıza enjekte eder (A3-K81…K85).
   * 202 yanıtındaki `fault_id` (`E<n>`) ve 422 `senaryo_gecersiz` durumunda A5 raporu taşıyan
   * `A3Hatasi` çağıran panele döndürülür.
   */
  async ekle(
    tanim: Record<string, unknown>,
    ozet: string,
    onKabul?: (faultId: string) => void,
  ): Promise<ArizaEkleSonucu> {
    const beklenen = this.komutlar.beklenen();
    if (beklenen === null || beklenen.run_id === null) {
      const kayit = this.komutlar.engelle(
        'ariza_ekle',
        'canli_calistirma_yok',
        'Gönderilmedi: arıza enjeksiyonu yalnız çalışan ya da duraklatılmış çalıştırmada yapılabilir.',
        ozet,
      );
      return { kayit, faultId: null, hata: null };
    }
    let faultId: string | null = null;
    let hata: A3Hatasi | null = null;
    const kayit = await this.komutlar.gonderGenel(
      'ariza_ekle',
      async () => {
        try {
          const y = await this.baglanti.http.komut<YanitKuyruktaAriza>('/arizalar', {
            beklenen_run_id: beklenen.run_id,
            tanim,
          });
          faultId = y.fault_id;
          onKabul?.(y.fault_id);
          return y;
        } catch (h) {
          if (h instanceof A3Hatasi) hata = h;
          throw h;
        }
      },
      { cifteEngel: true, ozet },
    );
    return { kayit, faultId, hata };
  }

  /**
   * `POST /api/v1/arizalar/{fault_id}/kaldir`: etkin arızayı kaldırır (senaryo ya da elle; A3-K87).
   */
  kaldir(faultId: string): Promise<KomutKaydi> {
    const beklenen = this.komutlar.beklenen();
    if (beklenen === null || beklenen.run_id === null) {
      return Promise.resolve(
        this.komutlar.engelle(
          'ariza_kaldir',
          'canli_calistirma_yok',
          'Gönderilmedi: arıza kaldırma yalnız çalışan ya da duraklatılmış çalıştırmada yapılabilir.',
          faultId,
        ),
      );
    }
    return this.komutlar.gonderGenel(
      'ariza_kaldir',
      () =>
        this.baglanti.http.komut(`/arizalar/${encodeURIComponent(faultId)}/kaldir`, {
          beklenen_run_id: beklenen.run_id,
        }),
      { ozet: faultId },
    );
  }
}
