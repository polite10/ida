# İDA — Hibrit İnsansız Deniz Aracı Simülasyon Laboratuvarı

Tek bir hibrit insansız deniz aracı (su üstünde seyreden ve dalabilen tek araç) için Hardware-in-the-Loop (HIL) ve Software-in-the-Loop (SIL) simülasyon laboratuvarı.

## Durum

2026-11-29 itibarıyla; ayrıntılı ve güncel durum [docs/DURUM.md](docs/DURUM.md) belgesindedir.

Araştırma (on üç rapor, her biri bağımsız doğrulandı) ve mimari tamamlandı; mimari 2026-11-14'te bilinen açık bulgularla onaylandı. Arayüz sözleşmeleri (A1–A8, `docs/sozlesmeler/`) 2026-11-21'de 1.0 olarak donduruldu; sonraki düzeltmeler küçük sürüm notu olarak eklendi (A1 1.0.2, A2 1.0.1, A3 1.0.2, A4 1.0.2, A5 1.0.1, A6 1.0.1, A7 1.0, A8 1.0). Kimi notları kod henüz uygulamıyor; bunlar notta "uygulama bekliyor" diye yazılıdır. Uygulama sürüyor.

Depoda bulunan parçalar (ayrıntı ve sınırlar ilgili `BENIOKU.md` dosyalarında):

| Parça | İçerik |
|---|---|
| Ortak çekirdek ([core/](core/BENIOKU.md)) | Kestirim (yönelim, derinlik; DVL ve GNSS ile yatay hız ve konum), kontrol ve itki tahsisi, görev yükleme ve yürütme, atış kontrolünün emniyet zinciri. Kartta ve kartsız koşuda aynı kaynak |
| Kart yazılımı ([firmware/](firmware/BENIOKU.md)) | ST-LINK sanal seri portundan simülatör oturumu (A1) ve kalıcı bellek; kartta alınan ölçümler `docs/DURUM.md` ve `docs/olcumler/` altında |
| Sim sunucusu ([sim/sunucu/](sim/sunucu/BENIOKU.md)) | Başsız `ida_sim`: fizik, sensör modelleri, sonar (Ping1D, Ping360; sade kademe), kartsız (SIL) ve kartlı (HIL) çalışma, senaryo dosyası (A5), web panelleri için A3 sunucusu, görselleştirici için A2 sunucusu, kayıt dosyası (A6). Kartsız çekirdek koşucusu `ida_sil` |
| Görselleştirici ([viz/](viz/BENIOKU.md)) | Godot 4.7.2 ile 3B görünüm; `ida_sim`'e bağlanır. Bugün fizik dünyasından yalnız araç gövdesi yayınlanır |
| Web panelleri ([web/](web/BENIOKU.md)) | Durum, grafik, harita, sonar, atış, emniyet girdileri ve senaryo panelleri |

Henüz olmayanlar:

- Kamera hattı (görselleştiriciden kare teslimi ve kamera algılama bileşeni).
- Tekrar oynatma: kayıt dosyası yazılıyor, tekrar sürücüleri yok.
- Kartta sonar işleme: kart sonar iletilerini denetleyip sayar; çekirdekteki sonar işleme yer tutucudur. Kart ekranında sonar haritası ayrı bir daldadır (`is/w5-kart-ekran`; 2026-11-29'da `main`'de değil, fiziksel panel doğrulanmadı).
- Hedef Windows bilgisayarında deneme: Windows derlemesi otomatik derlemede yapılır; `viz/calistir.ps1` gerçek bir Windows makinesinde koşturulmadı.

**Açık sorunlar.** 2026-11-28 tarihli bağımsız statik incelemeler açık kritik bulgular bildirdi; aralarında acil durdurmanın çekirdekte geç uygulanabilmesi ve çalıştırmayı sıfırlamanın başlangıç emniyet girdisini koruyamayabilmesi vardır. Bulgular testle yeniden üretilmedi. Karar günlüğündeki K35 gereği testler şimdilik duruyor. İnceleme kayıtları `docs/gorevler/inceleme/` altında, özet `docs/DURUM.md`'dedir.

