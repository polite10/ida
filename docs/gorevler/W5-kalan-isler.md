# Kalan iş blokları: durum taraması ve sıra (2026-11-24 akşam)

Kaynak: `main` (`b956e52`) üzerinde salt okunur tarama (agent raporu; derleme/test koşmadı). Yüzdeler kaba tahmindir, ölçüm değildir. Bu belge mimarın sıralama notudur; görev belgelerinin yerine geçmez.

## Bloklar

| Blok | Hazır (tahmin) | Bugün var olan | En büyük eksikler | Dokunulacak dizinler / çakışma |
|---|---|---|---|---|
| Görselleştirme (07, A2) | ≈ %25 | `viz/a2` (kodek, oturum, sahne; Godot'suz), `viz/eklenti` (GDExtension), `viz/proje` (Godot 4.7.2), sahte A2 kaynağı, `acik_su` modelleri | **Sim'de A2 sunucusu hiç yok** (yalnız `sim/include/ida/a2_wire.h`); kamera hattı ve kare halkası; çalıştırma nesli/atlama; Windows derlemesi; CI'da Godot'lu test | yeni `sim/a2`, `sim/sunucu` (çakışma), `sim/fizik`, `viz/`, `assets/` |
| Görev yürütücüsü (02 §2.4, §2.6) | ≈ %35–40 | Kip tablosu, ARM, arıza matrisi, GUIDED_SP (dikey ve yön kanalı) | Görev durum makinesi ve `MISSION_*` (bugün `UNSUPPORTED`); öğe yürütücüleri (WAYPOINT, DIVE_TO, SURFACE, HOLD, SCAN_*, WAIT_GNSS); LOS/ILOS; derinlik referans modeli; MANUAL komutu; A3 `mission_upload` | `core/src/{gorev,gudum,kontrol}`, `tests/kabul/gorev`; W5-kestirim-yatay'a bağlı; `test_param_hiz.c` altın özeti |
| Kartta sonar işleme (A4-K40, K92–K94, K110) | ≈ %5–10 | Kapı denetimi, `ida_link` Ping360 birleştirme, platformun arka plan çağrısı; `core/src/sonar` yer tutucu | Dilim kopyası ve 2 yuvalı depo; arka plan dilimleme ve `K_bg` tüketimi; en az irtifa arızası; **karttan engel uyarısı/harita çıktısı sözleşmede tanımlı değil** (mimar tanımlamadıkça yazılmaz) | `core/src/sonar`, `core/src/{gorev,atis}`; PR #41'e bağlı |
| Kayıt ve tekrar (A6: 61 kural, ≈ 60 kanal) | ≈ %3 | Yalnız CSV ve `run_id` | MCAP yazıcısı + zstd bağımlılıkları; kanal/kademe; kayıt kancaları (fizik adımı, A1 baytları, çekirdek çağrıları); okuyucu; dört tekrar düzeyi; A3 kayıt/izleme uçları | yeni `sim/kayit`, `sim/{sunucu,kopru,fizik,sil,a3}`, `vcpkg.json`, `web/` |
| Web ve A3 uçları (A3, 08) | ≈ %50 | Beş panel (gösterim), A3 sunucu çekirdeği, emniyet/yer istasyonu/çalıştırma uçları | Senaryo listeleme/yükleme/ön denetim uçları; panelden komut (emniyet, yer istasyonu, görev); hata enjeksiyonu; kayıt/izleme; CI'da Node testleri (bugün fiilen atlanıyor: `web/node_modules` yok) | `web/`, `sim/a3/`, `sim/sunucu` (çakışma), `sim/senaryo` |

En büyük çakışma noktası `sim/sunucu/src/sunucu.cpp` (≈ 3 700 satır): görselleştirmenin sim tarafı, kayıt, A3 uçları, W4-duraklat ve W4-sunucu-kucuk aynı dosyada. Bu işler aynı anda koşmaz; sunucu dosyası bölünmeden paralellik sınırlıdır.

## Sıra (mimar; kullanım sınırı gözetilerek)

1. Koşanlar: W5-atis-emniyet (düzeltme + dar denetim), W5-kestirim-yatay, W4-duraklat, W4-sonar-sahne; PR #41.
2. **Uçtan uca görünür zincir:** sim'de A2 sunucusu (görselleştiricinin gerçek sim'e bağlanması; kamera hariç) ve görev yürütücüsü (görev yükleme + WAYPOINT/DIVE_TO/SURFACE/HOLD; tarama öğeleri sonra).
3. W4-sunucu-kucuk, W5-atis-platform (G-K01–G-K20) ve W5-K5 sim kuralı.
4. Web: senaryo yükleme uçları ve panelden komut; CI'da Node testleri.
5. Kartta sonar işleme (A4-K40, K93, K94; en az irtifa).
6. Kayıt (önce `olaylar` ve `telemetri` kademeleri, `izleme` tekrarı), sonra öteki tekrar düzeyleri.
7. Kamera hattı; Windows hedef bilgisayarda deneme ve paketleme; kart ölçümleri.

