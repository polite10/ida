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
        '"' + ($deger -replace '(\\+)\z', '$1$1') + '"'
    }) -join ' '
}

function Gunluk-Oku([string]$Yol) {
    if (-not [IO.File]::Exists($Yol)) { return '' }
    $akis = [IO.File]::Open($Yol, 'Open', 'Read', 'ReadWrite')
    try {
        $okuyucu = [IO.StreamReader]::new($akis, [Text.UTF8Encoding]::new($false))
        try { return $okuyucu.ReadToEnd() } finally { $okuyucu.Dispose() }
    } finally { $akis.Dispose() }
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
if ([IO.Path]::GetExtension($Senaryo) -cne '.toml') { throw '-Senaryo bir A5 .toml dosyası ister.' }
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

# Sim aynı konsolda, Ctrl-C almayan ayrı bir süreç grubunda çalışır. Grup kimliği sim'in PID'sidir.
if (-not ('Ida.SimKonsol' -as [type])) {
    Add-Type -Namespace Ida -Name SimKonsol -UsingNamespace System.ComponentModel,System.Diagnostics,System.IO,System.Runtime.InteropServices,System.Text,Microsoft.Win32.SafeHandles -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)]
private struct Guvenlik {
    public int Boyut;
    public IntPtr Tanim;
    public bool Devral;
}

[StructLayout(LayoutKind.Sequential)]
private struct Baslangic {
    public int Boyut;
    public IntPtr Ayrilmis, Masaustu, Baslik;
    public int X, Y, Genislik, Yukseklik, Sutun, Satir, Dolgu, Bayrak;
    public short Pencere, AyrilmisBoyut;
    public IntPtr AyrilmisVeri, Girdi, Cikti, Hata;
}

[StructLayout(LayoutKind.Sequential)]
private struct SurecBilgisi {
    public IntPtr Surec, IsParcacigi;
    public int Pid, IsParcacigiId;
}

