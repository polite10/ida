# W6-gorev-tarama-inceleme: iki yeni görev senaryosu (alan taraması, nokta inceleme)

Sınıf: **emniyet dışı** (K23). Emniyet zincirine, atış kontrol koduna, hedef algılamaya, torpido fiziğine dokunulmaz (K34, K35, K50). Senaryolarda hedef varlığı, fırlatıcı olayı ve `fc_*` komutu YOK.

Kaynak: kullanıcı isteği, 2026-12-10 ("bu uygulamaya görevler eklemek istiyorum […] birkaç tane görev eklensin") ve seçtiği paket (B1 alan taraması, B2 nokta inceleme).

## Bugünkü durum (mimar okuması; doğrula)

- Çekirdek yedi görev öğesi tanır: `WAYPOINT`, `DIVE_TO`, `SURFACE`, `HOLD`, `SCAN_LINES`, `SCAN_POINT`, `WAIT_GNSS` (`core/include/ida/port.h` `IDA_MI_*`; `core/src/gorev/gorev_tarama.c`, `gorev_yukle.c`; A5 `gorev.ogeler[i].item_type`, A5-K55; A1 Tablo 3.6a). Eldeki senaryolar yalnız `WAYPOINT`, `DIVE_TO`, `SURFACE` kullanıyor; `HOLD`, `SCAN_LINES`, `SCAN_POINT` hiçbir senaryoda uçtan uca denenmedi.
- Var olan örnekler: `scenarios/gorev-acik-su-sil.toml` (görev, olaylar: ARM / SET_MODE AUTO / DISARM), `gorev-acik-su-hil.toml` (HIL eşi).
- Paralel iş W6-taban-kayalik yeni bir taban kümesi (`assets/kayalik`) üretiyor: ortalama derinlik 8,0 m; büyük kaya **K1** merkezi (K, D) = (14, 10) m, ≈ 3 m yüksek; kaya sırtı **K2** (22, −6) → (30, 6); tepe (28, 18); çukur (8, 22); çayırlık (18, −14); başlangıç (0, 0). O küme bu iş bittiğinde henüz hazır olmayabilir.

## Kapsam

1. **`scenarios/tarama-kayalik-sil.toml`** — alan taraması: yüzeyde kısa seyir, dalış, `SCAN_LINES` ile dikdörtgen alanın şerit şerit taranması (alan yaklaşık K 4…32 m, D −16…24 m; şerit aralığı ve hız öğenin alanlarıyla; tabana ≈ 2 m yükseklikte, yani ≈ 6 m derinlikte), yüzeye çıkış, DISARM. Süre hedefi ≤ 900 s sim zamanı (gerekirse alanı küçült; raporda söyle).
2. **`scenarios/inceleme-kayalik-sil.toml`** — nokta inceleme: dalış, K1'in ≈ 6 m güneyindeki bakış noktasına `WAYPOINT`, `SCAN_POINT` (öğenin tanımladığı tarama davranışı: A1 Tablo 3.6a ve `gorev_tarama.c`'den oku), K2 sırtının ortasına bakan ikinci noktaya geçiş ve ikinci `SCAN_POINT`, kısa `HOLD`, yüzeye çıkış, DISARM. Süre hedefi ≤ 600 s.
3. İkisinin **HIL eşleri** (`*-hil.toml`; `gorev-acik-su-hil.toml` ile `-sil` arasındaki farkları örnek al). HIL eşleri bu işte KOŞULMAZ (kart takılı değil); yalnız `ida_sim --senaryo … --karsi pty` gibi kartsız bir yükleme denetimi varsa onu yap, yoksa "koşulmadı" de.
4. **Varlık kümesi:** senaryoları önce var olan bir kümeyle (`acik_su`; `gorev-acik-su-sil.toml`'daki `[varliklar]`, `[ortam]` blokları) çalışır hâle getir ve doğrula. `assets/kayalik/manifest.json` çalışma ağacında varsa (paralel iş bitmişse) `kayalik` kümesine geçir (`ortam.derinlik = 8.0`, `ortam.sahne = "deniz_tabani_kayalik"`, doğru `manifest_ozeti`); yoksa dosyanın başına "kümeye geçiş bütünleştirmede yapılacak" notunu ve değişecek satırları yaz. Derinlikler iki durumda da tabana çarpmayacak biçimde seçilir (`acik_su`'da taban 6 m: o zaman tarama derinliği ≈ 4 m; raporda iki değeri de ver).
5. **Ping360 menzili:** panelde menzil ≈ 50 m görünüyor; 8 m derinlikte kayaların taramada okunaklı görünmesi için ≈ 20–25 m daha uygun olabilir. Menzilin nereden geldiğini bul (kart yapılandırması / parametre / senaryo `otopilot.parametreler` / `ida_sim --ping360-*` seçenekleri) ve senaryodan değiştirilebiliyorsa uygun değeri koy; değiştirilemiyorsa ya da kart kodunu gerektiriyorsa DOKUNMA, raporda nasıl değiştirileceğini yaz.
6. **`scenarios/BENIOKU.md`**'ye iki senaryonun birer satırlık tanımı.

## Kabul (kartsız, var olan ikiliyle)

İkili: ana çalışma ağacındaki `build/host-release/sim/sunucu/ida_sim` (yeniden derleme gerekmez; bu iş C++/C kodu değiştirmez). Örnek: `ida_sim --senaryo scenarios/tarama-kayalik-sil.toml --kok <bu ağaç> --sonar --sil-hiz 0 --csv <yol> --sonar-csv <yol>`.

- Senaryo doğrulayıcıdan geçer ve koşu `gecerli` biter.
- CSV'den kanıt: görev öğeleri sırayla yürüdü (kip AUTO, öğe ilerlemesi), `SCAN_LINES` şeritleri gerçekten izlendi (konum izinin şerit sayısı ve aralığı; yer gerçeği sütunlarından), `SCAN_POINT` sırasında araç noktada kaldı ve öğenin tanımladığı taramayı yaptı, sonunda yüzeye çıktı. Kısa bir tablo: öğe → başlama/bitiş sim zamanı.
- **Çekirdekte hata çıkarsa** (ör. `SCAN_LINES` hiç ilerlemiyor, öğe reddediliyor, araç şeridi izlemiyor): çekirdeği DÜZELTME. Belirtiyi, en küçük yeniden üretme senaryosunu ve ilgili kod satırlarını raporla; görevi çalışan öğelerle (WAYPOINT dizisiyle elle kurulmuş şeritler) yedek biçimde de yaz ki kullanıcı görevi koşabilsin; hangisinin yedek olduğunu dosya başında söyle.

## Sınırlar

- Değiştirilebilecek yerler: `scenarios/tarama-kayalik-*.toml`, `scenarios/inceleme-kayalik-*.toml` (yeni), `scenarios/BENIOKU.md`, bu işin raporu. Başka dosyaya dokunma.
- Commit atma (kayıt agent'ı atar). Kişisel makine yolu depoya girmez. Makinede kart yok; seri port açma.
- Rapor: `docs/gorevler/inceleme/W6-gorev-tarama-inceleme-rapor.md` (senaryoların özeti, öğe zaman tabloları, konum izi kanıtı, Ping360 menzili bulgusu, çekirdek bulguları, doğrulanmayanlar).
