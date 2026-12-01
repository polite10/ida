# W5 Windows x64 taşınabilir paket

`tools/paket.ps1` mevcut bir Windows Release derlemesinden taşınabilir klasörü ve ZIP dosyasını üretir. Varsayılan derleme dizini `build/host-release`, çıktı dizini `out/` olur. İkisi de parametreyle değiştirilebilir. Betik, eksik derleme girdileri için yeniden üretim komutunu gösterir ve var olan paketin üzerine yazmaz. CMake kurulum kuralına ihtiyaç duymaz. [Paketleme betiği](../../../tools/paket.ps1)

## Paket düzeni

```text
ida-windows-x64/
  bin/           ida_sim.exe, ida_sil.exe ve gereken Release vcpkg DLL'leri
  web/           web/dist içeriği
  viz/           Godot projesi ve bin/ida_viz.dll
  scenarios/     A5 senaryoları, araç tanımı ve paket için üretilen HIL örneği
  assets/        A7 manifestleri ve varlık dosyaları
  calistir.ps1   PowerShell başlatıcısı
  BENIOKU.txt    Türkçe kısa kullanım belgesi
  manifest.txt   Paket içi göreli yollar ve SHA-256 özetleri
```

Manifest, kendisi hariç klasördeki bütün dosyaları listeler. ZIP aynı kök klasörü içerir. Godot 4.7.2 x64 ayrı hazırlanır. Kart yazılımı ve Godot önbelleği dağıtımın dışındadır. [Paketleme betiği](../../../tools/paket.ps1) · [Görselleştirici derleme kuralları](../../../viz/CMakeLists.txt)

## Varsayımlar ve davranış

- Betik `CMakeCache.txt` içinden Release yapılandırmasını ve vcpkg üçlüsünü okur. `x64-windows-static` ve `x64-windows-static-md` için vcpkg DLL araması yapmaz. Diğer üçlülerde MSVC `dumpbin /dependents` ile EXE'lerin doğrudan ve geçişli içe aktarımlarını okur. DLL'leri önce EXE dizinlerinde, ardından vcpkg'nin ilgili üçlüsünün Release `bin/` dizininde arar. Windows sistem DLL'lerini sistem sağlar. Hedef makinede Microsoft Visual C++ 2015–2022 Redistributable (x64) kurulu olmalıdır. GDExtension, deponun MSVC ayarıyla statik CRT kullanır. [Paketleme betiği](../../../tools/paket.ps1) · [Görselleştirici derleme kuralları](../../../viz/CMakeLists.txt)
- Başlatıcı A3 panelini `--a3-port 47100 --a3-kok web --a3-bekle --a3-surekli` ile açar. Açılış adresini erişim jetonuyla birlikte `ida_sim` çıktısından alır. `-TarayiciYok` ile adres terminalde gösterilir. `-UcBoyutYok` verilince A2 ve Godot başlatılmaz. Ctrl-C'de simülatörün konsol işleyicisi için 10 saniye beklenir ve gerekirse yalnız betiğin izlediği simülatör ve Godot süreçleri sonlandırılır. Tarayıcı sekmesi açık kalır. [Başlatıcı](../../../tools/paket/calistir.ps1) · [Sim sunucusu](../../../sim/sunucu/BENIOKU.md) · [Depo içi Windows başlatıcısı](../../../viz/calistir.ps1)
- Varsayılan kartsız senaryo `sonar-havuz.toml` olur. Kartlı varsayılan için paketleme sırasında aynı örnekten `sonar-havuz-hil.toml` üretilir. Üretim, senaryo adını ve çalışma kipini değiştirip SIL'e özgü azami hız ayarını kaldırır. Bu örnekler, eksiksiz `havuz` varlık kümesiyle `--sonar` ve istenirse A2 kullanır. `ornek` kümesi ikili 3B dosyaları olmayan bir uygunluk örneğidir. Bu kümeye bağlı mevcut senaryolar için `-UcBoyutYok` gerekir ve başlatıcı onları sonarsız açar. Sonar seçimi süreç başında yapılır. [Sonar örneği](../../../scenarios/sonar-havuz.toml) · [Varlıklar](../../../assets/BENIOKU.md) · [Sim sunucusu](../../../sim/sunucu/BENIOKU.md)
- `-Sil` süreç içi kartsız koşucuyu kullanır ve başlangıç hızını `--sil-hiz 1` ile ayarlar. Kartlı kip `--seri COMx` ile başlar. `-Seri` yoksa başlatıcı Windows'ta adı ST-LINK ile eşleşen tek etkin sanal seri portu arar. Seçilen A5 dosyasının çalışma kipi, istenen SIL veya HIL kipiyle uyumlu olmalıdır. [Başlatıcı](../../../tools/paket/calistir.ps1) · [Sim sunucusu](../../../sim/sunucu/BENIOKU.md)
- Varsayılan `sade` 1280×720 ve 30 FPS sınırı, `tam` 1920×1080 ve 120 FPS sınırı kullanır. Başlangıçta `-Kademe` senaryonun `kalite.gorunum` değerinden farklıysa başlatıcı, araç dosyasına göreli yolları korumak için senaryonun yanında geçici bir kopya kullanır ve kapanışta temizler. 3B için olağan `[kalite]` tablosu ve ilk Godot içe aktarımı için yazılabilir paket dizini gerekir. Panelden sonradan yüklenen senaryolar kendi A2 kademeleriyle açılır. Godot'nun pencere ve FPS ayarı süreç boyunca korunur. [Başlatıcı](../../../tools/paket/calistir.ps1) · [Görselleştirici](../../../viz/BENIOKU.md)