[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
private static extern SafeFileHandle CreateFile(string yol, uint erisim, uint paylasim,
    ref Guvenlik guvenlik, uint kip, uint bayrak, IntPtr sablon);

[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
private static extern bool CreateProcess(string dosya, StringBuilder komut,
    IntPtr surecGuvenlik, IntPtr parcacikGuvenlik, bool tutamacDevral, uint bayrak,
    IntPtr ortam, string dizin, ref Baslangic baslangic, out SurecBilgisi bilgi);

[DllImport("kernel32.dll", SetLastError = true)]
private static extern uint ResumeThread(IntPtr parcacik);

[DllImport("kernel32.dll")]
private static extern bool CloseHandle(IntPtr tutamac);

[DllImport("kernel32.dll")]
private static extern bool TerminateProcess(IntPtr surec, uint kod);

[DllImport("kernel32.dll", SetLastError = true)]
private static extern bool GenerateConsoleCtrlEvent(uint olay, uint grup);

public static Process Baslat(string dosya, string argumanlar, string dizin, string cikti, string hata)
{
    const int STARTF_USESTDHANDLES = 0x100;
    const uint CREATE_NEW_PROCESS_GROUP = 0x200;
    const uint CREATE_SUSPENDED = 0x4;
    const FileShare paylasim = FileShare.ReadWrite | FileShare.Inheritable;
    var guvenlik = new Guvenlik { Boyut = Marshal.SizeOf(typeof(Guvenlik)), Devral = true };
    // GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, OPEN_EXISTING
    using (var girdi = CreateFile("NUL", 0x80000000, 3, ref guvenlik, 3, 0, IntPtr.Zero))
    {
        if (girdi.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
        using (var ciktiAkisi = new FileStream(cikti, FileMode.CreateNew, FileAccess.Write, paylasim))
        using (var hataAkisi = new FileStream(hata, FileMode.CreateNew, FileAccess.Write, paylasim))
        {
            var baslangic = new Baslangic {
                Boyut = Marshal.SizeOf(typeof(Baslangic)), Bayrak = STARTF_USESTDHANDLES,
                Girdi = girdi.DangerousGetHandle(),
                Cikti = ciktiAkisi.SafeFileHandle.DangerousGetHandle(),
                Hata = hataAkisi.SafeFileHandle.DangerousGetHandle()
            };
            var komut = new StringBuilder("\"" + dosya + "\" " + argumanlar);
            SurecBilgisi bilgi;
            if (!CreateProcess(dosya, komut, IntPtr.Zero, IntPtr.Zero, true,
                    CREATE_NEW_PROCESS_GROUP | CREATE_SUSPENDED, IntPtr.Zero, dizin, ref baslangic, out bilgi))
                throw new Win32Exception(Marshal.GetLastWin32Error());

            Process surec = null;
            try
            {
                // Çocuk çalışmaya başlamadan tutamacı .NET nesnesine al. PID ile sonradan açmaya güvenme.
                surec = Process.GetProcessById(bilgi.Pid);
                var tutamac = surec.Handle;
                if (ResumeThread(bilgi.IsParcacigi) == uint.MaxValue)
                    throw new Win32Exception(Marshal.GetLastWin32Error());
                return surec;
            }
            catch
            {
                TerminateProcess(bilgi.Surec, 1);
                if (surec != null) surec.Dispose();
                throw;
            }
            finally
            {
                CloseHandle(bilgi.IsParcacigi);
                CloseHandle(bilgi.Surec);
            }
        }
    }
}

public static bool Durdur(Process surec)
{
    const uint CTRL_BREAK_EVENT = 1;
    return GenerateConsoleCtrlEvent(CTRL_BREAK_EVENT, (uint)surec.Id);
}
'@
}

function Surec-BekleKapat([Diagnostics.Process]$Surec, [int]$BekleMs) {
    if ($null -eq $Surec) { return }
    try {
        if (-not $Surec.WaitForExit($BekleMs)) {
            try { $Surec.Kill() } catch { if (-not $Surec.HasExited) { throw } }
            if (-not $Surec.WaitForExit(1000)) { throw "Süreç kapanmadı (PID $($Surec.Id))." }
        }
    } catch {
        [Console]::Error.WriteLine("Uyarı: süreç kapatılamadı. $($_.Exception.Message)")
    } finally {
        $Surec.Dispose()
    }
}

function Surecleri-Kapat([Diagnostics.Process]$Sim, [Diagnostics.Process]$Godot) {
    $simBekleMs = 0
    try {
        if ($null -ne $Sim -and -not $Sim.HasExited) {
            if ([Ida.SimKonsol]::Durdur($Sim)) { $simBekleMs = 5000 }
            elseif (-not $Sim.HasExited) { [Console]::Error.WriteLine('Uyarı: ida_sim süreç grubuna Ctrl-Break gönderilemedi.') }
        }
    } catch {
        [Console]::Error.WriteLine("Uyarı: ida_sim kapanış isteği gönderilemedi. $($_.Exception.Message)")
    }
    $godotBekleMs = 0
    try {
        if ($null -ne $Godot -and -not $Godot.HasExited) {
            if ($Godot.CloseMainWindow()) { $godotBekleMs = 3000 }
        }
    } catch {
        [Console]::Error.WriteLine("Uyarı: Godot kapatma isteği gönderilemedi. $($_.Exception.Message)")
    }
    # Kapanışları birlikte başlat, kısa GUI süresini önce bekle.
    $sure = [Diagnostics.Stopwatch]::StartNew()
    try {
        Surec-BekleKapat $Godot $godotBekleMs
    } finally {
        Surec-BekleKapat $Sim ([Math]::Max(0, $simBekleMs - [int]$sure.ElapsedMilliseconds))
    }
}

# A5'in standart [kalite] tablosunda tek bir satırı değiştir.
function Kademe-Metni([string]$Metin, [string]$Istenen) {
    if ($Istenen -eq 'sade' -and -not $Metin.Contains('gorunum')) { return $Metin } # A5 varsayılanı
    $kaliteBasligi = $null
    $kalitede = $false
    $tabloVar = $false
    $derinlik = 0
    foreach ($satir in [regex]::Matches($Metin, '[^\r\n]+')) {
        $deger = $satir.Value
        if ($deger -match '^[ \t]*#') { continue }
        if ($deger.Contains('"""') -or $deger.Contains("'''")) {
            throw 'Çok satırlı TOML dizgileri ile otomatik kademe değiştirilemiyor.'
        }
        if ($derinlik -eq 0) {
            if ($deger -match '^[ \t]*\[') {
                $tabloVar = $true
                $kalitede = $deger -cmatch '^[ \t]*\[[ \t]*kalite[ \t]*\][ \t]*(?:#.*)?$'
                if ($kalitede) { $kaliteBasligi = $satir }
            } elseif (-not $tabloVar -and $deger -cmatch '^[ \t]*kalite[ \t]*[.=]') {
                throw 'Otomatik kademe seçimi için standart [kalite] tablosunu kullanın.'
            } elseif ($kalitede -and $deger -cmatch '^[ \t]*gorunum[ \t]*=') {
                $eslesme = [regex]::Match($deger, '^[ \t]*gorunum[ \t]*=[ \t]*(?<tirnak>["''])(?<kademe>sade|tam|kapali)\k<tirnak>[ \t]*(?:#.*)?$')
                if (-not $eslesme.Success) { throw 'kalite.gorunum değeri okunamadı.' }
                $gorunum = $eslesme.Groups['kademe']
                if ($gorunum.Value -eq $Istenen) { return $Metin }
                $konum = $satir.Index + $gorunum.Index
                return $Metin.Remove($konum, $gorunum.Length).Insert($konum, $Istenen.ToLowerInvariant())
            }
        }
        # Bir dizi içindeki köşeli parantezler tablo başlığı sayılmaz.
        $yapisal = [regex]::Replace($deger, '"([^"\\]|\\.)*"|''[^'']*''|#.*', '')
        $derinlik += [regex]::Matches($yapisal, '[\[{]').Count - [regex]::Matches($yapisal, '[\]}]').Count
    }

    if ($Istenen -eq 'sade') { return $Metin }
    $yeniSatir = 'gorunum = "' + $Istenen.ToLowerInvariant() + '"'
    $satirSonu = "`n"
    if ($Metin.Contains("`r`n")) { $satirSonu = "`r`n" }
    if ($null -eq $kaliteBasligi) {
        return $Metin + $satirSonu + $satirSonu + '[kalite]' + $satirSonu + $yeniSatir + $satirSonu
    }
    return $Metin.Insert($kaliteBasligi.Index + $kaliteBasligi.Length, $satirSonu + $yeniSatir)
}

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
        $yeniMetin = Kademe-Metni $senaryoMetni $Kademe
        if ($yeniMetin -cne $senaryoMetni) {
            $geciciSenaryo = Join-Path (Split-Path -Parent $Senaryo) ".ida-$([guid]::NewGuid().ToString('N')).toml"
            [IO.File]::WriteAllText($geciciSenaryo, $yeniMetin, $utf8)
        }

        $eklentiListesi = Join-Path $viz '.godot/extension_list.cfg'
        if (-not (Test-Path -LiteralPath $eklentiListesi -PathType Leaf)) {
            Write-Host 'Godot projesi ilk kez içe aktarılıyor.'
            $argumanlar = Arguman-Dizgesi @('--headless', '--path', $viz, '--import')
            $godotSurec = Start-Process -FilePath $Godot -WorkingDirectory $kok -ArgumentList $argumanlar -NoNewWindow -PassThru
            [void]$godotSurec.Handle # PowerShell 5.1'de süreç bitmeden çıkış kodu tutamacını önbelleğe al.
            $sure = [Diagnostics.Stopwatch]::StartNew()
            while (-not $godotSurec.HasExited -and $sure.Elapsed.TotalSeconds -lt 180) { Start-Sleep -Milliseconds 200 }
            if (-not $godotSurec.HasExited) { throw 'Godot içe aktarımı 180 s içinde bitmedi.' }
            $godotSurec.WaitForExit()
            if ($godotSurec.ExitCode -ne 0 -or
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
    $simSurec = [Ida.SimKonsol]::Baslat($simExe, (Arguman-Dizgesi $simArg), $kok, $simCikti, $simHata)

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
        [void]$godotSurec.Handle
    }

    while (-not $simSurec.HasExited) {
        if ($null -ne $godotSurec -and $godotSurec.HasExited) {
            $godotSurec.WaitForExit()
            if ($godotSurec.ExitCode -ne 0) { throw "Godot hata ile kapandı (kod $($godotSurec.ExitCode))." }
            $godotSurec.Dispose()
            $godotSurec = $null
            Write-Host '3B pencere kapandı. Panel ve simülatör Ctrl-C gelene kadar açık kalır.'
        }
        Start-Sleep -Milliseconds 200
    }
    $simSurec.WaitForExit()
    if ($simSurec.ExitCode -notin @(0, 5)) { throw "ida_sim kapanış kodu $($simSurec.ExitCode).`n$(Gunluk-Oku $simHata)" }
} finally {
    try {
        Surecleri-Kapat $simSurec $godotSurec
    } finally {
        try {
            if ($geciciSenaryo -and [IO.File]::Exists($geciciSenaryo)) { [IO.File]::Delete($geciciSenaryo) }
        } catch {
            [Console]::Error.WriteLine("Uyarı: geçici senaryo silinemedi ($geciciSenaryo). $($_.Exception.Message)")
        }
        try {
            if ([IO.Directory]::Exists($gecici)) { [IO.Directory]::Delete($gecici, $true) }
        } catch {
            [Console]::Error.WriteLine("Uyarı: geçici dizin silinemedi ($gecici). $($_.Exception.Message)")
        }
    }
}
