#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Senaryo,
    [switch]$Sil,
    [ValidatePattern('^COM[1-9][0-9]*$')][string]$Seri,
    [switch]$UcBoyutYok,
    [switch]$TarayiciYok,
    [ValidateSet('sade', 'tam')][string]$Kademe = 'sade',
    [string]$Godot = $env:GODOT
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$kok = $PSScriptRoot
$utf8 = [Text.UTF8Encoding]::new($false, $true)

function Dosya-Bul([string]$Yol, [string]$Yardim) {
    if (-not (Test-Path -LiteralPath $Yol -PathType Leaf)) { throw "$Yol bulunamadı. $Yardim" }
    return (Get-Item -LiteralPath $Yol).FullName
}

function Seri-Bul {
    try {
        $aygitlar = Get-CimInstance -ClassName Win32_PnPEntity -Filter "PNPClass = 'Ports' AND ConfigManagerErrorCode = 0"
    } catch {
        throw "Seri portlar okunamadı. Aygıt Yöneticisi'nden bakıp -Seri COMx verin. $($_.Exception.Message)"
    }
    $portlar = @(foreach ($aygit in $aygitlar) {
        if ($aygit.Name -match 'ST[ -]?LINK.*\((COM[1-9][0-9]*)\)') { $Matches[1] }
    })
    $portlar = @($portlar | Sort-Object -Unique)
    if ($portlar.Count -eq 1) { return $portlar[0] }
    if ($portlar.Count -gt 1) { throw "Birden çok ST-LINK seri portu bulundu ($($portlar -join ', ')). -Seri COMx ile seçin." }
    throw "ST-LINK sanal seri portu bulunamadı. ST-LINK kablosunu ve sürücüsünü denetleyin, -Seri COMx verin veya -Sil kullanın."
}

# Start-Process tek bir Windows komut satırı alır. Tırnaktan önceki ve sondaki ters eğik çizgileri kaçır.
function Arguman-Dizgesi([string[]]$Liste) {
    ($Liste | ForEach-Object {
        $deger = $_ -replace '(\\*)"', '$1$1\"'
        '"' + ($deger -replace '(\\+)$', '$1$1') + '"'
    }) -join ' '
}

function Gunluk-Oku([string]$Yol) {
    if (-not [IO.File]::Exists($Yol)) { return '' }
    $akis = [IO.File]::Open($Yol, 'Open', 'Read', 'ReadWrite')
    $okuyucu = [IO.StreamReader]::new($akis)
    try { return $okuyucu.ReadToEnd() } finally { $okuyucu.Dispose() }
}

function Surec-Kapat([Diagnostics.Process]$Surec, [int]$BekleMs) {
    if ($null -eq $Surec) { return }
    try {
        if (-not $Surec.WaitForExit($BekleMs)) {
            try { $Surec.Kill() } catch { if (-not $Surec.HasExited) { throw } }
            if (-not $Surec.WaitForExit(5000)) { throw "Süreç kapanmadı (PID $($Surec.Id))." }
        }
    } finally { $Surec.Dispose() }
}

if ($env:OS -ne 'Windows_NT') { throw 'Bu paket Windows x64 içindir.' }
if ($Sil -and $Seri) { throw '-Sil ile -Seri birlikte kullanılamaz.' }

$yenidenPaketle = 'ZIP dosyasını bütünüyle yeniden çıkarın veya paketi tools/paket.ps1 ile yeniden üretin.'
$simExe = Dosya-Bul (Join-Path $kok 'bin/ida_sim.exe') $yenidenPaketle
[void](Dosya-Bul (Join-Path $kok 'web/index.html') $yenidenPaketle)
if (-not $Senaryo) {
    if ($Sil) { $Senaryo = 'scenarios/sonar-havuz.toml' } else { $Senaryo = 'scenarios/sonar-havuz-hil.toml' }
} elseif (-not [IO.Path]::IsPathRooted($Senaryo) -and $Senaryo -notmatch '[/\\]') {
    $Senaryo = Join-Path 'scenarios' $Senaryo
}
if (-not [IO.Path]::IsPathRooted($Senaryo)) { $Senaryo = Join-Path $kok $Senaryo }
$Senaryo = Dosya-Bul $Senaryo 'Paket içinden veya mutlak yolla bir A5 .toml dosyası seçin.'
if ([IO.Path]::GetExtension($Senaryo) -ne '.toml') { throw '-Senaryo bir A5 .toml dosyası ister.' }
$senaryoMetni = [IO.File]::ReadAllText($Senaryo, $utf8)
$ornekKumesi = $senaryoMetni -cmatch '(?m)^\s*kume[ \t]*=[ \t]*["'']ornek["''][ \t]*(?:#.*)?\r?$'
if ($ornekKumesi -and -not $UcBoyutYok) {
    throw 'Bu senaryo, 3B dosyaları olmayan ornek varlık kümesini kullanıyor. -UcBoyutYok verin veya tam varlık içeren bir senaryo seçin.'
}