Proje bir araştırma ödevidir; bir yarışmaya hazırlık değildir. Raporlar başlangıçta yarışma varsayımıyla yazıldı; yarışma kurallarına dayalı çıkarımlar tasarımı bağlamaz.

## Proje özeti

Aşağıdakiler projenin hedef kapsamıdır; bugün neyin bulunduğu yukarıdaki "Durum" bölümündedir.

- Gerçek otopilot yazılımı bir STM32 kartında koşar; deniz, araç dinamiği, sensörler (sonar dahil) ve aktüatörler PC'de simüle edilir.
- Aynı çekirdek kod PC'de de derlenir; kart olmadan geliştirme ve otomatik test yapılabilir.
- Kart ayrıca simüle edilen torpido için hedef algılama ve atış kontrolünü yürütür.
- Laboratuvar uygulaması 3B görünüm, harita, görev planlama, canlı telemetri, sonar görüntüsü, senaryo editörü, hata enjeksiyonu, kayıt ve tekrar oynatma sunar.
- Öncelik simülasyonun olabildiğince gerçekçi olmasıdır.

## Kesin kararlar

| Konu | Karar |
|---|---|
| Araç | Tek hibrit araç: yüzey + dalış |
| Kart | STM32U5A9J-DK; bu aşamadaki tek hedef kart |
| Odak | Simülasyon ortamını kurup bu kartta çalıştırmak |
| Kart yazılımı ve ortak çekirdek | C |
| PC tarafı (simülatör, laboratuvar uygulaması) | C++ |
| Platform | macOS (Apple Silicon) ve Windows, ikisinde de native |
| Simülatör | Sıfırdan yazılır; fizik çekirdeği görselleştirmeden bağımsız |
| Arayüz panelleri | Harita, grafik ve formlar web teknolojisiyle |

Önerilen yığın ve henüz açık olan kararlar [00 numaralı belgede](docs/research/00-duzeltmeler-ve-kararlar.md) duruyor.

## Belgeler nasıl okunur

1. **Projenin şu anki durumu için [docs/DURUM.md](docs/DURUM.md).** Ne bitti, ne sürüyor, sıradaki adım.
2. **Kararlar ve düzeltmeler için [docs/research/00-duzeltmeler-ve-kararlar.md](docs/research/00-duzeltmeler-ve-kararlar.md).** Tek geçerli başvuru belgesi: kararlar, raporlardaki hataların düzeltmeleri, çelişkilerin çözümleri, ölçülmesi gereken konular ve açık sorular.
3. **Ham raporlar** yazıldıkları haliyle korunuyor ve bilinen hatalar içeriyor. Her raporun başında bunu belirten bir not ve doğrulamasına bağlantı var.
4. **Doğrulamalar** her raporun iddialarını birincil kaynaklardan sınayan bağımsız incelemelerdir.

Bir ham rapor ile 00 numaralı belge çelişirse 00 geçerlidir.

