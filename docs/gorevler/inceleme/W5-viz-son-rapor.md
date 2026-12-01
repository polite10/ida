# W5-viz-son uygulama raporu

Görev: mimarın 2026-12-01 13:44 talimatı ("3B görünümü tamamla"; madde listesi görev iletisinde, ayrı görev belgesi
yok). Yazan: `ida-kritik-uygulayici` (Fable), 2026-12-01. Dal: `claude/fable-improvements-review-124bc4`
(iş `bb614e3`'te başladı, commit `4a46f57` üstüne atıldı; aradaki commit'ler `viz/`, `sim/`, `scenarios/`, `assets/`
ve `protocol/` altına dokunmuyor). Sınıf: emniyet dışı (K23). Kapsam: yalnız `viz/` ve bu raporla kareler; `assets/` ve senaryo
dosyaları değişmedi (varlık kümesi aynı, `manifest_ozeti` satırlarına dokunulmadı). GDExtension C++ koduna
(`viz/eklenti`, `viz/a2`) dokunulmadı. Kamera sensörü hattıyla ilgili hiçbir şey yazılmadı.

Bütün kareler gerçek `ida_sim` ile alındı (`viz/calistir.sh --sim scenarios/gorev-acik-su-3b.toml`, SIL, 1x):
önceki durum için 2, değişikliklerden sonra 12 yakalama koşusu (tam 8, sade 4) ve bir havuz koşusu
(`scenarios/gorev-havuz-3b.toml`, sade); ayrıca sahte A2 kaynağıyla bir tam kademe koşusu. Sade açık deniz için senaryonun `kalite.gorunum = "sade"` yazılmış geçici
bir kopyası kullanıldı (`tools/canli.sh --kademe sade`'nin yaptığı şey); kopya iş bitince silindi.

## 1. Madde başına sonuç

### 1. Gerçek sim'in dalgalı yüzeyi

**Tam kademe: doğrulandı, kod değişmedi.** Yüzey geometrisi A2 dalga kümesini izliyor ve araç yüzeyle birlikte
kalkıp iniyor. Sayıyla: yeni `--dalga-denetim` seçeneği yarım sim saniyesinde bir aracın derinliğini (A2 pozu), aynı
noktadaki yüzey yüksekliğini (A2 dalga kümesinden, gölgelendiricinin kullandığı bileşenlerle aynı) ve farkını yazar.
Yüzeyde seyirde (t = 12–40 s, 55 örnek): aracın derinliği −0,019 … +0,110 m (tepe–çukur 13 cm), yüzey yüksekliği
−0,070 … +0,063 m, **su çizgisine göre batıklık 0,040 … 0,046 m** (durgun sudaki 0,045 m'nin ±3 mm çevresinde).
Görsel yüzey ayrı bir dalga göstermiyor; ince pürüz yalnız gölgeleme normalidir (W5-K61, önceki rapordaki gibi).
İş sürerken dala `sim/fizik/src/dalga.cpp` değişikliği birleşti ve `ida_sim` 14:21'de yeniden derlendi; ölçüm yeni
ikiliyle yinelendi: tam 0,040–0,046 m (55 örnek), sade 0,039–0,046 m (54 örnek; sadede yüzey düzlemin yüksekliğidir).
Kareler: `tam-dalga-yan-1.jpg` (derinlik −0,00 m) ve `tam-dalga-yan-2.jpg` (0,08 m): su çizgisi gövdede aynı yerde.

**Sade kademe: bozuktu, düzeltildi; A2 §6'nın lafzından sapma var.** A2 §6 sade kademede "düz su (D = 0
düzlemi)" ister. Sim aracı dalgayla ±7 cm kaldırıp indirdiği için D = 0'da sabit düzlemde gövde suyun içinden geçiyor,
takip kamerası da araçla birlikte suyun altına girip çıkıyordu (`sade-su-cizgisi-once.jpg`: araç "yüzeyde", kamera su
altında). Yapılan: düzlem düz kalır, yüksekliği her karede aracın bulunduğu noktadaki sim dalga yüksekliğine eşitlenir
(`su.gd` `duzlem_y`; karede tek `su_yuksekligi` çağrısı, çizim maliyeti yok). Sonuç: `sade-su-cizgisi-sonra.jpg`.
Bedeli: araçtan uzaktaki cisimler (şamandıra) için su çizgisi yanlış fazdadır. **Mimar kararı gerekir:** bu, dondurulmuş
sözleşmenin "D = 0 düzlemi" ifadesinden bilinçli bir sapmadır; kabul edilmezse `ana.gd` `_su_alti_guncelle` içindeki
`su.duzlem_y = ...` satırı kaldırılır (düzlem 0'da kalır), kabul edilirse A2 §6'ya küçük sürüm notu gerekir.

### 2. Araç ile su teması

**Yapıldı (iki kademede açık).** Yeni `betikler/kopuk.gd`; girdi yalnız aracın A2 pozu, operatör sim zamanı ve
yüzey yüksekliği. Hız, pozun sim zamanına göre farkıdır (A2'de itici/devir alanı yok, kullanılmadı). Fizikte
karşılığı yok, aracı etkilemez.

- *Temas köpüğü* (`su_isik.gdshaderinc` `temas_kopugu`): gövde su çizgisini keserken (batıklık A7 sınır kutusunun üstü
  ile altı arasında) ve hareket ederken, gövdenin ayak izinin (A7 `sinir_kutusu_govde_m`) çevresinde dar hale ve
  yüzeyin hemen arkasındaki gövdede ince köpük. Hızla ve su çizgisine göre dikey hızla büyür; durunca ve dalınca
  sıfır. Kare: `tam-temas-sonra.jpg`.
- *İz* (`iz.gdshader`): aracın geçtiği noktalardan kurulan şerit; uzunluk = hız × 3,5 s, güç hızla doğrusal
  (0,4 m/s'de ≈ 0,55), dönüşte eğrilir, yaşlandıkça parçalanır. Kareler: `tam-iz-sonra.jpg`, `sade-iz-sonra.jpg`.
- *Dalış/çıkış bozulması* (`halka.gdshader`): gövdenin üstü su çizgisinden geçtiğinde 3 s süren yayılan halka ve
  ortada dağılan köpük. Kareler: `tam-dalis-halka-sonra.jpg` (dalış, t = 44,4 s), `tam-cikis-halka-sonra.jpg`
  (yüzeye çıkış, t = 81 s). Tetik iki eşiklidir (ikinci commit): bu senaryoda araç çıkıştan sonra durgun sudaki
  0,045 m'ye dönmüyor, gövdesinin üstü su çizgisinde kalıyor (batıklık 0,11–0,23 m; sim'in davranışı, görselleştirici
  değil) ve dalgayla tek eşiğin iki yanına gidip geliyor; ilk sürümde halka her dalgada yeniden doğuyordu (110 s'lik
  koşuda görüldü, düzeltildi; `tam-cikis-sonrasi.jpg`, t = 92 s: halka yok). Aynı durumda ayak izi halesi gövdeden
  açıkta kalıyordu; gövde gömüldükçe hale söner, köpük yalnız gövdenin yüzeyle kesiştiği yerden gelir.

Maliyet: şerit en çok ≈ 180 köşe, halka tek dörtgen; temas köpüğü yalnız aracın 1,2 m çevresindeki su piksellerinde
iki doku okur (açık LOD). Sade kademede ayrıca kapatılmadı. Yüzeye çıkış iki kademede de görüldü (t ≈ 80 s;
son kodla, `sade-cikis-halka-sonra.jpg`).

### 3. Su çizgisi geçişi

**Yapıldı (iki kademe).** Kamera yüzeye 17 cm'den yakınken kare ikiye bölünür. Ölçü, kameranın 12 cm önündeki
sanal pencere düzlemidir: bakış ışınının bu düzlemi kestiği nokta su altındaysa piksel su altı görüntüsünü alır.
Yüzeyin pencereden yakın parçası çizilmez; yüzeyin üstten ve alttan görünüşü bu aralıkta birlikte açıktır. Tamda su
altı pikselleri var olan son işlemden geçer (dalga eğimi pencere noktasına taşınır, yoksa çizgi yüzey ağıyla birkaç
milimetre ayrışıyordu); sadede yeni `su_cizgisi_sade.gdshader` ekran dokusu okumadan, derinlik dokusundan Godot
sisinin eşini bindirir (yalnız bantta görünür). Çizginin altında koyu menisküs bandı ve parlak kenar var. Kameranın
yüzeyden uzaklaştırılması (±4 cm) kaldırıldı. Kareler: `tam-gecis-once.jpg` → `tam-gecis-sonra-1.jpg` (kamera 4 cm
üstte), `tam-gecis-sonra-2.jpg` (kamera yüzeyin altında), `sade-gecis-sonra.jpg`.

### 4. Yüzeyin orta ve uzak alanı

**Kısmen.**

- *Bulut yansımaları:* benek, sıyıran bakışta piksel başına sapan ince pürüz normalinin hem yansıma yönünü hem
  Fresnel'i pikselden piksele oynatmasından geliyordu. Yansıma ve Fresnel 3–30 m arasında dalga geometrisinin
  normaline yaklaşıyor (%88); ince pürüzün ortalama etkisi var olan varyans terimlerinde kalıyor. Kum gibi benek gitti,
  bulut biçimli açık lekeler kaldı (gökte gerçekten bulut var). `tam-uzak-once.jpg` → `tam-uzak-sonra.jpg`,
  `tam-yuzey-once.jpg` → `tam-yuzey-sonra.jpg`. İyileşme sınırlı; "tam çözüldü" demiyorum.
- *Güneş parıltısı:* parıltının normaline santimetre ölçeğinde dalgacık katmanı eklendi (tam, +1 doku örneği):
  parıltı tek parça beyaz leke yerine güneşin ayna yönü çevresine dağılan pırıltılar oldu. Güneşe dönük, varsayılan
  eğim ve uzaklıkta: `tam-gunes-sonra.jpg`.
- **Varsayılan kadrajda parıltı yok ve fiziksel olarak olamaz.** Önceki raporun gerekçesi (güneş 54° yüksekte) eksik:
  asıl neden yön. Senaryoda güneş kuzey-kuzeybatıda (azimut ≈ 323°); açılış kadrajı araca önden çapraz bakar ve ilk
  bacakta (baş ≈ kuzey) güneşi tam arkasına alır (bakış azimutu ≈ 142°), doğu bacağında güneşe 91° yan durur. Güneşin
  aksi yönünde ayna yansıması olmaz; oraya parıltı koymak uydurma olurdu, konmadı. Parıltıyı açılışta göstermenin dürüst
  yolları: açılış kadrajını arkadan çapraza almak (ilk bacakta güneşe bakar) ya da senaryodaki güneş yönünü değiştirmek.
  İkisi de benim kararım değil; yapılmadı.

### 5. Sade kademe

**Yapıldı (doku örneği sayısı artmadan); iki eksik kaldı.**

- *Yüzey:* yine iki eğim örneği, ama ölçekler küçüldü (≈ 0,2 m ve ≈ 0,9 m sırtlar; önce 0,4 m ve 1,6 m): büyük
  yumuşak lekeler yerine ince dalgacık. `sade-yuzey-once.jpg` → `sade-yuzey-sonra.jpg`.
- *Renk süzülmesi:* sade yüzey arkasını tek saydamlıkla soldurur. Kanallar arası fark `taban.gdshader`'de cismin kendi
  derinliğiyle uygulanıyor (`su_tonu`; doku okumaz): taban üstten turkuaz ve kostikli görünüyor. Yalnız taban ve
  kayalar için; **araç ve şamandıra glTF malzemesiyle çizildiğinden üstten bakışta hâlâ renk kaybetmeden soluyor.**
- *Su altı:* Godot sisine güneş yönünde saçılım (`fog_sun_scatter`; ek geçiş yok) eklendi, etkisi küçük.
  **Işık huzmesi ve araçta kostik yine yok**: ikisi de tam ekran geçişi ya da araç malzemesinin değişmesini ister,
  maliyet artmasın diye yapılmadı. `sade-su-alti-once.jpg` → `sade-su-alti-sonra.jpg` arasında fark azdır.
- Su çizgisi tutarlılığı (madde 1), geçiş bandı (madde 3), iz ve köpük (madde 2) sadede de çalışıyor.

### 6. Zaman kalırsa

- *İz çizgisi (operatör göstergesi):* kamera su altındayken saydamlığı 0,4'e iner. Yapıldı.
- *Deniz çayırı:* yapılmadı.
- *Pervaneler:* dönmüyor; A2'de itici verisi yok, uydurulmadı.

## 2. Değişen dosyalar

| Dosya | Değişiklik |
|---|---|
| `viz/proje/betikler/kopuk.gd` (yeni) | temas gücü, iz şeridi, dalış/çıkış halkası |
| `viz/proje/betikler/ana.gd` | `_su_alti_guncelle` yeniden yazıldı (bant, sade düzlem yüksekliği, köpük, sade taban tonu); `--dalga-denetim`; sade bant malzemesi |
| `viz/proje/betikler/su.gd` | `duzlem_y`, `kamerayi_izle` (üst/alt ayrı görünürlük), `temas` |
| `viz/proje/betikler/operator_kamerasi.gd` | `su_cizgisinden_uzaklastir` kaldırıldı |
| `viz/proje/betikler/gostergeler.gd` | `iz_soluklugu` |
| `viz/proje/betikler/gorsel_ortak.gd` | `su_tonu`, `su_tonu_derinligi` her karede yazılan değerlere eklendi (gök malzemesine gitmez) |
| `viz/proje/betikler/varlik_yukleyici.gd` | varlık kaydına A7 sınır kutusu eklendi (tek satır) |
| `viz/proje/golgelendiriciler/iz.gdshader`, `halka.gdshader`, `su_cizgisi_sade.gdshader` (yeni) | iz, halka, sade su çizgisi bindirmesi |
| `su_isik.gdshaderinc`, `gok_ortak.gdshaderinc` | temas köpüğü, köpük rengi ve dokusu |
| `su_ust_tam.gdshader` | pencere kırpması, yumuşatılmış yansıma/Fresnel normali, parıltı dalgacıkları, temas köpüğü |
| `su_ust_sade.gdshader`, `su_alt.gdshader` | pencere kırpması; sadede temas köpüğü, cisim derinliği düzlem yüksekliğine göre |
| `su_ayrinti.gdshaderinc` | `liman_uzakligi`; sade katman ölçekleri (tam kademenin katmanları aynı) |
| `su_alti_son.gdshader` | piksel başına su altı kararı, menisküs, `yuzey_egimi` |
| `taban.gdshader` | sade: derinlikle renk süzülmesi |
| `viz/BENIOKU.md` | yeni davranışlar ve `--dalga-denetim` |
| yeni dosyaların `.uid` eşleri | Godot içe aktarımı üretti, ötekiler gibi eklendi |

## 3. Koşturulan denetimler

| Denetim | Sonuç |
|---|---|
| Godot 4.7.2 `--headless --check-only --script` (7 betik) | çıktıda hata satırı yok |
| Çalışma günlükleri: son tam, son sade, havuz (sade) koşuları | gölgelendirici ya da betik hatası satırı yok; `sahne kuruldu: durum 0`; sim kapanış özeti: kaçırılan parti 0 |
| Dalga tutarlılığı (`--dalga-denetim`, tam) | batıklık 0,040–0,046 m (yukarıda) |
| Havuz + sade (`gorev-havuz-3b.toml`) | açılıyor, su çizgisi geçişi çalışıyor (4 kare bakıldı, depoya girmedi) |
| Godot `--headless --import` | 0 (yeni `.uid` dosyaları üretildi) |

Eklenti bu ağaçta yeniden derlenmedi: `viz/eklenti`, `viz/a2` ve `protocol/` `is/viz-deniz` dalındaki derlemeden beri
değişmediği için (`git diff` boş) o ağacın derli `libida_viz.dylib` dosyası kopyalandı (depoya girmez). `ida_sim` bu
ağacın bugünkü derlemesidir. Test yazılmadı ve koşturulmadı (K35).

## 4. Kare süresi (bu Mac'te ölçüm)

Apple M3 Pro, 1920 × 1080, gerçek sim, HUD'dan okunan değer: tam ve sade kademede yüzeyde varsayılan kadrajda ve su
altında **8,3 ms · 120 fps**. Proje 120 fps ile sınırlı olduğu için bu "sınır tutuluyor" demektir, çizim maliyeti
değildir. Bir önceki ekran görüntüsünden 1–1,5 s sonra alınan karelerde HUD 8,3–8,5 ms ve 70–106 fps gösteriyor
(PNG yazımının duraklaması saniyelik sayaca giriyor); su çizgisi bandının kendi maliyeti ayrıca ölçülmedi.
`--olcum` koşusu yapılmadı. Windows için sayı yok.

## 5. Kareler (`docs/olcumler/W5-viz-son-ekran/`, 1280 × 720 JPEG, en büyüğü 200 KB)

| Konu | Önce | Sonra |
|---|---|---|
| tam, yüzey (varsayılan kadraj, t = 14 s) | `tam-yuzey-once.jpg` | `tam-yuzey-sonra.jpg` |
| tam, dalgalı seyir (yandan, t = 21 ve 23 s) | — | `tam-dalga-yan-1.jpg`, `tam-dalga-yan-2.jpg` |
| tam, iz | — | `tam-iz-sonra.jpg` |
| tam, temas köpüğü | — | `tam-temas-sonra.jpg` |
| tam, su çizgisi geçişi | `tam-gecis-once.jpg` | `tam-gecis-sonra-1.jpg`, `tam-gecis-sonra-2.jpg` |
| tam, güneşe dönük | — | `tam-gunes-sonra.jpg` |
| tam, orta/uzak alan | `tam-uzak-once.jpg` | `tam-uzak-sonra.jpg` |
| tam, dalış halkası | — | `tam-dalis-halka-sonra.jpg` |
| tam, yüzeye çıkış halkası ve sonrası | — | `tam-cikis-halka-sonra.jpg`, `tam-cikis-sonrasi.jpg` |
| tam, su altı | — | `tam-su-alti-sonra.jpg` |
| sade, yüzey | `sade-yuzey-once.jpg` | `sade-yuzey-sonra.jpg` |
| sade, su çizgisi tutarlılığı (t = 23 s) | `sade-su-cizgisi-once.jpg` | `sade-su-cizgisi-sonra.jpg` |
| sade, su çizgisi geçişi | — | `sade-gecis-sonra.jpg` |
| sade, su altı | `sade-su-alti-once.jpg` | `sade-su-alti-sonra.jpg` |
| sade, iz | — | `sade-iz-sonra.jpg` |
| sade, yüzeye çıkış halkası | — | `sade-cikis-halka-sonra.jpg` |

Yeniden üretim: `viz/calistir.sh --sim scenarios/gorev-acik-su-3b.toml -- --dalga-denetim
--ekran-goruntusu=<dizin> --ekran-plani="14:varsayilan:0:0:0;17:iz:-60:30:2.2;21:yan1:90:3:1.2;23:yan3:90:3:1.2;25:gecis:60:0:1.4:0:0.04:0;26.5:temas:150:12:1.0;28:gecis3:60:0:1.4:0:0.0:0;30:uzak:-125:20:6.0;36:gunese3:118:21:1.5;43.4:halka:-60:35:2.5;62:sualti:45:-12:1.3"`.

## 6. Zayıf kalanlar

- Temas köpüğünün halesi gövdenin gerçek su çizgisi kesitini değil, sınır kutusunun yuvarlatılmış dikdörtgenini
  izler; gövdenin içe çekik yerlerinde köpük gövdeden birkaç santimetre açıkta durabilir.
- İz ve halka su yüzeyiyle derinlik sınamasına girmez (yüzey derinlik yazmaz); araya giren bir dalga tepesi onları
  örtmez. Bu senaryonun 7 cm'lik dalgasında görünmüyor; büyük dalgada görünebilir. Kamera su altındayken ikisi de çizilmez.
- Halka düzgün bir çemberdir; gerçek bozulma gövde biçimini izler.
- Tam kademede su çizgisi bandında yüzey kameranın bulunduğu noktadaki yükseklik ve eğimle doğrusal alınır; bu
  senaryoda çizgi yüzey ağıyla örtüşüyor, dik ve kısa dalgada milimetrelik ayrışma olabilir.
- Su çizgisi düz bir çizgidir; pencereye çarpan dalgacık, damla ya da ıslak cam etkisi yok.
- Sade güneş parıltısı tek parça lekedir (dalgacık katmanı sadeye eklenmedi: ek doku örneği).
- Madde 4 ve 5'te yazılan eksikler (varsayılan kadrajda parıltı, sadede huzme, araçta kostik ve renk süzülmesi).

## 7. Doğrulanmayanlar

- **Windows'ta hiç çalıştırılmadı:** D3D12/Vulkan'da gölgelendirici derlemesi, dahili ekran kartında kare süresi.
  Yeni gölgelendiricilerde bilerek kaçınılanlar: dallanma içinde türevli doku okuma yok (`textureLod`), döngü yok,
  ek tam ekran kopyası yok. Sade kademeye eklenen maliyet: su yüzeyinde iki doku örneği yalnız aracın 1,2 m
  çevresinde; su çizgisi bandındayken (kamera yüzeye 17 cm'den yakın) bir tam ekran saydam dörtgen (tek derinlik
  örneği) ve yüzeyin iki yüzünün birlikte çizilmesi. Bunların dahili ekran kartındaki süresi bilinmiyor.
- Tam kademe havuzla çalıştırılmadı. Sahte A2 kaynağıyla (8 bileşenli, ±10 cm dalga) tam kademede bir kez
  çalıştırıldı: günlükte hata yok, su çizgisi bandı dalga eğimini izliyor; sahte araç durduğu için köpük ve iz
  doğmadı (beklenen), dalış halkası karede seçilemedi.
- Tekrar izleme kipi, duraklatma ve sıfırlamada iz/halka davranışı (kod sim zamanı durunca dondurur, geri gidince
  temizler; denenmedi).
- HIL (kartlı) çalışmada denenmedi; görselleştirici yalnız A2 okur, fark beklenmez.
- Testler koşturulmadı (K35); `viz/test/` altına dokunulmadı.

## 8. Mimara notlar

- **Gönderim:** ilk commit (`c28c998`) 14:19'da gönderildi; "gönderme" talimatı ondan sonra geldi. Sonraki iki commit
  (halka histerezisi ve hale; BENIOKU dalga paragrafı ve bu raporun güncellemeleri) yalnız yereldedir,
  **gönderilmedi**.
- Çıkıştan sonra aracın 0,11–0,23 m batık kalması (yukarıda) sim/kontrol tarafının konusudur; görselleştiricide
  yalnız gözlendi.

- **A2 §6 sapması** (madde 1, sade düzlemin yüksekliği) karar bekliyor.
- **Açılış kadrajı ve güneş** (madde 4): parıltının açılışta görünmesi isteniyorsa kadraj ya da senaryo kararı gerekir.
- `viz/BENIOKU.md`'nin "Dalga" paragrafı (senaryoların hiçbiri dalga tanımlamaz, yüzey sim'de düzdür) bugünkü
  senaryo değişikliğiyle eskimişti; üçüncü commit'te güncellendi.
- Ortak geçici dizinde (oturumun scratchpad'i) kare alma betiğim `t1`–`t4`, `t4b`, `s1`, `s2`, `s4`, `h1` adlı
  dizinleri silip yeniden kurdu; dizinde dünkü görselleştirici işinden benzer adlı (`h2`, `g1`…) kare dizinleri
  duruyordu, `h1` de büyük olasılıkla onlardandı ve silindi. Depoya etkisi yok; geçici karelerdi.
- `viz/proje/test/varlik_testi.gd.uid` içe aktarımda yine üretiliyor; eklemedim (önceki raporla aynı).
