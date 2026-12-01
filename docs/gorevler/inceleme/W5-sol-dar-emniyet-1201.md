# Sol dar denetimi (2026-12-01 akşam): ace0b4f, 3e9ab74

Salt okunur kod denetimi yaptım. Dosya değiştirmedim, test çalıştırmadım. Aşağıdaki diziler koddan doğrulandı. Çalışma zamanı ve A1 tel ölçümü doğrulanmadı.

### (a) K21 — Bulgu 1 kısmen kapandı, yeni bağlantı hâlâ okunmadan 503 alabiliyor

Kayıt işleri dört yuvayla sınırlı. Kalan yol şu: 56 genel bağlantının doğrulanmış istekleri sürerken sekiz bağlantıda emniyet uçlarına ait geçerli Bearer başlığı okunur ve gövde beklenir. Yeni acil durdurma bağlantısı geldiğinde 64 bağlantının tamamı tahliyeden korunur. Sunucu yeni sokete istek baytlarını okumadan 503 yazmayı dener ve soketi kapatır. Sekiz yuvayı gevşeten istekler de tutabilir. Bu, kısıtlayan isteğin ulaşmasını engelleyebilir. Gevşetmenin kabulü hâlâ onay, tek kullanımlık jeton, çalıştırma kimliği ve revizyon denetimlerine bağlıdır. `sim/a3/src/cekirdek.cpp:796`, `sim/a3/src/cekirdek.cpp:883`, `sim/a3/src/cekirdek.cpp:1083`, `sim/a3/src/cekirdek.cpp:3216`, `sim/a3/src/sunucu.cpp:219`

İşlenen emniyet isteklerinde Bearer, Host, varsa Origin, kayıtlı `Ida-Istemci` ve şema denetimleri aynı yoldan geçer. Önceden var olan bir şema sapması var. Kısıtlayan istekte `beklenen_run_id` alanı atlanırsa sunucu doğrulamadan önce `null` ekliyor. A3-K54 1.0.2 alanın gönderilmesini zorunlu tutuyor. `sim/a3/src/cekirdek.cpp:1514`, `sim/a3/src/cekirdek.cpp:2809`, `sim/a3/src/cekirdek.cpp:2836`, `docs/sozlesmeler/A3-web.md:955`

### (b) Dünya ve A1 sırası

- **Bulgu 4.** Duran sınırda emniyet ve daraltıcılar `sinir_isle` öncesinde işlenir. Yeni `manual` çekişi sınır sonrasındadır. Köprü daraltıcıları önce işler ve `manual` için telde 20 ms kapısını korur. Bu değişiklikte yeni gevşetme veya daraltıcı gecikmesi saptamadım. `sim/sunucu/src/sunucu.cpp:2123`, `sim/sunucu/src/sunucu.cpp:4113`, `sim/kopru/src/kopru_parti.cpp:443`
- **Bulgu 6.** Yedi Emniyet kararından birinin ihlalini saptamadım. Zincir sonlanınca yalnız aynı numaralı nötr bileşik adım giriş ve teslim kuyruklarından çıkarılır. Revizyon, daraltıcı payı, teslim sırası ve yeniden gönderme kuralları korunur. `sim/sunucu/src/sunucu.cpp:4027`, `sim/sunucu/src/sunucu.cpp:4225`, `sim/sunucu/src/sunucu.cpp:4414`, `docs/gorevler/W5-hil-emulator.md:22`
- **Bulgu 7.** Dünya, silmenin bitmesini beklemiyor. Silme işçisi işareti kilit altında koyup disk işlemini kilit dışında yapıyor. Aynı kimlikle açılış işareti görürse hata yoluna giriyor. Mutex çekişmesi, açılışın kendi dosya G/Ç’si ve izleme sonucunu yayımlarken halka doluysa üç saniyeye kadar bekleme mümkün. Canlı emniyet girdisine yeni bir gecikme yolu saptamadım. `sim/sunucu/src/kayit_uclari.cpp:366`, `sim/sunucu/src/kayit_uclari.cpp:499`, `sim/sunucu/src/izleme_surucu.cpp:349`, `sim/sunucu/src/izleme_surucu.cpp:547`

