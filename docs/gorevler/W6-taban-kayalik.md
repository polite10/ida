# W6-taban-kayalik: sonarın gördüğü engebeli, kayalık ve bitkili deniz tabanı (`assets/kayalik`)

Sınıf: **emniyet dışı** (K23). Emniyet zincirine, atış kontrol koduna, hedef algılamaya, torpido fiziğine dokunulmaz (K34, K35, K50).

Kaynak: kullanıcı isteği, 2026-12-10 ("yerden büyüyen büyük kayalar falan olsun. Sonarda bunlar taransın ya da yosunlar, çalılar […] Farklı çevresel etkenler olsun, buna göre sonar haritalandırsın") ve aynı gün seçtiği paket (A1 + A2 + A3, B1 + B2, C1).

## Bugünkü durum (mimar okuması; doğrula)

- `assets/acik_su/deniz_tabani.glb`: görselde kum, kaya kümeleri ve deniz çayırı var; **akustik/çarpışma ağı düz bir kutu** (`COL_taban`). Sonar bu yüzden hep düz taban görür (`viz/arac/model-uret/uret.py` `deniz_tabani()`, satır ≈ 774–803).
- Sonar sahnesi A7 varlıklarının ağlarından kurulur: varlığın `akustik[]` listesi (`SON_*` düğümleri) doluysa o ağlar, boşsa `carpisma[]` kaynak ağları (A7-K27; `sim/senaryo/src/sonar_yukleyici.cpp`, `sim/sonar/src/ag_sahnesi.cpp`; ağ başına BVH var). Üçgen başına malzeme `malzeme_atamasi` ile gelir (A7-K28); malzemelerin `akustik` alanı manifestte.
- Fizik çarpışmayı modellemez (`sim/fizik`: "çarpışma kapsam dışı"); araç engelin içinden geçer. Bu iş bunu DEĞİŞTİRMEZ.

## Kapsam

