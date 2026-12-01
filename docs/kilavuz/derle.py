#!/usr/bin/env python3
"""docs/kilavuz/derle.py — kılavuz parçalarını tek HTML'de birleştirir ve A4 PDF basar.

Kullanım (depo kökünden):  python3 docs/kilavuz/derle.py            (tam kılavuz)
                           python3 docs/kilavuz/derle.py --ozet     (kısa özet: ozet/NN-*.html -> IDA-Windows-Kilavuz-Ozeti.pdf)
Girdi : docs/kilavuz/parca/NN-*.html  (yalnız <section class="bolum" id="..."> öğeleri), kilavuz.css, gorsel/
Çıktı : docs/kilavuz/kilavuz.html ve docs/kilavuz/IDA-Windows-Kullanim-Kilavuzu.pdf

PDF'i Google Chrome'un başsız kipi basar (CHROME ortam değişkeniyle başka ikili verilebilir). İçindekiler
sayfa numaraları iki geçişte bulunur: ilk baskıda her bölüm başlığının yanına görünmeyen bir işaret konur,
sayfa_bul.swift (macOS PDFKit) işaretlerin sayfasını okur, ikinci baskı numaraları yazar. swift yoksa
içindekiler sayfa numarasız basılır.
"""
import html
import os
import re
import shutil
import subprocess
import sys
import tempfile

BURADA = os.path.dirname(os.path.abspath(__file__))
OZET = "--ozet" in sys.argv[1:]
PARCA = os.path.join(BURADA, "ozet" if OZET else "parca")
CIKTI_HTML = os.path.join(BURADA, "ozet.html" if OZET else "kilavuz.html")
CIKTI_PDF = os.path.join(BURADA, "IDA-Windows-Kilavuz-Ozeti.pdf" if OZET else "IDA-Windows-Kullanim-Kilavuzu.pdf")

# Kısımlar ve bölüm sırası (bölüm kimlikleri parçalardaki <section id="...">).
KISIMLAR = [
    ("Başlarken", "İDA'nın ne olduğu, Windows bilgisayarda nelerin gerektiği, derleme ve ilk çalıştırma.",
     ["giris", "gerekenler", "derleme", "paket", "calistirma"]),
    ("Paneller", "Tarayıcıda açılan on panel: ilk tur, ortak şeritler ve her panelin kullanımı.",
     ["ilk-tur", "ortak"] + ["panel-%02d" % i for i in range(1, 11)]),
    ("3B görünüm, senaryolar ve kayıtlar", "Üç boyutlu pencere, senaryo dosyaları, kayıt ve kayıttan izleme.",
     ["uc-boyut", "senaryolar", "kayit-tekrar"]),
    ("Kart, sorun giderme ve ekler", "STM32U5A9J-DK ile kartlı çalışma, sık karşılaşılan sorunlar, bilinen sınırlar, sözlük.",
     ["kart", "sorun-giderme", "sinirlar", "sozluk"]),
]
ROMA = ["I", "II", "III", "IV", "V", "VI"]

KAPAK_RESMI = """
<svg class="resim" viewBox="0 0 210 150" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="su" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#12506a" stop-opacity=".55"/><stop offset="1" stop-color="#071421" stop-opacity=".9"/>
    </linearGradient>
  </defs>
  <path d="M0 38 C 18 32, 34 44, 52 38 S 88 32, 106 38 S 142 44, 160 38 S 196 32, 210 38 L210 150 L0 150 Z" fill="url(#su)"/>
  <path d="M0 38 C 18 32, 34 44, 52 38 S 88 32, 106 38 S 142 44, 160 38 S 196 32, 210 38" fill="none" stroke="#7fd6e3" stroke-width=".5" opacity=".8"/>
  <path d="M0 46 C 20 41, 36 51, 56 46 S 92 41, 112 46 S 148 51, 168 46 S 198 42, 210 46" fill="none" stroke="#7fd6e3" stroke-width=".3" opacity=".35"/>
  <g fill="none" stroke="#7fd6e3" stroke-linecap="round">
    <path d="M132 92 a 14 14 0 0 1 0 -24" stroke-width=".45" opacity=".75" transform="translate(4 0) scale(-1 1) translate(-268 0)"/>
    <path d="M150 99 a 26 26 0 0 0 0 -38" stroke-width=".4" opacity=".5"/>
    <path d="M162 106 a 40 40 0 0 0 0 -52" stroke-width=".35" opacity=".3"/>
    <path d="M174 113 a 54 54 0 0 0 0 -66" stroke-width=".3" opacity=".18"/>
  </g>
  <g transform="translate(74 80)">
    <path d="M-34 0 C -34 -6, -24 -8.5, -10 -8.5 L 28 -8.5 C 40 -8.5, 50 -4.5, 54 0 C 50 4.5, 40 8.5, 28 8.5 L -10 8.5 C -24 8.5, -34 6, -34 0 Z" fill="#0d2233" stroke="#bfe9f0" stroke-width=".6"/>
    <path d="M2 -8.5 L 5 -15.5 L 19 -15.5 L 21 -8.5 Z" fill="#0d2233" stroke="#bfe9f0" stroke-width=".6"/>
    <path d="M-34 0 L -43 -6.5 L -43 6.5 Z" fill="#0d2233" stroke="#bfe9f0" stroke-width=".6"/>
    <circle cx="38" cy="0" r="1.5" fill="#7fd6e3"/><circle cx="30" cy="0" r="1.1" fill="#7fd6e3" opacity=".7"/>
    <path d="M-6 0 L 22 0" stroke="#7fd6e3" stroke-width=".3" opacity=".5"/>
  </g>
  <g fill="#7fd6e3" opacity=".35">
    <circle cx="22" cy="70" r=".7"/><circle cx="27" cy="62" r=".5"/><circle cx="24" cy="54" r=".4"/>
  </g>
  <path d="M0 132 C 30 124, 60 136, 96 128 S 160 120, 210 130 L210 150 L0 150 Z" fill="#06101a" opacity=".85"/>
</svg>
"""


