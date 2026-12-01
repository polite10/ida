# W5-canli-uctan-uca — kart, simülatör, web paneli ve 3B görünüm birlikte: ilk canlı deneme

| | |
|---|---|
| Yapan | mimar oturumu (Claude), kullanıcının isteğiyle; kullanıcı aynı anda panelleri ve 3B pencereyi izledi (2026-11-29) |
| Kart imajı | `fw-ekran` (`IDA_DISPLAY=ON`), `7f9712f`'den |
| Sim ve web | sim: aynı koddan macOS Release; web: `is/w5-hil` kaynağından `npm run derle` |
| 3B | 1. koşuda açılmadı; 2. koşuda `is/viz-astra` (`d4441c1`) görünümünün geçici kopyası |
| Makine | Apple M3 Pro, macOS; aynı makinede Chrome ve (2. koşuda) Godot |

Bu elle yapılan bir denemedir; sınama geçişi ya da bağımsız kabul testi değildir (K35). Ham CSV ve günlükler depoya girmedi.

## 1. Kurulum

Senaryo geçicidir, depoya girmedi: `scenarios/gorev-havuz-hil.toml`'dan farkları varlık kümesi `havuz` (sonar için; `ornek` kümesinin ikili dosyaları yok), `kalite.sonar = "sade"`, süre 600 s (`DISARM` 590 s), su altında 1,5 m'de dört noktalı 6 tur (toplam 28 görev öğesi). Kartsız SIL provasında görev tamamlandı; araç 44,8–475,0 s arasında 0,6 m'den derindeydi.

```
ida_sim --senaryo <senaryo> --sonar --seri <aygıt> --a3-port 47100 --a3-kok web/dist --a3-bekle --a3-surekli --csv <yol>
        [--a2-port 47210]                                    # 3B için
Godot --path <viz/proje> -- --a2-port 47210                  # 3B penceresi
```

`viz/calistir.sh --sim` yalnız SIL başlatır; HIL + panel + 3B için iki süreç ayrı başlatıldı. `viz-astra` `havuz` kümesindeki araç modelini değiştirdiği için 2. koşu varlıkların geçici kopyasıyla ve güncel manifest özetiyle yapıldı.

## 2. 1. koşu (panel, kart, sonar; 346,7 s, panelden durduruldu)

| Ölçü | Değer |
|---|---|
| Parti / kaçırılan / geç yanıt | 69334 / 0 / 0 |
| Yanıt süresi p50 / p99 / en çok | 1,893 / 2,693 / 7,718 ms |
| Çalıştırma geçersizliği | `0x424`; bitler 0,045 s (`0x400`), 0,20 s (`0x20`), 1,25 s'de (`0x4`) düştü. Panel nedenleri: `sim_gecikmesi`, `esz_guvenli_uygulanan`, `cagri_cakismasi` |
| Sim gecikmesi / gerçek zaman kaçırma / son tarih kaçırma | 3407 / 3407 / 0 |
| TF periyodu en az / ort / en çok; geç yazım en çok | 2,500 / 5,000 / 10,244 ms; 5,245 ms |
| Karttan eşzamansız güvenli çıktı | 183 (1'i ilk partiden önce) |
| Sonar | Ping1D 6934, Ping360 5135 kayıt; kayıp 0; kuyruk taşması 0 |
| Sonar adımının dünya iş parçacığındaki süresi | en uzun 6,79 ms; ping sınırlarında p50 / p99 1,43 / 3,73 ms |

- **Kart ekranı:** yaklaşık 110. saniyede ekran belleği ST-LINK üzerinden okundu. Sim'in sonarı çiziliyordu; havuz biçimi web sonar paneliyle uyuşuyordu. `LINK:RUN`, `SATIR:15`, `ATLANAN:0`, `DIP 1.36M` (web paneli 1,35 m). Okumadan sonra panelde kaçırılan parti 0'dı. Bu bellek okumasıdır, panelin fotoğrafı değildir.
- **Sanal acil durdurma (156,225–187,995 s; panelden, iki adımlı bırakma):** bu aralıktaki 6354 satırın hiçbirinde fiziğe nötr dışı itici komutu gitmedi. Atış zinciri `SAFETY_CLOSE` ile kapandı; kartın geri okuması sim ile eşitti. Bırakmadan sonra fiziğe ilk nötr dışı komut +40 ms'de gitti; silah ve kip (`AUTO`) değişmedi, görev kendiliğinden sürdü.
- **CSV'de tek satırlık `armed=0` (26 satır):** hepsinde o satırda henüz yanıt yoktu (`yanit_var=0`) ve fiziğe giden komut değişmedi. Silahsızlanma değil, kayıt biçimidir.
- Koşu sonunda kartın atış durumu 0 (`SAFE`), `inhibit_mask` `0x201e2`.

## 3. 2. koşu (3B ile)

- 3B pencere, `--a3-bekle` beklenirken bağlanamadı (3 s nabız zaman aşımıyla yeniden deniyordu); panelden `Başlat` verilince bağlandı ve 4 varlığı yükledi. Godot günlüğünde hata ya da uyarı satırı yoktu.
- Koşu 7. saniyede geçerliydi; 260. saniyede aynı üç nedenle geçersizdi (düştüğü an kaydedilmedi; rapor yazılırken koşu bitmemişti).
- **Ek (2026-11-29, koşu bitip süreç kapatıldıktan sonra):** koşu 600 s'de tamamlandı. Parti 120000, kaçırılan 0, geç yanıt 0; yanıt süresi p50 / p99 / en çok 1,881 / 2,349 / 5,972 ms; geçersizlik `0x424` (`0x400` biti 9,495 s'de, `0x424` 9,85 s'de); sim gecikmesi 777, son tarih kaçırma 0; TF geç yazım en çok 1,912 ms (periyot en az / ort / en çok 3,089 / 5,000 / 6,910 ms); karttan eşzamansız güvenli çıktı 5 (1'i ilk partiden önce); sonar adımı en uzun 3,54 ms, ping sınırlarında p50 / p99 0,84 / 1,94 ms. Kartın son atış durumu 0 (`SAFE`).
- **Kullanıcının gördüğü (kendi sözü, özet):** denizaltı havuzun içinde görünüyor; kalitesi yeterli durmuyor; havuz yerine gerçek deniz görünümü istiyordu.
- Havuz, sonarın duvar görmesi için mimar oturumunun deneme senaryosu seçimidir. Depodaki açık deniz görev senaryosu (`scenarios/gorev-acik-su-3b.toml`, SIL) bu denemede gösterilmedi.
- Ekran görüntüsüyle ayrıca doğrulanmadı: bilgisayarda Claude uygulamasının ekran kaydı izni yok.

