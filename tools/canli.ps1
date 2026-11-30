# İDA canlı gösterim başlatıcısı (Windows): tek komutla sim + web paneli + 3B pencere (W5-canli-baslatici).
# `tools/canli.sh`'in Windows eşidir; Windows PowerShell 5.1 ve PowerShell 7 ile yazıldı. UYARI: bu betik bir
# Windows makinesinde HİÇ koşturulmadı (yalnız söz dizimi ve ön koşul hata yolları PowerShell 7 ile denendi);
# ilk deneme hedef makinede yapılacaktır.
#
#   tools\canli.ps1 [-Sil] [-Seri <aygıt>] [-Senaryo <dosya>] [-B3Yok] [-TarayiciYok]
#                   [-Kademe sade|tam] [-KayitDizini <dizin>] [-SonarYok]
#                   [-A3Port <n>] [-A2Port <n>] [-Cozunurluk <G>x<Y>]
#   tools\canli.ps1 -SeriBul          (ST-LINK sanal seri portunu bulup yazar, çıkar; aygıtı açmaz)
#   tools\canli.ps1 -Yardim
#
# Varsayılan: kartlı (HIL) çalışma, senaryo scenarios/gorev-acik-su-hil.toml; `-Sil` ile kartsız (SIL),
# senaryo scenarios/gorev-acik-su-sil.toml. `-Senaryo` yolu depo köküne göre görelidir; senaryonun
# `calistirma.kip` değeri seçilen kipe (kartlı/kartsız) uymalıdır (HIL eşi: *-hil.toml).
# `-B3Yok` = canli.sh'teki `--3b-yok` (PowerShell parametre adı rakamla başlayamaz).
#
# Başlatılanlar (hepsi bu betiğin çocuğudur):
#   1. ida_sim.exe --senaryo ... --sonar --a3-port 47100 --a3-kok web\dist --a3-bekle --a3-surekli
#                  [--seri COMn] [--a2-port 47210] [--kayit-dizini <dizin>]
#   2. paneller: varsayılan tarayıcıda sim'in yazdığı açılış adresi
#   3. Godot 3B penceresi (-B3Yok ile açılmaz): Godot --path viz\proje -- --a2-port 47210
# `--a3-bekle` gereği çalıştırma panelden `Başlat` ile başlar; 3B pencere de sim'in A2 yayını başlayınca bağlanır.
#
# Durdurma: terminalde Ctrl-C. Olay hem bu betiğe hem aynı konsoldaki sim'e ulaşır (viz\calistir.ps1 ile aynı
# kural: ida_sim.exe ilk olayda düzgün kapanır, ikinci olayda hemen çıkar; bu yüzden betik sim'e olayı kendisi
# yinelemez, yalnız kapanışı en çok 15 s bekler, süre dolarsa süreci sonlandırır). Betik kendi kararıyla
# (başlatma hatası) çıkarken sim'e TEK konsol olayı (Ctrl-C) gönderir. Godot penceresi için de en çok 3 s
# beklenir, sonra sonlandırılır. Yalnız bu betiğin başlattığı süreçlere dokunulur.
#
# 3B görünüm kademesi: Godot'ya komut satırından verilmez; kademe sim'in A2 yayınından (senaryonun
# `kalite.gorunum` alanı) gelir. `-Kademe` bu yüzden senaryonun geçici bir kopyasında `gorunum` satırını
# değiştirir (kopya senaryonun yanında `.canli-gecici-<pid>.toml` adıyla yazılır, çıkışta silinir).
#
# Ortam değişkenleri (viz\calistir.ps1 ile aynı):
#   GODOT            Godot 4.7.2 ikilisi (Godot_v4.7.2-stable_win64.exe). Verilmezse %IDA_CACHE% (yoksa
#                    %LOCALAPPDATA%\ida) altında godot\4.7.2\ denenir.
#   IDA_SIM          ida_sim.exe. Verilmezse <depo>\build\host-release, sonra host-debug altındaki denenir.
#   IDA_SERI_UC      kartın sanal seri portu (ör. COM5); verilmezse ST-LINK sanal COM portu aranır
#                    (Win32_PnPEntity adında "ST-Link" ve "(COMn)"; DOĞRULANMADI)
#   IDA_SIM_SECENEKLER  ida_sim'e ek seçenekler (boşlukla ayrılır; ör. "--csv kos.csv")
#
# Eksik bir ikili ya da derleme çıktısı varsa betik hepsini ve onları üreten komutu söyleyip çıkar; kendiliğinden
# derleme başlatmaz. Betik imzasız olduğundan ilk seferde
# `powershell -ExecutionPolicy Bypass -File tools\canli.ps1` gerekebilir.
[CmdletBinding()]
param(
    [string]$Senaryo = '',
    [switch]$Sil,
    [string]$Seri = '',
    [switch]$SeriBul,
    [switch]$B3Yok,
    [switch]$TarayiciYok,
    [switch]$SonarYok,
    [string]$KayitDizini = '',
    [ValidateSet('sade', 'tam')][string]$Kademe = '',
    [int]$A3Port = 47100,
    [int]$A2Port = 47210,
    [string]$Cozunurluk = '1920x1080',
    [switch]$Yardim
)

