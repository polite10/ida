# W5 web görev gösterimi

Haritanın üstündeki özet, senaryoda görev planı varsa toplam öğe sayısını ve “İlerleme verisi yok” bilgisini gösterir. Plan yokken veya bağlantı kesildiğinde satır nötr bir boş durum gösterir. Bağlantı kurulduğunda, yeni bir çalıştırma kimliği bildirildiğinde veya canlı `senaryo_yuklendi` olayı geldiğinde plan salt okunur HTTP ucundan yenilenir. Kopuştan veya sonraki okumadan önce başlatılmış bir isteğin geciken yanıtı yok sayılır. [Harita paneli](../../../web/src/paneller/harita.ts) · [Harita stilleri](../../../web/src/ortak/paneller.css#L335) · [A3-K77 ve K80](../../sozlesmeler/A3-web.md#49-senaryo)

## Kullanılan veriler

| A3 kaynağı | Kullanılan alanlar |
|---|---|
| `GET /api/v1/senaryo/cozumlenmis` (A3-K80) | A5 `gorev.ogeler` dizisinin uzunluğu plan toplamıdır. `frame = LOCAL` olan öğeler `north_m`, `east_m` ve `depth` ile çizilir. `YolKumesi` birleşik etiketleri ve derinlik aralıklarını korur. Etiket numaraları, haritada çizilemeyen öğeler de hesaba katılarak plan listesindeki 1 tabanlı sırayı gösterir. |
| `olay` ve `calistirma/durum` | `senaryo_yuklendi` ve `run_id`, planı yeniden okumak için kullanılır. |
| `fizik/durum` ve `kart/durum` | Mevcut fizik ve kart konum izleri kendi `p_n` alanlarını kullanır. |

[A3 kanal kataloğu](../../sozlesmeler/A3-web.md#33-kanal-kataloğu) · [A5 görev öğeleri](../../sozlesmeler/A5-senaryo.md#L315) · [Üretilen katalog](../../../web/src/a3/katalog.ts#L1611) · [Katalog üreticisi](../../../web/arac/uret-katalog.mjs)

## A3’te eksik kalan ilerleme verisi

- `kart/durum` ve `yer_istasyonu/durum` aynı `yuk_kart_durum` yükünü kullanır. Bu yükte canlı görev durumu, etkin öğe sırası, toplam, tür veya hedef alanı yok. A1 `IDA_STATUS` içindeki `mission_state` ve `mission_item` A3’ün tipli yüklerine aktarılmıyor. A3 `yer_istasyonu/mavlink` yükü `yon` ve `cerceve` alanlarını tanımlıyor. Bu ham kanalın yayınlayıcısı mevcut sim sunucusunda veya sahte A3 sunucusunda statik incelemede bulunamadı. [A3 kart yükü](../../sozlesmeler/A3-web.md#yuk_kart_durum) · [A3 ham kanal](../../sozlesmeler/A3-web.md#yuk_yer_istasyonu_mavlink) · [A1 `IDA_STATUS`](../../sozlesmeler/A1-kart-baglantisi.md#L340) · [Sim sunucusundaki `kart_yayinla`](../../../sim/sunucu/src/sunucu.cpp)
- `gorev.ogeler` planlanan `item_type` ve `depth` değerlerini içerir. Kartın hangi öğeyi yürüttüğü bilinmediğinden etkin `i / N`, etkin tür ve hedef derinliği gösterilemiyor. Etkin hedef veya küme vurgusu, tamamlanan noktaların soluklaşması ve araçtan etkin hedefe çizgi de aynı nedenle uygulanamadı. `calistirma/durum.durum` simülatörün çalıştırma durumunu bildirir. `senaryo_ogesi_uygulandi` ise senaryo zaman çizelgesine aittir. [A5 görev öğeleri](../../sozlesmeler/A5-senaryo.md#L315) · [A3 çalıştırma yükü](../../sozlesmeler/A3-web.md#yuk_calistirma_durum) · [A3 olay kataloğu](../../sozlesmeler/A3-web.md#L682)

## Doğrulama

`cd web && ./node_modules/.bin/tsc -p tsconfig.json --noEmit` başarılı oldu. Tarayıcı görünümü ve canlı SIL/HIL davranışı denenmedi. Test yazılmadı veya çalıştırılmadı.