## 4. Bakılan ve bakılmayan

Bakılan paneller: durum, grafik, harita, sonar, atış (yalnız görüntülendi, komut gönderilmedi), emniyet girdileri (acil durdurma), senaryo (liste ve yüklü senaryo özeti). Basılmayan ya da denenmeyen: `Duraklat`, `Sürdür`, `Sıfırla`, `Doğrula`, `Yükle`, yer istasyonu komutları, 3B kamera tuşları.

## 5. Bulgular (hiçbiri bu denemede düzeltilmedi)

1. **Emniyet; tasarım sorusu:** acil durdurma bırakılınca itki yeniden silahlandırma istemeden geri geliyor. `core/TASARIM.md` ve A4 1.0.2 notu silah ve kipin değişmediğini yazıyor; kalkış rampası parametresi `KON_ACIL_RAMPA` (varsayılan 500 ms, rampa bu denemede ölçülmedi). Kod bu belgelerle çelişmiyor. Davranışın istenip istenmediğine dair kullanıcı kararı yok.
2. **Sonar ve panelle koşu geçersiz oluyor; neden ayrıştırılmadı.** Aynı gün sonarsız ve panelsiz 90 s `z1` koşusu `0x0`'dı (`W5-hil-bariyer.md` §2.1). **Düzeltme (2026-11-29, 2. koşu bitince):** ilk metin, sonar adımının 5 ms'yi aşmasını (en uzun 6,79 ms) şüpheli gösteriyordu. Bu tek başına açıklamaz: 2. koşuda sonar adımı 5 ms'yi aşmadı (en uzun 3,54 ms) ve koşu yine geçersiz oldu. `sim_gecikmesi`, bir kontrol sınırında fizik adımına planlanan andan herhangi bir geç kalışı sayar (A1-K108; `sunucu.cpp`). Gecikme 1. koşuda çok daha sıktı (346,7 s'de 3407; 2. koşuda 600 s'de 777). 2. koşunun en geç beş TF yazımında süre uyanma evresindeydi (yaklaşık 2,2 ms), yani işletim sisteminin geç uyandırması gibi görünüyor (çıkarım). 1. koşuda mimar oturumu panelleri sık sık gezip ekran görüntüsü alıyordu; bu ek yük etken olabilir (çıkarım). Sonar hesabının, Chrome yükünün, senaryo farkının ve kart imajı farkının (o `z1` koşusunda ekransız, burada ekranlı) payları ayrılmadı.
3. Kartın `sample_rejected` sayacı 16. saniyede 0, 148. saniyede 521, 207. saniyede 804 idi. Dalıştan sonraki artış hızı GNSS'in 5 Hz'iyle uyuşuyor (çıkarım, doğrulanmadı).
4. Kart ekranı ses hızını 1500 m/s gösteriyor; senaryoda 1482,3 m/s.
5. Kart kestirimi ile yer gerçeği arasında yaklaşık 1,4–2,5 m konum farkı görüldü (durum panelinde üç boyutlu, haritada yatay gösterge); nedeni incelenmedi.
6. Arayüz: "Onay jetonu kullanıldı" yazısı komut gönderilmeyen yer istasyonu bölümünde de çıkıyor; güzergâh yinelenince harita yol noktası etiketleri üst üste biniyor; durum panelinde "geçersiz alan" istemci sayacı sürekli artıyor (nedeni incelenmedi).
