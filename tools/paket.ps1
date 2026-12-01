#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$DerlemeDizini = 'build/host-release',
    [string]$CiktiDizini = 'out'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
trap {
    [Console]::Error.WriteLine("paket.ps1: $($_.Exception.Message)")
    exit 1
}

$depo = Split-Path -Parent $PSScriptRoot
$utf8 = [Text.UTF8Encoding]::new($false, $true)

function Depo-Yolu([string]$Yol) {
    if (-not [IO.Path]::IsPathRooted($Yol)) { $Yol = Join-Path $depo $Yol }
    return [IO.Path]::GetFullPath($Yol)
}

function Girdi-Dosyasi([string]$Yol, [string]$Komut) {
    if (-not (Test-Path -LiteralPath $Yol -PathType Leaf) -or (Get-Item -LiteralPath $Yol).Length -eq 0) {
        throw "Girdi eksik veya boş: $Yol. $Komut"
    }
}

function X64-Dosyasi([string]$Yol) {
    $okuyucu = [IO.BinaryReader]::new([IO.File]::OpenRead($Yol))
    try {
        $akis = $okuyucu.BaseStream
        if ($akis.Length -ge 64 -and $okuyucu.ReadUInt16() -eq 0x5A4D) {
            $akis.Position = 60
            $pe = $okuyucu.ReadUInt32()
            if ($pe -le ($akis.Length - 6)) {
                $akis.Position = $pe
                if ($okuyucu.ReadUInt32() -eq 0x4550 -and $okuyucu.ReadUInt16() -eq 0x8664) { return }
            }
        }
        throw "Windows x64 ikilisi bekleniyordu: $Yol"
    } finally {
        $okuyucu.Dispose()
    }
}

function Agac-Kopyala([string]$Kaynak, [string]$Hedef) {
    [void][IO.Directory]::CreateDirectory($Hedef)
    foreach ($oge in Get-ChildItem -LiteralPath $Kaynak -Force) {
        if ($oge.Name -in @('.DS_Store', 'Thumbs.db', 'Desktop.ini')) { continue }
        if ($oge.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Bağlantı yerine paket girdisinin gerçek dosyası gerekli: $($oge.FullName)"
        }
        $hedefYol = Join-Path $Hedef $oge.Name
        if ($oge.PSIsContainer) {
            Agac-Kopyala $oge.FullName $hedefYol
        } else {
            [IO.File]::Copy($oge.FullName, $hedefYol)
        }
    }
}

if ($env:OS -ne 'Windows_NT') { throw 'Windows x64 Release çıktılarını Windows PowerShell ile paketleyin.' }

$derleme = Depo-Yolu $DerlemeDizini
$cikti = Depo-Yolu $CiktiDizini
$configure = 'cmake --preset host-release -DIDA_VIZ=ON'
if ($derleme -ne (Depo-Yolu 'build/host-release')) {
    $configure += " -B '$($DerlemeDizini.Replace("'", "''"))'"
}
$build = "cmake --build '$($DerlemeDizini.Replace("'", "''"))' --config Release --target ida_sim ida_sil ida_viz_eklenti"
$derleKomutu = "Depo kökünde x64 Native Tools ortamında VCPKG_ROOT ayarlıyken çalıştırın: $configure; $build"
$webKomutu = 'Depo kökünde çalıştırın: npm --prefix web ci; npm --prefix web run derle'
$kaynakKomutu = 'Aynı depo sürümünün eksiksiz çalışma ağacını hazırlayın.'

$cache = Join-Path $derleme 'CMakeCache.txt'
Girdi-Dosyasi $cache $derleKomutu
$ayar = @{}
foreach ($satir in Get-Content -LiteralPath $cache -Encoding UTF8) {
    if ($satir -match '^([^#/:=][^:=]*):[^=]+=(.*)$') { $ayar[$Matches[1]] = $Matches[2] }
}

$altDizin = ''
if ('Release' -in ($ayar['CMAKE_CONFIGURATION_TYPES'] -split ';')) {
    $altDizin = 'Release/'
} elseif ($ayar['CMAKE_BUILD_TYPE'] -ne 'Release') {
    throw "Release CMake derlemesi gerekli. $derleKomutu"
}
if ($ayar['IDA_SANITIZER'] -in @('ON', 'TRUE', '1')) {
    throw "Paket için sanitizer kapalı bir Release derlemesi gerekli. $derleKomutu -DIDA_SANITIZER=OFF ile yapılandırın."
}
if ($ayar['IDA_VIZ'] -notin @('ON', 'TRUE', 'YES', 'Y', '1')) {
    throw "Paket için IDA_VIZ açık bir Release derlemesi gerekli. $derleKomutu"
}