### (c) K21 — Bulgu 2’de soket kapısı kalktı, ilk basış istemci kaydında kalabiliyor

Canlı koşu → soket kopuk → yeni panelde `istemci_id` yok → **ACİL DURDUR** → önce `POST /istemciler`. Genel kapasite 56’da doluysa veya istemci kayıt sınırı dolmuşsa bu çağrı 503 alır ve acil durdurma POST’u hiç oluşmaz. Kimlik kayıtlıysa doğrudan HTTP denenir. Bilinen büyük sürüm uyuşmazlığı gönderimi durdurur. Erişim reddi durumu yerel bir gönderim engeli oluşturmaz. Geçersiz erişim jetonunu sunucu, eksik veya kayıtsız `Ida-Istemci` başlığını A3-K50 gereği komut işleyicisi reddeder. `web/src/a3/emniyet-istek.ts:279`, `web/src/a3/http.ts:242`, `sim/a3/src/cekirdek.cpp:1087`, `sim/a3/src/cekirdek.cpp:1777`, `sim/a3/src/cekirdek.cpp:2809`

`beklenen_run_id` bilinmiyorsa panel açıkça `null` gönderir. Canlı koşuda sunucu `null` veya bayat kimliği kabul ve uygulama kararında kullanmaz. Canlı koşu yoksa 409 döner. Bu, A3-K54/K57/K124 ve W4-K19’un güncel hükmüne uyar. Soket kopunca onay jetonu düşer. `yerGonder` istisnası yalnız katalogdaki tek adımlı `daraltici` komutlara açıktır. Acil durdurma için 202 yalnız “KUYRUKTA” gösterir. “UYGULANDI” için sunucudan nihai olay veya HTTP sorgu sonucu gerekir. `web/src/a3/emniyet-istek.ts:174`, `web/src/a3/emniyet-istek.ts:267`, `web/src/a3/emniyet-istek.ts:439`, `web/src/a3/komut.ts:377`, `sim/sunucu/src/a3_baglanti.cpp:530`, `docs/gorevler/W4-ortak.md:94`

### (d) K21 — İki ek kapasite yolu ve katalog kapısı

- **Ret yanıtları da son sekiz yuvayı tutabiliyor.** 56 genel bağlantı korunurken önceden doğrulanmış sekiz boş keep-alive bağlantısı aynı turda genel istek gönderir. 503 yanıtları tamponlanır. `hic_dogrulandi` bu bağlantıları tekrar korunan sayar. Yazma turundan önce gelen yeni acil durdurma bağlantısı okunmadan 503 alır. `sim/a3/src/cekirdek.cpp:808`, `sim/a3/src/cekirdek.cpp:1228`, `sim/a3/src/sunucu.cpp:193`, `sim/a3/src/sunucu.cpp:236`
- **Tamponda tamamı bulunan acil durdurma atılabiliyor.** Genel kapasite doluyken aynı HTTP bağlantısında bir genel istek ve ardından tam bir acil durdurma isteği birlikte okunur. İlk isteğin kapasite reddi `b.girdi` tamponunu temizler. Acil durdurma çerçevelenmeden kaybolur. Bu, W4-K23’ün kapanış kuralına aykırı. `sim/a3/src/cekirdek.cpp:1036`, `sim/a3/src/cekirdek.cpp:1087`, `docs/gorevler/W4-ortak.md:45`
- **İlk açılışta daraltıcı yer istasyonu komutu seçilemiyor.** Canlı koşu ve erişilebilir HTTP varken Girdiler paneli açılır → WebSocket bağlanamaz → katalog çağrısı yapılmaz → örneğin silahsızlandırma seçilemez. `yerGonder` düzeltmesi önceden katalog almış panelde çalışır. `web/src/paneller/emniyet.ts:174`, `web/src/paneller/emniyet.ts:348`

ace0b4f: K21 açık kaldı: 64 korunan bağlantıda okunmadan 503 ve genel kapasite reddinde tamponlanmış acil durdurmanın atılması.  
3e9ab74: K21 açık kaldı: ilk basışta istemci kaydı engeli ve ilk açılışta daraltıcı komut kataloğunun WebSocket’e bağlı olması.