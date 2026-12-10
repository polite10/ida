"""W6 kayalık tabanı. Bütün ölçüler metre, konumlar REF'e göre kuzey, doğu, aşağı."""

import math
import random


TOHUM = 52
YARI_ALAN = 50
REF_TABAN_M = 0.0005
TEPE = (28.0, 18.0, 8.0, -1.5)
CUKUR = (8.0, 22.0, 6.0, 1.2)
KAYA_MERKEZI = (14.0, 10.0)
SIRT_UCLARI = ((22.0, -6.0), (30.0, 6.0))
KUCUK_KAYA_MERKEZI = (6.0, -12.0)
CAYIR_MERKEZI = (18.0, -14.0)
CALI_MERKEZLERI = ((12.0, 14.0), (26.0, 0.0), (32.0, 10.0))

BITKI = {
    "kimlik": "bitki",
    "aciklama": "Deniz çayırı ve dip çalılarının akustik vekili",
    "optik": {"model": "gltf_metalik_puruzluluk"},
    "akustik": {
        "geri_sacilim_mu": 0.006,
        "gelis_yasasi": "lambert_cos2",
        "ayna_yansima_rs": 0.05,
        "puruzluluk_gamma_p": 0.95,
        "kaynak": "tahmin",
        "dayanak": "yer tutucu; ölçüm değil",
    },
}

# (1 − r²/R²)² profilinin disk üzerindeki integrali πR²/3'tür.
KABARTI_ORTALAMASI = sum(math.pi * r * r * dz / 3 for _, _, r, dz in (TEPE, CUKUR)) / (2 * YARI_ALAN)**2


def taban_z(x, y):
    dengeleme = 3 * (x / YARI_ALAN)**2  # alan ortalaması 1, REF'te 0
    z = 0.012 * x + REF_TABAN_M - (REF_TABAN_M + KABARTI_ORTALAMASI) * dengeleme
    for cx, cy, yaricap, dz in (TEPE, CUKUR):
        agirlik = max(0.0, 1.0 - ((x - cx)**2 + (y - cy)**2) / yaricap**2)
        z += dz * agirlik**2
    return z


def kum_agi(u):
    """1 m aralıklı, yukarı dönük ortak görsel ve akustik yüzey."""
    eksen = range(-YARI_ALAN, YARI_ALAN + 1)
    n = len(eksen)
    kum = u.Parca()
    fark = 0.01
    for x in eksen:
        for y in eksen:
            dx = (taban_z(x + fark, y) - taban_z(x - fark, y)) / (2 * fark)
            dy = (taban_z(x, y + fark) - taban_z(x, y - fark)) / (2 * fark)
            kum.kose((x, y, taban_z(x, y)), u.birim((dx, dy, -1.0)), (x / 4.0, y / 4.0))
    for i in range(n - 1):
        for j in range(n - 1):
            a = i * n + j
            b, c, d = a + n, a + 1, a + n + 1
            kum.ucgen(a, c, b)
            kum.ucgen(b, c, d)
    return kum


def kayayi_yerlestir(u, g, rnd, merkez, boy, en, yukseklik, eksen=(1.0, 0.0)):
    """Yumrulu kayanın en geniş bölümünü kuma oturt, üst yüzünü hedef boya ölçekle."""
    ham = g.kaya(u, (0.0, 0.0, 0.0), 1.0, rnd, alt_bolme=1)
    alt = [min(k) for k in zip(*ham.p)]
    ust = [max(k) for k in zip(*ham.p)]
    ux, uy = eksen
    cx, cy = merkez
    kaya = u.Parca()
    kaya.i = ham.i
    for p in ham.p:
        qx, qy, qz = ((p[i] - alt[i]) / (ust[i] - alt[i]) for i in range(3))
        a, b = (qx - 0.5) * boy, (qy - 0.5) * en
        x, y = cx + ux * a - uy * b, cy + uy * a + ux * b
        # Kayanın gömülü bölümü görsel ve akustik yüzeyde aynı yerde kalır.
        dz = yukseklik * min(0.0, qz / 0.6 - 1) + 0.25 * max(0.0, (qz - 0.6) / 0.4)
        kaya.kose((x, y, taban_z(x, y) + dz), (0.0, 0.0, 0.0))
    for a, b, c in zip(kaya.i[::3], kaya.i[1::3], kaya.i[2::3]):
        normal = u.capraz(u.cikar(kaya.p[b], kaya.p[a]), u.cikar(kaya.p[c], kaya.p[a]))
        for i in (a, b, c):
            kaya.n[i] = u.ekle(kaya.n[i], normal)
    kaya.n = [u.birim(n) for n in kaya.n]
    return kaya


