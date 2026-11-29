# W5-hil-bariyer — HIL adım bariyeri ve yeni çekirdek: ilk kartlı ölçüm

| | |
|---|---|
| Ölçen | mimar oturumu (Claude), kullanıcının izniyle (2026-11-29) |
| Kart imajı | `fw-release`, `7f9712f`'den (ölçüm bloğu `fw_git` = `0x7F9712F7`; ELF SHA-256 `98d5ee832fad3f1b…`); `IDA_DISPLAY=OFF` |
| Sim | aynı commit; macOS'ta yerel Release derlemesi (`ida_sim`) |
| Makine | Apple M3 Pro, 18 GB, macOS 27.2.1; arm-none-eabi-gcc 14.3.1; Apple clang 17.0.0 |
| Kart | STM32U5A9J-DK, yalnız ST-LINK portu (K17) |
| Yükleme | `firmware/araclar/yukle.sh fw-release` (fabrika yedeği denetimi geçti) |

Senaryo: yerleşik `z1` (varsayılan seçenekler; sonar yok). Her koşu tek kez, dondurmalı çift iki kez yapıldı. Ölçüm sırasında bu oturumdan derleme ya da agent koşmadı; 1 dakikalık yük ortalaması 0,8–2,3. Ham CSV ve günlükler depoya girmedi. Bu bir sınama geçişi değildir; bağımsız kabul testi yoktur (K35).

## 1. Komutlar

```
ida_sim --kip <hil|hil_bariyer> --seri <aygıt> --sure 90                          # 2.1
ida_sim --kip <hil|hil_bariyer> --seri <aygıt> --sure 45 --acil 20 --acil-kalk 30  # 2.2
ida_sim --kip <hil|hil_bariyer> --seri <aygıt> --sure 45   (+ dondurma)            # 2.3
python3 -I firmware/araclar/olcum_oku.py --onayar fw-release --json <dosya>        # her koşudan sonra
```

**Dondurma (2.3):** koşunun 8. saniyesinden sonra `ida_sim` süreci 0,9–1,1 s arayla `SIGSTOP` ve ardından `SIGCONT` aldı (koşu başına 34–35 kez). Koda ve karta dokunmaz; yalnız sim'in geç kalmasını taklit eder. Betik depoya eklenmedi.

**Düzeltme (2026-11-29):** bu raporun ilk hâli duraklamayı 25 ms diye yazdı. 25 ms betiğin istediği beklemedir; gerçek duraklama daha uzundu, çünkü her bekleme ayrı bir `perl` süreci başlatıyor. Aynı bekleme komutu ölçümden sonra, süreç dondurmadan 40 kez zamanlandığında 30,5–38,5 ms (ortanca 36,3 ms) sürdü. Dört koşunun günlüklerinde TF geç yazımının en büyüğü 40,8–43,2 ms'dir. Duraklamaların tek tek gerçek süresi kaydedilmedi.

## 2. Sonuçlar

### 2.1 Olağan koşu, 90 s

| Kip | Parti | Kaçırılan | Geç yanıt | Son tarih kaçırma | Sim gecikmesi | Geçersizlik | Yanıt p50 / p99 / en çok (ms) | Bariyer beklemesi |
|---|---|---|---|---|---|---|---|---|
| `hil` | 18000 | 0 | 0 | 0 | 0 | `0x0` | 1,879 / 2,523 / 2,815 | — |
| `hil_bariyer` | 18000 | 0 | 0 | 0 | 0 | `0x0` | 1,882 / 2,527 / 2,763 | 0 |

İki CSV'de (18000 satır) derinlik, yönelim ve itici sütunlarının (üretilen, yürürlükteki, fiziğe giden) tamamı aynı. Farklı sütunlar: `sess`, `yanit_sure_us`, `fc_inhibit` (17 satır, yazım farkı), `kip` (6 satır). Yanıt son tarihten çok önce geldiği için bariyer **hiç beklemedi**; bu koşu yalnız bariyer kipinin olağan durumda sonucu değiştirmediğini gösterir.

### 2.2 Sanal acil durdurma (20,0–30,0 s)

İki kipte de aynı:

- Acil durdurma boyunca (2000 satır) fiziğe nötr dışı itici komutu giden satır: **0**. Acil durdurmadan önce iticiler çalışıyordu.
- Kartın **ürettiği** komut, acil durdurmanın ilk satırında nötr.
- Kalkıştan sonra fiziğe ilk nötr dışı komut: 30,035 s.
- Kaçırılan parti 0. `hil` koşusunda geçersizlik `0x4` (çağrı çakışmalı parti biti), oturum içi sıra boşluğu açılışta (0,0075–0,0088 s); `hil_bariyer` koşusunda `0x0`.

### 2.3 Dondurmalı koşular, 45 s

| Koşu | Kip | Kaçırılan parti | Geç yanıt (reddedilen) | Son tarih kaçırma | Sim gecikmesi | Geçersizlik | Bariyer beklemesi (sayı; toplam / en büyük ms) | Yanıt p50 / p99 / en çok (ms) |
|---|---|---|---|---|---|---|---|---|
| 1 | `hil` | 12 | 12 | 423 | 495 | `0x467` | — | 1,698 / 2,315 / 39,816 |
| 1 | `hil_bariyer` | **0** | 0 | 403 | 457 | `0x42e` | 16; 0,558 / 0,088 | 1,695 / 2,314 / 43,726 |
| 2 | `hil` | 13 | 13 | 423 | 498 | `0x467` | — | 1,698 / 2,316 / 39,935 |
| 2 | `hil_bariyer` | **0** | 0 | 396 | 455 | `0x42e` | 8; 0,240 / 0,093 | 1,703 / 2,316 / 42,897 |

Yanıt süresi sütunu koşu günlüğündeki "yanıt süresi (TF yazımı → yanıt alımı)" satırından alınmıştır. Süre TF yazımından yanıtın alınmasına kadar sayıldığı için, "en çok" değerleri bariyer beklemesinin süresi değildir; bariyer beklemesi ayrı sütundadır.

Bariyer kipi her iki tekrarda bütün yuvaları kurtardı ve koşuyu zamanlama bakımından geçersiz işaretledi (`kGecBariyer` biti dahil). Dondurmalar sırasında kart iki kipte de eşzamansız güvenli (nötr) çıktı üretti (37).

**Beklemelerin anlamı sınırlıdır.** En uzun bekleme 0,093 ms; yanıt süresinin ortancası ise bu koşularda 1,70 ms (2.3), olağan 90 s koşuda 1,88 ms (2.1). Bu, kurtarılan yanıtların büyük olasılıkla karttan zaten gelmiş ve bilgisayarda okunmayı beklediğini gösterir (çıkarım). Nedeni koddadır: `Calistirici::bekle_ve_oku` hedef an geçmişse seri portu okumadan döner (`main`'de de böyledir). Sim gerideyken `hil` kipi, gelmiş ama okunmamış yanıtı "kaçırıldı" sayabilir; bariyer döngüsü önce okur (AB-268). Bu yüzden 2.3'teki fark tümüyle "kartı bekleme"nin etkisi sayılmamalıdır.

### 2.4 Kart ölçüm bloğu (yeni ortak çekirdek kartta ilk kez)

Sekiz koşuda: `step` 8979 ya da daha çok çağrı, en kötü 1,25–1,27 ms, bütçe aşımı 0; `tick` en kötü 0,450 ms; 200 Hz ızgara kaçırması 0; `S_kart` en kötü 1,48–1,60 ms; kartta CRC hatası 0. Bu ölçüm sonar yükü olmadan yapıldı; sonar, görev yürütme ve `MANUAL` kipinin yükü ölçülmedi.

## 3. Ölçülmeyenler

- Kartın yanıtı gerçekten sürerken yapılan, milisaniye ölçeğinde bir bekleme.
- `T_bekle` (30 ms) aşımı ve aşımdan sonra gelen yanıtın reddi.
- Bariyer beklemesi sırasında acil durdurmanın basılması ya da panel isteği (AB-265; panel bu koşularda yoktu).
- Bağlantı emülatörü (L1/L2 profilleri hiç çalıştırılmadı).
- Sonarlı yük, 600 s'lik uzun bariyerli koşu (A1 O1), Windows.
