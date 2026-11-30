# W5-viz-deniz uygulama raporu

Görev: `docs/gorevler/W5-viz-deniz.md`. Yazan: `ida-kritik-uygulayici` (Fable), 2026-12-01. Dal: `is/viz-deniz`
(`a41a949` + `is/viz-astra` `d4441c1` birleşimi üstüne). Sınıf: emniyet dışı (K23).

Bu turda değişiklik öbeklerinden sonra kare alınıp bakıldı: sahte kaynakla 14, gerçek `ida_sim` ile 6 yakalama
koşusu, ayrıca aracın tek başına 7 açıdan model önizlemesi. Yaklaşık 110 kare alındı; 45 kadarı açılıp incelendi,
kalanı aynı koşuların ara anlarıdır.

## 1. Ne değişti

### Gök, su yüzeyi, su altı (`viz/proje`)

| Dosya | Değişiklik |
|---|---|
| `golgelendiriciler/gok.gdshader`, `gok_ortak.gdshaderinc` (yeni) | Ufuk pusu, güneş diski ve halesi, seyrek bulut. Su yüzeyi ve yüzeyin alttan görünüşü aynı gök işlevini kullanır. `ProceduralSkyMaterial` kalktı. |
| `golgelendiriciler/su_ayrinti.gdshaderinc` | Dört ölçekte (≈0,12 m, 0,4 m, 1,6 m, 6 m) farklı yönlerde kayan eğim katmanı, rüzgâr lekeleri, katman başına uzaklık sönümü; sönümlenen kısmın eğim varyansı pürüz olarak döner. Sade kademe iki katman kullanır. |
| `golgelendiriciler/su_isik.gdshaderinc` (yeni) | Fresnel (pürüzle düzeltilmiş), gök yansıması, güneş parıltısı (GGX), ufuk pusu, su çizgisi (temas çizgisi). |
| `golgelendiriciler/su_ust_tam.gdshader` | Işıklandırma gölgelendiricide (unshaded). Kırılma sapması su içindeki yolla büyür; soğurma yolu için komşu derinliklerin en uzağı alınır (cisim kenarındaki parlak hale gitti). Soğurma ve saçılım modeli ve senaryo değerleri aynı. |
| `golgelendiriciler/su_ust_sade.gdshader` | Ekran dokusu yine okunmaz; iki eğim örneği, bulutsuz gök yansıması, parıltı, pus, temas çizgisi. |
| `golgelendiriciler/su_alt.gdshader` | Snell penceresinde ortak gök (tamda bulut dahil) ve güneş lekesi; pencere dışında su sütunu ve taban yansıması. |
| `golgelendiriciler/su_alti_son.gdshader` | Var olan soğurma + geri saçılım korunarak kostik (çarpımsal, güneşe bakan yüzeylerde) ve ışık huzmeleri (bakış ışını boyunca 14 örnek) eklendi. Yalnız tam kademe. |
| `golgelendiriciler/kostik.gdshaderinc`, `taban.gdshader`, `cayir.gdshader`, `parcacik.gdshader` (yeni) | Ortak kostik örneklemesi; deniz tabanı (ton değişimi, kum dalgası normali, sadede kostik); deniz çayırı (salınım); askıda parçacık. |
| `betikler/gorsel_ortak.gd` (yeni) | Ortak değerler (güneş, gök, zaman) ve çalışma zamanında üretilen gürültü dokuları (eğim, rüzgâr, bulut, kostik). Depoya ikili doku girmedi. |
| `betikler/ana.gd` | Gök ve ortak değerlerin kurulumu, parçacıklar, kademe ayarları, ACES ton eşleme, su çizgisi bandı, `--ekran-plani` eki (`dx:dy:dz` bakış kayması; uzaklık ≤ 0 ise varsayılan kadraj). |
| `betikler/su.gd` | Ortak dokular ve yeni parametreler; sade düzlem 12 km. |
| `betikler/varlik_yukleyici.gd` | `deniz_tabani` için gölgelendirici kaplaması (`KAPLAMALAR`); A7-K30 taban rengi kaplamaya da yansır. |
| `betikler/operator_kamerasi.gd` | Açılış kadrajı (önden çapraz, 21°, 1,5 m), dalışta kendiliğinden 13° alçalan eğim, kameranın su çizgisi bandından (±4 cm) uzak tutulması. |
| `betikler/hud.gd`, `gostergeler.gd` | Bilgi kutusu iki satıra indi, küçüldü, saydamlaştı; iz çizgisi soluklaştı. |