## Güncelleme (2026-11-25)

W4-sunucu-kucuk (#48) ve W5-a2-sunucu (#49; sim tarafında A2 kitaplığı `sim/a2`, kamera hattı hariç) `main`'de. Sıradaki: W5-bagla-a2 (görev belgesi hazır, başlatıldı). Görselleştirme bloğunda kalan: bağlama, kamera hattı ve kare halkası, Windows derlemesi, CI'da Godot'lu test.

## Güncelleme (2026-11-25 akşam)

`main`'e girenler #50, #51, #52, #53. Görselleştirici gerçek sim'e bağlı (`viz/calistir.sh --sim scenarios/gorev-havuz-3b.toml`); kayıt kitaplığı `main`'de, bağlama sürüyor (W5-bagla-kayit); görselleştiricinin Windows derlemesi sürüyor (W5-viz-windows). Sıradaki: web uçları ve panelden komut (W5-bagla-kayit `sim/sunucu`'yu bırakınca), W5-atis-platform (emniyet; Fable; sol yenilenmesine yakın), kartta sonar işleme, tekrar sürücüleri, kamera hattı, Windows hedef makinede deneme.

## Güncelleme (2026-12-01)

Kaynak: koda bakılarak yapılan tarama (mimarın bildirdiği; testler duruyor, K35). Tarama sonucu kalan bloklar (yukarıdaki 2026-11-24 tablosundaki yüzdeler eskidir):

- **Kartta sonar işleme:** yer tutucu; çıktısı algılama kaydı olduğu için dağıtılmıyor (K35).
- **Kayıt tekrar sürücüleri** ve **A3 kayıt/izleme uçları + web paneli:** yok.
- **Kamera hattı:** yok; sona bırakıldı.
- **Bağlantı emülatörünün kalan parçaları:** AB-267.
- **Sonar hesabının işçi iş parçacığına taşınması:** önce `0x424` geçersizliği ayrıştırılmalı (AB-276).
- **`mission_upload` / `manual` ağ geçidi:** yok.
- **Süreç gözetmeni:** yok; sona bırakıldı.
- **Dalga hızlandırması:** AB-269.
- **Windows'ta deneme:** AB-274.

Bu oturumda bitenler: panelden arıza enjeksiyonu, tek komut başlatıcı ve kılavuz, Windows paket betikleri (denenmedi), 3B görünüm, kart sonar ekranı, A3 görev alanları.

## Güncelleme (2026-12-01 öğleden sonra)

Kaynak: mimarın bildirdiği; testler duruyor (K35), doğrulamalar elle deneme ve derleme düzeyinde.

**Bitenler:** kayıt uçları ve kayıttan izleme (sim + panel); görev yükleme / parametre / elle kumanda (sim + panel); Parametreler paneli; dalga hızlandırması; 3B tamamlama; kart ekranı tur 2; çekirdek elle kumanda emniyeti (W5-K79…K81); bağlantı emülatörü ikinci dilim (yazıldı, ÇALIŞTIRILMADI).

**Kalanlar:**

