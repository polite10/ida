# W5-viz-deniz: 3B görünümde gerçek deniz ve nitelikli araç görünümü

Kaynak: kullanıcı, 2026-11-30 ("3B görünümün iyileşmesini istiyorum; çok beğenmedim"); önceki sözleri K30 ("ne denizaltı ne de deniz düzgün görünüyor") ve 2026-11-29 canlı deneme ("denizaltı havuzda görünüyor ama kaliteli durmuyor; havuz yerine gerçek deniz görünümü"). Yazan: Fable. Sınıf: emniyet dışı dilim (K23).

### Neden önceki iki tur yetmedi

W5-viz-gorsel (Sonnet) ve W5-viz-astra (Astra + Gemini) turlarında yazanlar sonucu ya hiç görmedi ya da tek kare gördü; Astra turunun raporu "GPU çizimi ve görüntü doğrulanmadı" diyor. Bu turun farkı: **her değişiklikten sonra ekran görüntüsü alıp kendin bakacaksın** ve beğenmediğini düzelteceksin. Görmeden "iyileşti" yazma.

### Görsel döngü (zorunlu)

- Godot 4.7.2: `~/.cache/ida/godot/4.7.2/app` altında. Eklenti (`viz/eklenti`, `libida_viz.dylib`) ve sahte A2 kaynağı (`ida_sahte_a2`) derlenmeli. Bu Mac'te bağlama için Xcode SDK gerekir: `-DCMAKE_OSX_SYSROOT=/Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk` ve aynı yolu `SDKROOT` olarak ver. Derleme yolunu `viz/BENIOKU.md` ve `viz/calistir.sh` anlatır.
- Sahte veriyle kare alma: `ida_sahte_a2 --manifest assets/acik_su/manifest.json --a2-port <boş bir port, 47210 DEĞİL>` + Godot `--path viz/proje -- --sahte --a2-port <port> --ekran-goruntusu <dosya> --ekran-plani <plan>` (bayrakların tam adlarını `viz/proje/betikler/ana.gd` ve `viz/BENIOKU.md`'den doğrula). Godot gerçek pencere açar (başsız kipte GPU çizimi yok); bu kabul edilir, işin bitince süreç kalmasın.
- Gerçek sim ile de bak: `viz/calistir.sh --sim scenarios/gorev-acik-su-3b.toml`. `ida_sim` vcpkg ister; `VCPKG_ROOT` yoksa sim dizinleri SESSİZCE atlanır (conf çıktısında `atlandı` ara). Çözüm: geçici bir dizine `vcpkg.cmake` adında tek satırlık dosya koy (`list(APPEND CMAKE_PREFIX_PATH <ana depo>/build/host-release/vcpkg_installed/arm64-osx)`; ana depo bu çalışma ağacının bağlı olduğu depodur, `git worktree list` ilk satırı) ve `-DCMAKE_TOOLCHAIN_FILE` ile ver. A2'li gerçek sim kullanıcı başına tektir (kilit dosyası); kilit doluysa kullanıcının açık oturumu vardır: dokunma, sahte veriyle devam et ve rapora yaz.
- Godot tuzakları: `--headless --check-only --script` ayrıştırma hatasında bile 0 döner (çıktıda `Parse Error` ara); ilk `--import` sinyal 11 ile çökebilir, ikincisi temizdir.
- Görüntüleri Read aracıyla aç ve gerçekten incele. Önce bugünkü hâlin "önce" karelerini al (yüzey, su çizgisi geçişi, su altı yakın, su altı uzak; açık deniz `tam` ve `sade`).

### Hedefler (öncelik sırasıyla)

1. **Gerçek deniz görünümü (açık deniz varsayılan gösterim olur).** Yüzeyde: inandırıcı gök (güneş, ufuk pusu), su yüzeyi (Fresnel, gök yansıması, güneş parıltısı, uzaklıkla renk ve ayrıntı değişimi; yakından karo/doku tekrarı görünmeyecek), ufuk çizgisinde sert kesik olmayacak. Su altında: derinlikle renk sönümü ve sis (senaryonun `ortam.su_optigi` ve `ortam.isik` değerleri aynen kullanılır; görsel varsayılan kuralı `viz/BENIOKU.md`), yüzeyin alttan görünüşü (Snell penceresi hissi), tabanda ışık oyunları (kostik), askıda parçacık, `tam` kademede ışık huzmeleri; taban tekdüze kum halısı olmasın (kaya, bitki örtüsü, kum dalgası, ölçek çeşitliliği). Su çizgisinden geçiş kabul edilebilir olsun.
   - Dalga: sim-gemini turunda sim'e dalga modeli eklendi (`sim/fizik`, A2 `dalga_kumesi`). Sim A2 üzerinden dalga kümesi gönderiyorsa yüzey geometrisi o kümeyi izler; göndermiyorsa yüzey düzdür ve yalnız normal/ayrıntı dokusuyla canlandırılır. Görselleştirici sim'de olmayan bir şeyi sim verisi gibi göstermez (W5-K61). Sim'in dalgayı gerçekten gönderip göndermediğini koddan doğrula ve rapora yaz; `sim/` altını DEĞİŞTİRME.
2. **Araç görünümü.** İDA-0 fiziksel olarak BlueROV2 Heavy sınıfıdır (`scenarios/ida0.toml`: 13,5 kg, sekiz itici; konum ve yönleri orada). Model bu zarfa ve itici yerleşimine sadık kalır ama "kutu ve çubuklar" gibi durmaz: bir bakışta ciddi bir hibrit insansız deniz aracı olarak okunmalı. Beklenen: pahlı/yuvarlatılmış kabuk ve yüzdürücüler, iticilerde kanal (nozul) ve pervane, ön kubbe (kamera/sonar yuvası), üstte anten/GNSS direği (yüzey seyri için), sonar başlığı, kablo/bağlantı ayrıntıları, PBR malzemeler (mat boyalı kabuk, anodize metal, saydam akrilik kubbe), ölçekle tutarlı ayrıntı yoğunluğu. Pervaneler A2'den gelen itici komutuyla dönebiliyorsa döndür (veri yoksa uydurma). Tasarım seçimi sende; ölçü ve itici konumları araç tanımından sapmaz.
3. **Kadraj ve gösterim.** Açılış kadrajı aracı ve denizi birlikte iyi göstersin; takip kamerası yüzeyde ve dalışta mantıklı konumlansın. Ekran üstü bilgi kutusu görüntüyü boğmasın.
4. Havuz sahnesi bozulmasın (sonar denemelerinde kullanılıyor); zaman kalırsa aynı su iyileştirmelerinden yararlansın.

### Bağlayıcı kurallar

- **Test yok (kullanıcı, K35 ve 2026-11-30):** yeni test yazma, test koşturma yok. Derleme, Godot ayrıştırma denetimi, model üretim denetimi (`uret.py --denetle`) ve ekran görüntüsü alma serbesttir. Değişikliğin yüzünden derlenmeyen bir test dosyası olursa yalnız derlenecek kadar düzelt ve rapora yaz.
- **Dokunulabilen:** `viz/` (`viz/test/` hariç), `assets/`, varlık kümesi değişirse ilgili `scenarios/*.toml` dosyalarında YALNIZ `manifest_ozeti` satırları, `docs/gorevler/W5-viz-deniz.md`, rapor `docs/gorevler/inceleme/W5-viz-deniz-rapor.md`, ekran görüntüleri `docs/olcumler/W5-viz-deniz-ekran/` (JPEG, her biri ≤ 300 kB, en çok 12 dosya: önce/sonra çiftleri).
- **Dokunulmayan:** `core/`, `sim/`, `protocol/`, `firmware/`, `web/`, `tests/`, `docs/sozlesmeler/`, `docs/mimari/`, `docs/research/`, `docs/DURUM.md`.
- **Kapsam dışı:** kamera sensörü hattı, algılama; torpido fırlatma görseli, silah, hedefleme ya da nişan arayüzü.
- Varlıklar `viz/arac/model-uret/uret.py` (ve `havuz.py`) ile ÜRETİLİR; dış model, doku ya da lisanslı dosya eklenmez; ağdan bir şey indirilmez. Dokular kodla üretilir. Üretim belirlenimli kalır (AB-253: aynı girdiyle bayt bayt aynı çıktı); manifest özetleri ve A7 alanları (ör. `taban_derinligi_m`, çarpışma ağları `COL_*`) tutarlı kalır. Sonarın gördüğü çarpışma geometrisini değiştiriyorsan bunu rapora açıkça yaz.
- Hedef Windows bilgisayarı düşük donanımlıdır (8 GB bellek, dahili ekran kartı; K16): `sade` kademe ucuz kalır (ek tam ekran geçişi, hacimsel sis, yüksek çözünürlüklü gölge yok); ağır etkiler yalnız `tam` kademede. Bu Mac'te ölçtüğün kare süresini "bu Mac'te ölçüm" diye yaz; Windows için rakam uydurma.
- Dosya yolları depo köküne göre göreli; kişisel makine yolu depoya girmez. Belgeler Türkçe.

### Bitti sayılma ölçütü

Açık deniz senaryosunda `tam` ve `sade` kademelerde dört kadrajın (yüzey, geçiş, su altı yakın, su altı uzak) "sonra" kareleri alınmış, kendin bakmışsın ve dürüstçe şunu diyebiliyorsun: su tekrar eden doku gibi değil deniz gibi görünüyor; araç oyuncak blok gibi değil nitelikli bir araç gibi görünüyor. Diyemiyorsan düzeltmeye devam et; yine de eksik kalan varsa raporda hangi karede neyin kötü durduğunu yaz.

### Rapor (`docs/gorevler/inceleme/W5-viz-deniz-rapor.md`)

Ne değişti (dosya), hangi denetim gerçekten koşturuldu ve sonucu, önce/sonra karelerinin listesi, bu Mac'te kare süresi (kademe başına), doğrulanmayanlar (Windows, gerçek sim ile bakılamadıysa o), kullanıcının bakması için tek komut.