## Paket hazırlama ve hedef makinede başlatma

Windows x64 Native Tools ortamında `VCPKG_ROOT` ayarlanmış olmalıdır. Depo kökünde Release hedeflerini ve web çıktısını hazırlayın, ardından paketi üretin. Mevcut ve güncel çıktılarla doğrudan son komutu çalıştırabilirsiniz. [CMake ön ayarları](../../../CMakePresets.json) · [Web derlemesi](../../../web/BENIOKU.md)

```powershell
cmake --preset host-release -DIDA_VIZ=ON
cmake --build --preset host-release --target ida_sim ida_sil ida_viz_eklenti
npm --prefix web ci
npm --prefix web run derle
.\tools\paket.ps1 -DerlemeDizini 'build/host-release' -CiktiDizini 'out'
```

CI'a paket adımı eklenecekse, aynı Windows işinde bu üç CMake hedefi ve web çıktısı hazır olduktan sonra kullanılacak komut `./tools/paket.ps1 -DerlemeDizini build/host-release -CiktiDizini out` olur. Yayımlanacak dosya `out/ida-windows-x64.zip` olur. [Windows derleme iş akışı](../../../.github/workflows/derleme.yml) · [Görselleştirici iş akışı](../../../.github/workflows/viz-windows.yml)

Hedef makinede ZIP'i yazılabilir bir klasöre çıkarın. Paket kökünde aşağıdaki komutlardan birini verin ve panelde **Başlat**'a basın. `COM5` yerine kartın portunu yazın. `-Seri` atlanırsa otomatik arama yapılır.

```powershell
.\calistir.ps1 -Sil -UcBoyutYok
.\calistir.ps1 -Sil -Godot 'C:\Godot\Godot_v4.7.2-stable_win64.exe'
$env:GODOT = 'C:\Godot\Godot_v4.7.2-stable_win64.exe'
.\calistir.ps1 -Seri COM5
.\calistir.ps1 -Sil -Senaryo sonar-havuz.toml -Kademe tam -TarayiciYok
```

Windows PowerShell yürütme ilkesi yerel betiği engellerse, kendi ürettiğiniz paketi `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\calistir.ps1 -Sil -UcBoyutYok` ile o süreç için açabilirsiniz. [Depo içi Windows başlatıcısının kullanım belgesi](../../../viz/BENIOKU.md)

## Doğrulama durumu

**Windows'ta doğrulanmadı.** macOS üzerinde kaynaklar ve komut satırı seçenekleri statik olarak karşılaştırıldı. Paketleme ve başlatma betikleri çalıştırılmadı, ZIP üretilmedi ve K35 uyarınca test yazılmadı veya koşturulmadı. Windows PowerShell 5.1 ve 7 uyumluluğu, temiz hedef makinedeki DLL yüklemesi, ST-LINK algılama, kartlı örnek, Godot içe aktarımı ve Ctrl-C kapanışı saha koşusunda doğrulanmayı bekliyor. Hedef bilgisayarın 3B performansı ölçülmedi.