$ErrorActionPreference = 'Stop'

$Burada = Split-Path -Parent $MyInvocation.MyCommand.Path
$DepoKok = (Resolve-Path (Join-Path $Burada '..')).Path
$Proje = Join-Path $DepoKok 'viz\proje'

function Hata([string]$m, [int]$kod = 1) {
    [Console]::Error.WriteLine("canli.ps1: $m")
    exit $kod
}

# Argüman dizgesi: boşluk ya da tırnak içeren değerler çift tırnağa alınır.
function ArgDizgesi([string[]]$liste) {
    ($liste | ForEach-Object {
        if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ }
    }) -join ' '
}

# Günlük dosyasını, yazan süreç açıkken okur.
function Gunluk-Oku([string]$yol) {
    try {
        $fs = [IO.File]::Open($yol, 'Open', 'Read', 'ReadWrite')
        try { $sr = New-Object IO.StreamReader($fs); return $sr.ReadToEnd() } finally { $fs.Dispose() }
    } catch { return '' }
}

if ($Yardim) {
    $satirlar = Get-Content -LiteralPath $MyInvocation.MyCommand.Path
    foreach ($s in $satirlar) {
        if ($s -notmatch '^#') { break }
        Write-Host ($s -replace '^# ?', '')
    }
    exit 0
}

# ---------------------------------------------------------------------------------------- seçenekler
foreach ($p in @(@('-A3Port', $A3Port), @('-A2Port', $A2Port))) {
    if ($p[1] -lt 1024 -or $p[1] -gt 65535) { Hata "$($p[0]) 1024-65535 arasında olmalı: $($p[1])" 2 }
}
if (-not $B3Yok -and $A3Port -eq $A2Port) { Hata '-A3Port ile -A2Port aynı olamaz' 2 }
if ($Cozunurluk -notmatch '^\d+x\d+$') { Hata "-Cozunurluk <G>x<Y> biçiminde olmalı: $Cozunurluk" 2 }
if ($Sil -and $Seri) { Hata '-Sil (kartsız) ile -Seri birlikte verilmez' 2 }
if ($Kademe -and $B3Yok) {
    [Console]::Error.WriteLine('canli.ps1: uyarı: -B3Yok verildi; -Kademe etkisizdir')
    $Kademe = ''
}

# ------------------------------------------------------------------------------------ seri port bulma
# Aygıt AÇILMAZ; yalnız ad aranır. IDA_SERI_UC verilmişse o kullanılır (firmware/araclar/ortam.sh ile aynı).
function Seri-Adaylari {
    if ($env:IDA_SERI_UC) { return @($env:IDA_SERI_UC) }
    try {
        $bulunan = Get-CimInstance -ClassName Win32_PnPEntity -ErrorAction Stop |
            Where-Object { $_.Name -match 'ST-?Link' -and $_.Name -match '\((COM\d+)\)' }
        $adlar = @()
        foreach ($b in $bulunan) {
            if ($b.Name -match '\((COM\d+)\)') { $adlar += $Matches[1] }
        }
        return $adlar
    } catch { return @() }
}
if ($SeriBul) {
    $adaylar = @(Seri-Adaylari)
    if ($adaylar.Count -eq 0) { Hata 'ST-LINK sanal seri portu bulunamadı; kart bağlı ve açık mı? (IDA_SERI_UC ile elle verilebilir)' }
    $adaylar | ForEach-Object { Write-Host $_ }
    exit 0
}