### Varlıklar (`viz/arac/model-uret`, `assets`)

| Dosya | Değişiklik |
|---|---|
| `gorsel.py` (yeni) | Geometri yardımcıları (delikli çokgen üçgenleme, yuvarlatılmış ekstrüzyon, dönel yüzey, yol boyunca boru, istasyonlu kabuk), kodla üretilen dokular ("İDA-0" levhası, kum, çayır demeti), İDA-0 ve deniz tabanı görselleri. |
| `uret.py` | Görsel kısımlar `gorsel.py`'ye taşındı; `png_yaz` saydam palet girdisi, `Glb.malzeme` `maske`; `deniz_cayiri` malzemesi; kullanılmayan `ikosfer` ve `kabuk_yuzeyi` kalktı. Yüzerlik, çarpışma, bağlantı noktaları ve manifest kuruluşu yerinde. |
| `assets/acik_su/ida0.glb`, `assets/havuz/ida0.glb` | Yeni araç (aynı dosya, 1 064 968 B, 35 412 üçgen; önce 612 176 B). |
| `assets/acik_su/deniz_tabani.glb` | Yeni taban (1 363 272 B; önce 925 680 B). |
| `assets/*/manifest.json`, `scenarios/{gorev-acik-su-3b,gorev-havuz-3b,sonar-havuz}.toml` | Yalnız özetler ve `manifest_ozeti` satırları. Yeni özetler: `acik_su` `2a90a8bf…5d69`, `havuz` `1ba6b834…fb29`. |

**Araç.** Akış biçimli sarı üst gövde (elektronik tüpü içinde), önde eloksallı halka ve akrilik kubbe (içinde kamera),
dikey iticilerin kanallarını taşıyan iki yan bölme (kanal bölmenin içindeki tüneldir), HDPE yan levhalar (yatay
iticilerin üstünde kemer, ortada pencere), karın levhası, enine borular, ön koruma borusu ve ışık yuvaları, batarya
tüpü, DVL, fırlatma tüpleri (yeri ve ölçüsü değişmedi), Ping360 başı, GNSS direği, telsiz anteni, seyir feneri, bakım
kapağı, tutamaklar, kablo demeti, cıvatalar, "İDA-0" levhaları. İticiler: Kort nozulu kesiti, göbek, dört statör,
üç kanatlı burgulu pervane. İtici, tüp ve sensör konumları `scenarios/ida0.toml`'dan (gövde: `ITICILER`, `TUPLER`,
`PING360`, `DVL`, GNSS montajı x = −0,05, z = −0,22). Görsel ağ çarpışma kutusunun içinde kalır (üretici bunu
denetler); araç girdisinin `sinir_kutusu_govde_m` değeri değişmedi. `BUOY_*`, `COL_govde`, `MNT_*`, `TUBE_*`
düğümleri ve değerleri değişmedi.

**Deniz tabanı.** Kum ağı merkezde 0,6 m, dışa doğru seyrekleşir ve ±250 m'ye uzanır; 11 kaya kümesi ve 90 dağınık
taş (yumuşak gölgeli); 13 çayırlık yama ve 46 tek öbek (çapraz kartlar, kodla üretilen yaprak dokusu).

