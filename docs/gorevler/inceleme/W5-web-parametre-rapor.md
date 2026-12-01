# W5 web parametreleri uygulama raporu

## Yapılanlar

- Kök panel listesinden ve kabuk sekmelerinden açılan `/panel/parametreler.html` sayfası eklendi. Ad, kimlik, tip ve sınıf bilgileriyle süzülebilen tablo 219 parametre gösteriyor. `Oku`, seçim varsa seçili satırları, seçim yoksa görünen satırları sırayla okur. Panel, bir okumanın sonucunu bekler ve parametre istekleri arasında en az 210 ms bırakır. [Panel](../../../web/src/paneller/parametreler.ts)
- `Uygula`, süzgeç dışında kalanlar dahil geçerli değişiklikleri tek `param_apply` isteğine toplar. Geçerli bir kart okumasıyla aynı değere sahip girişler gönderim listesinden çıkarılır. Tip ve aralık hatası içeren taslaklar uygulamayı engeller. F32 değerlerinin eşitliği telin duyarlığında karşılaştırılır. Karttan okunan sütun yalnız eşleşen bir `param_get` kabulünde güncellenir. Yazma sonrasında önceki okumalar yeniden okunması gereken değerler olarak işaretlenir. [İstek ve değer denetimi](../../../web/src/a3/param-istek.ts) · [Panel](../../../web/src/paneller/parametreler.ts)
- Parametre tablosu `core/src/param/param_listesi.inc` ve dahil ettiği `.def` dosyalarından üretiliyor. A4 §3.9’daki sınıflarla birlikte kullanılan çekirdek tablosunda A ve B sınıfları var. Üretim komutu `web/` altında `node arac/uret-parametreler.mjs`. [Üreteç](../../../web/arac/uret-parametreler.mjs) · [Üretilen tablo](../../../web/src/a3/parametre-tablosu.ts) · [A4](../../sozlesmeler/A4-port.md)
- Sahte A3 sunucusu çekirdek tablosunun varsayılanlarıyla başlayan bir bellek tablosu tutuyor. `param_get` bilinen kimlik için tür ve değeri bildiriyor. Mevcut bileşik `param_apply` ve `param_save` kabul akışı, gelen bilinen ve türü eşleşen değerleri bu tabloya yazıyor. [Sahte A3](../../../web/arac/sahte-a3/sunucu.ts)

## Katalog ve sözleşme okumaları

- `param_get` yalnız `param_id` taşır. `param_apply`, `param_id`, `param_type` ve `value` içeren 1–997 öğelik `params` dizisi taşır. Katalogda üç komut da nötr ve `onay: false`. Panel gönderimi `EmniyetIstekleri.yerGonder` üzerinden yapar. Silahlı durumdaki ve parametre gruplarındaki ret kararları sunucu ve kartın mevcut denetimlerine aittir. [Katalog](../../../protocol/komutlar.json) · [A3-K100…K103](../../sozlesmeler/A3-web.md) · [A4-K81/K82](../../sozlesmeler/A4-port.md)
- `Kalıcı kaydet`, kutu işaretlendikten sonra `param_save` için `params: []` gönderir. Ağ geçidi bu istekle `PARAM_COMMIT` ve ardından `PARAM_SAVE` yürütür. Önceki bir başarısız zincirden kartta bekleyen `PARAM_SET` değerleri de bu commit’e girebilir. Panel bu olasılığı gösterir. Kayıt kabulü ve varsa `save_gen`, `save_len`, `save_crc` gösterilir. Platformun kalıcı yazmayı tamamlama durumu A4-K83 uyarınca ayrı bir sonuçtur. [Ağ geçidi raporu](W5-gorev-yukleme-rapor.md) · [A4-K81…K83](../../sozlesmeler/A4-port.md)
- HTTP 202 kuyruk kabulü olarak gösterilir. Nihai sonuç `yer_istasyonu_yaniti` olayından komut numarasıyla eşlenir. Kabul edilen okumada kimlik, tip ve sayısal değer doğrulanır. Bileşik kabulde `adim` açıkça `null` olmalıdır. Ret kaydı sıfır tabanlı `adim` değerini, katalogdaki adım adını ve varsa ilgili parametreyi gösterir. Neden kodu metni A4 §3.17 veya A4-K120’ye atıf verir. Panel A3-K121’deki mevcut olay biçimini tüketir. Kart yanıtı bekleme eşikleri okuma için 5 saniye, bileşik komut için 60 saniyedir. Bunlar kullanıcı arayüzü eşikleridir. Toplu okuma kesin kart retlerinde sonraki satıra geçer, karta ulaşma veya sonucu öğrenme sorunu olduğunda durur. [A3-K102/K121](../../sozlesmeler/A3-web.md) · [Sonuç çözümü](../../../web/src/a3/param-istek.ts)

## Salt okunur parametreler

| Kaynak | Parametreler |
| --- | --- |
| `core/src/atis/atis_param.def` | `T_emn_bayat`, `T_pencere`, `T_hb_fc`, `T_assess`, `T_tup_bos` |
| `core/src/cerceve/cerceve_param.def` | `T_det_stale`, `FC_APPLY_BY_NS`, `FC_HOLD_NS` |
| `core/src/kontrol/kontrol_param.def` | `KON_ACIL_RAMPA`, acil durdurmadan kalkışa ilişkin ek salt okunur satır |

Bu dokuz satır `Oku` ile sorgulanabilir. Yazma alanı kapalıdır ve `param_apply` istek kurucusu bu kimlikleri reddeder. [Üreteç](../../../web/arac/uret-parametreler.mjs) · [İstek kurucusu](../../../web/src/a3/param-istek.ts)

## Derleme ve doğrulanamayanlar

- `web/` altında `npm run denetle` ve `node arac/derle.mjs` hatasız tamamlandı. Derleme 32 çıktı dosyası bildirdi. `node arac/uret-parametreler.mjs --denetle` üretilen tablonun güncel olduğunu doğruladı.
- Tarayıcıda açılmadı. Sahte sunucu, SIL ve kartla uçtan uca çalışma ile fiziksel kalıcı yazma doğrulanmadı. Test yazılmadı, değiştirilmedi veya çalıştırılmadı.
