// Kartların veri kaynağı işareti (kayıttan izleme; A3-K28 `kaynak_kayit`, K112).
//
// İzleme sırasında kanallar kayıttan yayınlanır; o değerler CANLI durum değildir. Emniyetle ilgili
// kartlar (acil durdurma, emniyet girdileri, emniyet zinciri, araç silahlılığı) bunu başlıklarında
// açıkça yazar. İzleme bitince bağlantı katmanı kayıttan kalan çerçeveyi atar ve "değer yok"
// bildirir (`A3Baglanti.abone`'nin dördüncü bağımsız değişkeni); kart o zaman değerlerini siler.

import { kayittanMi, type Cerceve } from '../a3/cerceve';
import { el, yaz } from './dom';

export const KAYITTAN_METNI = 'KAYITTAN · canlı durum değil';
export const DEGER_YOK_METNI = 'CANLI DEĞER YOK';

export interface KaynakIsareti {
  /** Kart başlığına eklenecek rozet (kayıttan değilken ve değer varken gizli). */
  cip: HTMLElement;
  /** Her çerçevede çağrılır; çerçeve kayıttansa rozet görünür. */
  cerceve(c: Pick<Cerceve, 'baslik'>): void;
  /** Kanalın değeri atıldığında çağrılır (izleme bitti, canlı değer gelmedi). */
  yok(): void;
}

export function kaynakIsareti(): KaynakIsareti {
  const cip = el('span', { class: 'cip uyari kaynak-cip', hidden: true, role: 'status' });
  return {
    cip,
    cerceve(c) {
      const kayittan = kayittanMi(c);
      cip.hidden = !kayittan;
      if (kayittan) {
        yaz(cip, KAYITTAN_METNI);
        cip.title = 'Bu değerler kayıttan izleme sırasında kayıttan yayınlandı (A3-K112); aracın ve sunucunun şu anki durumu değildir.';
      }
    },
    yok() {
      cip.hidden = false;
      yaz(cip, DEGER_YOK_METNI);
      cip.title = 'İzleme bitti; kayıttan kalan değer atıldı. Sunucu bu kanal için canlı değer bildirmedi.';
    },
  };
}