$sim = Join-Path $derleme "sim/sunucu/${altDizin}ida_sim.exe"
$sil = Join-Path $derleme "sim/sil/${altDizin}ida_sil.exe"
$proje = Join-Path $depo 'viz/proje'
$eklenti = Join-Path $proje 'bin/ida_viz.dll'
foreach ($ikili in @($sim, $sil, $eklenti)) {
    Girdi-Dosyasi $ikili $derleKomutu
    X64-Dosyasi $ikili
}

$web = Join-Path $depo 'web/dist'
Girdi-Dosyasi (Join-Path $web 'index.html') $webKomutu
Girdi-Dosyasi (Join-Path $web 'panel/varlik/tema.css') $webKomutu
$webModulleri = @()
foreach ($panel in @('index', 'durum', 'grafik', 'harita', 'sonar', 'atis', 'emniyet', 'senaryo', 'ariza')) {
    $modul = Join-Path $web "panel/$panel.js"
    Girdi-Dosyasi $modul $webKomutu
    $webModulleri += $modul
    if ($panel -ne 'index') { Girdi-Dosyasi (Join-Path $web "panel/$panel.html") $webKomutu }
}
$parcaDizini = Join-Path $web 'panel/parca'
if (-not (Test-Path -LiteralPath $parcaDizini -PathType Container) -or
    -not (Get-ChildItem -LiteralPath $parcaDizini -File -Filter '*.js' | Select-Object -First 1)) {
    throw "Web modülleri eksik: $parcaDizini. $webKomutu"
}
$webModulleri += @(Get-ChildItem -LiteralPath $parcaDizini -File -Filter '*.js' | ForEach-Object FullName)
foreach ($modul in $webModulleri) {
    Girdi-Dosyasi $modul $webKomutu
    $javascript = [IO.File]::ReadAllText($modul, $utf8)
    foreach ($parca in [regex]::Matches($javascript, '["''](\./(?:parca/)?chunk-[A-Za-z0-9]+\.js)["'']')) {
        Girdi-Dosyasi (Join-Path (Split-Path -Parent $modul) $parca.Groups[1].Value) $webKomutu
    }
}

$vizDosyalari = @('project.godot', 'ana.tscn', 'ida_viz.gdextension', 'ida_viz.gdextension.uid')
$vizDizinleri = @('betikler', 'golgelendiriciler')
foreach ($ad in $vizDosyalari) { Girdi-Dosyasi (Join-Path $proje $ad) $kaynakKomutu }
foreach ($ad in $vizDizinleri) {
    $girdi = Join-Path $proje $ad
    if (-not (Test-Path -LiteralPath $girdi -PathType Container)) { throw "Girdi eksik: $girdi. $kaynakKomutu" }
}
foreach ($ad in @('ana', 'gltf_indeks', 'gorsel_ortak', 'gostergeler', 'hud', 'operator_kamerasi', 'su', 'varlik_yukleyici')) {
    Girdi-Dosyasi (Join-Path $proje "betikler/$ad.gd") $kaynakKomutu
}
foreach ($ad in @('dalga.gdshaderinc', 'gok.gdshader', 'su_alt.gdshader', 'su_alti_son.gdshader', 'su_ust_sade.gdshader', 'su_ust_tam.gdshader')) {
    Girdi-Dosyasi (Join-Path $proje "golgelendiriciler/$ad") $kaynakKomutu
}

