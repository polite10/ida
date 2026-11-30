# W5-ariza-enjeksiyon uygulama raporu

**Durum (2026-12-01)** — Kısmi uygulama. `/panel/ariza.html` sayfasında etkin araç arızaları salt okunur gösteriliyor. Torpido atış kontrolüyle ortak HIL/SIL ortamı nedeniyle canlı arıza ekleme ve kaldırma kapsam dışı bırakıldı. [Görev belgesi](../W5-ariza-enjeksiyon.md) · [Mimari iskelet](../../mimari/00-iskelet.md)

## HTTP uçları

| Uç | Sim sunucusu | Sahte A3 |
|---|---|---|
| `GET /api/v1/arizalar/katalog` | Uygulanmadı. | Uygulanmadı. |
| `GET /api/v1/arizalar/etkin` | Uygulanmadı. Panel mevcut `ariza/etkin` WebSocket kanalına abone olur. | Önceden bulunan uç korunuyor. |
| `POST /api/v1/arizalar` | Uygulanmadı. | Uygulanmadı. |
| `POST /api/v1/arizalar/{fault_id}/kaldir` | Uygulanmadı. | Uygulanmadı. |

[A3 uç tablosu ve §4.10](../../sozlesmeler/A3-web.md) · [Sim A3 yönlendirmesi](../../../sim/a3/src/cekirdek.cpp) · [Sahte A3 yönlendirmesi](../../../web/arac/sahte-a3/sunucu.ts)

## Katalog, retler ve yayın

- Katalog uygulanmadığı için katalogda yeni arıza türü yok. Panel, mevcut yayındaki `baro0`, `batarya0`, `sizinti0`, itici, batarya ve bara hedeflerine ait etkin kayıtların türünü, kaynağını, başlangıç ve planlanan bitiş adımını gösterir. [Panel](../../../web/src/paneller/ariza.ts) · [Sensör kimlikleri](../../../sim/sensor/src/ayarlar.cpp) · [Sim yayını](../../../sim/sunucu/src/sunucu.cpp)
- Görev belgesindeki sanal emniyet girdisi, silahlandırma, atış izni, fırlatıcı, bağlantı, protokol ve sistem arızası retleri için yeni bir `422 gecersiz_deger` yolu veya `ariza_degisti` olayı uygulanmadı. [Görev belgesi](../W5-ariza-enjeksiyon.md)
- Elle arızaların zamanlaması, A5 doğrulaması, kimlik ve tohum türetimi, adım sınırında dağıtımı ve kaldırılması, A6 kaydı, panel formu ve komut sonucu takibi uygulanmadı. Mevcut senaryo arızaları panelin veri kaynağıdır. [A3 §4.10](../../sozlesmeler/A3-web.md) · [Sim yayını](../../../sim/sunucu/src/sunucu.cpp)

## Seçilen okumalar

- Panel, `yuk_ariza_etkin` yükündeki `kaynak` değerlerini `Senaryo` ve `Elle` olarak gösterir. Sözleşmedeki süresiz bitiş değeri çözücüden `null` gelir ve `Süresiz` yazılır. Sahte ve gerçek yayındaki mevcut itici hedef biçimleri tanınır. Bağlantı veya çalıştırma kimliği değişince eski liste temizlenir. [A3 yük tanımı](../../sozlesmeler/A3-web.md) · [Panel](../../../web/src/paneller/ariza.ts) · [Sahte dünya](../../../web/arac/sahte-a3/dunya.ts)

## Doğrulama

Derleme ve çalıştırma yapılmadı. TypeScript strict derlemesi, tarayıcıdaki panel davranışı ve gerçek veya sahte A3 akışıyla çalışma doğrulanmadı. Test yazılmadı, değiştirilmedi ve koşturulmadı. Commit, dal değişikliği ve ağ erişimi yapılmadı. [Görev kuralları](../W5-ariza-enjeksiyon.md)