# ----------------------------------------------------------------------------------------- senaryo
if (-not $Senaryo) {
    if ($Sil) { $Senaryo = 'scenarios/gorev-acik-su-sil.toml' } else { $Senaryo = 'scenarios/gorev-acik-su-hil.toml' }
}
$Senaryo = $Senaryo -replace '\\', '/'
$kokOn = ($DepoKok -replace '\\', '/').TrimEnd('/') + '/'
if ($Senaryo.StartsWith($kokOn, [StringComparison]::OrdinalIgnoreCase)) { $Senaryo = $Senaryo.Substring($kokOn.Length) }
$SenaryoYolu = Join-Path $DepoKok ($Senaryo -replace '/', '\')
if (-not (Test-Path -LiteralPath $SenaryoYolu -PathType Leaf)) {
    Hata "senaryo dosyası bulunamadı: $Senaryo (yol depo köküne göre göreli verilir)"
}
# calistirma.kip: yalnız [calistirma] tablosundan okunur (olaylardaki `kip = "AUTO"` karışmasın).
$Kip = ''
$tablo = ''
foreach ($satir in (Get-Content -LiteralPath $SenaryoYolu)) {
    if ($satir -match '^\[([^\]]+)\]') { $tablo = $Matches[1].Trim(); continue }
    if ($tablo -eq 'calistirma' -and $satir -match '^\s*kip\s*=\s*"([^"]*)"') { $Kip = $Matches[1]; break }
}
switch -Regex ($Kip) {
    '^sil$' {
        if (-not $Sil) { Hata "$Senaryo kartsız (calistirma.kip = `"sil`") bir senaryo; kartlı çalışma için HIL eşini verin (*-hil.toml) ya da -Sil kullanın" }
    }
    '^hil_(1x|bariyer)$' {
        if ($Sil) { Hata "$Senaryo kartlı (calistirma.kip = `"$Kip`") bir senaryo; -Sil için SIL eşini verin" }
    }
    default { [Console]::Error.WriteLine("canli.ps1: uyarı: $Senaryo için calistirma.kip okunamadı (`"$Kip`"); sim doğrulayacak") }
}

# --------------------------------------------------------------------------------------- ön koşullar
$Eksik = New-Object System.Collections.Generic.List[string]
function Eksik-Ekle([string]$ne, [string]$komut) { $Eksik.Add("  - $ne`r`n      $komut") }

$SimExe = $env:IDA_SIM
if (-not $SimExe) {
    foreach ($d in @('host-release', 'host-debug')) {
        $aday = Join-Path $DepoKok "build\$d\sim\sunucu\ida_sim.exe"
        if (Test-Path -LiteralPath $aday) { $SimExe = $aday; break }
    }
}
if (-not $SimExe -or -not (Test-Path -LiteralPath $SimExe)) {
    Eksik-Ekle 'ida_sim.exe yok (build\host-release ya da build\host-debug; IDA_SIM ile yol verilebilir)' `
        'cmake --preset host-release; cmake --build --preset host-release --target ida_sim   (MSVC geliştirici isteminde; VCPKG_ROOT gerekir; README "Derleme")'
}
if (-not (Test-Path -LiteralPath (Join-Path $DepoKok 'web\dist\index.html'))) {
    Eksik-Ekle 'web panelleri derlenmemiş (web\dist yok)' 'cd web; npm ci; npm run derle'
}
if ($env:GODOT) {
    $Godot = $env:GODOT
} else {
    if ($env:IDA_CACHE) { $Onbellek = $env:IDA_CACHE } else { $Onbellek = Join-Path $env:LOCALAPPDATA 'ida' }
    $Godot = Join-Path $Onbellek 'godot\4.7.2\Godot_v4.7.2-stable_win64.exe'
}
if (-not $B3Yok) {
    if (-not (Test-Path -LiteralPath $Godot -PathType Leaf)) {
        Eksik-Ekle "Godot 4.7.2 ikilisi yok: $Godot" 'GODOT ortam değişkeniyle yolu verin (viz\BENIOKU.md "Windows"); 3B olmadan açmak için -B3Yok'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $Proje 'bin\ida_viz.dll'))) {
        $DerlemeB = 'build\viz'
        if ($env:IDA_VIZ_DERLEME) { $DerlemeB = $env:IDA_VIZ_DERLEME }
        Eksik-Ekle '3B eklentisi derlenmemiş (viz\proje\bin\ida_viz.dll yok)' `
            "x64 Native Tools isteminde: cmake -S . -B $DerlemeB -G Ninja -DIDA_HEDEF=host -DCMAKE_BUILD_TYPE=Release -DIDA_VIZ=ON; cmake --build $DerlemeB --target ida_viz_eklenti"
    }
}
if (-not $Sil) {
    if (-not $Seri) {
        $adaylar = @(Seri-Adaylari)
        if ($adaylar.Count -gt 0) {
            $Seri = $adaylar[0]
            if ($adaylar.Count -gt 1) {
                Write-Host "canli.ps1: birden çok ST-LINK sanal portu var, ilki seçildi ($Seri); başkasını -Seri ile verin: $($adaylar -join ', ')"
            }
        }
    }
    if (-not $Seri) {
        Eksik-Ekle 'ST-LINK sanal seri portu bulunamadı' 'kartı USB ile bağlayıp açın ve yeniden deneyin (ya da -Seri COMn / IDA_SERI_UC); kartsız çalıştırmak için: tools\canli.ps1 -Sil'
    }
}
if ($Eksik.Count -gt 0) {
    [Console]::Error.WriteLine("canli.ps1: başlatılamadı; eksikler (komutlar depo kökünden çalıştırılır):`r`n" + ($Eksik -join "`r`n"))
    exit 1
}

# Godot projesi hiç içe aktarılmamışsa bir kez başsız içe aktarılır (viz\calistir.ps1 ile aynı; kısa iş).
if (-not $B3Yok -and -not (Test-Path -LiteralPath (Join-Path $Proje '.godot\extension_list.cfg'))) {
    Write-Host 'canli.ps1: Godot projesi ilk kez içe aktarılıyor'
    try {
        Start-Process -FilePath $Godot -ArgumentList (ArgDizgesi @('--headless', '--path', $Proje, '--import')) `
            -Wait -NoNewWindow | Out-Null
    } catch { }
}

# Konsol olayı için (viz\calistir.ps1 ile aynı tanım).
if (-not ('Ida.Konsol' -as [type])) {
    Add-Type -Namespace Ida -Name Konsol -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
public static extern bool GenerateConsoleCtrlEvent(uint olay, uint grup);
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
public static extern bool SetConsoleCtrlHandler(System.IntPtr isleyici, bool ekle);
'@
}

# Önceki çalıştırmalardan kalan (süreci ölmüş) geçici senaryo kopyaları.
foreach ($f in (Get-ChildItem -LiteralPath (Join-Path $DepoKok 'scenarios') -Filter '.canli-gecici-*.toml' -Force -ErrorAction SilentlyContinue)) {
    if ($f.Name -match '^\.canli-gecici-(\d+)\.toml$') {
        if (-not (Get-Process -Id ([int]$Matches[1]) -ErrorAction SilentlyContinue)) { Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue }
    }
}

# --------------------------------------------------------------------------------------------- sim
$Gunluk = [IO.Path]::Combine([IO.Path]::GetTempPath(), "ida_canli_sim.$([guid]::NewGuid().ToString('N')).err")
$Cikti = [IO.Path]::Combine([IO.Path]::GetTempPath(), "ida_canli_cikti.$([guid]::NewGuid().ToString('N')).out")   # açılış adresi (jeton) burada; çıkışta silinir
$GodotGunluk = [IO.Path]::Combine([IO.Path]::GetTempPath(), "ida_canli_godot.$([guid]::NewGuid().ToString('N')).out")
$GodotHata = [IO.Path]::Combine([IO.Path]::GetTempPath(), "ida_canli_godot.$([guid]::NewGuid().ToString('N')).err")

$SenaryoSim = $Senaryo
$Gecici = ''
if ($Kademe) {
    $geciciAd = ".canli-gecici-$PID.toml"
    $Gecici = Join-Path (Split-Path -Parent $SenaryoYolu) $geciciAd
    $sd = Split-Path -Parent ($Senaryo -replace '/', '\')
    if ($sd) { $SenaryoSim = ($sd -replace '\\', '/') + '/' + $geciciAd } else { $SenaryoSim = $geciciAd }
    $metin = [IO.File]::ReadAllText($SenaryoYolu)
    $yeni = [regex]::Replace($metin, '(?m)^(\s*gorunum\s*=\s*)"[a-z]+"', ('${1}"' + $Kademe + '"'))
    if ($yeni -eq $metin -and $metin -notmatch ('(?m)^\s*gorunum\s*=\s*"' + $Kademe + '"')) {
        Hata "$Senaryo içinde kalite.gorunum satırı yok; -Kademe yalnız bu satırı olan senaryolarla kullanılır"
    }
    [IO.File]::WriteAllText($Gecici, $yeni, (New-Object Text.UTF8Encoding($false)))
}

$simArg = @('--senaryo', $SenaryoSim, '--kok', $DepoKok, '--a3-port', "$A3Port", '--a3-kok', (Join-Path $DepoKok 'web\dist'),
    '--a3-bekle', '--a3-surekli', '--gunluk', '1')
if (-not $Sil) { $simArg += @('--seri', $Seri) }
if (-not $SonarYok) { $simArg += '--sonar' }
if (-not $B3Yok) { $simArg += @('--a2-port', "$A2Port") }
if ($KayitDizini) { $simArg += @('--kayit-dizini', $KayitDizini) }
if ($env:IDA_SIM_SECENEKLER) { $simArg += ($env:IDA_SIM_SECENEKLER -split '\s+' | Where-Object { $_ }) }

if ($Sil) { $KipYazi = 'kartsız (SIL)' } else { $KipYazi = "kartlı (HIL), seri aygıt $Seri" }
$kademeNot = ''
if ($Kademe) { $kademeNot = "; 3B kademesi $Kademe" }
Write-Host "canli.ps1: başlatılıyor: $KipYazi; senaryo $Senaryo$kademeNot"

$simSurec = $null
$godotSurec = $null
$olayGonder = $false     # true: betik kendi kararıyla çıkıyor; sim'e tek konsol olayı yollanır
try {
    $simSurec = Start-Process -FilePath $SimExe -ArgumentList (ArgDizgesi $simArg) -NoNewWindow -PassThru `
        -RedirectStandardError $Gunluk -RedirectStandardOutput $Cikti

    # Hazır olma: sim'in standart çıktısındaki açılış adresi (A3-K05); en çok 60 s.
    $adres = ''
    for ($i = 0; $i -lt 600; $i++) {
        $m = [regex]::Match((Gunluk-Oku $Cikti), '(?m)^(http://127\.0\.0\.1:\d+/#erisim=\S+)')
        if ($m.Success) { $adres = $m.Groups[1].Value; break }
        if ($simSurec.HasExited) { break }
        Start-Sleep -Milliseconds 100
    }
    if (-not $adres) {
        $olayGonder = -not $simSurec.HasExited
        if ($simSurec.HasExited) { [Console]::Error.WriteLine("canli.ps1: ida_sim açılışta sonlandı (çıkış kodu $($simSurec.ExitCode)); günlük aşağıda.") }
        else { [Console]::Error.WriteLine('canli.ps1: ida_sim 60 s içinde panel adresini vermedi; günlük aşağıda.') }
        exit 1
    }

    # 3B: A2 dinleyicisi (sim A2'yi A3'ten önce açar; günlükte görülür). Açılamadıysa panelle sürülür.
    $ucBAcik = $false
    if (-not $B3Yok) {
        for ($i = 0; $i -lt 50; $i++) {
            $g = Gunluk-Oku $Gunluk
            if ($g.Contains("A2 127.0.0.1:$A2Port adresinde dinliyor")) { $ucBAcik = $true; break }
            if ($g.Contains("A2'siz çalışılıyor") -or $g.Contains('dinleyici açılmadı')) { break }
            Start-Sleep -Milliseconds 100
        }
        if (-not $ucBAcik) {
            [Console]::Error.WriteLine('canli.ps1: uyarı: sim A2 dinleyicisini açamadı; 3B pencere açılmayacak (panel çalışır). Başka bir ida_sim A2''yi tutuyor olabilir')
            [Console]::Error.WriteLine("canli.ps1: (A2 sahipliği kullanıcı başına tektir); neden günlükte: $Gunluk")
        } else {
            $godotArg = @('--path', $Proje, '--resolution', $Cozunurluk, '--', '--a2-port', "$A2Port")
            $godotSurec = Start-Process -FilePath $Godot -ArgumentList (ArgDizgesi $godotArg) -NoNewWindow -PassThru `
                -RedirectStandardOutput $GodotGunluk -RedirectStandardError $GodotHata
        }
    }

    $tarayiciNot = ''
    if (-not $TarayiciYok) {
        try { Start-Process $adres } catch { [Console]::Error.WriteLine('canli.ps1: uyarı: tarayıcı açılamadı; adresi elle açın') }
    } else {
        $tarayiciNot = '  (tarayıcı açılmadı)'
    }

    Write-Host ''
    Write-Host "  Panel : $adres$tarayiciNot"
    if ($ucBAcik) { Write-Host '  3B    : pencere açıldı; panelden Başlat verince bağlanır' }
    elseif (-not $B3Yok) { Write-Host '  3B    : açılamadı (yukarıdaki uyarıya bakın)' }
    else { Write-Host '  3B    : kapalı (-B3Yok); panelden Başlat verince koşu başlar' }
    Write-Host '  Durdur: Ctrl-C'
    Write-Host ''

    # İzleme döngüsü: Ctrl-C bu betiği keser (finally çalışır) ve sim'e doğrudan ulaşır.
    $godotBildirildi = $false
    while (-not $simSurec.HasExited) {
        if ($godotSurec -and -not $godotBildirildi -and $godotSurec.HasExited) {
            $godotBildirildi = $true
            Write-Host "canli.ps1: 3B penceresi kapandı (çıkış kodu $($godotSurec.ExitCode)); sim ve panel çalışıyor, Ctrl-C ile durdurun"
        }
        Start-Sleep -Milliseconds 300
    }
    # --a3-surekli ile sim kendiliğinden bitmez; yalnız çökme ya da dışarıdan sinyal beklenir.
    [Console]::Error.WriteLine("canli.ps1: ida_sim beklenmedik biçimde sonlandı (çıkış kodu $($simSurec.ExitCode))")
    exit 1
} finally {
    if ($simSurec -and -not $simSurec.HasExited) {
        Write-Host 'canli.ps1: kapatılıyor (en çok ~15 s bekler)...'
        if ($olayGonder) {
            # Bu süreç olayı yoksayar (işleyici yok sayma bayrağı); Godot henüz başlamamıştır ya da kapanmıştır.
            [void][Ida.Konsol]::SetConsoleCtrlHandler([IntPtr]::Zero, $true)
            [void][Ida.Konsol]::GenerateConsoleCtrlEvent(0, 0)
        }
        if (-not $simSurec.WaitForExit(15000)) { try { $simSurec.Kill() } catch { } }
        [void][Ida.Konsol]::SetConsoleCtrlHandler([IntPtr]::Zero, $false)
    }
    if ($godotSurec -and -not $godotSurec.HasExited) {
        if (-not $godotSurec.WaitForExit(3000)) { try { $godotSurec.Kill() } catch { } }
    }
    if ($Gecici -and (Test-Path -LiteralPath $Gecici)) { Remove-Item -LiteralPath $Gecici -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $Cikti -Force -ErrorAction SilentlyContinue
    $g = Gunluk-Oku $Gunluk
    if ($g) {
        Write-Host "--- ida_sim günlüğünün son satırları ($Gunluk) ---"
        Write-Host (($g -split "`r?`n" | Select-Object -Last 40) -join "`n")
    }
    if ((Test-Path -LiteralPath $GodotGunluk) -or (Test-Path -LiteralPath $GodotHata)) {
        Write-Host "canli.ps1: Godot günlükleri: $GodotGunluk ; $GodotHata"
    }
}
