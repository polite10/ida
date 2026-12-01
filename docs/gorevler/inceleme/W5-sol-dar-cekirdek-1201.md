# Sol dar denetimi (2026-12-01): 52b31cc çekirdek elle kumanda emniyeti

## 1. K21 bulgusu — STABILIZE’da sıfırdan itki

Silahlı STABILIZE, bağlantı canlı, acil durdurma gevşek, tutum geçerli, yalpa 0,4 rad, açısal hızlar ve önceki itki sıfır → geçerli `ida_core_step([MANUAL(0,0,0,0,0,0), ARM])` → iki komut da kabul edilir. Önceki sürüm sıfır hız isteğini saklar ve nötr kalır. `52b31cc`, etkisiz kabul edilen ARM’da eksenleri bırakır. Aynı adımda STABILIZE sıfır yalpa açısını hedefler ve düzeltici itki üretir. Bu, sorudaki sıfırdan itkiye geçiş ölçütünü karşılar. Kod yolundan saptandı, çalıştırılarak doğrulanmadı. `core/src/cerceve/komut.c:247`, `core/src/gorev/istek.c:68`, `core/src/kontrol/kontrol.c:319`, `core/src/kontrol/kontrol.c:696`

## 2. Üç kuralın çağrı yolları

- **Acil durdurma.** Geçerli çekirdek ve girdiyle, yapısal/sıra reddi ve `out == NULL` dönüşünden önce eksenler bırakılır. Tick ve `IMU_REJECTED` da bu denetimden geçer. Aynı çağrıdaki basma ve bırakmada kısıtlayan örnek kazanır. Önceki çağrıdan kalan kısıt aynı çağrıda kalkarsa, baştaki denetim eski eksenleri önceden bırakmıştır. W5-K71 uyarınca kabul edilen tick ve `IMU_REJECTED`, acil mandalı sürerken geçerli nötr çıktı verir. `core/src/cerceve/cerceve.c:471`, `core/src/cerceve/cerceve.c:621`, `core/src/atis/atis_emniyet.c:300`, `core/src/cerceve/cikti.c:115`
- **500 ms.** Aynı çağrı yollarında `≥ 500 ms` denetimi işler. Süre dolduğunda saklı istek düşer. Salt süre aşımı tick veya `IMU_REJECTED` üzerinden geçerli nötr çıktı üretmez. İtki bir sonraki geçerli step’te yeniden hesaplanır ve değişim hızı sınırına tabidir. `now_w` durursa sayaç durur, geri giderse son kullanılan değer korunur. Gelecekteki veya negatif kabul anı eksenleri düşürür. Çıkarma yalnız `0 ≤ kabul ≤ now_w` iken yapıldığı için işaretli taşma yok. `core/src/kontrol/kontrol.c:234`, `core/src/cerceve/cerceve.c:104`, `core/src/cerceve/cikti.c:123`
- **ARM ve FAILSAFE_RESET.** `[MANUAL, ARM]` ve `[MANUAL, FAILSAFE_RESET]` dizilerinde ikinci komut kabul edilirse eksenler düşer. `[ARM, MANUAL]` dizisinde daha sonra işlenen yeni MANUAL, saklama koşulları sağlanırsa kalır. Ret ve `DUPLICATE` kuralı tetiklemez. Tick’te kabul edilen komut kuralı tetikler, `IMU_REJECTED` ise ARM ve FAILSAFE_RESET’i reddeder. `core/src/cerceve/komut.c:209`, `core/src/kontrol/kontrol.c:277`

## 3. Zaman kaynağı

MANUAL, GCS ve IMU bayatlığı aynı kullanılan `now_w` saatini okur. Kartta gerçek zaman, SIL’de zaman çerçevesinin sim zamanı kullanılır. SIL duraklaması 500 ms’den düşmez. Hesap kendi saat alanında tutarlı. Kart üzerindeki davranış doğrulanmadı. `core/src/gorev/gorev.c:285`, `core/src/cerceve/imu_zaman.c:91`, `firmware/app/main.c:164`, `protocol/ida_link/src/ust_parti.c:564`

## 4. MANUAL dışı kipler

**Evet.** STABILIZE açı tutmaya, DEPTH_HOLD derinlik ve yön tutmaya döner. Diğer kiplerde saklı MANUAL eksenleri doğrudan kullanılmaz. Kip geçişinden sonra, önceki adımdan taşınan itki değişim hızı belleği geçici çıktı farkı yaratabilir. `core/src/gorev/istek.c:100`, `core/src/kontrol/kontrol.c:312`, `core/src/kontrol/kontrol.c:815`

Dosya değiştirilmedi, test çalıştırılmadı.