- **Çarpışma geometrisi değişmedi.** `COL_taban` aynı kutu (±80 m, üst yüzey REF'in 0,5 mm altında),
  `taban_derinligi_m` aynı. Sonar bu kümede `carpisma[]` kaynak ağını görür (A7-K27); kayalar ve bitkiler sonarda
  ve fizikte yoktur.
- Kum yüzeyi artık çarpışma yüzeyinin **altında** kalır (merkezde çakışır, 40 m ötede en çok ≈ 1 m). Önceki ağda kum
  çarpışma yüzeyinin 1,15 m üstüne çıkabiliyordu.
- Kayalar çarpışma yüzeyinin en çok 0,45 m, çayır yaprakları 0,64 m üstüne çıkar; merkeze en yakın taş 2,9 m,
  en yakın çayır öbeği 4,9 m uzaktadır (üretilen ağdan ölçüldü). Araç oraya taban seviyesinde giderse kayanın
  içinden geçer (çarpışma yok).
- `deniz_tabani` girdisinin `sinir_kutusu_govde_m` değeri değişti: ±250 m, z −0,639 … 2,0 (önce ±80 m).

## 2. Sim dalga gönderiyor mu

Kod gönderir, bugünkü senaryolar göndermez. `sim/sunucu/src/sunucu.cpp:5895` çalıştırma başında
`dn_.dalga_bilesenleri()` ve tohumu `calistirma_basladi`'ya verir; `sim/sunucu/src/a2_baglanti.cpp:390-407`
bileşenleri A2 dalga kümesine kopyalar, `ortam.dalga.spektrum == yok` ise 0 bileşen yazar. `scenarios/` altındaki
hiçbir senaryoda `ortam.dalga` yok (A5 varsayılanı `yok`). Bu yüzden `gorev-acik-su-3b.toml` ile yüzey sim'de düzdür
ve görselleştirici yalnız normal/ayrıntı dokusuyla canlandırır. Küme dolu geldiğinde yüzey geometrisi onu izler; bu yol
sahte kaynağın 8 bileşenli kümesiyle görüldü, gerçek sim'in dalgalı bir senaryosuyla görülmedi (öyle bir senaryo
yok; senaryo eklemek kapsam dışıydı). `sim/` altına dokunulmadı.

`scenarios/gorev-acik-su-3b.toml`'un başındaki "fizikte dalga modeli olmadığından" açıklaması artık eski; o dosyada
yalnız `manifest_ozeti` satırına dokunma iznim olduğu için düzeltmedim.

## 3. Koşturulan denetimler ve sonuçları

| Denetim | Sonuç |
|---|---|
| CMake yapılandırma + `ida_viz_eklenti`, `ida_sahte_a2`, `ida_sim` derlemesi (Release, Xcode SDK, vcpkg önek yolu geçici araç zinciri dosyasıyla; godot-cpp, unity ve pymavlink kaynakları ana deponun `build/viz/_deps` dizininden, ağdan indirme yok) | çıkış 0 |
| Godot 4.7.2 başsız `--import` | ilk koşu 134 ile çöktü (görev belgesindeki bilinen tuzak), sonrakiler 0 |
| Godot `--headless --check-only --script` (8 betik) | çıktıda `Parse Error` ya da `SCRIPT ERROR` yok |
| `uret.py --denetle` (ürün kümesi + `viz/test/varlik` sınama kümeleri) | `aynı` (sınama kümeleri bayt bayt değişmedi) |
| `havuz.py --denetle` | `aynı` |
| Üretimin belirlenimi: Python 3.9.6, 3.12.4, 3.13.3 (arm64) ve 3.9.6 (Rosetta x86-64) ile `--denetle` | dördü de `aynı` |
| Çalışma günlükleri: sahte kaynak tam ve sade, gerçek sim açık deniz (tam), gerçek sim `gorev-havuz-3b` ve `sonar-havuz` (sade) | gölgelendirici ya da betik hatası satırı yok; `sahne kuruldu: durum 0` |
| Gerçek sim koşuları | sim kapanış özeti: kaçırılan parti 0; A2 kilit çakışması olmadı (aynı anda başka bir oturumun A3'lü `ida_sim`'i çalışıyordu, dokunulmadı) |

