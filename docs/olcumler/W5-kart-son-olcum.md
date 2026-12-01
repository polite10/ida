# W5-kart-son-olcum — kartta son sürüm: yükleme, ekran ölçümü, gerçek simülatörle HIL denemesi

| | |
|---|---|
| Yapan | `ida-hafif-uygulayici` (Sonnet), 2026-12-01; mimar oturumunun kart işi. Ürün koduna dokunulmadı; yalnız bu rapor ve görüntü eklendi |
| Kod ucu | `claude/fable-improvements-review-124bc4` ucu `c28c998` (uzak uçtan hızlı ileri sarma; çalışma ağacı dalı `worktree-agent-a23fa2f9ba7759732`). Kart yazılımı açısından `7294f63` (çekirdek elle kumanda emniyeti) ve kart ekranı düzeltmeleri içinde |
| Kart imajı | `fw-release` ön ayarı, `IDA_DISPLAY=ON`, derleme dizini `build/fw-ekran`; ELF SHA-256 `5a2020d881a10d00…`; `text` 185 932 B, `data` 92 B, `bss` 268 080 B |
| Simülatör | `ida_sim` ikilisi ana çalışma ağacının 14:21 derlemesinden kopyalandı (derleme yapılmadı); SHA-256 `508df0d79364bb9d…` |
| Makine | Apple M3 Pro, macOS 27.2.1; başka işlerle yüklüydü (ayrıntı yük ortalamaları bölüm 2'de) |
| Niteliği | **Elle yapılan ölçüm ve gözlem; kabul testi değildir** (K35: otomatik test yazılmadı ve koşturulmadı). Her sayı yanında koşu sayısıyla yazıldı; dağılım ya da güven aralığı yoktur |

## 1. Derleme ve yükleme

- Yapılandırma ve derleme: `cmake --preset fw-release -B build/fw-ekran -DIDA_DISPLAY=ON` ve `cmake --build build/fw-ekran` (GNU Tools for STM32 14.3, `ARM_GCC_BIN` `ortam.sh`'tan). **202 adım, 0 hata, 0 uyarı** (derleme günlüğünde "warning" ve "error" geçen satır yok; ön ayar `-Werror` ve `-Wstack-usage=1024` ile çalışır). Üçüncü taraf kaynaklar CPM ile ağdan indirildi.
- Yükleme: `firmware/araclar/yukle.sh fw-ekran` (fabrika yedeği denetimi geçti; "Download verified successfully"; yazma 2,1 s, doğrulama 0,6 s).
- Kartta yüklü sürüm: `IDA_BOARD_HELLO.fw_git` = **3263994253 = `0xC28C998D`** (`duman.py izle`, 25 `BOARD_HELLO`; `git rev-parse --short=8 HEAD` = `c28c998d`). Ölçüm bloğundan da dört koşuda aynı değer okundu (`fw_git` `0xC28C998D`, `derleme_olcum` = 0). Kartta önceki imaj `000c7c9` idi.

## 2. Kart ölçümü (dört koşu)

Yöntem önceki raporla aynıdır (`docs/gorevler/inceleme/W5-kart-ekran-duzeltme-2-rapor.md` Bölüm 3): her koşu yüklemeyle sıfırlanmış karttan; 120 s akış; ölçüm bloğu oturum kapandıktan sonra SWD ile okundu; koşu sırasında SWD okuması yok. Standart akış: `sahte_sim.py ekran --sure 120` (600 örnek, 5 gradyan, 10 satır/s). Geniş akış: `sahte_sim.py ekran --genis --sure 120` (1 200 örnek, 2 gradyan, ≈ 14,4 satır/s). Koşu başına ölçülen şeyler iki yoldan okundu: ilk iki koşuda `sahte_sim.py --olcum fw-ekran` (yalnız sayaç ve ekran alanlarını yazar; `S_kart`, döngü turu ve çekirdek adımı bu iki koşuda **okunmadı**), ikinci iki koşuda `olcum_oku.py --onayar fw-ekran` (tam blok). Yani her satırın yanındaki koşu sayısı 4 ya da 2'dir.

| Ölçüm | Standart 1 | Geniş 1 | Standart 2 | Geniş 2 | Önceki rapor (`000c7c9`; standart 2 koşu, geniş 2 koşu) |
|---|---|---|---|---|---|
| Sonar satırı: gönderilen / alınan | 1 212 / 1 212 | 1 732 / 1 732 | 1 212 / 1 212 | 1 732 / 1 732 | 1 212 / 1 212; 1 732 / 1 732 |
| Atlanan satır | 0 | 0 | 0 | 0 | 0 |
| Ekran süresi en kötü (kopya + dilim) | **149,0 µs** | **150,5 µs** | **149,9 µs** | **149,2 µs** | 149,8 / 150,8 µs; 150,7 / 151,3 µs |
| 200 µs üstü dilim / toplam dilim | **0 / 25 000** | **0 / 25 000** | **0 / 25 000** | **0 / 25 000** | 0 / 25 200 (her koşu) |
| 200 Hz ızgara kaçırması | 0 | 0 | 0 | 0 | 0 |
| CRC hatası (kartın aldığı / PC'nin aldığı) | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 |
| `S_kart` en kötü | okunmadı | okunmadı | 1 434 µs | 1 807 µs | 1 853 / 1 999 µs; 1 891 / 1 569 µs |
| Ana döngü turu en kötü | okunmadı | okunmadı | 1 541 µs | 1 911 µs | 1 537 / 1 816 µs; 1 688 / 1 437 µs |
| Çekirdek adımı en kötü | okunmadı | okunmadı | 1 177 µs | 1 495 µs | 1 173 / 1 495 µs; 1 180 / 1 169 µs |
| Birleşen parti (`batch_merged`) | **0** | **0** | **0** | **0** | 1 / 1; 0 / 0 |
| `member_overflow`, `rx_seq_gap`, `nvic_yeniden` | 0, 0, – | 0, 0, – | 0, 0, 0 | 0, 0, 0 | `member_overflow` 1 (standart); 0 |

Notlar:

- **Ekranda kötüleşme yok.** Ekran süresinin en kötü değeri dört koşuda 149,0–150,5 µs (önceki: 149,8–151,3 µs); 200 µs'yi aşan dilim yok. `S_kart` (1 434 ve 1 807 µs) önceki dört koşunun aralığındadır (1 569–1 999 µs) ya da altındadır; çekirdek adımı (1 177 ve 1 495 µs) önceki aralığın (1 169–1 495 µs) içindedir. **Tek istisna:** geniş 2'de ana döngü turu 1 911 µs, önceki turun dört koşusunun en yükseğinin (1 816 µs) üstünde (bir önceki sürümün koşularında 2 059 µs görülmüştü); bu tek örneklik uç değerdir, koşudan koşuya değişir ve makine yüklüydü; kötüleşme sonucu çıkarılmadı ama yazıldı. Bu işte bir sınır karşılaştırması yapılmadı: `cagri.turu_en_kotu_us` (çağrı turu, W4-K16 sınırı 1 900 µs) standart 2'de 1 392, geniş 2'de 1 761 µs; `turu_asim` iki koşuda da 0. Bütün bu uç değerler tek örnektir.
- `batch_merged`: önceki turdaki iki standart koşuda 1 olan değer bu turda dört koşuda 0'dır. Bu bir düzelme kanıtı değil; neden önceki turda da doğrulanmamıştı (PC tarafı zamanlama şüphesi). Dört koşu bu sayacın neden ne zaman 1 olduğunu ayırmaya yetmez.
- "Dilim sayısı" 25 000: ızgara 200 Hz × ≈ 125 s (120 s akış + oturum açma ve kapanış payı); önceki rapordaki 25 200 başka koşu süresinden gelir.
- **Makine yükü** (`uptime`, koşu başı / sonu, 1 dakikalık yük ortalaması): standart 1 4,71 / 4,17; geniş 1 4,17 / 2,31; standart 2 2,31 / 2,36; geniş 2 2,36 / 1,78. İlk iki koşu yüklemeyi hemen önceki derleme (bu oturumun kendi derlemesi) ve başka oturumlar yüzünden yüksek yük ortalamasıyla başladı; son iki koşu daha sakin bir makinedeydi. Ekran süresi iki grupta da aynıdır (149,0–150,5 µs), yani ekran süresi bu yük farkına duyarsız göründü (dört koşuluk gözlem).

## 3. Gerçek `ida_sim` ile kartlı (HIL) deneme

**Düzenek.** Depodaki `scenarios/gorev-acik-su-hil.toml` olduğu gibi (değiştirilmeden; 600 s, `hil_1x`, `ARM` 10 s, `AUTO` 10,5 s, `DISARM` 590 s), `ida_sim --senaryo … --sonar --seri <ST-LINK sanal portu> --a3-port 47100 --a3-bekle --a3-surekli --csv <yol>`; 3B penceresi, tarayıcı ve `--a3-kok` yok. `Başlat` HTTP ile verildi (`POST /api/v1/istemciler`, `POST /api/v1/calistirma/baslat`; sonra 1 s'de bir `GET /api/v1/durum`); WebSocket istemcisi **bağlanmadı** (panel yok). Koşu panelden `Durdur` edilmedi; senaryonun 600 s'si doldu (duvar 604 s). Bu koşu sonar açık, A3 açık, kayıt kapalı. Kartta koşudan önce `parametre bloğu uyuşmuyor: hazırlık oturumu (A1-K19)` oldu (sim bir hazırlık oturumu açtı, kartı yeniden başlattı; kartın ölçüm bloğundaki çalışma süresi 604,4 s ve `reset_cause` = 3, yani bu blok yalnız bu koşuyu kapsar).

| Ölçü (tek koşu, 600 s) | Değer |
|---|---|
| Parti / kaçırılan / geç yanıt / yinelenen / kopma | 120 122 / **0** / **0** / 0 / 0 (oturum 2: 1 hazırlık + 1 çalıştırma) |
| Yanıt süresi p50 / p99 / en çok | 1,895 / 2,487 / 7,869 ms (120 121 yanıt) |
| TF periyodu en az / ort / en çok; TF geç yazım en çok | 2,500 / 5,000 / 9,976 ms; 4,980 ms |
| Sim gecikmesi / son tarih kaçırma / gerçek zaman kaçırma | **5 629** / 0 / 5 629 |
| **Çalıştırma geçersiz** (sim kapanış satırı) | **`0x424`** (bit adları: bölüm 4; A3 `gecerlilik_nedenleri` = `sim_gecikmesi`, `cagri_cakismasi`, `esz_guvenli_uygulanan`) |
| Karttan gelen: CRC / atlanan bayt / sıra boşluğu | 0 / 0 / 431 (sim kapanış satırı); kartın `gon_sira_cikis_kesinti` alanı da 431 |
| Eşzamansız güvenli çıktı | 73 (ilk parti öncesi, A1-K79 dışı: 2) |
| Sonar | Ping1D 12 000, Ping360 8 888 kayıt; kayıp, kuyruk, teslim ve tampon taşması 0; dünya iş parçacığında sonar adımı en uzun 6 520,5 µs, ping sınırlarında p50 / p99 1 200,7 / 3 711,7 µs |
| A3 | halka taşması 0; yayın çağrısı tek çağrı en çok 84,4 µs |
| Kart (ölçüm bloğu, koşudan sonra, SWD) | `S_kart` en kötü 1 927 µs; ana döngü turu 1 737 µs; çekirdek adımı 1 370 µs; çağrı turu 1 611 µs (sınır 1 900 µs; `turu_asim` 0); ızgara kaçırması 0; CRC 0; yığın en yüksek 3 884 / 16 384 B |
| Kart ekranı, gerçek sim sonarıyla | 8 888 satır alındı, atlanan 0; ekran süresi en kötü **162,5 µs**; 200 µs üstü dilim **0 / 120 800** |
| Kartın son durumu | `son_armed` 0, `son_mode` 4, atış kontrolü `state 0` (`SAFE`) (okuma: salt gözlem; atışla ilgili komut gönderilmedi) |

**Görev tamamlandı mı?** Sim özetindeki "görev tamamlandi" yalnız görev yüklemesidir (A5-K55–K57: `MISSION_BEGIN`/öğeler/`MISSION_END` kabul edildi). Görevin yürütülmesini CSV'den (kart çıktısı ve fizik durumu; 120 000 satır, 5 ms) okudum: kip `AUTO` (7) 10,525 s'den; **derinlik 0,5 m'yi 41,7 s'de geçti, 2,5 m'den derin kaldığı aralık 51,6–221,6 s, en derin 3,01 m, 231,6 s'de yüzeye döndü; 233,635 s'de kip 7'den 4'e düştü** (4 = `DEPTH_HOLD`; `protocol/komutlar.json` kip sırasından, 2 = `MANUAL` elle kumanda koşusunda doğrulandı); `DISARM` 590,000 s'de uygulandı (`armed` 0). Koşu boyunca `fs_level` 0, `estop` 0, `fc_state` 0, `core_rc` hep 0; kart kestirimiyle yer gerçeği derinliği arasındaki fark t > 60 s için ortalama 0,001 m, en çok 0,004 m. Kipin 233,6 s'de `AUTO`'dan çıkmasını görev bitişi olarak yorumluyorum (çekirdeğin görev bitiş davranışı bu işte koddan doğrulanmadı; yol noktası geçişleri okunmadı). **Uyumsuzluk notu:** `docs/kilavuz/KULLANIM.md` aynı senaryonun kartsız (SIL) koşusunda derinliğin 418 s'de 0,5 m'nin altına indiğini yazıyor; bu HIL koşusunda 231,6 s. Nedeni araştırılmadı (SIL ölçümü başka sürümle, `--sil-hiz 0` ile yapılmıştı; aynı ikiliyle SIL koşusu yapılmadı).

CSV'deki tek satırlık `armed = 0` dalgalanmaları (29 satır) `yanit_var = 0` satırlarının sayısıyla (29) aynıdır; `W5-canli-uctan-uca.md` §2'deki kayıt biçimi notuyla uyumlu, silahsızlanma değil. Aynı senaryonun sonarsız koşusunda (bölüm 4, ana-sonarsız 251 s) bu dalgalanma da `yanit_var = 0` satırı da 0'dır; derinlik ve kip zaman çizelgesi aynıdır (0,5 m 41,7 s, yüzeye dönüş 231,6 s, kipin 4'e geçişi 233,680 s), yani görevin 233,6 s'de bitmesi sonara bağlı değil.

**Kart ekranı görüntüsü:** `docs/olcumler/W5-kart-son-olcum/kart-ekran.png` (480 × 480). Yöntem önceki raporlarla aynı: `STM32_Programmer_CLI -c port=SWD mode=HOTPLUG -u 0x200D0000 0x70800 <dosya>.bin` (SRAM3, RGB565 küçük uçlu), geçici bir betikle PNG'ye çevrildi; **çerçeve tamponunun okumasıdır, fiziksel panelin fotoğrafı değildir.** Koşunun ≈ 456. saniyesinde bir kez okundu (araç yüzeye yakındı): `BAGLANTI: AKTIF`, `MENZIL 49.9M`, halkalar 12.4 / 24.9 / 37.4 / 49.9M, tarama çizgisi, `DIP 5.68M`, `SAT:15/S ATL:0`; haritada yankı görünmüyor (açık su, 100 m'lik kutu taban; bu anda taban menzil dışında). İlk çekim denemesi (≈ 383. s) betiğimdeki bir hata yüzünden (programlayıcı çıktı dosyasının `.bin` uzantısını istiyor) hiçbir şey okumadan döndü; dolayısıyla su altında (3 m) bir görüntü alınmadı. SWD okumaları ölçüm bloğundaki `nvic_yeniden` sayacını artırır (bu koşuda 172; `firmware/BENIOKU.md` "Bilinen davranışlar"); okuma zamanı koşu zaten geçersizdi, ayrıca `parti_kacirildi` 0 kaldı.

## 4. `0x424` ayrıştırması (salt gözlem; kod değiştirilmedi)

**Bitlerin adı: iki farklı numaralandırma var.** Sim'in kapanış satırındaki `çalıştırma geçersiz 0x…` ve CSV'nin `calistirma_gecersiz` sütunu köprünün kendi neden bitlerini yazar (`sim/kopru/include/ida/kopru/kopru.hpp`, `enum Gecersizlik`): bit 0 `parti_kacirildi`, 1 `son_tarih_kacirildi`, **2 `cagri_cakismasi`**, 3 `bariyer_bekleme`, 4 `olay_gec`, **5 `esz_guvenli_uygulanan`**, 6 `yanit_ret_gec`, 7 `pencere_tasma`, 8 `planlanmamis_oturum_sonu`, 9 `hil_duraklatma`, **10 `sim_gecikmesi`**. A3 Tablo 4.8 ve A3'ün `gecerlilik_nedenleri` / `neden_biti` alanları farklı sıra kullanır (`sim/sunucu/src/a3_baglanti.cpp` `neden_adi`, Tablo 4.8): **2 `sim_gecikmesi`**, 3 `cagri_cakismasi`, 4 `bariyer_bekleme`, 5 `olay_gec`, **6 `esz_guvenli_uygulanan`**, 7 `yanit_ret_gec`, 8 `pencere_tasma`, 9 `planlanmamis_oturum_sonu`, **10 `beklenmeyen_sifirlama`**, 11 `hil_duraklatma`. Sonuç:

- `0x424` = köprü numaralandırmasında bit 2 + 5 + 10 = `cagri_cakismasi` + `esz_guvenli_uygulanan` + `sim_gecikmesi`. Bu, aynı koşularda A3'ün verdiği üç adla birebir uyuşur (`/api/v1/durum`: `["sim_gecikmesi","cagri_cakismasi","esz_guvenli_uygulanan"]`; `gecerlilik_dustu` olayları: `sim_gecikmesi` adım 40 = 0,050 s, `esz_guvenli_uygulanan` ve `cagri_cakismasi` adım 43 ve 83).
- Aynı `0x424` değeri Tablo 4.8'e **harfiyen** uygulanırsa `sim_gecikmesi` + `olay_gec` + `beklenmeyen_sifirlama` gibi okunur; bu **yanlıştır**. Tablo 4.8 numaralandırmasında aynı üç neden `0x4C` (bit 2, 3, 6) olurdu. Tablo 4.8 "bit 0–11 A1-K79'un nedenleriyle bire bir" diyor; köprü numaralandırması bunu sağlamıyor (yalnız bit 0 ve 1 aynı). Bu, sim'in kapanış satırı ve CSV için bir okuma tuzağıdır; A3 olayları ve `gecerlilik_nedenleri` adları Tablo 4.8'e uygundur. Düzeltme yapılmadı (mimara bilgi).
- CSV'deki geçişler köprü sırasıyla okunur: `0x400` (`sim_gecikmesi`) → `0x420` (+ `esz_guvenli_uygulanan`) → `0x424` (+ `cagri_cakismasi`).

**Koşul tablosu.** Tek kart, tek ikili. "Kısa" = `scenarios/gorev-acik-su-hil.toml`'un geçici kopyası (depoya girmedi): yalnız `sure_ns` 45 s ve `DISARM` 40 s'ye çekildi, başka satır aynı; "elle" = aynı dosyadan `[gorev]` ve `[[olaylar]]` çıkarılmış, süre 180 s (bölüm 5). Her satır **tek koşu**dur (satır adı yanında koşu sayısı); makine yükü (koşu başı ve sonunda `uptime`) 1 dakikalık ortalama ≈ 0,6–2,0 (ana koşunun başında 1,4). 14:45'ten sonra, yani ana koşunun son dakikalarında ve bütün kısa ve elle koşularda başka bir oturumun kartsız (SIL) `ida_sim` süreci de çalışıyordu (iş sonunda `ps` ile görüldü; başlangıç saati süreç süresinden hesaplandı, CPU payı %1,5). "Sim gecikmesi" = A3 `sayaclar.sim_gecikmesi` (A3 kapalıysa yok).

| Koşu (süre) | Sonar | A3 (HTTP; WS yok) | Kayıt | Kapanış maskesi (köprü sırası) | A3 adları | Sim gecikmesi | İlk `0x400` | `0x424`'e tamamlanma |
|---|---|---|---|---|---|---|---|---|
| ana (600 s) | açık | açık | kapalı | **`0x424`** | sim_gecikmesi, cagri_cakismasi, esz_guvenli_uygulanan | 5 629 | 0,045 s | 0,100 s |
| kısa-temel (45 s) | açık | açık | kapalı | **`0x424`** | üçü | 389 | 0,045 s | 0,050 s |
| kısa-temel-2 (45 s) | açık | açık | kapalı | **`0x424`** | üçü | 368 | 0,045 s | 0,050 s |
| kısa-sonar-yok (45 s) | **kapalı** | açık | kapalı | **`0x0`** (geçerli) | yok | 0 | – | – |
| kısa-a3-yok (45 s) | açık | **kapalı** | kapalı | `0x400` | (A3 yok; maske CSV'den) | – | 0,045 s | – |
| kısa-ikisi-yok (45 s) | **kapalı** | **kapalı** | kapalı | **`0x0`** (geçerli) | yok | – | – | – |
| kısa-kayıt (45 s) | açık | açık | **açık** | `0x400` | yalnız sim_gecikmesi | 201 | 0,045 s | – |
| kısa-kayıt-2 (45 s) | açık | açık | **açık** | **`0x424`** | üçü | 412 | 0,095 s | 9,800 s |
| kısa-örnek200 (45 s; `--ping360-ornek 200`) | açık | açık | kapalı | **`0x424`** | üçü | 288 | 0,045 s | 0,050 s |
| kısa-bekleme100 (45 s; `--ping360-bekleme-ms 100`, Ping360 satırı 666 → 270) | açık | açık | kapalı | **`0x424`** | üçü | 287 | 0,045 s | 14,9 s (`0x404`), 40,0 s (`0x424`) |
| elle (30 s, bölüm 5) | **kapalı** | açık | kapalı | **`0x0`** (geçerli; CSV ve A3 `gecerli` = true) | yok | okunmadı | – | – |
| **ana-sonarsız (251 s)**: depodaki gerçek görev senaryosu (değiştirilmeden), `Durdur` 250 s'de | **kapalı** | açık | kapalı | **`0x0`** (geçerli) | yok | **0** | – | – |

**Bulgular (hepsi gözlem; her satır tek koşu).**

1. **Sonar açıkken `sim_gecikmesi` her koşuda ilk 0,1 s içinde düşüyor** (sonar açık 8 / 8 koşu; A3 açık ve kapalı ikisinde de; ilk `0x400` 0,045 s, bir koşuda 0,095 s). **Sonar kapalıyken 4 / 4 koşu geçerli** (A3 açık üç, A3 kapalı bir koşu; en uzunu 251 s: depodaki gerçek görev senaryosu, `Durdur` 250 s'de; bu koşuda parti 50 198, kaçırılan 0, geç yanıt 0, sim gecikmesi 0, yanıt süresi p50 / p99 / en çok 1,892 / 2,348 / 2,830 ms, çalıştırma geçersiz `0x0`, görev yürütmesi dahil: 233,7 s'de AUTO'dan çıkış). Yani bu koşullarda `sim_gecikmesi` için sonar gerekli; A3, panel ve kayıt gerekli değil. Önceki bilinen `0x0` koşusu da sonarsız ve panelsizdi (`W5-hil-bariyer.md` §2.1, 90 s).
2. **Sonarın içinde nedeni ayrılamadı.** Ping360 örnek sayısını 1 200'den 200'e indirmek (sonar adımı p50 / p99 1 051 / 2 007 µs, kısa-temel 1 032 / 2 014 µs) ve Ping360 satır sayısını 666'dan 270'e indirmek geçersizliği kaldırmadı. Ping1D'yi ayrı kapatma seçeneği yok; denenmedi. Dünya iş parçacığındaki sonar adımı bu koşularda ping sınırlarında p50 ≈ 1,0–1,5 ms, p99 ≈ 1,8–2,7 ms, tek en uzun 2,1–6,5 ms; fizik adımı periyodu 1,25 ms'dir (`sim/sunucu/src/yardimci.cpp` yorumu). Sonar adımının fizik adımı periyoduna yakın ya da üstünde olması gözlemle tutarlıdır ama **sonar adımının fiziği geciktirdiği bu işte kanıtlanmadı** (çıkarım; adım içi zaman çizelgesi alınmadı).
3. **`cagri_cakismasi` ve `esz_guvenli_uygulanan` rastlantısal.** Sonar açık 8 koşudan 6'sında (ana, temel ×2, kayıt-2, örnek200, bekleme100) `0x424`'e ulaşıldı; zamanları 0,05 s'den 40 s'ye değişiyor; iki koşuda (A3 kapalı, kayıt-1) yalnız `0x400` kaldı. Kayıt kapalı ve A3 açık koşularda 5 / 5, kayıt açıkta 1 / 2, A3 kapalıda 0 / 1 `0x424`; A3 ve kayıt bu iki biti belirlemiyor görünüyor ama bu örneklemle ayrıştırılamaz. `esz_guvenli_uygulanan` biti sim'in "eşzamansız güvenli çıktı" sayacıyla uyumlu: `0x424` koşularında bu sayaç 4–7 (ana koşuda 73), yalnız `0x400` kalan iki koşuda ve sonarsız dört koşunun hepsinde 2 (hepsi ilk parti öncesi, A1-K79 dışı; sayılmıyor).
4. **Sayaçlar.** Karttan gelen çerçevelerde sıra süreksizliği ("sıra boşluğu"): ana koşuda 431 (kartın `gon_sira_cikis_kesinti` 431, `gon_sira_cikis_eksik` 36 864; `tx_dropped` 0, `temizlenen` 0), `0x424` kalan kısa koşularda 6–15; yalnız `0x400` kalan iki sonarlı koşuda 0; sonarsız koşularda 0, 0, 3 (elle kumanda, komutlarla) ve 12 (ana-sonarsız 251 s). Yani sıra boşluğu sonara özgü değil (geçerli sonarsız koşularda da 3 ve 12 görüldü); sonar açıkken ana koşuda çok daha çok. Neden ve anlamı (alanın "boşluk = atma ya da temizleme" tanımına rağmen atma sayısı 0) ayrıştırılmadı. `kart/baglanti_sayaclari` ve `sayac/gercek_zaman` WebSocket kanalları okunmadı; yerine kartın ölçüm bloğu (aynı alan adları) ve A3 `GET /durum.sayaclar` (`parti_gonderilen`, `parti_kacirildi`, `oturum_kopma`, `sim_gecikmesi`, `a3_halka_tasma`) kullanıldı. Ana koşuda kartın `rx_crc_err` ve öteki hata sayaçları 0, `batch_closed` 120 000.
5. **Parti kaçırma ve geç yanıt hiçbir koşuda yok** (toplam 12 HIL koşusu: ana, 8 kısa, elle, ana-sonarsız; `parti_kacirildi` 0, geç yanıt 0); geçersizlik yalnız zamanlama bitlerinden geliyor.

**Sonuç:** `0x424`, HIL'de sonar açıkken ilk 0,1 s'de düşen `sim_gecikmesi` ile (sonar kapalıyken oluşmuyor) başlıyor, ardından rastlantısal zamanlarda `cagri_cakismasi` ve `esz_guvenli_uygulanan` ekleniyor. Sonarın hangi parçasının ve neden fizik adımını geciktirdiği **ayrıştırılamadı**; bu işte düzeltme yapılmadı. Bu koşularda panel (WebSocket), 3B ve Chrome yoktu; yani `W5-canli-uctan-uca.md` §5 madde 2'nin "panel yükü" etkeni geçersizliğin gerekli koşulu değil (sonar var, panel yok iken de oluştu).

## 5. Elle kumanda emniyeti, kartta (tek koşu)

**Düzenek.** Aynı ikili ve kart imajı; `scenarios/gorev-acik-su-hil.toml`'dan görevi ve olayları çıkarılmış geçici bir kopya (depoya girmedi), sonar kapalı, A3 açık, 30 s. A3 REST ile: `Başlat`; sim 12 s'e gelince `arm` (iki adımlı onay: `yer_istasyonu/onay_jetonu` + `komut`, `onay: true`), `set_mode_daraltici` `MANUAL`; sonra `manual` `axes = [0.5, 0, 0, 0, 0, 0]` (yalnız X). Kart çıktısı CSV'den (5 ms): `pwm_uret0–7`, nötr 1 500 µs; "nötr dışı" = Σ|µs − 1 500| > 0 (büyüklük en çok 670). Komut zamanları `komut_sonucu` / `yer_istasyonu_yaniti` olaylarının sim zamanıdır. Kartın zaman kaynağı kartın kendi saatidir (`cagirici.c`, kod okuması); ölçülen süre sim saatiyle (HIL 1x) verilir, kart saatinin ayrı ölçümü yoktur. `fc_*` ve atışla ilgili hiçbir komut gönderilmedi; acil durdurma yalnız sanal `acil_durdurma` girdisidir.

| Deneme | Beklenen | Gözlenen (sim zamanı) | Sonuç |
|---|---|---|---|
| ARM + MANUAL | kabul | `arm` ACCEPTED 12,2625 s; `armed` 1 satırı 12,260 s; `MANUAL` ACCEPTED 12,7675 s; kip 2 satırı 12,825 s | Geçti |
| **T1**: silahlı MANUAL'de tek `manual`, yenileme yok | ≈ 500 ms'de itki düşer | komut uygulandı 14,276 s, ACCEPTED 14,2875 s; nötr dışı **14,285–14,810 s** (ilk nötr satır 14,815 s): ACK'tan ilk nötr satıra 527,5 ms | Geçti |
| **T2**: tek `manual`, ikinci kez | aynı | ACCEPTED 17,2925 s; nötr dışı 17,290–17,810 s (ilk nötr 17,815 s): 522,5 ms | Geçti |
| **T3**: ≈ 17 Hz `manual` akışı 2 s (35 komut), sonra acil durdurma **bas**, 164 ms sonra **bırak**, 4 s yeni komut yok | akış sürerken kesintisiz; basınca itki 0; bırakınca yeni komut gelmeden itki dönmez | akış 20,310–22,325 s kesintisiz (son `manual` ACCEPTED 22,2725 s); acil bas uygulandı 22,3275 s: **ilk nötr satır 22,330 s** (`estop` = 1 aynı satırda); bırak uygulandı 22,4913 s (son `manual`'dan 219 ms sonra, 500 ms dolmadan); **22,330–26,510 s arasında nötr dışı satır yok** (4 s) | Geçti |
| **T4**: bırakıldıktan sonra tek yeni `manual` | itki ancak yeni komutla döner | uygulandı 26,505 s; nötr dışı 26,510–27,030 s (ilk nötr 27,035 s) | Geçti |
| Koşu geçerliliği | – | `gecerli` true, `gecerlilik_nedenleri` boş, CSV maskesi hep `0x0` (sonar kapalı; sayaçlar bu koşuda okunmadı) | – |

Notlar: (1) T1–T2 ve T4'te "500 ms" ölçümü ACK'tan ilk nötr satıra 522–528 ms; 500 ms'nin üstündeki ≈ 20–25 ms itki değişim hızı sınırı nedeniyle düşüşün birkaç satıra yayılmasıdır (kartsız SIL raporunda da +520 ms yazılıydı); satır çözünürlüğü 5 ms. (2) T3'te acil basılma ile nötr aynı CSV satırında; düşüş rampasız. (3) T3'teki bırakma, son `manual`'dan 500 ms dolmadan yapıldı; bu yüzden "eksen 500 ms'de bırakıldığı için dönmedi" açıklaması elenir (bırakma anında süre dolmamıştı) ve K1 (acil durdurma saklı ekseni bırakır) kartta gözlendi. (4) Her deneme tek koşu; kabul testi değildir; 20 Hz yerine ≈ 17 Hz akış (HTTP isteği süresi). (5) Sim zamanı olaylardan alındığı için bir komutun kartta işlendiği an ± birkaç ms belirsizdir.

## 6. Doğrulananlar ve doğrulanmayanlar

**Doğrulananlar (hepsi bu işte, bu uçla):**

- `c28c998`'den ekranlı kart imajı 0 hata 0 uyarıyla derlendi, karta yüklendi, doğrulandı; kartta çalışan `fw_git` `0xC28C998D` (iş sonunda yeniden okundu).
- Ekran ölçümü: 4 koşu, ekran süresi en kötü 149,0–150,5 µs; 200 µs üstü 0 / 25 000 (her koşu); atlanan satır 0; ızgara kaçırması 0; CRC 0; `batch_merged` 0. Gerçek sim sonarıyla tek 600 s'lik HIL koşusunda ekran süresi en kötü 162,5 µs, 200 µs üstü 0 / 120 800.
- HIL koşusu (600 s): parti 120 122, kaçırılan 0, geç yanıt 0, kopma 0; kart görevi AUTO'da yürüttü (3 m'ye dalış, yüzeye dönüş, 233,6 s'de AUTO'dan çıkış, 590 s'de DISARM); atış kontrolü `SAFE`. **Çalıştırma geçersiz** (`0x424`).
- `0x424`'ün bitleri ve sonar koşulu (bölüm 4): sonar kapalıyken dört HIL koşusu geçerli (en uzunu 251 s, depodaki görev senaryosuyla; parti kaçırma 0, sim gecikmesi 0), sonar açıkken sekiz koşunun hepsinde `sim_gecikmesi` ilk 0,1 s'de düştü. Elle kumanda emniyeti kartta (bölüm 5).

**Doğrulanmayanlar:**

- Fiziksel panel görülmedi; görüntü çerçeve tamponu okumasıdır, ≈ 456. saniyede, araç yüzeye yakınken; su altı görüntüsü alınamadı (betik hatası, bölüm 3).
- Geçerli (sıfır geçersizlik) en uzun HIL koşusu bu işte 251 s (sonar kapalı, depodaki görev senaryosu, `Durdur` ile); 600 s'lik tam sonarsız koşu yapılmadı. **Sonar açıkken geçerli bir koşu elde edilmedi.**
- Sonarın hangi parçasının `sim_gecikmesi`'ne yol açtığı, `cagri_cakismasi` ve `esz_guvenli_uygulanan` bitlerinin neden rastlantısal geldiği, kartın sıra süreksizliğinin (431) nedeni ayrıştırılmadı. A3'ün WebSocket yayınının (50 Hz, çok kanal) etkisi denenmedi (panel hiç bağlanmadı). Kısa koşuların her biri tek koşudur; oranlar ya da güven aralığı yoktur.
- HIL görev yürütmesinin SIL belgesinden (418 s) çok önce (233,6 s) bitmesinin nedeni araştırılmadı; yol noktası geçişleri okunmadı.
- Elle kumanda: tek koşu; kart saati ayrıca ölçülmedi; HIL'de duraklatma ya da A1 gecikmesi altında davranış denenmedi; reddedilen çağrı, `out = NULL` gibi yollar denenmedi (A3'ten zorlanamaz).
- Önceki rapordaki `batch_merged` = 1'in nedeni bu işte de ayrıştırılmadı (bu turda 0).
- Windows derlemesi, 3B penceresi, başka kart ya da ST-LINK sürümü denenmedi. Testler koşturulmadı (K35).

## 7. Değişen ve bırakılan şeyler

- Eklenen dosyalar: bu rapor ve `docs/olcumler/W5-kart-son-olcum/kart-ekran.png`. Ürün kodu, senaryolar, sözleşmeler ve `docs/DURUM.md` değişmedi. Depodaki `scenarios/` altına koşular sırasında yazılan iki geçici senaryo (`.gecici-kart-*.toml`) iş sonunda silindi.
- Kartta bu uçtan (`c28c998d`) derlenen ekranlı imaj kaldı (tanı derlemesi bırakılmadı); son koşunun oturumu kapalı, kart IDLE'da `IDA_BOARD_HELLO` duyuruyor.
- Başlattığım bütün `ida_sim`, Python ve programlayıcı süreçleri kapandı; ST-LINK sanal seri portu serbest. (Bu çalışma sırasında başka bir oturumun scratchpad altındaki `ida_sim` SIL süreci çalışıyordu; onunla ilgilenilmedi.)
- Ham çıktılar ve geçici betikler (derleme, ölçüm, HIL sürücüsü, PNG çevirici, CSV özetleyici) scratchpad'de kaldı, depoya girmedi.

## 2026-12-01 akşam: protokol 1.1 yazılımı ve Ping1D işçisi

Kaynak: mimarın 2026-12-01 20:42–20:50 kart işlemleri ve `docs/gorevler/inceleme/W5-sonar-isci-2-rapor.md` §6. Elle yapılan ölçüm ve gözlemdir; kabul testi değildir (K35). Her sayı tek koşudur; dağılım ya da güven aralığı yoktur. Bu bölüm yukarıdaki "Doğrulanmayanlar" listesindeki "Sonar açıkken geçerli bir koşu elde edilmedi" maddesini günceller; eski metin silinmedi.

**Ping1D işçisi, kartta HIL 1x, sonar açık (Ping1D + Ping360), eski 1.0 kart yazılımıyla:**

| Koşu | Çalıştırma geçerliliği | `sim_gecikmesi` | Kaçırılan parti | Geç yanıt | Dünya sonar adımı en uzun |
|---|---|---|---|---|---|
| Önce (taban `e8eccf7`), 600 s | geçersiz `0x424` | 5535 | belirtilmedi | belirtilmedi | 4748,7 µs |
| Yeni, 600 s, 1. koşu | `0x0` | 0 | 0 | 0 | 69,2 µs |
| Yeni, 600 s, 2. koşu | `0x0` | 0 | 0 | 0 | 31,1 µs |

Ek: yeni yazılımla 60 s × 3 koşu ve yalnız Ping1D açıkken 60 s × 2 koşu; hepsi `0x0`. Örneklem küçüktür (yeni 7 geçerli koşu, önce 4 geçersiz koşu). SIL çıktısı beş senaryoda önce/sonra bayt bayt aynıdır; TSan 0 rapor; `ctest -R sonar` 68/68 (rapora göre). Bilinen yan etki: SIL duvar süresi uzadı (görev 8,8 → 10,2 s, havuz 0,48 → 0,66 s; tek ölçüm), çünkü tek işçi iki sonar türünü sırayla yürütüyor; HIL 1x'te Ping1D satırı da artık "geç" düşebilir (kartlı koşuda 0).

**Kart protokol 1.1 ile yüklendi (mimar, K35):** `fw-release -DIDA_DISPLAY=ON`, `firmware/araclar/yukle.sh fw-release` "Download verified successfully"; FLASH 135 144 B, RAM 366 384 B. `sahte_sim.py oturum --sure 10`: GEÇTİ; `BOARD_HELLO` `proto_major 1`, `proto_minor 1`, `port_minor 1`, `dialect_hash 0x54F6FB66DEE796ED`, `fw_git 0xDF38909C`; kart hata sayaçlarının tümü 0.

**Yeni yazılım + birleşik simülatörle kısa HIL (tek koşu):** `fd9a356` (Mac host-release derlemesi 0 hata); `scenarios/gorev-acik-su-hil.toml`, sonar açık, sim zamanı 60,39 s'de durduruldu: `gecerli = true`, geçerlilik nedeni yok, `parti_gonderilen` 12 077, `parti_kacirildi` 0, `sim_gecikmesi` 0, `oturum_kopma` 0. Yalnız `baslat` ve `durdur` gönderildi; atış, silahlandırma, kilitlenme komutu gönderilmedi.

**Doğrulanmayanlar:** Windows/MSVC'de Ping1D işçisi derlemesi (CI sonucu bu kayıt yazılırken görülmedi); panel, 3B ve kayıt açıkken kartlı koşu; HIL bariyer kipi kartta; kartın kendi ölçüm bloğu (ekran dilimi bütçesi) yeni yazılımla yeniden okunmadı; fiziksel panel gözle görülmedi. Kalanlar: AB-303; AB-235 (kartta sonar işleme ve M5 kabul ölçümü) hâlâ açık.