| # | Konu | Rapor | Doğrulama | Not |
|---|---|---|---|---|
| 01 | Kart ve araç zinciri | [rapor](docs/research/01-kart-ve-arac-zinciri.md) | [doğrulama](docs/research/dogrulama/01-codex.md) | Rust varsayımıyla yazıldı |
| 02 | Mevcut simülatörler | [rapor](docs/research/02-mevcut-simulatorler.md) | [doğrulama](docs/research/dogrulama/02-codex.md) | Rust varsayımıyla yazıldı |
| 03 | Uygulama yığını | [rapor](docs/research/03-uygulama-yigini.md) | [doğrulama](docs/research/dogrulama/03-codex.md) | Rust varsayımıyla yazıldı; yerini 09 aldı |
| 04 | Hidrodinamik | [rapor](docs/research/04-hidrodinamik.md) | [doğrulama](docs/research/dogrulama/04-codex.md) | Dilden bağımsız |
| 05 | Sensör ve sonar modelleme | [rapor](docs/research/05-sensor-modelleme.md) | [doğrulama](docs/research/dogrulama/05-codex.md) | Dilden bağımsız |
| 06 | Otopilot | [rapor](docs/research/06-otopilot.md) | [doğrulama](docs/research/dogrulama/06-codex.md) | Mimari geçerli; Rust'a özgü kısımlar geçersiz |
| 07 | Hedef algılama ve atış kontrol | [rapor](docs/research/07-hedef-algilama-ve-atis-kontrol.md) | [doğrulama](docs/research/dogrulama/07-codex.md) | Dilden bağımsız |
| 08 | Kartta C yığını | [rapor](docs/research/08-kart-c-yigini.md) | [doğrulama](docs/research/dogrulama/08-codex.md) | C/C++ kararından sonra |
| 09 | PC tarafı C++ yığını | [rapor](docs/research/09-pc-cpp-yigini.md) | [doğrulama](docs/research/dogrulama/09-codex.md) | C/C++ kararından sonra |
| 10 | Gerçekçilik ve grafik motoru | [rapor](docs/research/10-gercekcilik-ve-grafik-motoru.md) | [doğrulama](docs/research/dogrulama/10-codex.md) | C/C++ kararından sonra |
| 11 | Haberleşme ve güç sistemi | [rapor](docs/research/11-haberlesme-ve-guc.md) | [doğrulama](docs/research/dogrulama/11-codex.md) | C/C++ kararından sonra |
| 12 | Godot entegrasyonu, sahne hattı, çarpışma | [rapor](docs/research/12-godot-entegrasyonu.md) | [doğrulama](docs/research/dogrulama/12-codex.md) | C/C++ kararından sonra |
| 13 | Donanım yol haritası | [rapor](docs/research/13-donanim-yol-haritasi.md) | [doğrulama](docs/research/dogrulama/13-codex.md) | C/C++ kararından sonra |

## Depo düzeni

```
core/                ortak çekirdek (ISO C17; kart ve SIL aynı kaynak)
firmware/            kart yazılımı (C; STM32U5A9J-DK); third_party/ ST kütüphaneleri
protocol/            A1 MAVLink dialect'i, komut kataloğu ve ida_link
sim/                 sim sunucusu ve kitaplıkları (C++20): fizik, sensor, sonar, kopru,
                     senaryo, sunucu, sil, a2, a3, kayit
viz/                 görselleştirici: Godot projesi, GDExtension ve A2 istemcisi
web/                 web panelleri (A3 istemcisi)
scenarios/           senaryo ve araç tanım dosyaları (A5)
assets/              sahne ve model varlıkları (A7)
tests/               bütünleme, duman, zincir ve sözleşme başlığı testleri; kabul/ bağımsız
                     kabul testleri
tools/               yardımcı betikler; denetim/ derleme ve depo denetimleri, ci/ otomatik
                     derleme betikleri, olcum/ W0 ölçüm prototipleri (ürün kodu değil)
cmake/               araç zinciri ve ortak CMake dosyaları
vcpkg-overlay/       depo içi vcpkg portları
.github/workflows/   otomatik derleme, web ve belge denetimi iş akışları
docs/DURUM.md        projenin şu anki durumu ve sıradaki adım
docs/mimari/         mimari belgeler ve açık bulgular kaydı
docs/kilavuz/        operatör kılavuzu (KULLANIM.md: canlı gösterimin kurulumu ve kullanımı)
docs/sozlesmeler/    arayüz sözleşmeleri (A1–A8)
docs/gorevler/       görev belgeleri ve kod inceleme kayıtları
docs/olcumler/       ölçüm raporları
docs/research/       ham araştırma raporları ve 00 numaralı düzeltme belgesi
AGENTS.md            yapay zeka agent'ları için çalışma kuralları
```