Test yazılmadı, değiştirilmedi ve koşturulmadı (K35). `viz/test/` altına dokunulmadı.

## 4. Kare süresi (bu Mac'te ölçüm)

Apple M3 Pro, 1920 × 1080, sahte kaynak, `--olcum` ve `--max-fps=0`, yaklaşık 4200 kare (yüzey, dalış, su altı):

| Kademe | p50 | p95 | p99 |
|---|---|---|---|
| tam | 8,03 ms | 9,29 ms | 9,34 ms |
| sade | 8,35 ms | 9,42 ms | 9,90 ms |

İki kademe de ekranın 120 Hz yenilemesine takılıyor (≈ 8,3 ms): `--max-fps=0` sınırı kaldırmadı, bu yüzden bu sayılar
"120 Hz tutuluyor" demektir, gerçek çizim maliyeti değildir. GPU süresi sayacı Metal'de 0 döndü. Ölçüm ekran
görüntüsü anlarını dışarıda bırakır. Windows için sayı yok.

## 5. Önce/sonra kareleri (`docs/olcumler/W5-viz-deniz-ekran/`)

Hepsi sahte kaynakla, aynı ekran planıyla (`6:yuzey:-38:13:1.55; 11.8:gecis1:40:3:1.4; 21:yakin:45:-12:1.3;
44:uzak:-125:24:6.0`); taban bu kaynakta 10 m derindedir.

| Kadraj | Önce | Sonra |
|---|---|---|
| tam, yüzey | `tam-yuzey-once.jpg` | `tam-yuzey-sonra.jpg` |
| tam, su çizgisi geçişi | `tam-gecis-once.jpg` | `tam-gecis-sonra.jpg` |
| tam, su altı yakın | `tam-su-alti-yakin-once.jpg` | `tam-su-alti-yakin-sonra.jpg` |
| tam, su altı uzak | `tam-su-alti-uzak-once.jpg` | `tam-su-alti-uzak-sonra.jpg` |
| sade, yüzey | `sade-yuzey-once.jpg` | `sade-yuzey-sonra.jpg` |
| sade, su altı yakın | `sade-su-alti-yakin-once.jpg` | `sade-su-alti-yakin-sonra.jpg` |

Sade kademenin geçiş ve su altı uzak kareleri de alındı ve bakıldı; 12 dosya sınırı yüzünden depoya girmedi. Gerçek
sim'in (taban 6 m) varsayılan kadrajlı kareleri depoya girmedi; aşağıdaki komutla yeniden üretilir.

## 6. Kalite değerlendirmesi

Açık deniz, tam kademe: su tekrar eden doku gibi değil deniz gibi görünüyor; araç oyuncak blok gibi değil nitelikli
bir araç gibi görünüyor. Sade kademe için aynı şeyi araç için söyleyebiliyorum, su için kısmen.

Zayıf kalanlar:

- **Sade, yüzey:** iki katmanlı pürüz büyük, yumuşak lekeler veriyor (`sade-yuzey-sonra.jpg`); deniz olarak okunuyor
  ama tam kademedeki ince ayrıntı yok. Sadede su altındaki cisimler renk süzülmeden, yalnız saydamlıkla soluyor.
- **Sade, su altı:** ışık huzmesi yok, araçta kostik yok (yalnız tabanda); su sütunu tek tonlu.
- **Yüzey, orta ve uzak alan:** bulut yansımaları pürüzle parçalanıp benekli lekelere dönüyor
  (`tam-yuzey-sonra.jpg` üst yarı). Varsayılan kadrajda güneş parıltısı görünmüyor: senaryodaki güneş 54° yüksekte,
  parıltı ancak dik aşağı bakışta çıkar.