def kaya_aglari(u, g, rnd):
    buyuk = kayayi_yerlestir(u, g, rnd, KAYA_MERKEZI, 4.0, 3.0, 3.0)

    sirt = u.Parca()
    (x0, y0), (x1, y1) = SIRT_UCLARI
    uzunluk = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / uzunluk, (y1 - y0) / uzunluk
    boy = 3.4
    for i, h in enumerate((1.35, 1.8, 2.0, 1.65, 1.25)):
        d = boy / 2 + (uzunluk - boy) * i / 4
        merkez = (x0 + ux * d, y0 + uy * d)
        sirt.birlestir(kayayi_yerlestir(u, g, rnd, merkez, boy, 2.0, h, (ux, uy)))

    kume = u.Parca()
    cx, cy = KUCUK_KAYA_MERKEZI
    for dx, dy, s in ((-1.3, -0.5, 0.65), (-0.7, 0.9, 0.85), (0.0, -1.0, 1.0),
                      (0.0, 0.0, 1.2), (0.9, 1.0, 0.55), (1.3, -0.4, 0.75)):
        kume.birlestir(kayayi_yerlestir(u, g, rnd, (cx + dx, cy + dy), s, 0.85 * s, s))
    return buyuk, sirt, kume


def bitki_karti(u, parca, x, y, genislik, boy, aci, vekil=False):
    """Görsel kartın kökü ve yönü akustik perdeninkiyle aynı."""
    ex, ey = math.cos(aci), math.sin(aci)
    z = taban_z(x, y) + 0.015
    dx, dy = ex * genislik / 2, ey * genislik / 2
    normal = u.birim((-ey * 0.35, ex * 0.35, -1.0))
    a = parca.kose((x - dx, y - dy, z), normal, None if vekil else (0.0, 1.0))
    b = parca.kose((x + dx, y + dy, z), normal, None if vekil else (1.0, 1.0))
    if vekil:
        c = parca.kose((x, y, z - boy), normal)
        parca.ucgen(a, b, c)
    else:
        c = parca.kose((x + dx, y + dy, z - boy), normal, (1.0, 0.0))
        d = parca.kose((x - dx, y - dy, z - boy), normal, (0.0, 0.0))
        parca.ucgen(a, b, c)
        parca.ucgen(a, c, d)


def bitki_aglari(u, rnd):
    cayir, son_cayir = u.Parca(), u.Parca()
    cx, cy = CAYIR_MERKEZI
    for ix in range(-6, 7):
        for iy in range(-5, 6):
            if (ix / 6)**2 + (iy / 5)**2 > 1:
                continue
            x = cx + 0.78 * ix + rnd.uniform(-0.1, 0.1)
            y = cy + 0.74 * iy + rnd.uniform(-0.1, 0.1)
            h = rnd.uniform(0.42, 0.8)
            w = rnd.uniform(0.38, 0.55)
            aci = rnd.uniform(0.0, math.pi)
            for i in range(3):
                yon = aci + i * math.pi / 3
                bitki_karti(u, cayir, x, y, w, h, yon)
                bitki_karti(u, son_cayir, x, y, 0.65 * w, 0.97 * h, yon, vekil=True)

    calilar, son_calilar = u.Parca(), u.Parca()
    for x, y in CALI_MERKEZLERI:
        aci = rnd.uniform(0.0, math.pi)
        for i in range(3):
            yon = aci + i * math.pi / 3
            bitki_karti(u, son_calilar, x, y, 1.3, 1.0, yon, vekil=True)
            bitki_karti(u, calilar, x, y, 1.5, 1.04, yon)
        for i in range(8):
            yon = aci + i * math.pi / 4
            px, py = x + 0.34 * math.cos(yon), y + 0.34 * math.sin(yon)
            for t in (0.0, math.pi / 2):
                bitki_karti(u, calilar, px, py, 0.75, rnd.uniform(0.55, 0.88), yon + t)
    return cayir, son_cayir, calilar, son_calilar