$viz = Join-Path $kok 'viz'
if (-not $UcBoyutYok) {
    if (-not $Godot) { throw 'Godot 4.7.2 Windows x64 ikilisinin yolunu -Godot ile veya GODOT ortam değişkeninde verin.' }
    $Godot = Dosya-Bul $Godot 'Godot 4.7.2 Windows x64 ikilisinin yolunu -Godot ile veya GODOT ortam değişkeninde verin.'
    # Resmi konsol sarmalayıcısı ayrı bir süreç açar. Gözetim için doğrudan GUI ikilisini başlat.
    if ($Godot -match '_console\.exe$') {
        $Godot = Dosya-Bul ($Godot -replace '_console\.exe$', '.exe') 'Aynı Godot arşivindeki GUI ikilisini kullanın.'
    }
    [void](Dosya-Bul (Join-Path $viz 'project.godot') $yenidenPaketle)
    [void](Dosya-Bul (Join-Path $viz 'bin/ida_viz.dll') $yenidenPaketle)
}
if (-not $Sil -and -not $Seri) { $Seri = Seri-Bul }

$gecici = Join-Path ([IO.Path]::GetTempPath()) "ida-paket-$([guid]::NewGuid().ToString('N'))"
$simCikti = Join-Path $gecici 'sim.out'
$simHata = Join-Path $gecici 'sim.err'
$geciciSenaryo = $null
$simSurec = $null
$godotSurec = $null
try {
    [void][IO.Directory]::CreateDirectory($gecici)
    if (-not $UcBoyutYok) {
        # A2 kademesi senaryodan gelir. Gerekiyorsa araç dosyasına göreli yolları koruyan bir kardeş kopya yaz.
        $kaliteBasligi = [regex]::Match($senaryoMetni, '(?m)^[ \t]*\[[ \t]*kalite[ \t]*\][ \t]*(?:#[^\r\n]*)?\r?$')
        if (-not $kaliteBasligi.Success) {
            throw '3B kademe seçimi için senaryoda [kalite] tablosu gerekli. Tabloyu ekleyin veya -UcBoyutYok verin.'
        }
        $baslangic = $kaliteBasligi.Index + $kaliteBasligi.Length
        $sonraki = [regex]::Match($senaryoMetni.Substring($baslangic), '(?m)^[ \t]*\[')
        $uzunluk = $senaryoMetni.Length - $baslangic
        if ($sonraki.Success) { $uzunluk = $sonraki.Index }
        $kalite = $senaryoMetni.Substring($baslangic, $uzunluk)
        $desen = [regex]::new('(?m)^(?<anahtar>[ \t]*gorunum[ \t]*=[ \t]*)["''](?<deger>sade|tam|kapali)["''](?=[ \t]*(?:#.*)?\r?$)')
        $gorunum = $desen.Match($kalite)
        $mevcutKademe = 'sade' # A5 şemasının varsayılanı
        if ($gorunum.Success) { $mevcutKademe = $gorunum.Groups['deger'].Value }
        if ($mevcutKademe -ne $Kademe) {
            if ($senaryoMetni.Contains('"""') -or $senaryoMetni.Contains("'''")) {
                throw 'Çok satırlı TOML dizgisi olan bir senaryoda başlatıcı kademe değiştiremez. [kalite] gorunum değerini dosyada belirtin.'
            }
            $yeniSatir = 'gorunum = "' + $Kademe.ToLowerInvariant() + '"'
            if ($gorunum.Success) {
                $kalite = $desen.Replace($kalite, $yeniSatir, 1)
            } else {
                $kalite = "`n$yeniSatir" + $kalite + "`n"
            }
            $yeniMetin = $senaryoMetni.Remove($baslangic, $uzunluk).Insert($baslangic, $kalite)
            $geciciSenaryo = Join-Path (Split-Path -Parent $Senaryo) ".ida-$([guid]::NewGuid().ToString('N')).toml"
            [IO.File]::WriteAllText($geciciSenaryo, $yeniMetin, $utf8)
        }

        $eklentiListesi = Join-Path $viz '.godot/extension_list.cfg'
        if (-not (Test-Path -LiteralPath $eklentiListesi -PathType Leaf)) {
            Write-Host 'Godot projesi ilk kez içe aktarılıyor.'
            $argumanlar = Arguman-Dizgesi @('--headless', '--path', $viz, '--import')
            $godotSurec = Start-Process -FilePath $Godot -WorkingDirectory $kok -ArgumentList $argumanlar -NoNewWindow -PassThru
            $sure = [Diagnostics.Stopwatch]::StartNew()
            while (-not $godotSurec.HasExited -and $sure.Elapsed.TotalSeconds -lt 180) { Start-Sleep -Milliseconds 200 }
            if (-not $godotSurec.HasExited -or $godotSurec.ExitCode -ne 0 -or
                -not (Test-Path -LiteralPath $eklentiListesi -PathType Leaf)) {
                throw 'Godot projesi içe aktarılamadı. Godot 4.7.2 x64 yolunu ve paket klasörünün yazılabilir olduğunu denetleyin.'
            }
            $godotSurec.Dispose()
            $godotSurec = $null
        }
    }

    $senaryoArg = $Senaryo
    if ($geciciSenaryo) { $senaryoArg = $geciciSenaryo }
    $onek = $kok.TrimEnd('\') + '\'
    if ($senaryoArg.StartsWith($onek, [StringComparison]::OrdinalIgnoreCase)) {
        $senaryoArg = $senaryoArg.Substring($onek.Length)
    }
    $simArg = @('--senaryo', $senaryoArg.Replace('\', '/'), '--kok', '.', '--gunluk', '1',
        '--a3-port', '47100', '--a3-kok', 'web', '--a3-bekle', '--a3-surekli')
    if ($Sil) { $simArg += @('--kip', 'sil', '--sil-hiz', '1') } else { $simArg += @('--seri', $Seri) }
    if (-not $ornekKumesi) { $simArg += '--sonar' } else { Write-Host 'ornek varlık kümesiyle sonar kapalı.' }
    if (-not $UcBoyutYok) { $simArg += @('--a2-port', '47210') }

    Write-Host "Senaryo: $([IO.Path]::GetFileName($Senaryo)). Durdurmak için Ctrl-C."
    # Sim terminali paylaşır: Ctrl-C doğrudan kendi kapanış işleyicisine ulaşır.
    $simSurec = Start-Process -FilePath $simExe -WorkingDirectory $kok -ArgumentList (Arguman-Dizgesi $simArg) `
        -NoNewWindow -PassThru -RedirectStandardOutput $simCikti -RedirectStandardError $simHata

    $adres = $null
    $a2Hazir = [bool]$UcBoyutYok
    $sure = [Diagnostics.Stopwatch]::StartNew()
    while (-not $simSurec.HasExited -and $sure.Elapsed.TotalSeconds -lt 60) {
        $ciktiMetni = Gunluk-Oku $simCikti
        if ($ciktiMetni -match '(?m)^http://127\.0\.0\.1:47100/#erisim=[0-9a-f]+(?=\r?$)') { $adres = $Matches[0] }
        if (-not $a2Hazir) {
            $hataMetni = Gunluk-Oku $simHata
            $a2Hazir = $hataMetni.Contains('A2 127.0.0.1:47210 adresinde dinliyor')
            if ($hataMetni.Contains("A2'siz çalışılıyor") -or $hataMetni.Contains('dinleyici açılmadı')) { break }
        }
        if ($adres -and $a2Hazir) { break }
        Start-Sleep -Milliseconds 100
    }
    if ($simSurec.HasExited -or -not $adres -or -not $a2Hazir) {
        throw "ida_sim gerekli A3/A2 dinleyicilerini açamadı.`n$(Gunluk-Oku $simHata)"
    }

    Write-Host "Panel: $adres"
    Write-Host 'Simülasyonu panelde Başlat ile başlatın.'
    if (-not $TarayiciYok) {
        try { Start-Process -FilePath $adres } catch { Write-Warning 'Tarayıcı açılamadı. Yukarıdaki adresi elle açın.' }
    }
    if (-not $UcBoyutYok) {
        if ($Kademe -eq 'sade') {
            $cozunurluk = '1280x720'
            $fps = '30'
        } else {
            $cozunurluk = '1920x1080'
            $fps = '120'
        }
        $argumanlar = Arguman-Dizgesi @('--path', $viz, '--resolution', $cozunurluk, '--', '--a2-port', '47210', "--max-fps=$fps")
        $godotSurec = Start-Process -FilePath $Godot -WorkingDirectory $kok -ArgumentList $argumanlar -NoNewWindow -PassThru
    }

    while (-not $simSurec.HasExited) {
        if ($null -ne $godotSurec -and $godotSurec.HasExited) {
            if ($godotSurec.ExitCode -ne 0) { throw "Godot hata ile kapandı (kod $($godotSurec.ExitCode))." }
            $godotSurec.Dispose()
            $godotSurec = $null
            Write-Host '3B pencere kapandı. Panel ve simülatör Ctrl-C gelene kadar açık kalır.'
        }
        Start-Sleep -Milliseconds 200
    }
    if ($simSurec.ExitCode -notin @(0, 5)) { throw "ida_sim kapanış kodu $($simSurec.ExitCode).`n$(Gunluk-Oku $simHata)" }
} finally {
    try {
        Surec-Kapat $godotSurec 0
    } finally {
        try {
            # Konsol olayını yeniden gönderme. Aynı konsoldaki başka süreçleri etkileme.
            Surec-Kapat $simSurec 10000
        } finally {
            if ($geciciSenaryo) { [IO.File]::Delete($geciciSenaryo) }
            if ([IO.Directory]::Exists($gecici)) { [IO.Directory]::Delete($gecici, $true) }
        }
    }
}