- **Araç ile su teması:** temas çizgisi ince; iz, köpük ya da sıçrama yok (sim'de olmayan bir etkileşimi uydurmamak
  için eklenmedi). Sim'de yüzey düz olduğundan araç su üstünde sakin bir gölde gibi duruyor.
- **Deniz çayırı:** çapraz kartlar yukarıdan bakınca koyu öbekler olarak okunuyor, yaprak yaprak değil.
- **Su çizgisi geçişi:** yarı su üstü yarı su altı kare yok; kamera ±4 cm'lik bandı tek karede atlıyor (sert geçiş).
- **Su altında renk:** sarı gövde 1,5–3 m'de yeşile dönüyor. Senaryonun `β_d` değerinin sonucu; değiştirilmedi.
- **Pervaneler dönmüyor:** A2'de itici komutu ya da devir alanı yok; uydurulmadı.
- **İz çizgisi** (operatör göstergesi) soluklaştırıldı ama su altında hâlâ göze batıyor; `I` ile kapanır.
- Açık deniz senaryosunun başındaki ilk karede HUD kare süresi yüksek görünür (doku üretimi ve ilk gölgelendirici
  derlemesi); ölçülmedi.

## 7. Doğrulanmayanlar

- **Windows:** derleme, D3D12/Vulkan'da gölgelendirici derlemesi, 8 GB bellek ve dahili ekran kartında kare süresi.
  Sade kademede ek tam ekran geçişi, hacimsel sis ve gölge yok; ama taban gölgelendiricisi piksel başına 11 doku
  örneği, sade su yüzeyi 2 örnek alıyor. Bunun dahili ekran kartındaki maliyeti bilinmiyor.
- **Üretimin Windows'ta bayt eşitliği** (AB-253): yalnız macOS'ta dört yorumlayıcıyla denendi. `gorsel.py` üçgenleme
  kararlarını libm'ye bağlamamak için çokgen girdilerini 1e-9'a yuvarlar; Windows'ta sınanmadı.
- **Havuz + tam kademe:** iki havuz senaryosu da sade; tam kademede havuz görülmedi.
- **Gerçek sim'in dalgalı senaryosu:** yok; dalgalı yüzey yalnız sahte kaynakla görüldü.
- **Sade kademe gerçek sim ile açık denizde:** `gorev-acik-su-3b.toml` tam kademedir; sade açık deniz yalnız sahte
  kaynakla görüldü.
- **Kamera sensörü hattı:** yok (kapsam dışı). Hat eklendiğinde bulut, kostik, huzme, parçacık ve taban kaplaması gibi
  görsel seçimlerin kamera karesine girip girmeyeceği ayrıca kararlaştırılmalı; parçacıklar gösterge katmanındadır.
- Testler koşturulmadı (K35). Manifest özetini ya da `ida0.glb` boyutunu sabitleyen bir test görmedim
  (`grep` ile yalnız üç senaryo dosyasında bulundu); `viz/proje/test/varlik_testi.gd` havuz karosu ve
  `acik_su_sonar` kümesine bakıyor, onlara dokunulmadı.

## 8. Mimara notlar

- `viz/proje/betikler/varlik_yukleyici.gd.uid` depoda yoktu; Godot içe aktarımı üretti, öteki `.uid` dosyaları gibi
  eklendi. `viz/proje/test/varlik_testi.gd.uid` de üretiliyor; eklemedim.
- `ida0.glb` iki kümede de durduğu için depoya 2 × 1,06 MB giriyor (havuz kümesi açık su dosyasını kopyalar).

## 9. Kullanıcının bakması için tek komut

```
viz/calistir.sh --sim scenarios/gorev-acik-su-3b.toml
```

Araç 10. saniyede silahlanır, yüzeyde iki yol noktasına gider, yaklaşık 42. saniyede dalmaya başlar (kamera 45.
saniyede suyun altına geçer). `ida_sim` derli değilse
betik yolu söyler (`IDA_SIM` ile verilebilir). Sim olmadan, dalgalı yüzeyle: `viz/calistir.sh`.