Her kod dizininde amacını anlatan kısa bir `BENIOKU.md` vardır. İskelet ile bir sözleşme çelişirse sözleşme geçerlidir.

## Derleme

Gerekenler: CMake 3.25 ya da üstü, Ninja, Python 3.9 ya da üstü (derleme zamanında kod üreteçleri için). Ön ayarlar `CMakePresets.json`'dadır; derleme dizini `build/<ön-ayar>/`'dır.

```
cmake --preset host-debug        # PC (macOS: Apple Clang, Windows: MSVC geliştirici ortamında)
cmake --build --preset host-debug
ctest --preset host-debug
```

Öteki PC ön ayarları: `host-asan` (ASan, Clang'da UBSan ile), `host-release`. PC bağımlılıkları kökteki `vcpkg.json`'dadır ve `VCPKG_ROOT` ortam değişkeni vcpkg'nin köküne işaret etmelidir. Verilmezse vcpkg isteyen dizinler (`sim/fizik`, `sim/senaryo`, `sim/kayit`, `sim/sunucu`, `tests/zincir`, `tests/butunleme`) ve bağımlılık duman testi atlanır; yani **`ida_sim` derlenmez** (otomatik derlemede bağımlılıklar zorunludur).

Kart için (kartsız derleme; yükleme bu ön ayarların işi değildir):

```
export ARM_GCC_BIN=<GNU Tools for STM32 14.3.rel1 ya da Arm GNU Toolchain 14.3.rel1>/bin
cmake --preset fw-debug          # ayrıca fw-release, fw-measure
cmake --build --preset fw-debug
ctest --preset fw-debug          # bellek ayırma denetimleri
```

Karta yükleme (macOS) `firmware/araclar/yukle.sh <ön-ayar>` iledir; araç yolları ve öteki kart araçları [firmware/BENIOKU.md](firmware/BENIOKU.md)'dedir.

Denetimler: `python3 -I tools/denetim/belge-denetimi.py` (belge ve depo), `tools/denetim/statik-analiz.sh` (clang-tidy, cppcheck). Otomatik derleme (`.github/workflows/`): Windows x64 derlemesi kod değiştiren pull request gönderimlerinde (yalnız belge değiştiren gönderimde koşmaz), belge denetimi her pull request'te, web testleri `web/` ya da sözleşme belgeleri değişince, görselleştiricinin Windows derlemesi `viz/` değişince koşar; macOS arm64 derlemesi kota nedeniyle yalnız PR'a `ci-mac` etiketi eklendiğinde (ya da elle) koşar. Ayrıntı iş akışı dosyalarının başındaki yorumdadır.

## Çalıştırma

**Tek komutla canlı gösterim** (sim + web panelleri + 3B pencere; Ctrl-C hepsini kapatır). Önce bir kez derleme gerekir (sim, web, 3B eklentisi, Godot: ön koşullar ve komutlar [docs/kilavuz/KULLANIM.md](docs/kilavuz/KULLANIM.md)'de); betik eksik olanı ve onu üreten komutu söyleyip çıkar, kendiliğinden derlemez. Komutlar depo kökünden verilir.

```
tools/canli.sh --sil      # macOS, kartsız (SIL): açık deniz senaryosu, paneller tarayıcıda, 3B pencere
tools/canli.sh            # macOS, kartlı (HIL): ST-LINK sanal seri portu kendiliğinden bulunur
tools\canli.ps1 -Sil      # Windows (bu betik Windows'ta henüz koşturulmadı)
```

Çalıştırma `--a3-bekle` gereği panelden `Başlat` ile başlar; 3B pencere de o zaman bağlanır. Seçenekler (`--3b-yok`, `--tarayici-yok`, `--seri`, `--senaryo`, `--kademe`, `--kayit-dizini`), panellerin anlamı, sanal acil durdurma, 3B tuşları ve sık görülen sorunlar [docs/kilavuz/KULLANIM.md](docs/kilavuz/KULLANIM.md)'dedir. Varsayılan senaryolar `scenarios/gorev-acik-su-hil.toml` ve eşi `scenarios/gorev-acik-su-sil.toml`'dır (600 s: yüzeyde kısa seyir, 3 m'ye dalış, dört noktalı güzergâhta iki tur, yüzeye çıkış, `DISARM`; sonar açık).

**Parça parça (elle).** Aşağıdakiler `host-release` derlemesini varsayar (`cmake --preset host-release && cmake --build --preset host-release`).

```
# Kartsız (SIL), senaryo dosyasından, CSV çıktısıyla
build/host-release/sim/sunucu/ida_sim --senaryo scenarios/z1.toml --csv z1.csv

# Kartlı (HIL); kart yazılımı yüklü, bağlantı ST-LINK sanal seri portundan
build/host-release/sim/sunucu/ida_sim --senaryo scenarios/z1-hil.toml --seri /dev/cu.usbmodemXXXX

# Web panelleriyle (açılış adresi standart çıktıya yazılır)
(cd web && npm ci && npm run derle)
build/host-release/sim/sunucu/ida_sim --senaryo scenarios/gorev-havuz.toml --sil-hiz 1 \
    --a3-port 47100 --a3-kok web/dist

# 3B görünüm ve web birlikte (macOS; Godot 4.7.2 ikilisinin yolu GODOT değişkeninde)
IDA_SIM_SECENEKLER="--a3-port 47100 --a3-kok web/dist" viz/calistir.sh --sim scenarios/gorev-havuz-3b.toml
```

Seçeneklerin tamamı ve sınırlar [sim/sunucu/BENIOKU.md](sim/sunucu/BENIOKU.md), [viz/BENIOKU.md](viz/BENIOKU.md) ve [web/BENIOKU.md](web/BENIOKU.md) dosyalarındadır (sahte veriyle panel geliştirme de oradadır).

## Windows paketi

Windows x64 Native Tools ortamında `VCPKG_ROOT` ayarlıyken depo kökünden çalıştırın.

```powershell
cmake --preset host-release -DIDA_VIZ=ON
cmake --build --preset host-release --target ida_sim ida_sil ida_viz_eklenti
npm --prefix web ci
npm --prefix web run derle
.\tools\paket.ps1
```

`out/ida-windows-x64.zip` dosyasını çıkarın. Paketin kökünde `.\calistir.ps1 -Sil -UcBoyutYok` ile kartsız çalıştırın ve panelde **Başlat**'a basın. 3B için `-Godot` ile ayrı hazırladığınız Godot 4.7.2 x64 ikilisinin yolunu verin. Varsayılan 3B kademe `sade` olur. Kartlı kip, ST-LINK sanal seri portunu otomatik arar ve `-Seri COMx` ile elle seçim yapılabilir. Hedef makinede Visual C++ 2015–2022 Redistributable (x64) gerekir. Windows'ta doğrulanmadı. [Paketleme raporu](docs/gorevler/inceleme/W5-paket-windows-rapor.md)

## Çalışma yöntemi

Araştırma, bağımsız doğrulama, düzeltme belgesi, mimari ve uygulama sırasıyla ilerler. Araştırma ve uygulama işlerini yapay zeka agent'ları yürütür; kural, her çıktının yazandan farklı bir model tarafından denetlenmesidir (ertelenen kod incelemeleri `docs/gorevler/W5-ortak.md`'deki inceleme borcu listesindedir). Web araştırmasıyla kapanmayan sorular kart üzerinde ya da prototiple ölçülür. Ayrıntılar [AGENTS.md](AGENTS.md) dosyasında.

Yeni bir raporu doğrulatmak için:

```
tools/codex-dogrula.sh <rapor-no>
```
