# sol incelemesi: W5-hil (bariyer, emülatör) ve web düzeltmeleri

## Hüküm

**3 kritik, 1 önemli bulgu.** AB-265, acil durdurmanın bariyer beklemesi sırasında kabul edilmesine rağmen bir fizik adımı geç uygulanabildiğini gösteren **K21 sınıfı** bulgudur. Ayrıca `T_bekle` sonrasında tamamlanan bir yanıt uygulanabiliyor ve aşağı yön gecikme toplamı taşabiliyor.

## Düzeltilmesi gerekenler

| # | Commit | Yer | Sorun | Doğrusu / önerilen düzeltme | Önem | K21 sınıfı mı |
|---|---|---|---|---|---|---|
| 1 | `6d79420` | `sim/sunucu/src/sunucu.cpp:619`, `:4759`, `:4789`, `:5728` | **AB-265.** A3 istekleri bariyer beklemesinden önce çekiliyor. Bekleme sırasında kabul edilen acil durdurma, beklemeyi kesmiyor ve fizik ilerlemeden yeniden çekilmiyor. Bu yüzden mevcut adım nötr dışı itici girdisiyle yürüyebiliyor. AB-265 kaydı bu sırayı A3-K57 ile uyumlu kabul ediyor. K21 açısından gözlenen kod davranışı, kabul edilmiş durdurmanın bir fizik adımı gecikebilmesi. | Kabul edilmiş acil durdurmanın bariyer beklemesini kesmesini ve sıradaki fizik adımından önce uygulanmasını sağla. Dünya değişimiyle ilgili komut sırasını koru. | kritik | Evet |
| 2 | `6d79420` | `sim/sunucu/src/sunucu.cpp:628`, `:635`, `:502` · `sim/kopru/src/kopru_sinir.cpp:163`, `:1046` | `T_bekle` yalnız G/Ç turundan önce denetleniyor. Bu tur süre dolduktan sonra yuvayı tamamlarsa döngü, son tarihi tekrar sınamadan çıkıyor ve sınır işlemi yanıtı kullanıyor. A1-K75 bu durumda partinin kaçırılmış sayılmasını ve yürürlükteki komutun korunmasını ister. `docs/sozlesmeler/A1-kart-baglantisi.md:782` | Beklenen yuvanın tamamlanma damgasını bariyerin mutlak son tarihiyle karşılaştır. Son tarihi aşan olağan yanıtı geç yanıt yoluna, yuvayı kaçırılan parti yoluna al. | kritik | Hayır |
| 3 | `d94d327` | `sim/sunucu/src/sunucu.cpp:3834`, `:4364` · `sim/sunucu/src/baglanti_emulatoru.cpp:75` | Aşağı yön ortalamasının `int64_t` toplamı, örnek kuyruğa alınır alınmaz artırılıyor. A5’in izin verdiği düşük bant genişliğinde teslim zamanı `INT64_MAX`’a doyabiliyor. Bu büyüklükte iki bekleyen örneğin gecikmesini toplamak işaretli taşmaya ve C++’ta tanımsız davranışa yol açabiliyor. `scenarios/sema/a5.schema.json:4501` | Gecikme ortalamasını taşma güvenli bir biriktiriciyle hesapla. Temsil edilemeyen teslim zamanının ölçüme nasıl yansıyacağını açıkça tanımla. | kritik | Hayır |
| 4 | `f16a68a` | `web/src/paneller/senaryo.ts:221`, `:234`, `:312` · `web/src/a3/komut.ts:433`, `:444` | `202` sonrasında süre aşımı veya bağlantı kopması yükleme bekleyişini `bilinmiyor` ile bitiriyor. Sonradan gelen olay ya da yeniden bağlantı sorgusu aynı komut kaydını `uygulandi` veya `reddedildi` olarak güncellese de panelin yükleme iletisi tek seferlik `.then()` içinde kalıyor. Yüklü senaryo kartı güncellenirken eylem satırı hâlâ “Yükleme sonucu bilinmiyor” diyebiliyor. | Panel iletisini ilgili yüklemenin komut kaydı güncellemelerine bağla. Geç sonucu aynı kayıttan göster ve daha eski bir yüklemenin yeni isteğin iletisini ezmesini engelle. | önemli | Hayır |

## Denetlenip sorun bulunmayanlar

- `hil` seçeneği bariyeri kapalı tutuyor. Bariyerde pozitif bekleme `kGecBariyer` bitini, sınırda hâlâ eksik olan olağan yuva `kGecKacirilanParti` bitini işaretliyor. Geç tamamlanma istisnası bulgu 2’de. `sim/sunucu/src/main.cpp:133`, `sim/sunucu/src/sunucu.cpp:4788`, `sim/kopru/src/kopru_parti.cpp:761`, `sim/kopru/src/kopru_sinir.cpp:1049`
- L0’da emülatör kurulmadan `kart/durum` doğrudan yayınlanıyor. Sanal acil durdurmanın sınırda işlenen ataması doğrudan köprüye gidiyor. `sim/sunucu/src/senaryo_plani.cpp:423`, `sim/sunucu/src/sunucu.cpp:1631`, `:3550`, `:4539`
- Emülatörün yön modelinde çerçeve ve GE geçişleri ayrı Philox akışları kullanıyor. Çerçeve sayacı modelin kuyruk retlerini de kapsıyor, `w0` kayba ve `w1` titreşime ayrılıyor, GE durumu gönderim anından seçiliyor. Bu okumada D.4 ve D.5 ile ayrışma görülmedi. `sim/sunucu/src/baglanti_emulatoru.cpp:31`, `:44`, `:58`, `:80`, `:93`, `docs/sozlesmeler/A5-senaryo.md:879`
- `3b84a7c`, acil durdurma şeridinin filtrelediği özeti ilk bildirimden önce kayda koyuyor. Geç HTTP kabulü komut numarasını aynı kayda bağlıyor ve sonuç arabelleğini veya salt okuma sorgusunu kullanıyor. `web/src/a3/komut.ts:139`, `:237`, `:254`, `:275`, `web/src/ortak/acil.ts:45`
- `f16a68a`, `202 kuyrukta` yanıtını komut kaydında beklemeye alıyor. Olağan akışta erken gelen sonuç olayını arabellekten, eksik olayı sonuç sorgusundan tamamlıyor. `200` yanıtındaki A5 raporu korunuyor. `web/src/a3/komut.ts:320`, `:382`, `:396`, `web/src/paneller/senaryo.ts:225`

## Notlar

- İnceleme, acil durdurma ve gösterimi, bariyer zamanlaması, bağlantı modelinin sayısal davranışı, telemetri yayını ve senaryo yükleme ile sınırlı. Silahlandırma, atış yetkisi, emniyet gevşetme ve bunları taşıyan kart komutlarına ilişkin tam inceleme yapılmadı. Hüküm incelenen kapsam için geçerli.
- Satır numaraları ilgili commit’in ağaç sürümüne ait. Dosya değiştirilmedi, kurulum yapılmadı, test ve derleme çalıştırılmadı.
- D.6 vektörlerinin çalıştırma sonucu, L1/L2 uçtan uca belirlenimciliği ve AB-265’in kart üzerindeki duvar saati gecikmesi **doğrulanmadı**. Mevcut ölçüm raporu, panelden bariyer sırasında acil durdurma ile `T_bekle` aşımını ölçülmeyenler arasında sayıyor. `docs/olcumler/W5-hil-bariyer.md:66`