def deniz_tabani(u, g, glb):
    rnd = random.Random(TOHUM)
    kum = kum_agi(u)
    buyuk, sirt, kume = kaya_aglari(u, g, rnd)
    cayir, son_cayir, calilar, son_calilar = bitki_aglari(u, rnd)
    m_kum = glb.malzeme("kum", (1.0, 1.0, 1.0, 1.0), puruz=0.95,
                         doku=glb.doku_png(g.kum_dokusu(u)))
    m_kaya = glb.malzeme("kaya", (0.24, 0.20, 0.16, 1.0), puruz=0.9)
    doku = glb.doku_png(g.cayir_dokusu(u))
    m_cayir = glb.malzeme("cayir", (0.85, 1.0, 0.82, 1.0), puruz=0.8, doku=doku, cift_yuz=True, maske=0.4)
    m_cali = glb.malzeme("cali", (0.68, 0.83, 0.45, 1.0), puruz=0.8, doku=doku, cift_yuz=True, maske=0.4)
    m_perde = glb.malzeme("bitki_perdesi", (0.15, 0.30, 0.07, 1.0), cift_yuz=True)

    # A7-K26/K56 için REF'in altında kapalı, dışbükey kaynak kutusu.
    # A7-K27 gereği sonar yalnız SON_* düğümlerini okur.
    col = u.kutu_kapali((-YARI_ALAN, -YARI_ALAN, REF_TABAN_M), (YARI_ALAN, YARI_ALAN, 2.0))
    assert u.manifold_mu(col) and u.disbukey_mu(col)
    ref = glb.dugum("REF")
    gorsel, akustik = [], []
    for ad, malzeme, parca, vekil in (
        ("kum", m_kum, kum, None),
        ("kaya_buyuk", m_kaya, buyuk, None),
        ("kaya_sirti", m_kaya, sirt, None),
        ("kaya_kumesi", m_kaya, kume, None),
        ("cayir", m_cayir, cayir, son_cayir),
        ("calilar", m_cali, calilar, son_calilar),
    ):
        ag = glb.ag(ad, [(malzeme, parca)])
        gorsel.append({"dugum": glb.dugum(ad, ag), "ad": ad, "kosul": "her_zaman"})
        son_ad = "SON_" + ad
        # Kum ve kayada iki ayrı rol düğümü aynı glTF ağını kullanır.
        son_ag = ag if vekil is None else glb.ag(son_ad, [(m_perde, vekil)])
        akustik.append({"dugum": glb.dugum(son_ad, son_ag), "ad": son_ad})
    cd = glb.dugum("COL_taban", glb.ag("COL_taban", [(m_kum, col)]))
    girdi = {
        "kimlik": "deniz_tabani_kayalik", "tur": "statik", "dosya": "deniz_tabani_kayalik.glb",
        "referans": {"dugum": ref, "ad": "REF"},
        "taban_derinligi_m": REF_TABAN_M,
        "gorsel": gorsel,
        "carpisma": [{"dugum": cd, "ad": "COL_taban", "ayristirma": "yok"}],
        "akustik": akustik,
    }
    atama = {m_kum: "taban_kum", m_kaya: "kaya", m_cayir: "bitki", m_cali: "bitki", m_perde: "bitki"}
    return girdi, [kum, buyuk, sirt, kume, cayir, calilar, col], atama
