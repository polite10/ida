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
- Hedef Windows bilgisayarında deneme: Windows x64 derlemesi ve testleri GitHub'ın Windows makinesinde yeşil (2026-12-01, PR #62); ama gerçek bir Windows bilgisayarında elle hiçbir şey çalıştırılmadı (`tools/canli.ps1`, `tools/paket.ps1`, `tools/paket/calistir.ps1` ve `viz/calistir.ps1` hiçbir Windows makinesinde koşturulmadı). Adımlar: [Windows'ta çalıştırma](#windowsta-çalıştırma).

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

Gerekenler: CMake 3.25 ya da üstü, Ninja, Python 3.9 ya da üstü (derleme zamanında kod üreteçleri için). Ön ayarlar `CMakePresets.json`'dadır; derleme dizini `build/<ön-ayar>/`'dır. Windows'ta araç kurulumundan çalıştırmaya sıralı anlatım: [Windows'ta çalıştırma](#windowsta-çalıştırma).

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
tools\canli.ps1 -Sil      # Windows (bu betik Windows'ta henüz koşturulmadı; adımlar: "Windows'ta çalıştırma")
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

## Windows'ta çalıştırma

Bu bölüm, projeyi kendi Windows bilgisayarınızda ilk kez kaynaktan derleyip çalıştırmanız içindir. Her komut ve gereksinim, bağlantısı verilen bir dosyadan alındı; depoda yazmayıp genel bilgiye dayanan yerler "genel bilgi; bu depoda denenmedi" diye işaretlidir. Komutlar PowerShell'dedir; `<…>` içindekiler yer tutucudur, kendi değerinizle değiştirin. Derleme araçları olmayan bir makine için taşınabilir paket aşağıda "Taşınabilir paket" altbaşlığındadır.

Adım adım, ekran görüntülü kılavuz: [docs/kilavuz/IDA-Windows-Kullanim-Kilavuzu.pdf](docs/kilavuz/IDA-Windows-Kullanim-Kilavuzu.pdf) (78 sayfa); kısa özeti: [docs/kilavuz/IDA-Windows-Kilavuz-Ozeti.pdf](docs/kilavuz/IDA-Windows-Kilavuz-Ozeti.pdf) (8 sayfa). İkisi de bu README ve betiklerden yazıldı; Windows bilgisayarda denenmedi.

> **Dürüst durum (2026-12-01)**
>
> - **Çalışan:** Windows x64 derlemesi ve testleri GitHub'ın Windows makinesinde (`windows-2025`) geçiyor: `Windows x64` ve `Windows x64 (ASan)` işleri ([derleme.yml](.github/workflows/derleme.yml)); 3B eklentisinin derlemesi ve Godot'lu başsız varlık testi ayrı işte ([viz-windows.yml](.github/workflows/viz-windows.yml)); PR #62.
> - **Denenmeyen:** Gerçek bir Windows bilgisayarında hiçbir şey elle çalıştırılmadı. `tools/canli.ps1`, `tools/paket.ps1`, `tools/paket/calistir.ps1` ve `viz/calistir.ps1` hiçbir Windows makinesinde koşturulmadı; yalnız söz dizimi macOS'ta PowerShell 7 ile denetlendi (açık bulgu AB-274, [docs/mimari/acik-bulgular.md](docs/mimari/acik-bulgular.md)). Ayrıca denenmedi: Windows PowerShell 5.1 ile koşu; `host-release` ön ayarının Windows'ta derlenmesi (CI Windows'ta `host-debug` ve `host-asan`'ı derleyip test eder; `host-release`'i de derler: yalnız derleme, test koşmaz; 2026-12-01'de eklendi, ilk sonucu Actions'ta); `npm run derle`'nin Windows'ta çalışması (CI yalnız `npm ci` yapar ve Node testlerini koşar); ST-LINK sanal portunun bulunması ve 3 000 000 baud'luk bağlantı ([docs/olcumler/W4-z2.md](docs/olcumler/W4-z2.md): "Windows'ta HIL denenmedi"); 3B pencerenin bu bilgisayardaki hızı (ölçülmedi).
> - **Beklenen:** İlk çalıştırmada hata çıkması olasıdır. Çıkan hatanın **tam metnini** ve [Hata olursa](#hata-olursa) listesindekileri geri bildirin.

### Gerekenler

| Gereken | Sürüm (depodan) | Nereden | Ne için |
|---|---|---|---|
| Windows | 10/11, x64 ([viz/BENIOKU.md](viz/BENIOKU.md)) | — | — |
| PowerShell | Windows PowerShell 5.1 ya da PowerShell 7; betikler 5.1 hedefli (`tools/paket.ps1`: `#Requires -Version 5.1`; [tools/canli.ps1](tools/canli.ps1) başlığı) | Windows'la gelir (genel bilgi) | başlatıcı ve paket betikleri |
| Visual Studio 2022 Build Tools | VS 2022 ([viz/BENIOKU.md](viz/BENIOKU.md)); tam sürüm depoda sabit değil (CI, koşucudaki en yeni VS'yi bulur: [tools/ci/msvc-ortam.ps1](tools/ci/msvc-ortam.ps1)) | Microsoft'un Visual Studio indirme sayfası; yükleyicide "C++ ile masaüstü geliştirme" iş yükü ve "C++ CMake araçları" bileşeni ([viz/BENIOKU.md](viz/BENIOKU.md)); CI'ın aradığı bileşen `Microsoft.VisualStudio.Component.VC.Tools.x86.x64` | MSVC (`cl`), bağlayıcı, `dumpbin` |
| CMake | 3.25 ya da üstü ([CMakePresets.json](CMakePresets.json), [CMakeLists.txt](CMakeLists.txt)) | cmake.org ya da VS'nin "C++ CMake araçları" bileşeni (o sürümün 3.25'i karşılayıp karşılamadığı depoda yazmıyor; `cmake --version` ile bakın) | yapılandırma ve derleme |
| Ninja | sürüm sabit değil | VS'nin CMake bileşeniyle gelir ([viz/BENIOKU.md](viz/BENIOKU.md)); ayrı kurulum da olur | `CMakePresets.json` üreteci |
| Git | sürüm sabit değil | Git for Windows (git-scm.com; genel bilgi) | depoyu almak; vcpkg'nin `builtin-baseline` çözümü de git ister ([tools/ci/vcpkg-hazirla.sh](tools/ci/vcpkg-hazirla.sh)) |
| vcpkg | araç sürümü sabit değil; paket sürümleri [vcpkg.json](vcpkg.json)'daki `builtin-baseline` ve `overrides` ile sabit | github.com/microsoft/vcpkg (kurulum adımı aşağıda; genel bilgi) | `ida_sim` bağımlılıkları (Eigen, toml++, nlohmann-json, mcap, zstd); `VCPKG_ROOT` ortam değişkeni vcpkg'nin köküdür |
| Python | 3.9 ya da üstü ([cmake/IdaMavlink.cmake](cmake/IdaMavlink.cmake)); CI 3.12.10 | python.org (genel bilgi); `python` PATH'te olmalı | derleme zamanı kod üreteçleri (MAVLink başlıkları) ve godot-cpp bağlama üreticisi; ek paket gerekmez ([cmake/mavgen_calistir.py](cmake/mavgen_calistir.py) yalnız standart kitaplık kullanır) |
| Node.js (npm dahil) | 22.4 ya da üstü ([web/package.json](web/package.json)); CI 22.23.2 | nodejs.org (genel bilgi) | web panellerinin derlemesi |
| Godot | 4.7.2-stable, Windows x64 ikilisi (`Godot_v4.7.2-stable_win64.exe`) | godotengine/godot-builds sürüm sayfası; adres ve SHA-512 [viz-windows.yml](.github/workflows/viz-windows.yml)'de, indirme komutu aşağıda | yalnız 3B pencere |
| İnternet | — | — | ilk yapılandırmada indirilenler: vcpkg bağımlılık kaynakları, CPM ile Unity ve pymavlink (PyPI) ([cmake/IdaBagimliliklar.cmake](cmake/IdaBagimliliklar.cmake)), 3B için godot-cpp (GitHub; [viz/CMakeLists.txt](viz/CMakeLists.txt)), npm paketleri ([web/package-lock.json](web/package-lock.json)), Godot |
| Disk ve bellek | ölçülmedi | — | hedef makine 8 GB bellek ve dahili ekran kartıdır (K16); derleme dizini, vcpkg ve godot-cpp çıktıları büyük yer tutar, ilk derlemeden önce boş disk alanına bakın |

- Derleme `/W4 /WX` ile yapılır ([cmake/IdaAyarlar.cmake](cmake/IdaAyarlar.cmake)): derleyiciniz CI'dakinden farklıysa yeni bir uyarı derlemeyi durdurabilir. CI'ın hangi sürümlerle yeşil olduğu Actions günlüğündeki "Sürümler" adımında yazılıdır ([tools/ci/surumler.sh](tools/ci/surumler.sh)).
- Depo ve vcpkg için kısa, boşluksuz, Türkçe karaktersiz yollar kullanın (aşağıda `C:\ida`, `C:\vcpkg`). Bu bir öneridir (genel bilgi; denenmedi): uzun yollar, boşluk ve Türkçe karakter bazı araçlarda sorun çıkarır; `ida_sim`'in Unicode yolları işleyip işlemediği doğrulanmadı.
- Kart yazılımını derlemek ya da yüklemek için gerekenler (Arm GNU Toolchain 14.3.rel1, STM32CubeProgrammer) kartsız çalışmak için gerekmez; bkz. [Kartlı (HIL) çalışma](#kartlı-hil-çalışma).

### Kaynak koddan derleme

Aşağıdaki adımlar sırayla, tek PowerShell penceresinde yapılır. Ağır adımlar (vcpkg paketleri, godot-cpp) ilk seferde uzun sürer; kendi makinenizdeki süre ölçülmedi.

**Adım 1: depoyu alın.** İş 2026-12-01'de `main`'e birleşmedi; çalışma dalı `claude/fable-improvements-review-124bc4`'tür ve GitHub'dadır (taslak PR polite10/ida#62); birleşince `--branch …` kısmını atın.

```powershell
git clone --branch claude/fable-improvements-review-124bc4 <depo-adresi> C:\ida
Set-Location C:\ida
```

`<depo-adresi>`: GitHub'daki depo sayfasının "Code" düğmesinden kopyalanan HTTPS adresi (özel depoysa Git sizden oturum açmanızı ister; genel bilgi). Başarılıysa `git branch --show-current` dal adını yazar. Bundan sonraki komutlar `C:\ida` içinden verilir.

**Adım 2: vcpkg'yi kurun (bir kez).** Depoda kurulum komutu yok; aşağısı vcpkg'nin olağan kurulumudur (genel bilgi; bu depoda denenmedi). Klon **tam** olmalıdır (`--depth` vermeyin): `vcpkg.json` eski bir commit'e (`builtin-baseline`) bağlıdır ve sığ klon sürüm çözümünde reddedilebilir ([tools/ci/vcpkg-hazirla.sh](tools/ci/vcpkg-hazirla.sh) uyarısı).

```powershell
git clone https://github.com/microsoft/vcpkg.git C:\vcpkg
C:\vcpkg\bootstrap-vcpkg.bat
```

Başarılıysa `C:\vcpkg\vcpkg.exe` oluşur.

**Adım 3: ortamı hazırlayın (her yeni PowerShell penceresinde).** Aşağıdaki blok vcpkg'yi tanıtır ve Visual Studio'nun x64 ortamını bu pencereye aktarır ([viz/calistir.ps1](viz/calistir.ps1) içindeki `Msvc-Ortami` işleviyle aynı mantık; CI'ın [tools/ci/msvc-ortam.ps1](tools/ci/msvc-ortam.ps1) betiği de aynısını yapar). `CC`/`CXX` değerlerini CI de `cl` yapar ([derleme.yml](.github/workflows/derleme.yml)).

```powershell
$env:VCPKG_ROOT = 'C:\vcpkg'

$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
$vcvars = Join-Path $vs 'VC\Auxiliary\Build\vcvars64.bat'
foreach ($satir in (& cmd.exe /d /s /c "`"$vcvars`" >nul && set")) {
    if ($satir -match '^([^=]+)=(.*)$') { Set-Item -Path ("env:" + $Matches[1]) -Value $Matches[2] }
}
$env:CC = 'cl'; $env:CXX = 'cl'
```

Başarılıysa şu üçü de çalışır: `cl` (derleyici başlığını yazar; x64 için olmalı), `cmake --version` (3.25 ya da üstü), `ninja --version`. `VCPKG_ROOT`'u kalıcı yapmak isterseniz: `[Environment]::SetEnvironmentVariable('VCPKG_ROOT', 'C:\vcpkg', 'User')` (genel bilgi; yeni pencerelerde geçerli olur). Visual Studio'nun Başlat menüsündeki "x64 Native Tools" istemini açıp içinde `powershell` yazmak da aynı ortamı verir (genel bilgi); asıl koşul `cl`in PATH'te olmasıdır.

**Adım 4: simülatörü derleyin.**

```powershell
cmake --preset host-release
cmake --build --preset host-release --target ida_sim
```

İlk yapılandırmada vcpkg bağımlılıkları indirilip derlenir (uzun sürer). Bellek yetmezse derlemeyi `-j 2` ile sınırlamak mümkündür (genel bilgi; denenmedi): `cmake --build --preset host-release --target ida_sim -j 2`. Başarılıysa:

```powershell
Test-Path build\host-release\sim\sunucu\ida_sim.exe      # True
build\host-release\sim\sunucu\ida_sim.exe --yardim       # kullanım metnini yazar
```

Yapılandırma çıktısında `vcpkg etkin değil (VCPKG_ROOT yok): … atlandı` satırı **olmamalıdır**; varsa `ida_sim` derlenmez ([Sık karşılaşılan sorunlar](#sık-karşılaşılan-sorunlar)). CI `host-release`'i derler (yalnız derleme, test koşmaz; 2026-12-01'de eklendi, ilk sonucu Actions'ta); yine de derleyiciniz CI'dakinden farklıysa `/WX` yüzünden yalnız burada çıkan bir hata olabilir; çözüm aynı yerde.

**Adım 5: web panellerini derleyin.**

```powershell
npm --prefix web ci
npm --prefix web run derle
```

Başarılıysa `Test-Path web\dist\index.html` `True` verir. (Kaynak: [web/BENIOKU.md](web/BENIOKU.md).)

**Adım 6: Godot 4.7.2'yi indirin (yalnız 3B için).** Aşağıdaki blok dosyayı [tools/canli.ps1](tools/canli.ps1)'in varsayılan olarak aradığı yere koyar ve [viz-windows.yml](.github/workflows/viz-windows.yml)'deki SHA-512 ile doğrular (indirilen dosya güvenilmez veridir; özet tutmazsa kullanmayın). Aynı dosyayı tarayıcıdan godotengine/godot-builds sürüm sayfasından da indirebilirsiniz.

```powershell
$godotDizin = Join-Path $env:LOCALAPPDATA 'ida\godot\4.7.2'
New-Item -ItemType Directory -Force -Path $godotDizin | Out-Null
$zip = Join-Path $godotDizin 'Godot_v4.7.2-stable_win64.exe.zip'
Invoke-WebRequest -UseBasicParsing -OutFile $zip -Uri 'https://github.com/godotengine/godot-builds/releases/download/4.7.2-stable/Godot_v4.7.2-stable_win64.exe.zip'
$beklenen = '83decd58fdf67b9d657958a1ae6bf1929c20785315a81effe245874cdc57acb709bf868e00778a96984338c1b29dafdb453c6847747694621c6ecf5da2259993'
if ((Get-FileHash -LiteralPath $zip -Algorithm SHA512).Hash -ne $beklenen) { throw 'SHA-512 tutmadı; dosyayı kullanmayın' }
Expand-Archive -LiteralPath $zip -DestinationPath $godotDizin -Force
Test-Path (Join-Path $godotDizin 'Godot_v4.7.2-stable_win64.exe')      # True
```

İndirme TLS hatası verirse (genel bilgi; Windows PowerShell 5.1) önce `[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12` çalıştırın ya da dosyayı tarayıcıdan indirin. Godot'yu başka bir yere koyarsanız yolu `$env:GODOT = '<Godot_v4.7.2-stable_win64.exe yolu>'` ile verin (betik `_console.exe` verilirse GUI ikilisine çevirir).

**Adım 7: 3B eklentisini derleyin (yalnız 3B için).** godot-cpp derlemesi uzundur; CI'da soğuk önbellekte onlarca dakika olabileceği yazılıdır ([viz-windows.yml](.github/workflows/viz-windows.yml)).

```powershell
cmake --preset host-release -DIDA_VIZ=ON
cmake --build --preset host-release --target ida_viz_eklenti
```

Başarılıysa `Test-Path viz\proje\bin\ida_viz.dll` `True` verir. Bu, [tools/paket.ps1](tools/paket.ps1)'in beklediği tek derleme dizinli yoldur; CI ise eklentiyi ayrı bir dizinde ve vcpkg'siz derler (`cmake -S . -B build\viz -G Ninja -DIDA_HEDEF=host -DCMAKE_BUILD_TYPE=Release -DIDA_VIZ=ON`; [viz-windows.yml](.github/workflows/viz-windows.yml), [viz/BENIOKU.md](viz/BENIOKU.md)). İki yol da aynı `ida_viz.dll`'i üretir ve başlatıcı yalnız onun varlığına bakar; **ikisini birden derlemeyin** (godot-cpp iki kez derlenir). Bu birleşik yapılandırma (vcpkg açık + `IDA_VIZ=ON`) CI'da denenmiyor.

### Çalıştırma (Windows)

Komutlar depo kökünden (`C:\ida`) verilir. Betikler imzasız olduğundan `-ExecutionPolicy Bypass` ile (yalnız o süreç için) çalıştırılır ([tools/canli.ps1](tools/canli.ps1) başlığı).

**a) Kartsız (SIL), paneller + 3B pencere (düşük donanım için):**

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\canli.ps1 -Sil -Kademe sade -Cozunurluk 1280x720
```

- `-Kademe sade` düşük donanımda **unutulmamalıdır**: varsayılan senaryolarda `kalite.gorunum = "tam"` yazılıdır ([scenarios/gorev-acik-su-sil.toml](scenarios/gorev-acik-su-sil.toml)); `-Kademe` verilmezse ağır 3B kademe açılır. (Taşınabilir paketin başlatıcısı ise varsayılan olarak `sade` açar.) Başlatıcı kademeyi senaryonun yanındaki geçici `scenarios/.canli-gecici-<pid>.toml` kopyasında değiştirir ve çıkışta siler.
- `-Cozunurluk 1280x720`: paketteki `sade` kademenin kullandığı çözünürlük ([tools/paket/calistir.ps1](tools/paket/calistir.ps1)); betiğin varsayılanı 1920x1080'dir. Kademelerin düşük donanımdaki başarımı ölçülmedi.
- Betik eksik bir parçayı (`ida_sim.exe`, `web\dist`, Godot, `ida_viz.dll`) ve onu üreten komutu söyleyip çıkar; kendiliğinden derlemez. Godot projesi ilk kez içe aktarılırken "Godot projesi ilk kez içe aktarılıyor" yazar (en çok 180 s beklenir).
- **Başarılıysa** üç satır görürsünüz ve varsayılan tarayıcıda panel açılır (`-TarayiciYok` ile açılmaz; adresi terminalden kopyalayın):

  ```
    Panel : http://127.0.0.1:47100/#erisim=<jeton>
    3B    : pencere açıldı; panelden Başlat verince bağlanır
    Durdur: Ctrl-C
  ```

- Koşu kendiliğinden başlamaz: her panelde durum şeridinin altındaki çalıştırma denetimi satırında **Başlat**'a basın; 3B pencere o zaman bağlanır. Senaryo gerçek zamanda 600 s sürer (`sil_hiz_carpani = 1.0`). `<jeton>` her başlatmada yenilenir; eski sekme "Erişim reddedildi" derse betiğin yazdığı son adresi açın.
- Durdurmak için betiği başlattığınız pencerede **Ctrl-C**: betik sim'e Ctrl-Break, Godot'ya pencere kapatma isteği gönderir (en çok 5 s ve 3 s bekler) ve sim günlüğünün son satırlarını yazar. Ctrl-C ile kapanış Windows'ta denenmedi.
- Paneller `web/arac/derle.mjs`'in hedeflediği tarayıcılar için derlenir: Chrome 110, Edge 110, Safari 16 ve üstü; Firefox hedefte yazılı değil, denenmedi.

**b) Yalnız simülatör + paneller (3B'siz; en hafif):**

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\canli.ps1 -Sil -B3Yok
```

Godot ve `ida_viz.dll` gerekmez (Adım 6 ve 7 atlanır). Koşu yine panelden **Başlat** ile başlar.

**c) Betik çalışmazsa, doğrudan sim (betik başarısız olursa sorunun betikte mi simde mi olduğunu ayırmak için):** `canli.ps1`in `ida_sim`'e verdiği seçeneklerin aynısı, 3B'siz:

```powershell
build\host-release\sim\sunucu\ida_sim.exe --senaryo scenarios/gorev-acik-su-sil.toml --kok . --sonar --a3-port 47100 --a3-kok web\dist --a3-bekle --a3-surekli --gunluk 1
```

Sim standart çıktıya `http://127.0.0.1:47100/#erisim=<jeton>` adresini yazar; tarayıcıda açıp **Başlat**'a basın; durdurmak için Ctrl-C.

**Öteki seçenekler:** `tools\canli.ps1 -Yardim` başlıktaki kullanımı yazar; `-TarayiciYok`, `-A3Port`, `-A2Port`, `-KayitDizini`, `-SonarYok`, `-Senaryo` ve panellerin anlamı [docs/kilavuz/KULLANIM.md](docs/kilavuz/KULLANIM.md)'dedir. 3B pencereyi sim'siz, sahte veriyle denemek için [viz/calistir.ps1](viz/calistir.ps1) ([viz/BENIOKU.md](viz/BENIOKU.md) "Windows"); o betik kendi `build\viz` dizinini kullanır ve eklenti ya da sahte kaynak orada yoksa derler (uzun).

#### Kartlı (HIL) çalışma

- **Kart yazılımını Windows'tan yüklemek için depoda betik yok.** [firmware/araclar/yukle.sh](firmware/araclar/yukle.sh) bir POSIX `sh` betiğidir (`shasum`, `sed` kullanır); `STM32_Programmer_CLI`'yi varsayılan olarak macOS'taki STM32CubeIDE eklenti yolunda arar (`CUBEPROG_BIN` ile yol verilebilir; [firmware/araclar/ortam.sh](firmware/araclar/ortam.sh)) ve fabrika yedeği denetimi yapar. [firmware/BENIOKU.md](firmware/BENIOKU.md) "Windows'ta araç yolları ortam değişkeniyle verilir" dese de duman aracının Windows'ta çalışmadığını da yazar; Windows'ta yükleme denenmedi. Kart yazılımının **derlemesi** Windows CI'da yapılır (`fw-debug`, `fw-release`; Arm GNU Toolchain 14.3.rel1, [tools/ci/arm-gnu-kur.sh](tools/ci/arm-gnu-kur.sh)), **yüklemesi** CI'da yapılmaz. Pratik yol: kartı macOS'ta yükleyip bilgisayarınıza getirmek; Windows'ta yalnız bağlanılır. (`yukle.sh`'in çağırdığı programlama komutu `STM32_Programmer_CLI -c port=SWD mode=UR reset=HWrst -w <ida_fw.elf> -v -rst`'dir; Windows'ta elle denenmedi.) Kartta yüklü yazılımın bu depo sürümüyle uyumlu olduğu bu belgeden doğrulanamaz.
- **Bağlantı:** kart yalnız kendi ST-LINK USB portundan bilgisayara bağlanır (tek kablo, K17). ST-LINK sanal seri portunun sürücüsü Windows 10/11'de genellikle kendiliğinden gelir; gelmezse ST'nin ST-LINK sürücüsü gerekir (genel bilgi; denenmedi). Port, Aygıt Yöneticisi'nde "Bağlantı Noktaları (COM ve LPT)" altında görünür (genel bilgi).
- **Portu bulun:** `powershell -NoProfile -ExecutionPolicy Bypass -File tools\canli.ps1 -SeriBul` bulunan `COMn` adını yazıp çıkar (aygıtı açmaz). Arama, adı `ST-LINK` ile (bitişik ya da boşluklu yazım dahil) eşleşen portlara bakar; betiğin kendi notu "DOĞRULANMADI" ([tools/canli.ps1](tools/canli.ps1) başlığı). Adı farklıysa portu elle verin.
- **Çalıştırın:** (`<COMn>`: kartın portu, ör. `COM5`; `-Seri` verilmezse betik ST-LINK portunu kendisi arar, birden çok bulursa ilkini seçer ve söyler)

  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File tools\canli.ps1 -Seri <COMn> -B3Yok
  ```

  Varsayılan senaryo [scenarios/gorev-acik-su-hil.toml](scenarios/gorev-acik-su-hil.toml)'dir. İlk denemede `-B3Yok` ile başlayın (öneri: 3B yükünün HIL zamanlamasına etkisi ölçülmedi); sonra `-Kademe sade -Cozunurluk 1280x720` ile 3B ekleyin. 3 000 000 baud'luk bağlantı Windows'ta `DCB` ile kurulur ([sim/kopru/src/tasima_seri.cpp](sim/kopru/src/tasima_seri.cpp)) ve gerçek bir COM portunda denenmedi.
- **HIL'de zamanlama:** panelde "Geçerlilik: geçersiz" görürseniz koşu zamanlama bakımından geçersiz sayılmıştır; nedenler ([docs/kilavuz/KULLANIM.md](docs/kilavuz/KULLANIM.md) §7) panelde adlarıyla listelenir. Bunları geri bildirin.

### Taşınabilir paket (derleme araçları olmayan makine için)

Paket, derleme makinesinde üretilir; hedef makinede yalnız çıkarılıp çalıştırılır. Derleme makinesinde Adım 1–3'ü yaptıktan sonra (Adım 4, 5 ve 7'nin komutları aşağıdaki blokta zaten var), **aynı pencerede** (MSVC ortamı gerekir: paket betiği `dumpbin.exe`'yi kullanır):

```powershell
cmake --preset host-release -DIDA_VIZ=ON
cmake --build --preset host-release --target ida_sim ida_sil ida_viz_eklenti
npm --prefix web ci
npm --prefix web run derle
powershell -NoProfile -ExecutionPolicy Bypass -File tools\paket.ps1
```

- **Çıktı:** `out\ida-windows-x64\` klasörü ve `out\ida-windows-x64.zip` (betik "Klasör:" ve "ZIP:" satırlarını yazar; var olan çıktının üzerine yazmaz, `-CiktiDizini <dizin>` ile başka dizin verilir). Betik eksik girdiyi ve onu üreten komutu söyleyip çıkar. Paketin içi: `bin\` (`ida_sim.exe`, `ida_sil.exe` ve gereken Release DLL'leri), `web\`, `viz\` (Godot projesi ve `bin\ida_viz.dll`), `scenarios\`, `assets\`, `calistir.ps1`, `BENIOKU.txt`, `manifest.txt` (dosya özetleri). Godot paketin içinde **yoktur**.
- **Hedef makinede gereken:** Microsoft Visual C++ 2015–2022 Redistributable (x64) ([tools/paket/BENIOKU.txt](tools/paket/BENIOKU.txt)); 3B için Godot 4.7.2 Windows x64 ikilisi (Adım 6'daki gibi hazırlanıp `-Godot` ya da `GODOT` ile verilir). ZIP yazılabilir bir klasöre **bütünüyle** çıkarılır (Godot projesi ilk çalıştırmada paket klasörüne içe aktarılır).
- **Çalıştırma** (paket kökünde; `<COMn>` ve `<Godot yolu>` yer tutucudur):

  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File .\calistir.ps1 -Sil -UcBoyutYok
  powershell -NoProfile -ExecutionPolicy Bypass -File .\calistir.ps1 -Sil -Godot '<Godot yolu>\Godot_v4.7.2-stable_win64.exe'
  powershell -NoProfile -ExecutionPolicy Bypass -File .\calistir.ps1 -Seri <COMn> -UcBoyutYok
  ```

  Sırasıyla: kartsız 3B'siz, kartsız 3B'li (varsayılan kademe `sade`: 1280x720 ve 30 FPS sınırı; `-Kademe tam` ile 1920x1080 ve 120 FPS sınırı), kartlı 3B'siz. Panelde **Başlat**'a basın; durdurmak için Ctrl-C. Varsayılan senaryolar kartsızda `sonar-havuz.toml`, kartlıda `sonar-havuz-hil.toml`'dur (`canli.ps1`in `gorev-acik-su-*` senaryolarından farklı); `-Senaryo`, `-TarayiciYok`, `-Seri` için [tools/paket/BENIOKU.txt](tools/paket/BENIOKU.txt). Kartlı kipte `-Seri` verilmezse tek bir ST-LINK portu aranır; birden çok varsa betik durur ve `-Seri` ister.
- Paketleme raporu: [docs/gorevler/inceleme/W5-paket-windows-rapor.md](docs/gorevler/inceleme/W5-paket-windows-rapor.md). Paket Windows'ta üretilmedi ve çalıştırılmadı.

### Sık karşılaşılan sorunlar

Betiklerin ve [docs/kilavuz/KULLANIM.md](docs/kilavuz/KULLANIM.md)'nin bildiği iletiler; "genel bilgi" işaretliler bu depoda denenmedi.

| Belirti | Neden ve çözüm |
|---|---|
| Betik çalıştırmanın devre dışı olduğunu söyleyen PowerShell hatası (genel bilgi) | Betikler imzasız. Komutları `powershell -NoProfile -ExecutionPolicy Bypass -File <betik>` biçiminde verin (yalnız o süreç için; [tools/canli.ps1](tools/canli.ps1) başlığı) |
| `canli.ps1: başlatılamadı; eksikler …` | Listelenen parça yok; altındaki komutu çalıştırın. Betik kendiliğinden derlemez |
| Yapılandırmada `vcpkg etkin değil (VCPKG_ROOT yok): sim/fizik atlandı`; derlemede `unknown target 'ida_sim'` (ikincisi genel bilgi) | O pencerede `VCPKG_ROOT` ayarlı değildi (Adım 3). Ayarlayın, `Remove-Item -Recurse -Force build\host-release` ile dizini silin (araç zinciri ilk yapılandırmada belirlenir; genel bilgi) ve Adım 4'ü yineleyin |
| `No CMAKE_C_COMPILER could be found` ya da `cl` tanınmıyor (genel bilgi) | MSVC ortamı bu pencereye aktarılmadı; Adım 3'ün bloğunu çalıştırın |
| MSVC `C2220` ("uyarı hata sayıldı") benzeri derleme hatası | `/W4 /WX` ([cmake/IdaAyarlar.cmake](cmake/IdaAyarlar.cmake)); CI `host-release`'i derler (yalnız derleme; 2026-12-01'de eklendi, ilk sonucu Actions'ta) ama derleyiciniz CI'dakinden farklı olabilir. Hatanın tam metnini bildirin. Geçici çıkış: CI'da doğrulanan ön ayar `cmake --preset host-debug` ve `cmake --build --preset host-debug --target ida_sim` (`canli.ps1` `build\host-debug` altındakini de bulur); 3B eklentisini yine Release olarak derleyin |
| `Godot 4.7.2 ikilisi yok: …` | Adım 6 ya da `$env:GODOT = '<yol>'`; 3B istemiyorsanız `-B3Yok` |
| `3B eklentisi derlenmemiş (viz\proje\bin\ida_viz.dll yok)` | Adım 7 (betiğin önerdiği `build\viz` komutu da aynı dosyayı üretir; ikisini birden derlemeyin) |
| 3B pencere açılmıyor ya da hemen kapanıyor | `canli.ps1: Godot günlüğü: <yol>` dosyasını bildirin. Görselleştirici Forward+ çiziciyi kullanır ([viz/proje/project.godot](viz/proje/project.godot)); dahili ekran kartında açılıp açılmayacağı denenmedi. `-B3Yok` ile paneller yine çalışır |
| 3B pencere açık ama sahne gelmiyor | Panelden **Başlat**'a basın (`--a3-bekle`; KULLANIM §7) |
| `sim A2 dinleyicisini açamadı; 3B pencere açılmayacak` | Başka bir `ida_sim` (önceki çalıştırmadan kalan dahil) A2'yi tutuyor ya da `-A2Port` meşgul; o sim'i kapatın (`Get-Process ida_sim`). Panel yine çalışır |
| `ida_sim açılışta sonlandı` ya da `60 s içinde panel adresini vermedi` | Çıkışta yazılan günlüğe bakın; panel portu (47100) başka süreçteyse `-A3Port 47101` verin |
| `ST-LINK sanal seri portu bulunamadı` | Kart açık ve ST-LINK portundan bağlı mı; Aygıt Yöneticisi'nde "Bağlantı Noktaları"nda port var mı; portu başka program tutuyor olabilir. Adı `ST-LINK` içermiyorsa portu `-Seri <COMn>` ile elle verin. Kart yoksa `-Sil` |
| Günlükte `seri_ac(<COMn>): CreateFile: hata <kod>` | Port açılamadı: 2 genellikle "port yok", 5 genellikle "başka bir program tutuyor" (genel Windows hata kodları). `SetCommState: hata <kod>` ise 3 000 000 baud kurulamadı; Windows'ta hiç denenmedi, çıktıyı bildirin |
| Panelde "Erişim reddedildi: Jeton geçersiz" | Jeton her başlatmada yenilenir; betiğin yazdığı son adresi açın |
| Windows Güvenlik Duvarı istemi (genel bilgi) | Sunucu yalnız `127.0.0.1`'e bağlanır, dışarıya açık değildir ([docs/sozlesmeler/A3-web.md](docs/sozlesmeler/A3-web.md) A3-K02). Bir istem çıkarsa hangi programın hangi bağlantı için sorduğunu bildirin |
| Boşluklu klasör yolu, Türkçe karakterli kullanıcı adı | `canli.ps1` argümanları tırnaklar, ama vcpkg, CMake, `ida_sim` ve Godot'nun böyle yollarla çalıştığı denenmedi. Depo ve vcpkg için kısa ASCII yol kullanın; Godot varsayılan yolu `%LOCALAPPDATA%` ve günlükler `%TEMP%` kullanıcı adını içerir: Godot'yu ASCII bir klasöre koyup `GODOT` verin |

### Hata olursa

Aşağıdakileri **metin olarak** (ekran görüntüsü yerine kopyala-yapıştır) geri bildirin:

1. Hangi adımda (bu bölümdeki adım ya da "Çalıştırma" kolu) ve çalıştırdığınız komutun kendisi.
2. Hatanın **tam metni**. Derlemede `cmake --preset …` çıktısının sonu ve Ninja'nın ilk `FAILED:` satırından sonraki çıktı.
3. Başlatıcı hatalarında: betiğin çıkışta yazdığı `--- ida_sim günlüğünün son satırları (<yol>) ---` bloğu (günlük geçici klasörde `ida_canli_sim.*.err` adıyla kalır) ve `canli.ps1: Godot günlüğü: <yol>` yazdıysa o dosya; ya da `canli.ps1: ida_sim beklenmedik biçimde sonlandı (çıkış kodu <n>)` satırı. Paket başlatıcısı sim günlüğünü hata iletisine ekler.
4. Kartlı koşuda `tools\canli.ps1 -SeriBul` çıktısı ve Aygıt Yöneticisi'ndeki ST-LINK portunun adı.
5. Panelde "Geçerlilik: geçersiz" varsa listelenen nedenler (`sim_gecikmesi`, `cagri_cakismasi`, …).
6. Sürümler:

   ```powershell
   $PSVersionTable.PSVersion
   [Environment]::OSVersion.VersionString
   cl 2>&1 | Select-Object -First 1
   cmake --version | Select-Object -First 1
   ninja --version
   git --version
   python --version
   node --version
   ```

## Çalışma yöntemi

Araştırma, bağımsız doğrulama, düzeltme belgesi, mimari ve uygulama sırasıyla ilerler. Araştırma ve uygulama işlerini yapay zeka agent'ları yürütür; kural, her çıktının yazandan farklı bir model tarafından denetlenmesidir (ertelenen kod incelemeleri `docs/gorevler/W5-ortak.md`'deki inceleme borcu listesindedir). Web araştırmasıyla kapanmayan sorular kart üzerinde ya da prototiple ölçülür. Ayrıntılar [AGENTS.md](AGENTS.md) dosyasında.

Yeni bir raporu doğrulatmak için:

```
tools/codex-dogrula.sh <rapor-no>
```