- `tekrar_fizik` (yarım, `is/w5-tekrar-fizik` dalında) ve öteki tekrar düzeyleri (AB-287).
- Emülatörün kalanı (AB-267) ve ikinci dilimin ilk koşusu (AB-281).
- Sonarın dünya iş parçacığından alınması; önce `0x424` ayrıştırılmalı (AB-278).
- Windows hedef bilgisayarda deneme (AB-274).
- Süreç gözetmeni.
- Hiçbir modele verilmeyenler (K34, K35).

**Kamera hattı:** listeden çıkarıldı (mimar yorumu; kullanıcının K44'teki sözüne dayanır, kullanıcı kararı olarak yazılmadı).

## Güncelleme (2026-12-01 akşam)

Kaynak: mimarın bildirdiği; testler duruyor (K35). Önceki güncellemeler silinmedi; aşağıda bitenler "bitti (commit)" diye işaretlendi, kalanlar açık bulgu numarasına bağlandı.

**Biten (öncekinde kalan diye geçenler):**

- Sonarın dünya iş parçacığından işçi iş parçacığına taşınması: bitti (`5665a8b`, birleştirme `e8eccf7`; Ping360 hesabı işçide). Ping1D kısmı SÜRÜYOR (W5-K89; dal `is/w5-sonar-isci-2`, ana dalda değil); sonucu ayrı kayıtla eklenecek.
- Ping1D hesabının işçiye taşınması ve sonarlı HIL geçerliliği: bitti (`ca3241f`, birleştirme `fd9a356`; W5-K89 sonuç notu; kartta sonar açık 600 s × 2 HIL koşusu geçerli `0x0`, tek koşu ölçümleri, `docs/olcumler/W5-kart-son-olcum.md` son bölüm); yukarıdaki "Ping1D kısmı SÜRÜYOR" ifadesi eskidir; kalanlar AB-303.
- Kart protokol 1.1 yazılımının yüklenmesi: bitti (`fw_git 0xDF38909C`, `dialect_hash 0x54F6FB66DEE796ED`; `sahte_sim.py oturum --sure 10` GEÇTİ; birleşik simülatörle 60,39 s sonarlı HIL kısa koşu geçerli; tek koşu).
- `tekrar_fizik`: bitti, eksikleriyle (`10ffcd2`, birleştirme `2dde605`); eksikler AB-293 (sanal acil durdurmayı reddediyor; `girdi` ve `yeniden_kurma` düzeyleri yazılmadı). W5-K86'daki "yarım, ana dalda yok" ifadesi eskidir.
- Parametre zinciri sızıntısı (AB-277): bitti (`2156652`, birleştirme `8032431`; W5-K88; sözleşme metni A4 1.1 / A1 1.1).
- Acil durdurma üçüncü tur düzeltmeleri: bitti (sim `9a30e57`, web `4eed620`; W5-K90); kalan sınırlar AB-297 ve AB-298.
- README Windows bölümü: bitti (`e366ba6`); Windows hedef bilgisayarda gerçek deneme hâlâ yapılmadı (AB-300).

**Kalan:**

- Büyük kayıtta konum arama (seek): AB-292 (W5-kayit-izleme-2).
- `tekrar_fizik` eksik düzeyleri ve sanal acil durdurma sapması: AB-293.
- Bağlantı emülatörünün kalanı (`stream` taşıması, telsiz marjı): AB-294 (AB-267'nin devamı).
- Köprü geçersizlik bitlerinin A3 Tablo 4.8 ile denetimi: AB-295 (AB-279).
- HIL ile SIL görev süresi farkı: AB-296 (AB-280).
- Windows hedef bilgisayarda çalıştırma ve fiziksel kart panelinin gözle denetimi: AB-300 (kullanıcıda).
- Sözleşme metni artığı (`SESSION_END` metni, eski açıklama): AB-301. Boşta `ida_sim` süreçleri: AB-302.
- Hedef algılama, atış kontrol, kilitlenme/ateş arayüzü, torpido fiziği: kapsam dışı; kullanıcı yazar (K50).