1. **Yeni varlık kümesi `assets/kayalik/`** (var olan `acik_su`, `acik_su_sonar`, `havuz`, `ornek` kümeleri ve onları kullanan senaryolar bayt bayt DEĞİŞMEZ). İçerik: `manifest.json`, `ida0.glb`, `torpido_ida0.glb` (A5-K19 ve A7-K03 gereği araç ve torpido aynı kümede olmalı; `acik_su`'dakilerle aynı üretim), `deniz_tabani_kayalik.glb` (tür `statik`). Hedef varlığı YOK.
2. **Üreteç:** `viz/arac/model-uret/` altında (var olan `uret.py`/`gorsel.py` yapısına uyarak; yalnız Python standart kitaplığı; belirlenimci, sabit tohum; `--denetle` bu küme için de çalışır). `acik_su` üretiminin çıktısı değişmemeli (`python3 -I viz/arac/model-uret/uret.py --denetle` hâlâ geçer).
3. **Taban geometrisi** (NED; x kuzey, y doğu; senaryo orijinine göre; `ortam.sahne_poz` REF'i ortalama taban düzleminde). Alan 100 m × 100 m, ortalama derinlik **8,0 m**. Aşağıdaki çapa konumları ±0,5 m içinde tutulur (görev senaryoları bunlara göre yazılıyor):

   | Kimlik | Ne | Merkez (K, D) m | Boyut |
   |---|---|---|---|
   | T0 | Hafif eğim | bütün alan | güneyde ≈ 7,4 m, kuzeyde ≈ 8,6 m derinlik |
   | T1 | Tepe | (28, 18) | yarıçap ≈ 8 m, yükseklik ≈ 1,5 m |
   | T2 | Çukur | (8, 22) | yarıçap ≈ 6 m, derinlik ≈ 1,2 m |
   | K1 | Büyük kaya | (14, 10) | ≈ 4 m × 3 m taban, ≈ 3 m yükseklik |
   | K2 | Kaya sırtı | (22, −6) → (30, 6) | uzunluk ≈ 14 m, genişlik ≈ 2 m, yükseklik ≈ 2 m |
   | K3 | Küçük kaya kümesi | (6, −12) çevresi | 5–7 kaya, 0,5–1,2 m |
   | B1 | Deniz çayırı çayırlığı | (18, −14) | ≈ 10 m × 8 m, bitki boyu 0,4–0,8 m |
   | B2 | Çalı öbekleri (3 adet) | (12, 14), (26, 0), (32, 10) | her biri ≈ 1,5 m çap, ≈ 1 m boy |

   Başlangıç noktası (0, 0) çevresinde 4 m yarıçapta engel olmasın.
4. **Akustik ağ:** taban yüzeyi (yükseklik alanı), kayalar ve bitkiler sonarın gördüğü ağda (`akustik[]`/`SON_*` düğümleri ya da çarpışma kaynağı; A7-K27'ye uyan yolu seç ve raporda söyle). Malzemeler: taban `taban_kum`, kayalar `kaya` (ikisi `acik_su` manifestinde tanımlı; değerleri oradan aynen al), bitkiler için YENİ malzeme (ör. `bitki`): kumdan zayıf, dağınık yankı. **Bitkinin akustik değerleri için ölçüm kaynağı yok**: değerleri var olan malzeme şemasının alanlarıyla makul seç, manifestte `dayanak` alanına "yer tutucu; ölçüm değil" yaz ve raporda tahmin olduğunu belirt. Bitkiler akustik ağda kaba vekil geometriyle (düşük üçgenli öbek/perde) temsil edilebilir; yaprak yaprak ağ gerekmez.
5. **Görsel ağ:** 3B görünüm (Godot, `viz/proje`) aynı kümeyi yükler; kum yüzeyi yükseklik alanını izlemeli, kayalar ve bitkiler akustik ağdakiyle aynı yerde görünmeli (görünen ile sonarın gördüğü tutarlı). Godot kodunu değiştirmek gerekirse dur ve raporla (bu iş varlık üretimidir).
6. **Bütçe:** akustik ağ toplamı ≤ 40 000 üçgen (tahmini sınır; ölçüp raporla). `ag_sahnesi`nin eş düzlemli küme / saçıcı hücresi sınırlarını (`sim/sonar/src/ag_sahnesi.cpp`, `sahne.hpp`) kontrol et; bir sınır aşılıyorsa geometriyi sadeleştir, C++ kodunu DEĞİŞTİRME. C++ değişikliği kaçınılmazsa yapma; gerekçesiyle raporla (ayrı iş açılır).
7. **Doğrulama senaryosu:** `scenarios/sonar-kayalik.toml` (`sonar-acik-su.toml`'un `kayalik` kümeli eşi: `varliklar.kume = "kayalik"`, doğru `manifest_ozeti`, `ortam.sahne = "deniz_tabani_kayalik"`, `ortam.derinlik = 8.0`, `ortam.sahne_poz` buna göre; kısa görev: 6 m'ye dal, K1'e doğru 10 m ilerle, yüzeye çık). Var olan `ida_sim` ikilisiyle koşmalı: `build/host-release/sim/sunucu/ida_sim --senaryo scenarios/sonar-kayalik.toml --sonar --sil-hiz 0 --csv <yol> --sonar-csv <yol>` (ikili ana çalışma ağacında: `/…/fable-improvements-review-124bc4/build/host-release/sim/sunucu/ida_sim`; yeniden derleme gerekmez, C++ değişmiyor).

## Kabul

- `python3 -I viz/arac/model-uret/uret.py --denetle` (ve yeni kümenin denetimi) geçer; `acik_su` çıktısı değişmedi.
- Manifest şemaya uyar (`assets/manifest.schema.json`); senaryo `ida_sim` tarafından reddedilmeden yüklenir ve koşar.
- **Sonar gerçekten görüyor:** `sonar-kayalik` koşusunun `--sonar-csv` çıktısında Ping1D `mesafe_m` düz tabandaki gibi sabit değil (eğim/kaya üstünden geçerken değişiyor) ve Ping360 satırlarının `veri_crc32` değerleri yöne göre farklı. Kanıtı raporda sayılarla ver (ör. K1 yönünde ve ters yönde en güçlü yankının menzili).
- SIL duvar süresi: aynı görev `acik_su_sonar` ile ve `kayalik` ile; ikisini de ölç (tek koşu olduğunu belirt).
- Var olan testler bozulmadı: derleme gerektirmeyenleri koş (`python3 tools/denetim/belge-denetimi.py`, varsa varlık/manifest denetim betikleri). C++ testlerini koşturamıyorsan (vcpkg bu makinede kurulu değil) raporda "koşulmadı" de.

## Sınırlar

- Değiştirilebilecek yerler: `viz/arac/model-uret/**`, `assets/kayalik/**` (yeni), `scenarios/sonar-kayalik.toml` (yeni), `assets/BENIOKU.md` (bir paragraf), bu işin raporu. Başka dosyaya dokunma; `core/`, `firmware/`, `sim/**/src`, `web/`, `viz/proje/` DEĞİŞMEZ.
- Kişisel makine yolu depoya girmez. Commit atma (kayıt agent'ı atar) — çalışma ağacında bırak.
- Rapor: `docs/gorevler/inceleme/W6-taban-kayalik-rapor.md` (ne üretildi, üçgen sayıları, malzeme değerleri ve dayanakları, özellik tablosunun gerçekleşen konumları, sonar kanıtı, süre ölçümü, doğrulanmayanlar).