def git_surum():
    try:
        return subprocess.run(["git", "-C", BURADA, "rev-parse", "--short", "HEAD"], capture_output=True, text=True,
                              check=True).stdout.strip()
    except Exception:
        return "bilinmiyor"


def parcalari_oku():
    bolumler = {}
    sira = []
    for ad in sorted(os.listdir(PARCA)):
        if not ad.endswith(".html") or ad.startswith("_"):
            continue
        metin = open(os.path.join(PARCA, ad), encoding="utf-8").read()
        for m in re.finditer(r'<section\b[^>]*\bid="([^"]+)"[^>]*>(.*?)</section>', metin, re.S):
            kimlik, govde = m.group(1), m.group(2)
            if kimlik in bolumler:
                sys.exit(f"derle.py: yinelenen bölüm kimliği: {kimlik} ({ad})")
            bolumler[kimlik] = govde
            sira.append(kimlik)
    return bolumler, sira


def baslik_al(govde):
    m = re.search(r"<h1[^>]*>(.*?)</h1>", govde, re.S)
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", m.group(1))).strip() if m else "(başlıksız)"


def bolumu_isle(kimlik, govde, no):
    """h1'e numara ve görünmez işaret, h2'lere N.M numarası ekler."""
    isaret = f"QQ{no:02d}QQ"
    govde = re.sub(r"<h1([^>]*)>(.*?)</h1>",
                   lambda m: f'<h1{m.group(1)}><span class="no">{"" if OZET else "Bölüm "}{no}<span class="isaret"> {isaret}</span></span>{m.group(2)}</h1>',
                   govde, count=1, flags=re.S)
    sayac = [0]

    def h2(m):
        sayac[0] += 1
        return f'<h2{m.group(1)}><span class="no">{no}.{sayac[0]}</span>{m.group(2)}</h2>'

    govde = re.sub(r"<h2([^>]*)>(.*?)</h2>", h2, govde, flags=re.S)
    # Komut seçenekleri (-Kademe, --branch) satır sonunda tireden bölünmesin: kopyalanan metin değişmez.
    def kod(m):
        ic = m.group(2)
        if "<" in ic:
            return m.group(0)
        ic = re.sub(r"(?<![^\s(\[])(-{1,2}[A-Za-z][^\s]{0,40})", r'<span class="sec">\1</span>', ic)
        return f"<code{m.group(1)}>{ic}</code>"

    govde = re.sub(r"<code([^>]*)>(.*?)</code>", kod, govde, flags=re.S)
    # Çok kısa bölüm (ör. kapsam dışı notu) yeni sayfa açmaz; öncekinin altına gelir.
    duz = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", govde))
    sinif = "bolum kisa" if len(duz) < 1100 and "<figure" not in govde else "bolum"
    return f'<section class="{sinif}" id="{kimlik}">{govde}</section>', isaret


