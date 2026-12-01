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
# Durdurma: terminalde Ctrl-C. Betik ida_sim'in süreç grubuna bir Ctrl-Break, Godot'ya pencere kapatma
# isteği gönderir. Süreçler kapanmazsa sim için en çok 5 s, Godot için en çok 3 s beklenir.
#
# 3B görünüm kademesi senaryonun kalite.gorunum alanından gelir. -Kademe gerektiğinde bu alanı
# senaryonun yanındaki geçici .canli-gecici-<pid>.toml kopyasında yazar (çıkışta silinir).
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

# Windows komut satırında boş değerleri koru, tırnak önündeki ve sondaki ters eğik çizgileri kaçır.
function ArgDizgesi([string[]]$liste) {
    ($liste | ForEach-Object {
        $deger = $_ -replace '(\\*)"', '$1$1\"'
        '"' + ($deger -replace '(\\+)\z', '$1$1') + '"'
    }) -join ' '
}

# Günlük dosyasını, yazan süreç açıkken UTF-8 olarak okur.
function Gunluk-Oku([string]$yol) {
    try {
        $fs = [IO.File]::Open($yol, 'Open', 'Read', 'ReadWrite')
        try {
            $sr = [IO.StreamReader]::new($fs, [Text.UTF8Encoding]::new($false))
            try { return $sr.ReadToEnd() } finally { $sr.Dispose() }
        } finally { $fs.Dispose() }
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
$istenenKademe = $Kademe
if ($istenenKademe -and $B3Yok) {
    [Console]::Error.WriteLine('canli.ps1: uyarı: -B3Yok verildi; -Kademe etkisizdir')
    $istenenKademe = ''
}

# ------------------------------------------------------------------------------------ seri port bulma
# Aygıt AÇILMAZ; yalnız ad aranır. IDA_SERI_UC verilmişse o kullanılır (firmware/araclar/ortam.sh ile aynı).
function Seri-Adaylari {
    if ($env:IDA_SERI_UC) { return @($env:IDA_SERI_UC) }
    try {
        $aygitlar = Get-CimInstance -ClassName Win32_PnPEntity -ErrorAction Stop `
            -Filter "PNPClass = 'Ports' AND ConfigManagerErrorCode = 0 AND Present = TRUE"
        $adlar = foreach ($aygit in $aygitlar) {
            if ($aygit.Name -match 'ST[ -]?LINK.*\((COM[1-9][0-9]*)\)') { $Matches[1] }
        }
        return ($adlar | Sort-Object -Unique)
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
    foreach ($d in @('Release', 'Debug')) {
        $sunucu = Join-Path $DepoKok "build\host-$($d.ToLowerInvariant())\sim\sunucu"
        $diger = if ($d -eq 'Release') { 'Debug' } else { 'Release' }
        foreach ($goreli in @("$d\ida_sim.exe", 'ida_sim.exe', "$diger\ida_sim.exe")) {
            $aday = Join-Path $sunucu $goreli
            if (Test-Path -LiteralPath $aday -PathType Leaf) { $SimExe = $aday; break }
        }
        if ($SimExe) { break }
    }
}
if (-not $SimExe -or -not (Test-Path -LiteralPath $SimExe -PathType Leaf)) {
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
    # Konsol sarmalayıcısı ayrı bir GUI süreci açar; doğrudan GUI ikilisini gözet.
    $Godot = $Godot -replace '_console\.exe$', '.exe'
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

$Gecici = ''
$simSurec = $null
$godotSurec = $null
try {
    $SenaryoSim = $Senaryo
    if ($istenenKademe) {
        $metin = [IO.File]::ReadAllText($SenaryoYolu)
        $yeni = Kademe-Metni $metin $istenenKademe
        if ($yeni -cne $metin) {
            $geciciAd = ".canli-gecici-$PID.toml"
            $Gecici = Join-Path (Split-Path -Parent $SenaryoYolu) $geciciAd
            $sd = Split-Path -Parent ($Senaryo -replace '/', '\')
            if ($sd) { $SenaryoSim = $sd.Replace('\', '/') + '/' + $geciciAd } else { $SenaryoSim = $geciciAd }
            [IO.File]::WriteAllText($Gecici, $yeni, [Text.UTF8Encoding]::new($false))
        }
    }

    $eklentiListesi = Join-Path $Proje '.godot\extension_list.cfg'
    if (-not $B3Yok -and -not (Test-Path -LiteralPath $eklentiListesi -PathType Leaf)) {
        Write-Host 'canli.ps1: Godot projesi ilk kez içe aktarılıyor'
        try {
            $godotSurec = Start-Process -FilePath $Godot -ArgumentList (ArgDizgesi @('--headless', '--path', $Proje, '--import')) `
                -NoNewWindow -PassThru
            [void]$godotSurec.Handle # PowerShell 5.1'de süreç bitmeden çıkış kodu tutamacını önbelleğe al.
            $sure = [Diagnostics.Stopwatch]::StartNew()
            while (-not $godotSurec.HasExited -and $sure.Elapsed.TotalSeconds -lt 180) { Start-Sleep -Milliseconds 200 }
            if (-not $godotSurec.HasExited) { throw 'Godot içe aktarımı 180 s içinde bitmedi.' }
            $godotSurec.WaitForExit()
            if ($godotSurec.ExitCode -ne 0) { throw "Godot içe aktarım çıkış kodu $($godotSurec.ExitCode)." }
            if (-not (Test-Path -LiteralPath $eklentiListesi -PathType Leaf)) { throw 'Godot eklenti listesini oluşturmadı.' }
        } catch {
            [Console]::Error.WriteLine("canli.ps1: uyarı: Godot projesi içe aktarılamadı. $($_.Exception.Message)")
        } finally {
            Surec-BekleKapat $godotSurec 0
            $godotSurec = $null
        }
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
    if ($istenenKademe) { $kademeNot = "; 3B kademesi $istenenKademe" }
    Write-Host "canli.ps1: başlatılıyor: $KipYazi; senaryo $Senaryo$kademeNot"

    $SimExe = (Get-Item -LiteralPath $SimExe).FullName
    $simSurec = [Ida.SimKonsol]::Baslat($SimExe, (ArgDizgesi $simArg), (Get-Location).ProviderPath, $Cikti, $Gunluk)

    # Hazır olma: sim'in standart çıktısındaki açılış adresi (A3-K05); en çok 60 s.
    $adres = ''
    for ($i = 0; $i -lt 600; $i++) {
        $m = [regex]::Match((Gunluk-Oku $Cikti), '(?m)^(http://127\.0\.0\.1:\d+/#erisim=\S+)')
        if ($m.Success) { $adres = $m.Groups[1].Value; break }
        if ($simSurec.HasExited) { break }
        Start-Sleep -Milliseconds 100
    }
    if (-not $adres) {
        if ($simSurec.HasExited) {
            $simSurec.WaitForExit()
            [Console]::Error.WriteLine("canli.ps1: ida_sim açılışta sonlandı (çıkış kodu $($simSurec.ExitCode)); günlük aşağıda.")
        } else {
            [Console]::Error.WriteLine('canli.ps1: ida_sim 60 s içinde panel adresini vermedi; günlük aşağıda.')
        }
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
            [void]$godotSurec.Handle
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

    # Ctrl-C betiği keser. finally sim ve Godot'ya kapanış isteğini gönderir.
    while (-not $simSurec.HasExited) {
        if ($godotSurec -and $godotSurec.HasExited) {
            $godotSurec.WaitForExit()
            Write-Host "canli.ps1: 3B penceresi kapandı (çıkış kodu $($godotSurec.ExitCode)); sim ve panel çalışıyor, Ctrl-C ile durdurun"
            $godotSurec.Dispose()
            $godotSurec = $null
        }
        Start-Sleep -Milliseconds 300
    }
    # --a3-surekli ile sim kendiliğinden bitmez; yalnız çökme ya da dışarıdan sinyal beklenir.
    $simSurec.WaitForExit()
    [Console]::Error.WriteLine("canli.ps1: ida_sim beklenmedik biçimde sonlandı (çıkış kodu $($simSurec.ExitCode))")
    exit 1
} finally {
    Surecleri-Kapat $simSurec $godotSurec
    if ($Gecici -and (Test-Path -LiteralPath $Gecici)) { Remove-Item -LiteralPath $Gecici -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $Cikti -Force -ErrorAction SilentlyContinue
    $g = Gunluk-Oku $Gunluk
    if ($g) {
        Write-Host "--- ida_sim günlüğünün son satırları ($Gunluk) ---"
        Write-Host (($g -split "`r?`n" | Select-Object -Last 40) -join "`n")
    }
    foreach ($yol in @($GodotGunluk, $GodotHata)) {
        try {
            if ([IO.File]::Exists($yol)) {
                if ([IO.FileInfo]::new($yol).Length -eq 0) { [IO.File]::Delete($yol) }
                else { Write-Host "canli.ps1: Godot günlüğü: $yol" }
            }
        } catch { [Console]::Error.WriteLine("canli.ps1: uyarı: Godot günlüğü işlenemedi ($yol). $($_.Exception.Message)") }
    }
}
