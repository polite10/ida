# W5-hil-emulator-2 uygulama raporu

## Parça başına durum

| Parça | Durum | Uygulama |
|---|---|---|
| Bayt bozma | Yazıldı | A5 Ek D.4 uyarınca profil, yön ve çerçeve sırasından çekiliş 1 kullanılır. CRC reddi çerçeve düşüşü olarak modellenir. [Yön modeli](../../../sim/sunucu/src/baglanti_emulatoru.cpp#L218) |
| Hava paketi | Yazıldı | Bir sim anında gelen ardışık çerçeveler bayt sınırına göre gruplanır. Sınırı aşan tek çerçeve ayrı datagram olur. Paket bir sonraki ilerleyen fizik sınırında kapanır ve toplam boyuyla serileştirilir. İlk üyenin kayıp ve titreşim çekilişi paket boyunca ortaktır. [Paket kapatma](../../../sim/sunucu/src/baglanti_emulatoru.hpp#L180) · [Paket kararı](../../../sim/sunucu/src/baglanti_emulatoru.cpp#L218) |
| Kesinti | Yazıldı | Zamanlı veya koşullu tetik sonraki uygulanabilir fizik sınırında işlenir. A5'teki `yon` alanı izlenir. `iki_yon` her iki yönü kapatır. Kesintide giren, paketi kapanan veya teslimi gelen çerçeveler düşer. Çakışan kesintiler en geç bitişe kadar etkindir. [Zaman çizelgesi](../../../sim/sunucu/src/baglanti_emulatoru.cpp#L304) · [Teslim](../../../sim/sunucu/src/sunucu.cpp#L4217) |
| Profil değişimi | L1/L2 datagram için yazıldı | Sınırda etkinleşen profil yeni gönderimleri yönetir. Yoldaki hazır teslimler ve kapanmayı bekleyen paketler önceki modelini korur. Profil başına rastgelelik ve hat durumu korunur. Aynı sınırda birden çok profil atamasında dosyadaki son atama geçerli olur. Farklı değer varsa A3 ve A6 `atama_celiskisi` üretilir. [Profil seçimi](../../../sim/sunucu/src/baglanti_emulatoru.cpp#L315) · [Çelişki kaydı](../../../sim/sunucu/src/sunucu.cpp#L4081) |
| A6 `yer_istasyonu/emulator` | Kısmen yazıldı | Mevcut kanala emülatörün sonuç kararları, giriş sim zamanı ve teslim varsa çıkış sim zamanı verilir. Düşüşte çıkış damgası `INT64_MIN` olur. CRC reddi ve model kaybı `dus_kayip` kodunu kullanır. `cerceve` alanı boştur. Bu katmana yapılandırılmış yük gelir ve MAVLink baytları daha sonra A1 köprüsünde oluşur. [A6 üretici çağrısı](../../../sim/sunucu/src/sunucu.cpp#L4054) · [A1 kodlama noktası](../../../sim/kopru/src/kopru_parti.cpp#L822) |
| Kullanım belgesi ve başlangıç retleri | Yazıldı | Profil yükleme, desteklenen olaylar ve destek dışı yapılandırmalar güncellendi. [Plan çağrıları](../../../sim/sunucu/src/senaryo_plani.cpp#L447) · [Kullanım belgesi](../../../sim/sunucu/BENIOKU.md#bağlantı-emülatörü-w5-hil-emulator-w5-hil-emulator-2) |

Sıra, her yönün kabul sırasındaki FIFO teslim damgalarıyla korunur. Bir profil geçişi veya düşük titreşim değeri, sonraki çerçevenin kuyruğun önüne geçmesine yol açmaz. Köprü doluyken hazır bir daraltıcının nötr komutları beklememe önceliği ilk dilimdeki kuralı izler. [FIFO giriş](../../../sim/sunucu/src/sunucu.cpp#L4187) · [Köprü geri basıncı](../../../sim/sunucu/src/sunucu.cpp#L4249)

## Yedi emniyet kararı

1. **Kabul denetimleri.** Canlı çalışma, `run_id`, kısıtlama hâkimiyeti ve revizyon kontrolleri emülatör girişinden önce yürür. Sanal emniyet girdileri doğrudan `emniyet_ata` yolundadır. Laboratuvar komutları yer istasyonu komut girişine yönlendirilmez. [A3 kabulü](../../../sim/sunucu/src/sunucu.cpp#L3819) · [Operatör emniyet girdisi](../../../sim/sunucu/src/sunucu.cpp#L3714)
2. **Daraltıcının revizyonu.** `daraltici_say()` giriş kuyruğuna eklemeden ve olası kayıptan önce çağrılır. Köprü artışı aynı sınırda tüketir. Teslimde `z.daraltici` değerinin `revizyon_sayildi` olarak aktarılması ikinci artışı önler. [Sayım](../../../sim/sunucu/src/sunucu.cpp#L4022) · [Sınırda artış](../../../sim/kopru/src/kopru_sinir.cpp#L931) · [Teslim](../../../sim/sunucu/src/sunucu.cpp#L4253) · [Köprü kontrolü](../../../sim/kopru/src/kopru_parti.cpp#L904)
3. **Genişleticinin kabul revizyonu.** Teslimde farklı revizyon, bekleyen daraltıcı artışı veya revizyon doygunluğu `bayat_yetki` ile düşürülür. Dal sayaç ve A6 kararını yazar. Köprü ayrıca A1-K129 denetimini sürdürür. [Emülatör denetimi](../../../sim/sunucu/src/sunucu.cpp#L4237) · [A1 gönderim denetimi](../../../sim/kopru/src/kopru_parti.cpp#L461)
4. **İlerleyen sınırda teslim.** Köprünün `sinir_isle` işlemi tamamlanınca emülatör modeli ve teslim yolu çalışır. Duraklatmada giriş birikebilir. Paket kapatma ve teslim ilerleyen sınırdadır. [Köprü sırası](../../../sim/sunucu/src/sunucu.cpp#L2086) · [A3 sırası](../../../sim/sunucu/src/sunucu.cpp#L3765) · [Paket kapatma çağrısı](../../../sim/sunucu/src/sunucu.cpp#L4194)
5. **Oturum ve kapanış.** Kabulde A1 oturumu koşmuyorsa mevcut doğrudan yol `oturum_yok` sonucu üretir. Emülatör çıkışında canlı çalıştırma ve oturum tekrar denetlenir. Kapanış, hazır ve paket aşamasındaki girdileri sonlandırır. [Kabulde oturum](../../../sim/sunucu/src/sunucu.cpp#L3868) · [Oturumsuz köprü sonucu](../../../sim/kopru/src/kopru_parti.cpp#L887) · [Teslimde oturum](../../../sim/sunucu/src/sunucu.cpp#L4226) · [Kapanış](../../../sim/sunucu/src/sunucu.cpp#L4321)
6. **Sınırlı bellek ve daraltıcı payı.** Hazır ve paket aşamalarının toplamında 256 komut sınırı ve daraltıcılar için 64 ek yer uygulanır. Taşan komut `kuyruk_tasti` alır. Tamponlar kurulumda ayrılır. Daraltıcı, köprünün nötr komut geri basıncına tabi tutulmaz. [Sığalar](../../../sim/sunucu/src/sunucu.cpp#L1024) · [Giriş sınırı](../../../sim/sunucu/src/sunucu.cpp#L4033) · [Paket tamponları](../../../sim/sunucu/src/baglanti_emulatoru.hpp#L149) · [Geri basınç](../../../sim/sunucu/src/sunucu.cpp#L4249)
7. **Yeniden gönderim.** Kayıp, CRC reddi, kesinti ve kuyruk taşması terminal sonuçlardır. Yalnız `teslim` kararı hazır listesini büyütür. Teslim sınırında kesintiye uğrayan öğe de listeden çıkarılır. [Model sonucu](../../../sim/sunucu/src/sunucu.cpp#L4171) · [Teslim döngüsü](../../../sim/sunucu/src/sunucu.cpp#L4243)

Emülatör, kabul edilen yapılandırılmış yükü saklar. Kart yönündeki tek teslim çağrısı mevcut A1 köprü yoludur. Dünya döngüsünde eklenen model ve tampon işlemleri önceden ayrılmış sığaları kullanır. A6 çağrısı mevcut beklemesiz dünya üreticisine gider. [Teslim çağrısı](../../../sim/sunucu/src/sunucu.cpp#L4253) · [A6 üreticisi](../../../sim/sunucu/src/kayit_baglanti.hpp#L101)

## Derleme ve L0 karşılaştırması

- macOS arm64, AppleClang 17.0.0, C++20. `host-release` ile `ida_sim` ve `ida_kayit_dok` temiz derlemesi uyarısız ve hatasız tamamlandı. CPM, Unity ve pymavlink için verilen yerel kaynakları kullandı.
- Değişiklikten önce ve sonra `ida_sim --senaryo scenarios/z1.toml --sil-hiz 0 --csv <dosya>` çalıştı. `cmp build/host-release/w5-z1-before.csv build/host-release/w5-z1-after.csv` çıkış kodu **0**. Her iki CSV **4.613.526 bayt**. Ortak SHA-256 `9564852809044dd6f9de4435cc051a23a3169d1b51c7c9898d15b2edef478461`.
- L0 planı boş profil listesiyle döner. Sunucu emülatörü yalnız etkin profil listesi varsa kurar. [L0 planı](../../../sim/sunucu/src/baglanti_emulatoru.cpp#L112) · [Kurulum kapısı](../../../sim/sunucu/src/sunucu.cpp#L1674)

## Yazılmadı ve doğrulanamadı

- `stream`, telsiz marjı, senaryonun kendi yer istasyonu komutları ve görev yüklemesinin emülatörden geçirilmesi yazılmadı.
- L0 ile bağlantı olayları ve L0'a veya L0'dan canlı profil geçişi yazılmadı. Hazır komutların sırasını ve L0'ın emülatörsüz yolunu korumak için bu yapılandırmalar başlangıçta reddedilir. Süresiz kesintiyi panelden elle kaldırma yolu yazılmadı.
- A6 `cerceve` alanı için ham MAVLink baytları yazılmadı. Mevcut statik `eksik_kanallar` listesi de üretici çağrısından bağımsızdır ve emülatör kanalını eksik gösterebilir. [A6 alanları](../../../docs/sozlesmeler/A6-kayit.md#yuk_yer_istasyonu_emulator) · [Statik liste](../../../sim/sunucu/src/kayit_baglanti.cpp#L461)
- Bağlantı profili çelişkilerinin A3/A6 olay kaydı ve sayaç yolu yazıldı. `AtamaCeliskisi` yalnız mantıksal değer taşıdığı için CLI son özetinin çelişki sayısına profil çelişkileri eklenmedi. [Sonuç türü](../../../sim/sunucu/include/ida/sunucu/sunucu.hpp#L338)
- Windows/MSVC `/W4`, fiziksel kart ve HIL, L1/L2 olayları, A5 D.6 vektörleri ve MCAP içeriği çalıştırılarak doğrulanmadı. Bu oturumda yalnız derleme ve istenen L0 karşılaştırması yapıldı. Bağımsız emniyet kabulü ve incelemesi bekliyor.

## Ana dalla birleştirme (Claude Fable)

Tarih: 2026-12-01. Taban: ana dalın ucu `4e387bb` (ağ geçidi düzeltme turu `853c2e1` içinde). Dilimin farkı bu tabana üç yollu uygulandı; yalnız `sim/sunucu/src/sunucu.cpp` içinde dört çakışma bölgesi çıktı. Bu bölümdeki satır numaraları birleştirme sonrasındaki dosyaya göredir; yukarıdaki bölümlerin bağlantılarındaki satır numaraları dilimin eski tabanına aittir ve kaymıştır.

### Dört bölgenin çözümü

1. **`a3_manual_hizmet` (emülatörde `manual` sınırı).** Ana dalın Ö-2 kuralı geçerli: önceki `manual`ın teslimi beklenmez, yoldaki `manual` sayısı `kEmuManualAzami` (128) ile sınırlanır. Sayım artık iki kuyruğun toplamıdır: modelden geçmiş teslim kuyruğu (`bekleyen`) ve dilimin giriş kuyruğu (`yukari_giris`; paket ve yeni iç kuyrukları). Dilimin eski oturum kuralı korunur ve çoğul duruma genişletilir: `z.sess != k_->sess()` olan her yoldaki `manual` sayılmaz, öteki girdilerin sırası bozulmadan kuyruktan çıkarılır ve `emu_komut_dustu(…, kopuk, "oturum_yok")` ile sonuçlanır. Dilimin "bekleyen bir `manual` varsa yenisini çekme" dönüşü alınmadı. Gerekçe: Ö-2'den önce kuyrukta en çok bir `manual` olabildiği için dilim yalnız ilkine bakıyordu; Ö-2 ile birden çok `manual` yolda olabildiğinden tarama bütün girdileri kapsar.
2. **`emu_teslim`, bileşik zincir bitmiş.** İki taraf birlikte: adım A6'ya `kopuk` olarak yazılır ve K-1 gereği `oturum_yok` aşaması bildirilir (zincir başına bir kez). Tek çağrı: `emu_komut_dustu(z, t, EmuKayit::kopuk, "oturum_yok")`.
3. **`emu_teslim`, çalıştırma canlı değil ya da oturum değişmiş.** `emu_komut_dustu(…, "oturum_yok")` A6 kaydını ve olayı bir kez üretir; bileşik adımda ayrıca `bilesik_.dustu(kLinkSessionEnd)` çağrılır. Ana dalın ayrı `a3_bilesik_oturum_yok` / `emu_olay` dalı kaldırıldı, çünkü aynı ayrım artık `emu_komut_dustu` içindedir (aşağıda); iki çağrı birlikte kalsaydı her komut iki `oturum_yok` olayı alırdı.
4. **`emu_iptal`.** Dilimin biçimi: `bekleyen` ve `yukari_giris` içindeki her komut `emu_komut_dustu(…, "oturum_yok")` ile, aşağı yöndeki her örnek `emu_kaydet(…, kopuk)` ile kapanır. Bileşik adımlarda K-1 (zincir başına bir kez) `emu_komut_dustu` içinden sağlanır.

### Bölgelerin dışında değişen iki yer

- **`emu_komut_dustu`** (görev tanımının izin verdiği dar düzenleme): A6 kaydı değişmedi. Olay kısmı, `bilesik_adim` ve durum `oturum_yok` ise `emu_olay` yerine `a3_bilesik_oturum_yok` çağırır; öteki bütün durumlarda (`bayat_yetki`, `emulator_dusurdu`, `kuyruk_tasti`, bileşik olmayan `oturum_yok`) davranış dilimdeki ile aynıdır. Böylece K-1'in "zincir başına bir kez" kuralı dört çağrı yerinde tek noktadan uygulanır.
- **`emu_yukari_karar`, bileşik zincir bitmiş dalı** (tek satır; görev tanımındaki dört bölgenin DIŞINDA, mimarın onayına sunulur): dilim burada yalnız `emu_kaydet` çağırıyordu. Dilimin giriş kuyruğu, K-1'in kapattığı "adım emülatördeyken zincir bitti" durumuna ikinci bir yer ekler (hava paketi kapanmadan önce); bu dal sessiz kalsaydı K-1 o pencerede geri alınmış olurdu. Satır `emu_komut_dustu(z, t, EmuKayit::kopuk, "oturum_yok")` oldu. İstenmezse eski satır (`emu_kaydet(BaglantiYon::yukari, EmuKayit::kopuk, z.giris_ns, t);`) geri konur; emniyet zincirine etkisi yoktur, yalnız aşama olayı eksilir.

### Yedi emniyet kararının ve değişmez kuralın denetimi (kod okumasıyla; test koşmadı, K35)

1. **Kabul denetimleri.** Değişmedi. Birinci bölge yalnız `manual`ın tampondan çekilip çekilmeyeceğini belirler; çekilen istek yine `a3_yi_uygula`dan geçer. Sanal emniyet girdileri (`a3_emniyet_ver` → `emniyet_ata`) ve laboratuvar komutları emülatör kuyruklarına girmez; çözüm bu yollara dokunmadı.
2. **Daraltıcının revizyonu.** `emu_yukari` içindeki `daraltici_say()` (kabul sınırı, kayıptan önce) ve teslimdeki `a3_yi_koprude(z.yi, t, z.daraltici)` değişmedi. Birinci bölge yalnız `tur == manual` girdileri çıkarır; daraltıcı hiçbir koşulda bu ayıklamaya girmez ve `manual` sınırından etkilenmez.
3. **Genişleticinin kabul revizyonu.** `bayat_yetki` dalı ve koşulu değişmedi.
4. **İlerleyen sınırda, `sinir_isle`'den sonra teslim; duraklatmada teslim yok.** `emu_teslim` çağrı yerleri değişmedi. Birinci bölge duraklatmada da çalışır ama yalnız DÜŞÜRÜR (eski oturumun `manual`ı); karta giden tek yol yine `emu_teslim` içindeki `a3_yi_koprude` çağrısıdır. `a3_manual_hizmet` `a3_sinir_sonrasi`ndan, yani `sinir_isle`'den sonra çağrılır; A6 yazımı sınır sonrasındadır.
5. **Oturum ve kapanış.** Teslimde canlı olmayan çalıştırma / değişen oturum → `oturum_yok` (A6 bir kez, olay bir kez). `emu_iptal` iki yukarı kuyruğu ve iki aşağı kuyruğu sonuçlandırır. Birinci bölgede çıkarılan eski oturum `manual`ı kuyruktan silindiği için teslimde ya da iptalde ikinci kez sonuçlanmaz.
6. **Sınırlı bellek.** `emu_gonder`'in 256 + 64 sınırı (iki kuyruğun toplamı) değişmedi; `manual` buna ek olarak toplamda 128 ile sınırlıdır. Emülatör komut üretmez, çoğaltmaz, öne almaz: çözüm yalnız kuyruktan siler (`erase`, kalanların sırası aynı) ve olay/kayıt üretir.
7. **Yeniden gönderim yok.** Çözümde hiçbir dal düşen komutu kuyruğa geri koymaz.

**L0.** Kurulum kapısı (`emu_ = std::make_unique<Emulator>(…)`, yalnız profil listesi boş değilse) değişmedi; dört bölgenin hepsi `emu_` varken çalışan koddadır.

### Derleme ve L0 karşılaştırması

- macOS arm64, `host-release`: `cmake --build build/host-release --target ida_sim ida_kayit_dok` hatasız; derleme çıktısında `warning` ya da `error` satırı yok (iki koşu: tam derleme ve son düzenlemeden sonra `sunucu.cpp` yeniden derlemesi).
- `ida_sim --senaryo scenarios/z1.toml --sil-hiz 0 --csv <dosya>` çıktısı mimarın verdiği başvuru dosyasıyla `cmp` ile bayt bayt aynı (4.613.526 bayt; çıkış kodu 0).

### Doğrulanmadı

- Emülatörlü (L1/L2) hiçbir koşu yapılmadı: depoda L0 dışı profilli hazır senaryo ve A3 komut istemcisi yok; `z1.toml` kendi `gcs_komutu` olaylarını taşıdığı için L0 dışı profille başlangıçta reddedilir. Birinci bölgenin iki kuyruklu sayımı, eski oturum ayıklaması ve bileşik adımın tek `oturum_yok` olayı yalnız kod okumasıyla denetlendi.
- Hava paketinden (`paket_`) eski oturum `manual`ının çıkarılması paketin üye sayısını ve bayt toplamını azaltır (dilimin kendi davranışı; şimdi birden çok girdi için geçerli). Modelin rastgelelik akışına etkisi çalıştırılarak ölçülmedi.
- Windows/MSVC derlemesi yapılmadı. Bağımsız emniyet kabul testi yok; K20 gereği ana dala birleştirilmez.