def html_kur(sayfalar=None):
    bolumler, sira = parcalari_oku()
    kullanilan = set()
    govde_html = []
    icindekiler = []
    no = 0
    eksik = []
    kisimlar = [["Özet", "", list(sira)]] if OZET else [list(k) for k in KISIMLAR]
    fazla = [k for k in sira if not any(k in ks[2] for ks in kisimlar)]
    if fazla:
        kisimlar[-1][2] = kisimlar[-1][2] + fazla
    for ki, (kisim_adi, kisim_ozet, kimlikler) in enumerate(kisimlar):
        var = [k for k in kimlikler if k in bolumler]
        eksik += [k for k in kimlikler if k not in bolumler]
        if not var:
            continue
        icindekiler.append(f'<div class="kisim">Kısım {ROMA[ki]} · {html.escape(kisim_adi)}</div><ol>')
        if not OZET:
          govde_html.append(
            f'<div class="kisim-sayfasi"><div class="cizgi"></div><div class="etiket">Kısım {ROMA[ki]}</div>'
            f'<div class="ad">{html.escape(kisim_adi)}</div><div class="ozet">{html.escape(kisim_ozet)}</div></div>')
        for k in var:
            no += 1
            kullanilan.add(k)
            parca, isaret = bolumu_isle(k, bolumler[k], no)
            govde_html.append(parca)
            sayfa = (sayfalar or {}).get(isaret, "")
            icindekiler.append(
                f'<li><a href="#{k}"><span class="no">{no}</span><span class="ad">{html.escape(baslik_al(bolumler[k]))}</span>'
                f'<span class="sayfa">{sayfa}</span></a></li>')
        icindekiler.append("</ol>")
    css = open(os.path.join(BURADA, "kilavuz.css"), encoding="utf-8").read()
    if OZET:
        css = css.replace('content: "İDA · Windows Kullanım Kılavuzu";', 'content: "İDA · Windows Kullanım Kılavuzu · Özet";')
        css = css.replace("margin: 21mm 17mm 20mm 17mm;", "margin: 16mm 15mm 17mm 15mm;")
    kapak = f"""
<div class="kapak">
  <div class="ust">
    <div class="marka">İDA<small>SİMÜLASYON LABORATUVARI</small></div>
    <h1><span>Windows</span>{"Kılavuz Özeti" if OZET else "Kullanım Kılavuzu"}</h1>
    <p class="alt">{"Kullanım kılavuzunun kısa sürümü: kurulum, çalıştırma, ilk tur ve paneller birkaç sayfada. Ayrıntı için her bölümün sonunda kılavuzdaki bölüm numarası yazar." if OZET else "Hibrit insansız deniz aracının simülasyon laboratuvarını Windows bilgisayarda adım adım kurma, çalıştırma ve panelleriyle kullanma."}</p>
  </div>
  {KAPAK_RESMI}
  <div class="kunye">
    <div><b>Sürüm 1.0</b> · Aralık 2026<br>Depo sürümü {html.escape(git_surum())} · protokol 1.1</div>
    <div>STM32U5A9J-DK · SIL ve HIL</div>
  </div>
</div>"""
    belge = f"""<!doctype html>
<html lang="tr"><head><meta charset="utf-8">
<title>İDA · Windows {"Kılavuz Özeti" if OZET else "Kullanım Kılavuzu"}</title>
<style>
{css}
</style></head><body{' class="ozet"' if OZET else ''}>
{kapak}
{'' if OZET else '<div class="icindekiler"><h1>İçindekiler</h1>' + ''.join(icindekiler) + '</div>'}
{''.join(govde_html)}
</body></html>
"""
    open(CIKTI_HTML, "w", encoding="utf-8").write(belge)
    return no, eksik


def chrome():
    aday = [os.environ.get("CHROME"), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            shutil.which("google-chrome"), shutil.which("chromium"), shutil.which("chrome")]
    for a in aday:
        if a and os.path.exists(a):
            return a
    sys.exit("derle.py: Google Chrome bulunamadı (CHROME ortam değişkeniyle verin)")


def pdf_bas():
    with tempfile.TemporaryDirectory() as gecici:
        subprocess.run([chrome(), "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                        f"--user-data-dir={gecici}", f"--print-to-pdf={CIKTI_PDF}", "file://" + CIKTI_HTML],
                       check=True, capture_output=True, timeout=180)


def sayfalari_bul():
    swift = shutil.which("swift")
    betik = os.path.join(BURADA, "sayfa_bul.swift")
    if not swift or not os.path.exists(betik):
        return None
    r = subprocess.run([swift, betik, CIKTI_PDF], capture_output=True, text=True, timeout=300)
    if r.returncode != 0:
        print("derle.py: sayfa_bul.swift çalışmadı; içindekiler sayfa numarasız:", r.stderr.strip()[:200], file=sys.stderr)
        return None
    sayfalar = {}
    for satir in r.stdout.splitlines():
        p = satir.split()
        if len(p) == 2:
            sayfalar[p[0]] = p[1]
    toplam = sayfalar.pop("TOPLAM", "?")
    return sayfalar, toplam


def main():
    n, eksik = html_kur()
    pdf_bas()
    sonuc = sayfalari_bul()
    toplam = "?"
    if sonuc:
        sayfalar, toplam = sonuc
        html_kur(sayfalar)
        pdf_bas()
        ikinci = sayfalari_bul()
        if ikinci and ikinci[0] != sayfalar:   # içindekiler uzayıp sayfaları kaydırdıysa bir kez daha
            html_kur(ikinci[0])
            pdf_bas()
            toplam = ikinci[1]
    print(f"derle.py: {n} bölüm, {toplam} sayfa -> {os.path.relpath(CIKTI_PDF)}")
    if eksik:
        print("derle.py: parçası olmayan bölümler:", ", ".join(eksik))


if __name__ == "__main__":
    main()