$senaryolar = Join-Path $depo 'scenarios'
$varliklar = Join-Path $depo 'assets'
foreach ($dizin in @($web, $proje, $senaryolar, $varliklar)) {
    $taban = [IO.Path]::GetFullPath($dizin).TrimEnd('\') + '\'
    if (($cikti.TrimEnd('\') + '\').StartsWith($taban, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Paket çıktısı bir girdi ağacının içinde olamaz. -CiktiDizini için başka bir dizin seçin: $cikti"
    }
}
foreach ($ad in @('ida0.toml', 'sonar-havuz.toml', 'sema/a5.schema.json')) {
    Girdi-Dosyasi (Join-Path $senaryolar $ad) $kaynakKomutu
}
foreach ($ad in @('havuz', 'acik_su', 'acik_su_sonar', 'ornek')) {
    Girdi-Dosyasi (Join-Path $varliklar "$ad/manifest.json") $kaynakKomutu
}
foreach ($kume in Get-ChildItem -LiteralPath $varliklar -Directory) {
    # ornek, ikili dosya içermeyen uygunluk örneğidir (assets/BENIOKU.md).
    if ($kume.Name -eq 'ornek') { continue }
    $manifest = Join-Path $kume.FullName 'manifest.json'
    Girdi-Dosyasi $manifest $kaynakKomutu
    $icerik = [IO.File]::ReadAllText($manifest, $utf8) | ConvertFrom-Json
    foreach ($varlik in $icerik.varliklar) {
        $dosya = Join-Path $kume.FullName $varlik.dosya
        Girdi-Dosyasi $dosya $kaynakKomutu
        if ((Get-FileHash -LiteralPath $dosya -Algorithm SHA256).Hash -ne $varlik.sha256) {
            throw "Varlık özeti A7 manifestiyle uyuşmuyor: $dosya. $kaynakKomutu"
        }
    }
}

$paketKaynak = Join-Path $PSScriptRoot 'paket'
foreach ($ad in @('calistir.ps1', 'BENIOKU.txt')) {
    Girdi-Dosyasi (Join-Path $paketKaynak $ad) $kaynakKomutu
}

# Statik vcpkg üçlülerinde app-local DLL'leri arama. Diğer üçlülerde PE içe aktarımlarını izle.
$triplet = $ayar['VCPKG_TARGET_TRIPLET']
$dll = @{}
if ($triplet -notin @('x64-windows-static', 'x64-windows-static-md')) {
    $dumpbin = $null
    if ($ayar['CMAKE_LINKER']) {
        $aday = Join-Path (Split-Path -Parent $ayar['CMAKE_LINKER']) 'dumpbin.exe'
        if (Test-Path -LiteralPath $aday -PathType Leaf) { $dumpbin = $aday }
    }
    if (-not $dumpbin) {
        $komut = Get-Command dumpbin.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $komut) { throw 'DLL bağımlılıklarını okumak için paketi Visual Studio x64 Native Tools ortamında üretin (dumpbin.exe).' }
        $dumpbin = $komut.Source
    }
    $kurulum = $ayar['VCPKG_INSTALLED_DIR']
    if (-not $kurulum) { $kurulum = $ayar['_VCPKG_INSTALLED_DIR'] }
    if (-not $kurulum) { $kurulum = 'vcpkg_installed' }
    if (-not [IO.Path]::IsPathRooted($kurulum)) { $kurulum = Join-Path $derleme $kurulum }
    $arama = @((Split-Path -Parent $sim), (Split-Path -Parent $sil))
    if ($triplet) { $arama += Join-Path $kurulum "$triplet/bin" }

    $kuyruk = [Collections.Generic.Queue[string]]::new()
    $kuyruk.Enqueue($sim)
    $kuyruk.Enqueue($sil)
    while ($kuyruk.Count -gt 0) {
        $ikili = $kuyruk.Dequeue()
        $bagimliliklar = & $dumpbin /nologo /dependents $ikili
        if ($LASTEXITCODE -ne 0) { throw "DLL bağımlılıkları okunamadı: $ikili. $derleKomutu" }
        foreach ($satir in $bagimliliklar) {
            if ($satir -notmatch '^\s+([\w.+-]+\.dll)\s*$') { continue }
            $ad = $Matches[1]
            if ($dll.ContainsKey($ad) -or $ad -match '^(api-ms-|ext-ms-|msvcp14|vcruntime14|concrt14|vcomp14)') { continue }
            $kaynak = $null
            foreach ($dizin in $arama) {
                $aday = Join-Path $dizin $ad
                if (Test-Path -LiteralPath $aday -PathType Leaf) { $kaynak = $aday; break }
            }
            if ($kaynak) {
                Girdi-Dosyasi $kaynak $derleKomutu
                X64-Dosyasi $kaynak
                $dll[$ad] = $kaynak
                $kuyruk.Enqueue($kaynak)
            } elseif (-not (Test-Path -LiteralPath (Join-Path ([Environment]::SystemDirectory) $ad) -PathType Leaf)) {
                throw "Gerekli Release DLL'i bulunamadı: $ad ($ikili). $derleKomutu"
            }
        }
    }
}

# Kartlı varsayılan, tam A7 kümesi bulunan sonar örneğinin HIL 1x eşidir.
$hil = [IO.File]::ReadAllText((Join-Path $senaryolar 'sonar-havuz.toml'), $utf8)
$kipDeseni = '(?m)^(\[calistirma\][ \t]*\r?\n)kip = "sil"(?=\r?$)'
$hizDeseni = '(?m)^sil_azami_hiz = true\r?\n'
$adDeseni = '(?m)^ad = "sonar-havuz"(?=\r?$)'
foreach ($desen in @($kipDeseni, $hizDeseni, $adDeseni)) {
    if ([regex]::Matches($hil, $desen).Count -ne 1) {
        throw 'sonar-havuz.toml değişmiş. Paket için HIL 1x eşini üreten kuralı güncelleyin.'
    }
}
$hil = $hil -creplace $kipDeseni, '${1}kip = "hil_1x"' -creplace $hizDeseni, '' -creplace $adDeseni, 'ad = "sonar-havuz-hil"'

$ad = 'ida-windows-x64'
$paket = Join-Path $cikti $ad
$zip = Join-Path $cikti "$ad.zip"
if ((Test-Path -LiteralPath $paket) -or (Test-Path -LiteralPath $zip)) {
    throw "Çıktı zaten var: $paket veya $zip. Yeni bir -CiktiDizini belirtin."
}

$gecici = Join-Path $cikti ".$ad-$([guid]::NewGuid().ToString('N'))"
$hazir = Join-Path $gecici $ad
$geciciZip = Join-Path $gecici "$ad.zip"
$klasorTasindi = $false
$zipTasindi = $false
try {
    $bin = Join-Path $hazir 'bin'
    [void][IO.Directory]::CreateDirectory($bin)
    foreach ($ikili in @($sim, $sil) + @($dll.Values)) {
        [IO.File]::Copy($ikili, (Join-Path $bin ([IO.Path]::GetFileName($ikili))))
    }
    Agac-Kopyala $web (Join-Path $hazir 'web')
    Agac-Kopyala $senaryolar (Join-Path $hazir 'scenarios')
    Agac-Kopyala $varliklar (Join-Path $hazir 'assets')
    $hilYolu = Join-Path $hazir 'scenarios/sonar-havuz-hil.toml'
    if (Test-Path -LiteralPath $hilYolu) { throw 'sonar-havuz-hil.toml zaten var. Paket için HIL 1x üretim kuralını güncelleyin.' }
    [IO.File]::WriteAllText($hilYolu, $hil, $utf8)
    $viz = Join-Path $hazir 'viz'
    [void][IO.Directory]::CreateDirectory((Join-Path $viz 'bin'))
    [IO.File]::Copy($eklenti, (Join-Path $viz 'bin/ida_viz.dll'))
    foreach ($ad in $vizDosyalari) { [IO.File]::Copy((Join-Path $proje $ad), (Join-Path $viz $ad)) }
    foreach ($ad in $vizDizinleri) { Agac-Kopyala (Join-Path $proje $ad) (Join-Path $viz $ad) }
    foreach ($ad in @('calistir.ps1', 'BENIOKU.txt')) {
        [IO.File]::Copy((Join-Path $paketKaynak $ad), (Join-Path $hazir $ad))
    }

    $satirlar = foreach ($dosya in Get-ChildItem -LiteralPath $hazir -File -Force -Recurse | Sort-Object FullName) {
        $goreli = $dosya.FullName.Substring($hazir.Length + 1).Replace('\', '/')
        $ozet = (Get-FileHash -LiteralPath $dosya.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        "$ozet  $goreli"
    }
    [IO.File]::WriteAllLines((Join-Path $hazir 'manifest.txt'), [string[]]$satirlar, $utf8)
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory($hazir, $geciciZip, [IO.Compression.CompressionLevel]::Optimal, $true)
    [IO.Directory]::Move($hazir, $paket)
    $klasorTasindi = $true
    [IO.File]::Move($geciciZip, $zip)
    $zipTasindi = $true
    Write-Host "Klasör: $paket"
    Write-Host "ZIP: $zip"
} finally {
    if ($klasorTasindi -and -not $zipTasindi) { Remove-Item -LiteralPath $paket -Recurse -Force }
    if (Test-Path -LiteralPath $gecici) { Remove-Item -LiteralPath $gecici -Recurse -Force }
}
exit 0
