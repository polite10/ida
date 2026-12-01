"""Görsel geometri yardımcıları ve İDA-0'ın görsel modeli (W5-viz-deniz).

`uret.py` bu dosyayı yolundan yükler (`-I` kipinde betik dizini `sys.path`'te değildir) ve kendi ad
alanını `u` olarak verir: `Parca`, vektör yardımcıları ve temel şekiller oradadır. Buradaki her şey yalnız
GÖRSEL ağları üretir; yüzerlik (`BUOY_*`), çarpışma (`COL_*`), bağlantı noktaları (`MNT_*`, `TUBE_*`) ve
manifest `uret.py`'de kalır ve bu dosyadan etkilenmez.

Yalnız Python standart kitaplığı kullanılır. Üretim belirlenimlidir: rastgelelik sabit tohumlu
`random.Random` ile, çokgen girdileri üçgenlemeden önce 1e-9 m'ye yuvarlanarak (karşılaştırmaların
libm'nin son basamağına bağlı kalmaması için) kurulur.

Gövde çerçevesi: x ileri, y sancak, z aşağı (iskelet §3.1). "Yukarı" = −z.
"""

from __future__ import annotations

import math
import random

# --------------------------------------------------------------------------------------
# 2B çokgenler (u sağa, v yukarı; saat yönünün tersi = dış çevre)
# --------------------------------------------------------------------------------------


def yay(cx, cy, r, a0, a1, n):
    """Merkez (cx, cy), yarıçap r; a0 → a1 (derece), n dilim, iki uç dahil."""
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)),
             cy + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]


def yuvarlak_dikdortgen(u0, v0, u1, v1, r, n=5):
    """Köşeleri yuvarlatılmış dikdörtgen (saat yönünün tersi). r: tek değer ya da dört köşe
    (sol-alt, sağ-alt, sağ-üst, sol-üst)."""
    rr = (r, r, r, r) if not isinstance(r, (tuple, list)) else r
    p = []
    p += yay(u0 + rr[0], v0 + rr[0], rr[0], 180, 270, n) if rr[0] > 0 else [(u0, v0)]
    p += yay(u1 - rr[1], v0 + rr[1], rr[1], 270, 360, n) if rr[1] > 0 else [(u1, v0)]
    p += yay(u1 - rr[2], v1 - rr[2], rr[2], 0, 90, n) if rr[2] > 0 else [(u1, v1)]
    p += yay(u0 + rr[3], v1 - rr[3], rr[3], 90, 180, n) if rr[3] > 0 else [(u0, v1)]
    return _temizle(p)


def daire(cx, cy, r, n=28):
    return [(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)]


def _temizle(p):
    """Art arda yinelenen noktaları atar ve 1e-9'a yuvarlar."""
    q = []
    for a in p:
        a = (round(a[0], 9) + 0.0, round(a[1], 9) + 0.0)
        if not q or abs(a[0] - q[-1][0]) > 1e-8 or abs(a[1] - q[-1][1]) > 1e-8:
            q.append(a)
    if len(q) > 1 and abs(q[0][0] - q[-1][0]) < 1e-8 and abs(q[0][1] - q[-1][1]) < 1e-8:
        q.pop()
    return q


def _alan2(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))


def _capraz2(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def _kesisir(a, b, c, d):
    """ab ile cd parçaları düzgün (uç paylaşmadan) kesişiyor mu?"""
    d1, d2 = _capraz2(c, d, a), _capraz2(c, d, b)
    d3, d4 = _capraz2(a, b, c), _capraz2(a, b, d)
    return ((d1 > 1e-13 and d2 < -1e-13) or (d1 < -1e-13 and d2 > 1e-13)) and \
           ((d3 > 1e-13 and d4 < -1e-13) or (d3 < -1e-13 and d4 > 1e-13))


def ucgenle(dis, delikler=()):
    """Delikli basit çokgeni üçgenler (köprüleme + kulak kesme).
    Dönüş: (noktalar, üçgenler); noktalar = dış çevre + delikler (sırayla), üçgenler indeks üçlüleri
    (saat yönünün tersi)."""
    pts = list(dis)
    halkalar = [list(range(len(dis)))]
    for h in delikler:
        k = len(pts)
        pts += list(h)
        halkalar.append(list(range(k, k + len(h))))
    poly = halkalar[0]
    if _alan2([pts[i] for i in poly]) < 0:
        poly = poly[::-1]
    # Delikler: en sağdaki köşesi en sağda olandan başlayarak dış çevreye köprülenir.
    delik_halkalari = []
    for h in halkalar[1:]:
        if _alan2([pts[i] for i in h]) > 0:
            h = h[::-1]
        delik_halkalari.append(h)
    delik_halkalari.sort(key=lambda h: -max(pts[i][0] for i in h))
    for h in delik_halkalari:
        hi = max(range(len(h)), key=lambda j: (pts[h[j]][0], -pts[h[j]][1]))
        H = pts[h[hi]]
        adaylar = sorted(range(len(poly)), key=lambda j: ((pts[poly[j]][0] - H[0]) ** 2 + (pts[poly[j]][1] - H[1]) ** 2, j))
        secilen = None
        for j in adaylar:
            P = pts[poly[j]]
            engel = False
            for halka in [poly] + delik_halkalari:
                for t in range(len(halka)):
                    if _kesisir(H, P, pts[halka[t]], pts[halka[(t + 1) % len(halka)]]):
                        engel = True
                        break
                if engel:
                    break
            if not engel:
                secilen = j
                break
        assert secilen is not None, "delik köprülenemedi"
        poly = poly[:secilen + 1] + h[hi:] + h[:hi + 1] + poly[secilen:]
    ucgenler = []
    poly = list(poly)
    koruma = 0
    while len(poly) > 3 and koruma < 100000:
        koruma += 1
        n = len(poly)
        bulundu = False
        for i in range(n):
            a, b, c = poly[i - 1], poly[i], poly[(i + 1) % n]
            A, B, C = pts[a], pts[b], pts[c]
            if _capraz2(A, B, C) <= 1e-13:
                continue
            ic = False
            for j in poly:
                if j == a or j == b or j == c:
                    continue
                P = pts[j]
                if P == A or P == B or P == C:
                    continue
                if _capraz2(A, B, P) >= -1e-13 and _capraz2(B, C, P) >= -1e-13 and _capraz2(C, A, P) >= -1e-13:
                    ic = True
                    break
            if not ic:
                ucgenler.append((a, b, c))
                poly.pop(i)
                bulundu = True
                break
        if not bulundu:
            # Yozlaşmış (doğrusal) köşe: üçgen üretmeden at.
            i = min(range(n), key=lambda j: abs(_capraz2(pts[poly[j - 1]], pts[poly[j]], pts[poly[(j + 1) % n]])))
            poly.pop(i)
    if len(poly) == 3 and _capraz2(pts[poly[0]], pts[poly[1]], pts[poly[2]]) > 1e-13:
        ucgenler.append(tuple(poly))
    return pts, ucgenler


def _kenar_normalleri(p):
    """Çevrenin köşe başına (giren kenar normali, çıkan kenar normali, gönye vektörü, keskin mi).
    Normal, yürüyüş yönünün sağına bakar: saat yönünün tersi çevrede dışarı, delikte (saat yönü) deliğin içine."""
    n = len(p)
    kn = []
    for i in range(n):
        dx, dy = p[(i + 1) % n][0] - p[i][0], p[(i + 1) % n][1] - p[i][1]
        L = math.hypot(dx, dy) or 1.0
        kn.append((dy / L, -dx / L))
    out = []
    for i in range(n):
        a, b = kn[i - 1], kn[i]
        sx, sy = a[0] + b[0], a[1] + b[1]
        L = math.hypot(sx, sy)
        ort = (sx / L, sy / L) if L > 1e-9 else a
        c = max(0.5, ort[0] * a[0] + ort[1] * a[1])
        gonye = (ort[0] / c, ort[1] / c)
        keskin = a[0] * b[0] + a[1] * b[1] < 0.80
        out.append((a, b, gonye, keskin, ort))
    return out


# --------------------------------------------------------------------------------------
# 3B şekiller (u: uret.py ad alanı)
# --------------------------------------------------------------------------------------


def _serit(u, parca, alt, ust):
    """İki köşe dizisi arasına dörtgen şerit. Sarım yönü, ilk üçgenin normali köşe normaliyle aynı
    yöne bakacak biçimde seçilir. alt/ust: eşit uzunlukta indeks dizileri (açık şerit)."""
    if len(alt) < 2:
        return
    ters = False
    for k in range(len(alt) - 1):
        a, b, c = parca.p[alt[k]], parca.p[alt[k + 1]], parca.p[ust[k]]
        g = u.capraz(u.cikar(b, a), u.cikar(c, a))
        if u.boy(g) > 1e-12:
            ters = u.nokta(g, parca.n[alt[k]]) < 0
            break
    for k in range(len(alt) - 1):
        a, b, c, d = alt[k], alt[k + 1], ust[k], ust[k + 1]
        if ters:
            parca.ucgen(a, c, b)
            parca.ucgen(b, c, d)
        else:
            parca.ucgen(a, b, c)
            parca.ucgen(b, d, c)


def ekstruzyon(u, dis, delikler, w0, w1, cerceve, r0=0.0, r1=0.0, delik_r=0.0, adim=3, yuz0=True, yuz1=True):
    """Delikli 2B çokgenin w0 → w1 arası çekilmesi; kenarları r0 (w0 yüzü) ve r1 (w1 yüzü) yarıçapıyla
    yuvarlatılır (delik kenarları delik_r ile). cerceve = (orijin, eu, ev, ew), sağ elli:
    nokta = orijin + u·eu + v·ev + w·ew."""
    o, eu, ev, ew = cerceve
    parca = u.Parca()

    def P(q, w):
        return u.ekle(o, u.ekle(u.ekle(u.olc(eu, q[0]), u.olc(ev, q[1])), u.olc(ew, w)))

    def N(n2, s, c):
        return u.birim(u.ekle(u.ekle(u.olc(eu, n2[0] * s), u.olc(ev, n2[1] * s)), u.olc(ew, c)))

    dis = _temizle(dis)
    if _alan2(dis) < 0:
        dis = dis[::-1]
    dl = []
    for h in delikler:
        h = _temizle(h)
        dl.append(h[::-1] if _alan2(h) > 0 else h)

    def satirlar(ra, rb):
        s = []
        if ra > 0:
            for i in range(adim + 1):
                th = (math.pi / 2) * i / adim
                s.append((ra * (1 - math.sin(th)), w0 + ra * (1 - math.cos(th)), math.sin(th), -math.cos(th)))
        else:
            s.append((0.0, w0, 1.0, 0.0))
        if rb > 0:
            for i in range(adim + 1):
                th = (math.pi / 2) * (1 - i / adim)
                s.append((rb * (1 - math.sin(th)), w1 - rb * (1 - math.cos(th)), math.sin(th), math.cos(th)))
        else:
            s.append((0.0, w1, 1.0, 0.0))
        return s

    def iceri(cevre, kn, d):
        return [(cevre[i][0] - kn[i][2][0] * d, cevre[i][1] - kn[i][2][1] * d) for i in range(len(cevre))]

    yuz_alt, yuz_ust = [], []
    for cevre, ra, rb in [(dis, r0, r1)] + [(h, delik_r, delik_r) for h in dl]:
        kn = _kenar_normalleri(cevre)
        n = len(cevre)
        onceki = None
        for (d, w, s, c) in satirlar(ra, rb):
            ic = iceri(cevre, kn, d)
            giren, cikan = [], []
            for i in range(n):
                if kn[i][3]:
                    giren.append(parca.kose(P(ic[i], w), N(kn[i][0], s, c)))
                    cikan.append(parca.kose(P(ic[i], w), N(kn[i][1], s, c)))
                else:
                    k = parca.kose(P(ic[i], w), N(kn[i][4], s, c))
                    giren.append(k)
                    cikan.append(k)
            if onceki is not None:
                og, oc = onceki
                for i in range(n):
                    j = (i + 1) % n
                    _serit(u, parca, [oc[i], og[j]], [cikan[i], giren[j]])
            onceki = (giren, cikan)
        yuz_alt.append(iceri(cevre, kn, ra))
        yuz_ust.append(iceri(cevre, kn, rb))
    for yuz, w, isaret, acik in ((yuz_alt, w0, -1.0, yuz0), (yuz_ust, w1, 1.0, yuz1)):
        if not acik:
            continue
        pts, tris = ucgenle(_temizle(yuz[0]), [_temizle(h) for h in yuz[1:]])
        nrm = u.olc(ew, isaret)
        idx = [parca.kose(P(q, w), nrm) for q in pts]
        for a, b, c in tris:
            if isaret > 0:
                parca.ucgen(idx[a], idx[b], idx[c])
            else:
                parca.ucgen(idx[a], idx[c], idx[b])
    return parca


def donel(u, p0, eksen, profil, n=28, keskin_aci=38.0):
    """Dönel yüzey. profil: [(s, r)] (s: eksen boyunca, r: yarıçap); yürüyüş yönünün solu dışarıdır:
    dış yüzey artan s ile, iç yüzey azalan s ile yazılır. r = 0 uçlar kutup olur. Komşu parçalar
    arasındaki açı keskin_aci'dan büyükse kenar keskin bırakılır."""
    ua, va, a = u.dik_taban(eksen)
    parca = u.Parca()
    m = len(profil)
    pn = []
    for j in range(m - 1):
        ds, dr = profil[j + 1][0] - profil[j][0], profil[j + 1][1] - profil[j][1]
        L = math.hypot(ds, dr) or 1.0
        pn.append((-dr / L, ds / L))
    esik = math.cos(math.radians(keskin_aci))

    def halka(j, nrm):
        s, r = profil[j]
        ks = []
        for k in range(n + 1):
            t = 2.0 * math.pi * (k % n) / n
            d = u.ekle(u.olc(ua, math.cos(t)), u.olc(va, math.sin(t)))
            ks.append(parca.kose(u.ekle(p0, u.ekle(u.olc(a, s), u.olc(d, r))),
                                 u.birim(u.ekle(u.olc(a, nrm[0]), u.olc(d, nrm[1])))))
        return ks

    for j in range(m - 1):
        def kose_normali(jj, parca_no):
            komsu = parca_no - 1 if jj == parca_no else parca_no + 1
            if 0 <= komsu < m - 1:
                b = pn[komsu]
                c = pn[parca_no]
                if b[0] * c[0] + b[1] * c[1] >= esik:
                    L = math.hypot(b[0] + c[0], b[1] + c[1]) or 1.0
                    return ((b[0] + c[0]) / L, (b[1] + c[1]) / L)
            return pn[parca_no]
        alt = halka(j, kose_normali(j, j))
        ust = halka(j + 1, kose_normali(j + 1, j))
        ters = None
        for k in range(n):
            A, B, C = parca.p[alt[k]], parca.p[alt[k + 1]], parca.p[ust[k]]
            D = parca.p[ust[k + 1]]
            for tri, ref in (((alt[k], alt[k + 1], ust[k + 1]), alt[k]), ((alt[k], ust[k + 1], ust[k]), ust[k])):
                X, Y, Z = (parca.p[i] for i in tri)
                g = u.capraz(u.cikar(Y, X), u.cikar(Z, X))
                if u.boy(g) < 1e-14:
                    continue
                if ters is None:
                    # Kutupta köşe normali eksene paralel olabilir; karşı köşeninkini de dene.
                    nr = u.ekle(parca.n[alt[k]], parca.n[ust[k + 1]])
                    ters = u.nokta(g, nr) < 0
                parca.ucgen(*(tri[::-1] if ters else tri))
    return parca


def torus(u, merkez, eksen, R, r, n=28, m=10):
    profil = [(r * math.sin(2 * math.pi * k / m), R - r * math.cos(2 * math.pi * k / m)) for k in range(m + 1)]
    return donel(u, merkez, eksen, profil[::-1], n, keskin_aci=80.0)


def tup_yol(u, noktalar, r, n=8, yumusat=4, kapak=True):
    """Yol boyunca süpürülmüş yuvarlak kesit (kablo, tutamak, ray). Yol Catmull-Rom ile yumuşatılır."""
    yol = list(noktalar)
    if yumusat > 1 and len(yol) > 2:
        q = []
        for i in range(len(yol) - 1):
            p0 = yol[max(i - 1, 0)]
            p1, p2 = yol[i], yol[i + 1]
            p3 = yol[min(i + 2, len(yol) - 1)]
            for k in range(yumusat):
                t = k / yumusat
                t2, t3 = t * t, t * t * t
                q.append(tuple(0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2
                                      + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in range(3)))
        q.append(yol[-1])
        yol = q
    parca = u.Parca()
    ua, va, _ = u.dik_taban(u.cikar(yol[1], yol[0]))
    onceki = None
    halkalar = []
    for i in range(len(yol)):
        if i == 0:
            tg = u.birim(u.cikar(yol[1], yol[0]))
        elif i == len(yol) - 1:
            tg = u.birim(u.cikar(yol[i], yol[i - 1]))
        else:
            tg = u.birim(u.cikar(yol[i + 1], yol[i - 1]))
        # Paralel taşıma: önceki çerçeveyi yeni teğete dik düzleme izdüşür.
        ua = u.birim(u.cikar(ua, u.olc(tg, u.nokta(ua, tg))))
        va = u.capraz(tg, ua)
        halka = []
        for k in range(n + 1):
            t = 2.0 * math.pi * (k % n) / n
            d = u.ekle(u.olc(ua, math.cos(t)), u.olc(va, math.sin(t)))
            halka.append(parca.kose(u.ekle(yol[i], u.olc(d, r)), d))
        halkalar.append((halka, tg))
        if onceki is not None:
            _serit(u, parca, onceki, halka)
        onceki = halka
    if kapak:
        for (halka, tg), isaret, p in ((halkalar[0], -1.0, yol[0]), (halkalar[-1], 1.0, yol[-1])):
            nrm = u.olc(tg, isaret)
            mk = parca.kose(p, nrm)
            ks = [parca.kose(parca.p[i], nrm) for i in halka]
            for k in range(n):
                tri = (mk, ks[k], ks[k + 1])
                g = u.capraz(u.cikar(parca.p[tri[1]], parca.p[tri[0]]), u.cikar(parca.p[tri[2]], parca.p[tri[0]]))
                parca.ucgen(*(tri[::-1] if u.nokta(g, nrm) < 0 else tri))
    return parca


def istasyon_profili(ist):
    """[(x, w, hu, hd, zc, us)] istasyonlarından sürekli profil işlevi (Catmull-Rom; uçlarda tek yanlı)."""
    xs = [s[0] for s in ist]

    def f(x):
        if x <= xs[0]:
            return tuple(ist[0][1:])
        if x >= xs[-1]:
            return tuple(ist[-1][1:])
        i = max(j for j in range(len(xs) - 1) if xs[j] <= x)
        x0, x1 = xs[i], xs[i + 1]
        t = (x - x0) / (x1 - x0)
        out = []
        for c in range(1, 6):
            v0, v1 = ist[i][c], ist[i + 1][c]
            m0 = (v1 - ist[i - 1][c]) / (x1 - xs[i - 1]) if i > 0 else (v1 - v0) / (x1 - x0)
            m1 = (ist[i + 2][c] - v0) / (xs[i + 2] - x0) if i + 2 < len(xs) else (v1 - v0) / (x1 - x0)
            t2, t3 = t * t, t * t * t
            out.append((2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * m0 * (x1 - x0)
                       + (-2 * t3 + 3 * t2) * v1 + (t3 - t2) * m1 * (x1 - x0))
        return tuple(out)
    return f


def kabuk(u, profil, x0, x1, n_x=10, n=28, merkez_y=0.0, aci=(0.0, 2 * math.pi), esit=False):
    """Akış biçimli kabuk dilimi: x boyunca profil(x) = (yarı genişlik, üst yarı yükseklik, alt yarı
    yükseklik, merkez z, us) ve süper-elips kesit (|y/w|^(2/us) + |z/h|^(2/us) = 1; üst = −z).
    Normaller yüzeyin sonlu farkından: bitişik dilimler (farklı renk, aynı profil) dikişsiz gölgelenir."""
    def P(x, t):
        w, hu, hd, zc, us = profil(x)
        c, sn = math.cos(t), math.sin(t)
        return (x, merkez_y + w * math.copysign(abs(c) ** us, c),
                zc - (hu if sn > 0 else hd) * math.copysign(abs(sn) ** us, sn))

    def N(x, t):
        e = 1e-5
        # Eksen geçişlerinde (cos ya da sin = 0) türev tekildir; örneği hafifçe kaydır.
        tt = t
        for k in range(5):
            if abs(tt - k * math.pi / 2) < 2e-4:
                tt = k * math.pi / 2 + (2e-4 if t >= k * math.pi / 2 else -2e-4)
        dx = u.cikar(P(x + e, tt), P(x - e, tt))
        dt = u.cikar(P(x, tt + 1e-4), P(x, tt - 1e-4))
        c = u.capraz(dt, dx)
        if u.boy(c) < 1e-18:
            return (0.0, 0.0, -1.0)
        nrm = u.birim(c)
        w, hu, hd, zc, us = profil(x)
        q = P(x, t)
        if u.nokta(nrm, (0.0, q[1] - merkez_y, q[2] - zc)) < 0:
            nrm = u.olc(nrm, -1.0)
        return nrm

    parca = u.Parca()
    halkalar = []
    for j in range(n_x + 1):
        f = j / n_x
        x = x0 + (x1 - x0) * (f if esit else 0.5 - 0.5 * math.cos(math.pi * f))
        halkalar.append([parca.kose(P(x, aci[0] + (aci[1] - aci[0]) * k / n), N(x, aci[0] + (aci[1] - aci[0]) * k / n))
                         for k in range(n + 1)])
    for j in range(n_x):
        _serit(u, parca, halkalar[j], halkalar[j + 1])
    return parca


def kabuk_kapagi(u, profil, x, yon, n=28, merkez_y=0.0):
    """Kabuk ucunu kapatan düz yüz (yon = +1 ileri, −1 geri)."""
    w, hu, hd, zc, us = profil(x)
    parca = u.Parca()
    nrm = (float(yon), 0.0, 0.0)
    mk = parca.kose((x, merkez_y, zc), nrm)
    ks = []
    for k in range(n + 1):
        t = 2 * math.pi * k / n
        c, sn = math.cos(t), math.sin(t)
        ks.append(parca.kose((x, merkez_y + w * math.copysign(abs(c) ** us, c),
                              zc - (hu if sn > 0 else hd) * math.copysign(abs(sn) ** us, sn)), nrm))
    for k in range(n):
        tri = (mk, ks[k], ks[k + 1])
        g = u.capraz(u.cikar(parca.p[tri[1]], parca.p[tri[0]]), u.cikar(parca.p[tri[2]], parca.p[tri[0]]))
        parca.ucgen(*(tri[::-1] if u.nokta(g, nrm) < 0 else tri))
    return parca


def dortgen_uv(u, a, b, c, d, uv=((0, 1), (1, 1), (1, 0), (0, 0))):
    """Dokulu dörtgen (a, b, c, d sırayla; normal (b−a)×(d−a))."""
    parca = u.Parca()
    nrm = u.birim(u.capraz(u.cikar(b, a), u.cikar(d, a)))
    idx = [parca.kose(p, nrm, t) for p, t in zip((a, b, c, d), uv)]
    parca.ucgen(idx[0], idx[1], idx[2])
    parca.ucgen(idx[0], idx[2], idx[3])
    return parca


def civata(u, p, yon, r=0.0038, h=0.0025):
    """Altıgen başlı cıvata başı."""
    return u.silindir(p, u.ekle(p, u.olc(u.birim(yon), h)), r, 6, False, True)


# --------------------------------------------------------------------------------------
# İşaret dokusu: "İDA-0" (çizgi yazı; dış yazı tipi ya da görüntü kullanılmaz)
# --------------------------------------------------------------------------------------


def isaret_dokusu(u, gen=256, yuk=64):
    """Koyu zeminde açık renkli "İDA-0" yazısı ve ince çerçeve. Harfler doğru parçalarıyla tanımlanır;
    piksel örtüsü parçalara uzaklıktan hesaplanır (kenar yumuşatmalı). Renk sayısı ≤ 256 (paletli PNG)."""
    def elips(cx, cy, rx, ry, a0, a1, n=14):
        return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * k / n)),
                 cy + ry * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]
    # Harf kutusu: x 0…1 genişlik birimi, y 0 (taban) … 1 (büyük harf yüksekliği).
    harfler = {
        "İ": [[(0.5, 0.0), (0.5, 1.0)], [(0.5, 1.22), (0.5, 1.26)]],
        "D": [[(0.12, 0.0), (0.12, 1.0)], [(0.12, 1.0)] + elips(0.38, 0.5, 0.5, 0.5, 90, -90) + [(0.12, 0.0)]],
        "A": [[(0.06, 0.0), (0.5, 1.0), (0.94, 0.0)], [(0.24, 0.36), (0.76, 0.36)]],
        "-": [[(0.22, 0.42), (0.78, 0.42)]],
        "0": [elips(0.5, 0.5, 0.40, 0.5, 0, 360, 24)],
    }
    genislik = {"İ": 0.42, "D": 1.0, "A": 1.0, "-": 0.8, "0": 1.0}
    yazi = "İDA-0"
    H = yuk * 0.50                      # büyük harf yüksekliği (piksel)
    toplam = sum(genislik[c] for c in yazi) * H * 0.92 + (len(yazi) - 1) * H * 0.20
    x = (gen - toplam) / 2.0
    y_taban = yuk * 0.76
    parcalar = []
    for c in yazi:
        gw = genislik[c] * H * 0.92
        for cizgi in harfler[c]:
            for i in range(len(cizgi) - 1):
                a, b = cizgi[i], cizgi[i + 1]
                parcalar.append((x + a[0] * gw, y_taban - a[1] * H, x + b[0] * gw, y_taban - b[1] * H))
        x += gw + H * 0.20
    kalinlik = H * 0.085
    zemin, yazi_rengi = (16, 18, 22), (236, 238, 232)
    pk = bytearray()
    for j in range(yuk):
        for i in range(gen):
            px, py = i + 0.5, j + 0.5
            d = 1e9
            for (ax, ay, bx, by) in parcalar:
                vx, vy = bx - ax, by - ay
                L2 = vx * vx + vy * vy
                t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((px - ax) * vx + (py - ay) * vy) / L2))
                dd = math.hypot(px - ax - vx * t, py - ay - vy * t)
                if dd < d:
                    d = dd
            ortu = max(0.0, min(1.0, kalinlik + 0.5 - d))
            # ince çerçeve
            kenar = min(px, py, gen - px, yuk - py)
            ortu = max(ortu, max(0.0, min(1.0, 1.0 - abs(kenar - 4.0))) * 0.7)
            q = int(round(ortu * 63.0))
            pk += bytes(int(round(zemin[k] + (yazi_rengi[k] - zemin[k]) * q / 63.0)) for k in range(3))
    return u.png_yaz(gen, yuk, bytes(pk))


# --------------------------------------------------------------------------------------
# İtici (T200 sınıfı): kanal (nozul), göbek, statör kanatları, üç kanatlı burgulu pervane
# --------------------------------------------------------------------------------------

ITICI_BOY = 0.075
PERVANE_R = 0.0365     # A5 pervane_yaricapi 0,038 m'nin içinde


def itici(u, merkez, yon, kanalli=True, kanal_r=0.0455):
    """Dönüş: {"nozul", "motor", "pervane", "celik"} → Parca. yon: pozitif komutun itki yönü (A5)."""
    ua, va, a = u.dik_taban(yon)
    ps = {k: u.Parca() for k in ("nozul", "motor", "pervane", "celik")}
    L = ITICI_BOY
    if kanalli:
        # Kort nozulu kesiti: önde yuvarlak ağız, arkaya doğru incelen kanat profili.
        profil = [(-L / 2, 0.0474), (-L / 2 + 0.014, 0.0496), (0.002, 0.0504), (L / 2 - 0.012, 0.0502),
                  (L / 2 - 0.004, 0.0495), (L / 2 - 0.0008, 0.0482), (L / 2, 0.0470), (L / 2 - 0.0012, 0.0460),
                  (L / 2 - 0.006, 0.0451), (L / 2 - 0.016, 0.0447), (0.0, 0.0446), (-L / 2 + 0.012, 0.0450),
                  (-L / 2, 0.0462), (-L / 2, 0.0474)]
        ps["nozul"].birlestir(donel(u, merkez, a, profil, 36, 50.0))
    # Motor göbeği: arka koni, gövde, pervane göbeği, burun konisi.
    ps["motor"].birlestir(donel(u, merkez, a, [(-0.056, 0.0), (-0.050, 0.0095), (-0.041, 0.0160), (-0.030, 0.0185),
                                               (0.002, 0.0185), (0.002, 0.0128)], 20, 40.0))
    ps["pervane"].birlestir(donel(u, merkez, a, [(0.002, 0.0128), (0.022, 0.0128), (0.022, 0.0100)], 20, 40.0))
    ps["celik"].birlestir(donel(u, merkez, a, [(0.022, 0.0100), (0.029, 0.0086), (0.034, 0.0052), (0.0365, 0.0)], 16, 40.0))
    # Statör kanatları (motor → kanal)
    for k in range(4):
        t = 2.0 * math.pi * k / 4.0 + math.pi / 4.0
        d = u.ekle(u.olc(ua, math.cos(t)), u.olc(va, math.sin(t)))
        e = u.capraz(a, d)
        r_ic, r_dis = 0.0165, kanal_r + 0.0006
        orta = u.ekle(merkez, u.ekle(u.olc(a, -0.024), u.olc(d, (r_ic + r_dis) / 2)))
        ps["motor"].birlestir(u.pahli_kutu(orta, ((r_dis - r_ic) / 2, 0.0016, 0.011), 0.0, (d, e, a)))
    # Pervane: üç kanat; hatve yarıçapla azalır (sabit adımlı burgu), uç yuvarlak.
    P_adim = 0.062
    r0, r1 = 0.0118, PERVANE_R
    nr, nc = 6, 4
    for b in range(3):
        t0 = 2.0 * math.pi * b / 3.0

        def kanat(fr, fc):
            r = r0 + (r1 - r0) * fr
            kord = 0.0105 + 0.0125 * math.sin(math.pi * min(1.0, fr * 0.92 + 0.08)) ** 0.7
            kord *= 1.0 - 0.55 * max(0.0, fr - 0.82) / 0.18
            beta = math.atan2(P_adim, 2.0 * math.pi * r)
            xi = (fc - 0.5) * kord + 0.0035 * fr      # hafif geriye yatık
            th = t0 + xi * math.cos(beta) / r
            d = u.ekle(u.olc(ua, math.cos(th)), u.olc(va, math.sin(th)))
            return u.ekle(merkez, u.ekle(u.olc(a, 0.012 + xi * math.sin(beta)), u.olc(d, r)))

        satirlar = []
        for i in range(nr + 1):
            satir = []
            for j in range(nc + 1):
                fr, fc = i / nr, j / nc
                e = 1e-4
                du = u.cikar(kanat(min(1.0, fr + e), fc), kanat(max(0.0, fr - e), fc))
                dv = u.cikar(kanat(fr, fc + e), kanat(fr, fc - e))
                nrm = u.birim(u.capraz(du, dv))
                satir.append(ps["pervane"].kose(kanat(fr, fc), nrm))
            satirlar.append(satir)
        for i in range(nr):
            _serit(u, ps["pervane"], satirlar[i], satirlar[i + 1])
    return ps


# --------------------------------------------------------------------------------------
# İDA-0 görsel modeli
# --------------------------------------------------------------------------------------

# Zarf: çarpışma kutusu (uret.py COL_govde). Görsel ağ bunun içinde kalır; sınır kutusu değişmez.
ZARF = ((-0.235, -0.290, -0.240), (0.235, 0.290, 0.145))


def ida0_gorsel(u, glb):
    """İDA-0'ın görsel ağı. Dönüş: (malzeme adı → glTF indeksi, malzeme adı → Parca, ışık konumları).

    Düzen (BlueROV2 Heavy sınıfı zarf; itici, sensör ve tüp konumları A5 araç tanımından):
      üst gövde   akış biçimli kabuk (elektronik tüpü içinde); önde akrilik kubbe ve kamera
      yan bölmeler dikey iticilerin kanallarını taşıyan iki bölme (kanal = bölmenin içindeki tünel)
      şasi        HDPE yan levhalar (yatay iticilerin üstünde kemer), karın levhası, kızaklar, enine borular
      alt         batarya tüpü, DVL, iki fırlatma tüpü, dört yatay itici (45° vektörlü)
      güverte     Ping360 sonar başı, GNSS direği, telsiz anteni, seyir feneri, bakım kapağı, tutamaklar
    Renk ve biçim görsel tasarım seçimidir; ölçü ve konumlar araç tanımından sapmaz.
    """
    S2 = math.sqrt(0.5)
    doku = glb.doku_png(isaret_dokusu(u))
    mat = {
        "cerceve": glb.malzeme("cerceve_hdpe", (0.026, 0.028, 0.032, 1.0), 0.0, 0.62),
        "kopuk": glb.malzeme("yuzdurucu_kopuk", (0.010, 0.085, 0.42, 1.0), 0.0, 0.8),
        "kabuk_ust": glb.malzeme("kabuk_sari", (0.93, 0.56, 0.035, 1.0), 0.0, 0.46),
        "kabuk_koyu": glb.malzeme("kabuk_grafit", (0.040, 0.046, 0.055, 1.0), 0.0, 0.52),
        "kabuk_acik": glb.malzeme("kabuk_acik_gri", (0.62, 0.64, 0.62, 1.0), 0.0, 0.5),
        "bolme": glb.malzeme("bolme_grafit", (0.055, 0.062, 0.074, 1.0), 0.0, 0.58),
        "kaymaz": glb.malzeme("kaymaz_kaplama", (0.020, 0.022, 0.025, 1.0), 0.0, 0.92),
        "akrilik": glb.malzeme("akrilik_kubbe", (0.82, 0.92, 0.96, 0.14), 0.0, 0.03, alfa=True),
        "alu_siyah": glb.malzeme("eloksal_siyah", (0.018, 0.019, 0.022, 1.0), 0.85, 0.34),
        "alu": glb.malzeme("aluminyum", (0.66, 0.67, 0.69, 1.0), 0.95, 0.30),
        "celik": glb.malzeme("paslanmaz_celik", (0.55, 0.56, 0.57, 1.0), 1.0, 0.24),
        "kablo": glb.malzeme("kablo_kilifi", (0.012, 0.012, 0.014, 1.0), 0.0, 0.55),
        "kablo_sari": glb.malzeme("kablo_sari", (0.80, 0.50, 0.03, 1.0), 0.0, 0.5),
        "nozul": glb.malzeme("itici_nozul", (0.030, 0.032, 0.037, 1.0), 0.0, 0.38),
        "motor": glb.malzeme("itici_motor", (0.016, 0.017, 0.02, 1.0), 0.35, 0.42),
        "pervane": glb.malzeme("itici_pervane", (0.02, 0.10, 0.30, 1.0), 0.0, 0.30, cift_yuz=True),
        "tup": glb.malzeme("firlatma_tupu", (0.20, 0.22, 0.20, 1.0), 0.6, 0.45),
        "torpido": glb.malzeme("torpido_govde", (0.85, 0.42, 0.02, 1.0), 0.1, 0.35),
        "kanat": glb.malzeme("torpido_kanat", (0.03, 0.03, 0.03, 1.0), 0.2, 0.5),
        "sonar": glb.malzeme("sonar_govde", (0.022, 0.022, 0.026, 1.0), 0.1, 0.4),
        "sonar_kubbe": glb.malzeme("sonar_kubbe", (0.035, 0.04, 0.045, 1.0), 0.0, 0.10),
        "anten": glb.malzeme("anten_beyaz", (0.82, 0.83, 0.80, 1.0), 0.0, 0.42),
        "lens": glb.malzeme("isik_lensi", (0.9, 0.9, 0.9, 1.0), 0.0, 0.1, isima=(1.0, 0.92, 0.78), isima_gucu=2.6),
        "fener": glb.malzeme("seyir_feneri", (0.75, 0.95, 0.80, 1.0), 0.0, 0.2, isima=(0.5, 1.0, 0.65), isima_gucu=1.6),
        "cam": glb.malzeme("kamera_lensi", (0.004, 0.004, 0.007, 1.0), 0.0, 0.04),
        "kart": glb.malzeme("kamera_govde", (0.035, 0.036, 0.04, 1.0), 0.3, 0.5),
        "isaret": glb.malzeme("isaret_levhasi", (1.0, 1.0, 1.0, 1.0), 0.0, 0.5, doku=doku),
    }
    g = {k: u.Parca() for k in mat}

    # ---------------------------------------------------------------- üst gövde (kabuk)
    ZC = -0.070
    ist = [  # x, yarı genişlik, üst yarı yükseklik, alt yarı yükseklik, merkez z, süper-elips üssü
        (-0.205, 0.108, 0.060, 0.050, ZC - 0.002, 0.52),
        (-0.195, 0.122, 0.069, 0.057, ZC - 0.001, 0.50),
        (-0.160, 0.137, 0.078, 0.063, ZC, 0.46),
        (-0.090, 0.143, 0.082, 0.064, ZC, 0.44),
        (0.040, 0.143, 0.082, 0.064, ZC, 0.44),
        (0.100, 0.136, 0.078, 0.064, ZC + 0.001, 0.46),
        (0.140, 0.120, 0.071, 0.064, ZC + 0.003, 0.52),
        (0.160, 0.104, 0.065, 0.063, ZC + 0.004, 0.60),
        (0.168, 0.094, 0.062, 0.062, ZC + 0.005, 0.66),
    ]
    profil = istasyon_profili(ist)
    # Boyuna dilimler: sarı gövde, önde ve arkada koyu bant, iki ince birleşim çizgisi.
    dilimler = [(-0.205, -0.176, "kabuk_koyu", 5), (-0.176, -0.112, "kabuk_ust", 5), (-0.112, -0.109, "kabuk_koyu", 1),
                (-0.109, 0.092, "kabuk_ust", 8), (0.092, 0.095, "kabuk_koyu", 1), (0.095, 0.128, "kabuk_ust", 4),
                (0.128, 0.168, "kabuk_koyu", 6)]
    for x0, x1, renk, nx in dilimler:
        g[renk].birlestir(kabuk(u, profil, x0, x1, nx, 20, aci=(0.0, math.pi), esit=nx == 1))
        g["kabuk_koyu"].birlestir(kabuk(u, profil, x0, x1, nx, 20, aci=(math.pi, 2 * math.pi), esit=nx == 1))
    g["kabuk_koyu"].birlestir(kabuk_kapagi(u, profil, 0.168, 1, 40))
    g["kabuk_koyu"].birlestir(kabuk_kapagi(u, profil, -0.205, -1, 40))

    # Ön kubbe: eloksallı çerçeve halkası, akrilik yarım küre, içinde eğilebilir kamera.
    kx, kz = 0.172, ZC + 0.005
    g["alu_siyah"].birlestir(donel(u, (0.0, 0.0, kz), (1.0, 0.0, 0.0),
                                   [(0.166, 0.0655), (0.1745, 0.0655), (0.1775, 0.0625), (0.1775, 0.0572), (0.168, 0.0572)], 40, 30.0))
    g["akrilik"].birlestir(u.kubbe((kx, 0.0, kz), (1.0, 0.0, 0.0), 0.057, 40, 12))
    for k in range(8):
        t = 2 * math.pi * (k + 0.5) / 8
        g["celik"].birlestir(civata(u, (0.1775, 0.0613 * math.cos(t), kz + 0.0613 * math.sin(t)), (1.0, 0.0, 0.0), 0.0026, 0.0016))
    g["kart"].birlestir(u.silindir((0.1685, 0.0, kz), (0.171, 0.0, kz), 0.0565, 32, False, True))
    g["kart"].birlestir(u.pahli_kutu((0.186, 0.0, kz), (0.013, 0.017, 0.017), 0.004))
    for s in (1, -1):  # eğim askısı
        g["alu_siyah"].birlestir(u.pahli_kutu((0.182, 0.0225 * s, kz), (0.012, 0.0022, 0.012), 0.002))
    g["alu_siyah"].birlestir(u.silindir((0.198, 0.0, kz), (0.208, 0.0, kz), 0.0115, 24, False, True))
    g["cam"].birlestir(u.silindir((0.208, 0.0, kz), (0.2095, 0.0, kz), 0.0085, 24, False, True))

    # Arka kapak: flanş ve geçiş rakorları; kablolar buradan çıkar.
    g["alu_siyah"].birlestir(donel(u, (0.0, 0.0, ZC - 0.002), (-1.0, 0.0, 0.0),
                                   [(0.204, 0.050), (0.2105, 0.050), (0.2125, 0.048), (0.2125, 0.0)], 32, 30.0))
    rakorlar = []
    for k in range(6):
        t = 2 * math.pi * k / 6 + math.pi / 6
        p = (-0.2125, 0.030 * math.cos(t), ZC - 0.002 + 0.030 * math.sin(t))
        g["alu"].birlestir(u.silindir(p, u.ekle(p, (-0.009, 0.0, 0.0)), 0.0058, 6, False, True))
        rakorlar.append(u.ekle(p, (-0.009, 0.0, 0.0)))
    g["celik"].birlestir(u.silindir((-0.2125, 0.0, ZC - 0.002), (-0.2175, 0.0, ZC - 0.002), 0.008, 6, False, True))  # tahliye tapası

    # ---------------------------------------------------------------- güverte donanımı
    # Bakım kapağı (kabuğun düz tepesinde) ve cıvataları, üstünde işaret levhası.
    ust_z = ZC - 0.082
    g["kabuk_acik"].birlestir(ekstruzyon(u, yuvarlak_dikdortgen(-0.022, -0.050, 0.058, 0.050, 0.012), [],
                                         0.0, 0.0045, ((0.0, 0.0, ust_z + 0.0010), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0), (0.0, 0.0, -1.0)),
                                         r1=0.0018, adim=2, yuz0=False))
    for x in (-0.014, 0.018, 0.050):
        for y in (-0.042, 0.042):
            g["celik"].birlestir(civata(u, (x, y, ust_z - 0.0035), (0.0, 0.0, -1.0), 0.0030, 0.0018))
    yz = ust_z - 0.0038
    g["isaret"].birlestir(dortgen_uv(u, (0.003, -0.030, yz), (0.003, 0.030, yz), (0.018, 0.030, yz), (0.018, -0.030, yz),
                                     ((0, 1), (1, 1), (1, 0), (0, 0))))
    # Tutamak rayları (iki yanda)
    for s in (1, -1):
        y = 0.098 * s
        g["celik"].birlestir(tup_yol(u, [(-0.150, y, ust_z + 0.006), (-0.150, y, ust_z - 0.012), (-0.138, y, ust_z - 0.019),
                                         (-0.062, y, ust_z - 0.019), (-0.050, y, ust_z - 0.012), (-0.050, y, ust_z + 0.006)],
                                     0.0036, 8, 3, False))
        for x in (-0.150, -0.050):
            g["alu_siyah"].birlestir(u.silindir((x, y, ust_z + 0.004), (x, y, ust_z - 0.002), 0.0075, 12, False, True))

    # Ping360 sonar başı (MNT_ping360_0 bu başın içinde): taban flanşı, gövde, kubbe.
    px = u.PING360[0]
    g["alu_siyah"].birlestir(donel(u, (px, 0.0, 0.0), (0.0, 0.0, -1.0),
                                   [(0.150, 0.030), (0.156, 0.030), (0.158, 0.024), (0.162, 0.022), (0.162, 0.0)], 28, 30.0))
    g["sonar"].birlestir(donel(u, (px, 0.0, 0.0), (0.0, 0.0, -1.0),
                               [(0.162, 0.0395), (0.203, 0.0395), (0.205, 0.0375)], 36, 30.0))
    g["sonar"].birlestir(donel(u, (px, 0.0, 0.0), (0.0, 0.0, -1.0), [(0.162, 0.022), (0.162, 0.0395)], 36, 30.0))
    g["sonar_kubbe"].birlestir(u.kubbe((px, 0.0, -0.205), (0.0, 0.0, -1.0), 0.0375, 36, 9, 0.74))
    g["celik"].birlestir(torus(u, (px, 0.0, -0.1815), (0.0, 0.0, -1.0), 0.0398, 0.0011, 36, 6))
    for k in range(4):
        t = math.pi / 4 + k * math.pi / 2
        g["celik"].birlestir(civata(u, (px + 0.026 * math.cos(t), 0.026 * math.sin(t), -0.156), (0.0, 0.0, -1.0), 0.0028, 0.0018))
    g["kablo"].birlestir(tup_yol(u, [(px - 0.040, 0.0, -0.170), (px - 0.052, 0.0, -0.171), (px - 0.058, 0.0, -0.162),
                                     (px - 0.058, 0.0, -0.150)], 0.0032, 6, 3, False))

    # GNSS direği (A5 gnss0 montajı: x = −0,05, z = −0,22): akış biçimli ayak, direk, anten diski.
    gx = -0.050
    g["kabuk_koyu"].birlestir(donel(u, (gx, 0.0, 0.0), (0.0, 0.0, -1.0),
                                    [(0.150, 0.020), (0.154, 0.019), (0.160, 0.012), (0.166, 0.0075), (0.170, 0.0062)], 20, 50.0))
    g["alu"].birlestir(u.silindir((gx, 0.0, -0.168), (gx, 0.0, -0.212), 0.0058, 14, False, False))
    g["anten"].birlestir(donel(u, (gx, 0.0, 0.0), (0.0, 0.0, -1.0),
                               [(0.212, 0.0), (0.212, 0.027), (0.214, 0.0295), (0.222, 0.0295), (0.2262, 0.026), (0.2285, 0.016),
                                (0.2292, 0.0)], 28, 34.0))
    g["alu_siyah"].birlestir(u.silindir((gx, 0.0, -0.2085), (gx, 0.0, -0.212), 0.012, 14, False, False))
    # Telsiz anteni (kısa, arkaya yatık) ve seyir feneri.
    g["alu_siyah"].birlestir(u.silindir((-0.128, 0.052, ust_z + 0.004), (-0.128, 0.052, ust_z - 0.010), 0.0068, 12, False, True))
    g["kablo"].birlestir(tup_yol(u, [(-0.128, 0.052, ust_z - 0.010), (-0.131, 0.052, ust_z - 0.040), (-0.139, 0.052, ust_z - 0.082)],
                                 0.0042, 8, 3, True))
    g["alu_siyah"].birlestir(u.silindir((-0.128, -0.052, ust_z + 0.004), (-0.128, -0.052, ust_z - 0.024), 0.0055, 12, False, True))
    g["fener"].birlestir(donel(u, (-0.128, -0.052, 0.0), (0.0, 0.0, -1.0),
                               [(-ust_z + 0.024, 0.0085), (-ust_z + 0.037, 0.0085), (-ust_z + 0.042, 0.0055), (-ust_z + 0.0435, 0.0)],
                               14, 40.0))

    # ---------------------------------------------------------------- yan bölmeler (dikey itici kanalları)
    KANAL_R = 0.0475
    for s in (1, -1):
        dis = _temizle(
            yay(-0.150, 0.170, 0.012, 180, 270, 3) + yay(0.170, 0.170, 0.012, 270, 360, 3)
            + yay(0.150, 0.2315, 0.056, 0, 90, 8) + yay(-0.152, 0.2395, 0.048, 90, 180, 7))
        # (x, |y|) düzleminde yazıldı; iskele için y çevrilir (çevre yönü ekstrüzyonda düzeltilir).
        dis = [(q[0], q[1] * s) for q in dis]
        delikler = [daire(0.120, 0.218 * s, KANAL_R, 30), daire(-0.120, 0.218 * s, KANAL_R, 30)]
        cer = ((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0))
        g["bolme"].birlestir(ekstruzyon(u, dis, delikler, -0.040, 0.040, cer, r0=0.013, r1=0.013, delik_r=0.0045, adim=3))
        # Üstte kaymaz kaplama (iki kanalın arasında) ve işaret levhası (dış yan yüzde).
        g["kaymaz"].birlestir(u.pahli_kutu((0.0, 0.219 * s, -0.0408), (0.048, 0.040, 0.0010), 0.0006))
        yy = 0.2880 * s
        a, b = ((-0.062, yy, 0.017), (0.062, yy, 0.017)) if s > 0 else ((0.062, yy, 0.017), (-0.062, yy, 0.017))
        c, d = (u.ekle(b, (0.0, 0.0, -0.031)), u.ekle(a, (0.0, 0.0, -0.031)))
        g["isaret"].birlestir(dortgen_uv(u, a, b, c, d))
        # Dış yan yüzde ince sarı şerit (levhanın üstünde)
        g["kabuk_ust"].birlestir(u.pahli_kutu((0.0, 0.2879 * s, -0.0235), (0.128, 0.0005, 0.0022), 0.0004))
        # Dikey iticiler: kanal bölmenin içindeki tüneldir; iç astar, ağız halkaları ve itici.
        for xs in (1, -1):
            m = (0.120 * xs, 0.218 * s, 0.0)
            g["nozul"].birlestir(donel(u, m, (0.0, 0.0, 1.0), [(0.036, 0.0462), (0.0, 0.0458), (-0.036, 0.0462)], 30, 30.0))
            for zz in (-0.0395, 0.0395):
                g["kabuk_ust"].birlestir(torus(u, (m[0], m[1], zz), (0.0, 0.0, 1.0), KANAL_R + 0.0035, 0.0030, 30, 8))
            # Görselde pervane üstte durur (tünelin içinde yukarıdan görünür); itki yönü A5'tedir, görsel bağlamaz.
            for k, p in itici(u, m, (0.0, 0.0, -1.0), kanalli=False, kanal_r=0.0458).items():
                g[k].birlestir(p)
        # Bölmeyi yan levhaya bağlayan cıvatalar (üstten görünen flanş)
        for x in (-0.180, -0.060, 0.060, 0.180):
            g["celik"].birlestir(civata(u, (x, 0.166 * s, -0.0405), (0.0, 0.0, -1.0), 0.0034, 0.0020))

    # ---------------------------------------------------------------- şasi
    for s in (1, -1):
        # Yan levha (x, z düzlemi; z aşağı olduğundan v = −z): üstte tam boy, altta yatay iticilerin
        # üstünde kemer, ortada batarya ve tüplere açılan pencere.
        dis = _temizle(
            [(-0.203, 0.048)] + yay(0.195, 0.040, 0.008, 90, 0, 3) + yay(0.193, -0.012, 0.010, 0, -90, 4)
            + [(0.150, -0.022)] + [(0.134 + 0.016 * math.cos(math.radians(a)), -0.038 + 0.016 * math.sin(math.radians(a)))
                                   for a in (90, 120, 150, 180)]
            + yay(0.106, -0.112, 0.012, 0, -60, 3) + yay(0.082, -0.124, 0.008, -60, -90, 2)
            + yay(-0.082, -0.124, 0.008, -90, -120, 2) + yay(-0.106, -0.112, 0.012, -120, -180, 3)
            + [(-0.134 + 0.016 * math.cos(math.radians(a)), -0.038 + 0.016 * math.sin(math.radians(a))) for a in (0, 30, 60, 90)]
            + [(-0.150, -0.022)] + yay(-0.193, -0.012, 0.010, -90, -180, 4) + yay(-0.195, 0.040, 0.008, 180, 90, 3))
        pencere = yuvarlak_dikdortgen(-0.072, -0.096, 0.072, -0.040, 0.016, 5)
        cer = ((0.0, 0.151 * s, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, -1.0), (0.0, 1.0, 0.0))
        g["cerceve"].birlestir(ekstruzyon(u, dis, [pencere, daire(-0.170, 0.012, 0.009, 14), daire(0.170, 0.012, 0.009, 14)],
                                          -0.005, 0.005, cer, r0=0.0015, r1=0.0015, delik_r=0.0015, adim=1))
        # Kızak şeridi (aşınma tabanı)
        g["kaymaz"].birlestir(u.pahli_kutu((0.0, 0.151 * s, 0.1365), (0.086, 0.0075, 0.0038), 0.0025))
        for x in (-0.060, 0.060):
            g["celik"].birlestir(civata(u, (x, (0.1562) * s, 0.118), (0.0, float(s), 0.0), 0.0032, 0.0018))
    # Karın levhası ve enine borular
    g["cerceve"].birlestir(ekstruzyon(u, yuvarlak_dikdortgen(-0.196, -0.146, 0.196, 0.146, 0.016), [], -0.0045, 0.0045,
                                      ((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                                      r0=0.0015, r1=0.0015, adim=1))
    for x in (-0.100, 0.100):
        g["alu"].birlestir(u.silindir((x, -0.1465, 0.123), (x, 0.1465, 0.123), 0.0058, 12, False, False))
        for s in (1, -1):   # levha dibindeki bilezikler
            g["alu_siyah"].birlestir(u.silindir((x, 0.1385 * s, 0.123), (x, 0.1462 * s, 0.123), 0.0090, 12, True, True))
    # Ön koruma borusu (kubbenin altından geçer) ve üstündeki ışık yuvaları
    g["celik"].birlestir(tup_yol(u, [(0.176, -0.156, 0.010), (0.200, -0.150, 0.004), (0.2215, -0.118, -0.002), (0.2265, -0.060, -0.004),
                                     (0.2265, 0.060, -0.004), (0.2215, 0.118, -0.002), (0.200, 0.150, 0.004), (0.176, 0.156, 0.010)],
                                 0.0058, 10, 4, True))
    isik_konumlari = []
    for s in (1, -1):
        y, z = 0.112 * s, -0.0275
        g["alu_siyah"].birlestir(donel(u, (0.0, y, z), (1.0, 0.0, 0.0),
                                       [(0.186, 0.0), (0.186, 0.0135), (0.189, 0.0165), (0.224, 0.0165), (0.2265, 0.0185),
                                        (0.2305, 0.0185), (0.2305, 0.0150)], 24, 30.0))
        for xx in (0.196, 0.203, 0.210):   # soğutma kanatçıkları
            g["alu_siyah"].birlestir(torus(u, (xx, y, z), (1.0, 0.0, 0.0), 0.0172, 0.0014, 24, 6))
        g["lens"].birlestir(u.silindir((0.228, y, z), (0.2295, y, z), 0.0150, 24, False, True))
        g["alu_siyah"].birlestir(u.pahli_kutu((0.218, y, -0.0085), (0.008, 0.007, 0.0065), 0.002))   # kelepçe
        g["kablo"].birlestir(tup_yol(u, [(0.186, y, z), (0.176, y * 0.97, z - 0.004), (0.168, y * 0.84, z - 0.014),
                                         (0.160, y * 0.80, z - 0.022)], 0.0030, 6, 3, False))
        isik_konumlari.append((0.2335, y, z))

    # ---------------------------------------------------------------- alt donanım
    # Batarya tüpü (3", alüminyum), kapaklar ve askı kelepçeleri
    bz = 0.050
    g["alu"].birlestir(u.silindir((-0.138, 0.0, bz), (0.128, 0.0, bz), 0.0445, 32, False, False))
    g["alu_siyah"].birlestir(donel(u, (0.0, 0.0, bz), (1.0, 0.0, 0.0),
                                   [(0.128, 0.0468), (0.139, 0.0468), (0.142, 0.044), (0.142, 0.0)], 32, 30.0))
    g["alu_siyah"].birlestir(donel(u, (0.0, 0.0, bz), (-1.0, 0.0, 0.0),
                                   [(0.138, 0.0468), (0.147, 0.0468), (0.153, 0.040), (0.156, 0.026), (0.157, 0.0)], 32, 40.0))
    g["celik"].birlestir(u.silindir((0.142, 0.018, bz - 0.012), (0.1465, 0.018, bz - 0.012), 0.0055, 6, False, True))
    for x in (-0.085, 0.080):
        g["alu_siyah"].birlestir(donel(u, (0.0, 0.0, bz), (1.0, 0.0, 0.0),
                                       [(x - 0.007, 0.0445), (x - 0.007, 0.0472), (x + 0.007, 0.0472), (x + 0.007, 0.0445)], 32, 30.0))
        g["cerceve"].birlestir(u.pahli_kutu((x, 0.0, 0.0050), (0.009, 0.020, 0.0030), 0.0015))
    # DVL (alt, aşağı bakar)
    dx, dz = u.DVL[0], u.DVL[2]
    g["sonar"].birlestir(donel(u, (dx, 0.0, 0.0), (0.0, 0.0, 1.0),
                               [(0.0965, 0.0), (0.0965, 0.031), (0.0985, 0.033), (dz - 0.003, 0.033), (dz, 0.030), (dz, 0.0)], 32, 30.0))
    for k in range(4):
        t = math.pi / 4 + k * math.pi / 2
        p = (dx + 0.0175 * math.cos(t), 0.0175 * math.sin(t), dz)
        g["cam"].birlestir(u.silindir(p, u.ekle(p, (0.0, 0.0, 0.0016)), 0.0088, 16, False, True))
    # Fırlatma tüpleri (yatay iticilerle çakışmasın diye 0,16 m; A5 tüp merkezleri) ve eyerleri
    for t in u.TUPLER:
        g["tup"].birlestir(u.boru((t[0] - 0.080, t[1], t[2]), (t[0] + 0.080, t[1], t[2]), 0.026, 0.0215, 32))
        g["alu"].birlestir(u.boru((t[0] + 0.080, t[1], t[2]), (t[0] + 0.086, t[1], t[2]), 0.0285, 0.0215, 32))
        for x in (-0.050, 0.050):
            g["cerceve"].birlestir(u.pahli_kutu((x, t[1], (0.0045 + t[2] - 0.0245) / 2), (0.007, 0.011, (t[2] - 0.0245 - 0.0045) / 2), 0.002))
            g["alu_siyah"].birlestir(donel(u, (0.0, t[1], t[2]), (1.0, 0.0, 0.0),
                                           [(x - 0.006, 0.026), (x - 0.006, 0.0278), (x + 0.006, 0.0278), (x + 0.006, 0.026)], 28, 30.0))
    # Yatay iticiler (45° vektörlü) ve karın levhasına bağlayan ayaklar
    for merkez, yon in u.ITICILER[:4]:
        for k, p in itici(u, merkez, yon).items():
            g[k].birlestir(p)
        ua, va, a = u.dik_taban(yon)
        yan = u.capraz((0.0, 0.0, 1.0), a)
        g["nozul"].birlestir(u.pahli_kutu((merkez[0], merkez[1], 0.0215), (0.016, 0.0045, 0.0175), 0.003, (a, yan, (0.0, 0.0, 1.0))))
    # Kablolar: arka kapaktaki rakorlardan karın levhasının altına inen demet.
    for k, r in enumerate(rakorlar):
        yan = (r[1] / 0.030)
        uc = (-0.168, 0.030 * yan + 0.060 * (1 if yan > 0 else -1), 0.0090)
        g["kablo_sari" if k == 1 else "kablo"].birlestir(tup_yol(
            u, [r, (r[0] - 0.0085, r[1] * 1.1, r[2] + 0.004), (r[0] - 0.0075, r[1] * 1.6 + 0.0, r[2] * 0.25 + 0.0),
                (-0.2130, uc[1], 0.0020), (-0.1950, uc[1], 0.0100), uc], 0.0030, 6, 3, False))

    # Görsel ağ çarpışma zarfının içinde kalmalı (manifest sınır kutusu çarpışma kutusuyla aynı kalır).
    for ad, p in g.items():
        for q in p.p:
            for j in range(3):
                assert ZARF[0][j] - 1e-9 <= q[j] <= ZARF[1][j] + 1e-9, "görsel ağ zarf dışında: %s %s" % (ad, q)
    return mat, g, isik_konumlari


# --------------------------------------------------------------------------------------
# Deniz tabanı görseli: kum (değişken çözünürlüklü ağ), kaya kümeleri, deniz çayırı, kum dokusu
# --------------------------------------------------------------------------------------

TABAN_GORSEL_YARI = 250.0     # kumun görsel yarı genişliği (m); çarpışma kutusu ±80 m'de kalır
TABAN_INCE = 0.6              # merkez bölgede ağ aralığı (m)
TABAN_INCE_YARI = 12.0
TABAN_BUYUME = 1.22


def _yumusak(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def taban_z(u, x, y):
    """Kumun yerel z'si (aşağı +). Çarpışma üst yüzeyinin (TABAN_YEREL_DERINLIK) ALTINDA kalır: araç
    çarpışma tabanına oturduğunda kuma gömülmüş görünmez. Merkezde (REF ışını) ve hedefin altında iki yüzey
    çakışır; kabartı merkezden uzaklaştıkça büyür (yakında santimetreler, 40 m ötede bir metreye yakın)."""
    r = math.hypot(x, y)
    uzak = _yumusak(6.0, 40.0, r)
    kumul = 0.5 + 0.5 * math.sin(0.19 * x + 0.11 * y + 0.4) * math.cos(0.07 * x - 0.13 * y + 1.7)
    kumul = 0.6 * kumul + 0.4 * (0.5 + 0.5 * math.sin(0.052 * x + 0.083 * y + 5.1))
    orta = 0.5 + 0.5 * math.sin(0.83 * x - 0.41 * y + 2.9) * math.sin(0.37 * x + 0.71 * y + 0.6)
    kabarti = kumul * 0.95 * uzak + orta * (0.03 + 0.11 * uzak)
    d = math.hypot(x - u.HEDEF_TABAN_NE[0], y - u.HEDEF_TABAN_NE[1])
    kabarti *= _yumusak(1.5, 6.0, d) * _yumusak(0.0, 2 * TABAN_INCE, r)
    return u.TABAN_YEREL_DERINLIK + kabarti


def kum_dokusu(u, n=512):
    """Döşenebilir kum dokusu (sRGB): ince tane gürültüsü, koyu ve açık (kabuk kırığı) benekler. Yönlü
    çizgi yoktur (dalga izi gölgelendiricide normal olarak gelir); renk sayısı ≤ 256 (paletli PNG)."""
    rnd = random.Random(11)

    def izgara(boyut):
        return [[rnd.random() for _ in range(boyut)] for _ in range(boyut)]

    katmanlar = [(izgara(6), 6, 0.30), (izgara(17), 17, 0.24), (izgara(48), 48, 0.22), (izgara(128), 128, 0.24)]
    benek = izgara(256)

    def deger(iz, gg, a, b):
        x, y = a * gg, b * gg
        x0, y0 = int(math.floor(x)) % gg, int(math.floor(y)) % gg
        x1, y1 = (x0 + 1) % gg, (y0 + 1) % gg
        fx, fy = x - math.floor(x), y - math.floor(y)
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        p = iz[y0][x0] * (1 - fx) + iz[y0][x1] * fx
        q = iz[y1][x0] * (1 - fx) + iz[y1][x1] * fx
        return p * (1 - fy) + q * fy

    pk = bytearray()
    for j in range(n):
        v = j / n
        for i in range(n):
            a = i / n
            gur = sum(deger(iz, gg, a, v) * w for iz, gg, w in katmanlar)
            b = 0.80 + 0.36 * (gur - 0.5)
            t = benek[(j // 2) % 256][(i // 2) % 256]
            if t > 0.972:
                b *= 1.22          # kabuk kırığı
            elif t < 0.05:
                b *= 0.70          # koyu tane
            q = max(0, min(199, int(b * 170.0)))
            pk += bytes((min(255, int(q * 1.10)), min(255, int(q * 1.00)), min(255, int(q * 0.78))))
    return u.png_yaz(n, n, bytes(pk))


def kaya(u, merkez, r, rnd, alt_bolme=2, olcek=(1.0, 1.0, 0.7), gomme=0.3):
    """Yumuşak gölgeli, yumrulu kaya: alt bölünmüş ikosferin köşeleri birkaç rastgele yönlü dalgayla yer
    değiştirir; köşe normalleri komşu yüzlerden. Alt kısmı kuma gömülüdür (z aşağı +)."""
    t = (1.0 + math.sqrt(5.0)) / 2.0
    ks = [u.birim(k) for k in ((-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t),
                               (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1))]
    yz = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
          (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10),
          (8, 6, 7), (9, 8, 1)]
    for _ in range(alt_bolme):
        orta = {}

        def om(i, j):
            key = (min(i, j), max(i, j))
            if key not in orta:
                ks.append(u.birim(u.olc(u.ekle(ks[i], ks[j]), 0.5)))
                orta[key] = len(ks) - 1
            return orta[key]

        yeni = []
        for a, b, c in yz:
            ab, bc, ca = om(a, b), om(b, c), om(c, a)
            yeni += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        yz = yeni
    dalgalar = []
    for k in range(7):
        yon = u.birim((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1) + 1e-3))
        dalgalar.append((yon, rnd.uniform(1.3, 2.4) * (1 + k * 0.55), rnd.uniform(0, 6.28), 0.20 / (1 + k * 0.6)))
    pk = []
    for k in ks:
        s = 1.0
        for yon, f, faz, gen in dalgalar:
            s += gen * math.sin(f * u.nokta(k, yon) + faz)
        pk.append((merkez[0] + k[0] * r * s * olcek[0], merkez[1] + k[1] * r * s * olcek[1],
                   merkez[2] + gomme * r * olcek[2] + k[2] * r * s * olcek[2]))
    nrm = [(0.0, 0.0, 0.0)] * len(pk)
    ic = (merkez[0], merkez[1], merkez[2] + gomme * r * olcek[2])
    for a, b, c in yz:
        g = u.capraz(u.cikar(pk[b], pk[a]), u.cikar(pk[c], pk[a]))
        if u.nokta(g, u.cikar(pk[a], ic)) < 0:
            g = u.olc(g, -1.0)
        for i in (a, b, c):
            nrm[i] = u.ekle(nrm[i], g)
    parca = u.Parca()
    idx = [parca.kose(pk[i], u.birim(nrm[i])) for i in range(len(pk))]
    for a, b, c in yz:
        g = u.capraz(u.cikar(pk[b], pk[a]), u.cikar(pk[c], pk[a]))
        if u.nokta(g, u.cikar(pk[a], ic)) < 0:
            parca.ucgen(idx[a], idx[c], idx[b])
        else:
            parca.ucgen(idx[a], idx[b], idx[c])
    return parca


def taban_gorsel(u):
    """Deniz tabanının görsel parçaları: (kum, kaya, kaya_koyu, cayir) Parca'ları. Çarpışma ağına dokunmaz;
    kayalar ve bitkiler yalnız görseldir (sonar çarpışma kutusunu görür, A7-K27)."""
    # ---- kum: merkezde ince, dışa doğru seyrekleşen ağ
    eksen = [0.0]
    adim = TABAN_INCE
    while eksen[-1] < TABAN_GORSEL_YARI:
        if eksen[-1] >= TABAN_INCE_YARI:
            adim *= TABAN_BUYUME
        eksen.append(min(TABAN_GORSEL_YARI, eksen[-1] + adim))
    eksen = [-e for e in reversed(eksen[1:])] + eksen
    eksen = [round(e, 6) for e in eksen]
    n = len(eksen)
    kum = u.Parca()
    for j in range(n):
        for i in range(n):
            x, y = eksen[i], eksen[j]
            e = 0.05
            dzdx = (taban_z(u, x + e, y) - taban_z(u, x - e, y)) / (2 * e)
            dzdy = (taban_z(u, x, y + e) - taban_z(u, x, y - e)) / (2 * e)
            kum.kose((x, y, taban_z(u, x, y)), u.birim((dzdx, dzdy, -1.0)), (x / 4.0, y / 4.0))
    for j in range(n - 1):
        for i in range(n - 1):
            a = j * n + i
            b, c, d = a + 1, a + n, a + n + 1
            kum.ucgen(a, c, b)     # yukarıdan (−z) bakınca saat yönünün tersi
            kum.ucgen(b, c, d)
    p = kum.p
    nn = u.capraz(u.cikar(p[kum.i[1]], p[kum.i[0]]), u.cikar(p[kum.i[2]], p[kum.i[0]]))
    assert nn[2] < 0, "taban üçgenleri ters"

    def serbest(x, y, pay):
        return (math.hypot(x - u.HEDEF_TABAN_NE[0], y - u.HEDEF_TABAN_NE[1]) > 3.0 + pay and math.hypot(x, y) > 5.0 + pay)

    # ---- kayalar: kümeler (bir iri, birkaç orta, çevresinde küçük taşlar) ve dağınık tek taşlar
    rnd = random.Random(3)
    kayalar = [u.Parca(), u.Parca()]
    for kume in range(11):
        while True:
            aci, uz = rnd.uniform(0, 2 * math.pi), rnd.uniform(6.5, 60.0)
            cx, cy = uz * math.cos(aci), uz * math.sin(aci)
            if serbest(cx, cy, 2.5):
                break
        hedef = kayalar[kume % 2]
        r = rnd.uniform(0.45, 1.15)
        hedef.birlestir(kaya(u, (cx, cy, taban_z(u, cx, cy)), r, rnd, 2,
                             (rnd.uniform(0.9, 1.5), rnd.uniform(0.9, 1.4), rnd.uniform(0.5, 0.8))))
        for _ in range(rnd.randint(2, 4)):
            a2, d2 = rnd.uniform(0, 2 * math.pi), rnd.uniform(0.8, 2.2) * r + 0.3
            x, y = cx + d2 * math.cos(a2), cy + d2 * math.sin(a2)
            hedef.birlestir(kaya(u, (x, y, taban_z(u, x, y)), rnd.uniform(0.16, 0.42), rnd, 2,
                                 (rnd.uniform(0.8, 1.4), rnd.uniform(0.8, 1.4), rnd.uniform(0.5, 0.85))))
        for _ in range(rnd.randint(5, 9)):
            a2, d2 = rnd.uniform(0, 2 * math.pi), rnd.uniform(0.6, 3.6) * r + 0.3
            x, y = cx + d2 * math.cos(a2), cy + d2 * math.sin(a2)
            kayalar[rnd.randint(0, 1)].birlestir(kaya(u, (x, y, taban_z(u, x, y)), rnd.uniform(0.05, 0.14), rnd, 1,
                                                      (rnd.uniform(0.8, 1.5), rnd.uniform(0.8, 1.5), rnd.uniform(0.5, 0.9))))
    for _ in range(90):
        while True:
            x, y = rnd.uniform(-26, 26), rnd.uniform(-26, 26)
            if serbest(x, y, -2.6):
                break
        kayalar[rnd.randint(0, 1)].birlestir(kaya(u, (x, y, taban_z(u, x, y)), rnd.uniform(0.04, 0.16), rnd, 1,
                                                  (rnd.uniform(0.8, 1.5), rnd.uniform(0.8, 1.5), rnd.uniform(0.45, 0.9))))

    # ---- deniz çayırı: çayırlık yamalar; her öbek üç çapraz karttır (yaprak demeti dokusu, UV.y: uç 0 → kök 1)
    rnd = random.Random(17)
    cayir = u.Parca()

    def obek(ox, oy, olcek):
        oz = taban_z(u, ox, oy)
        aci0 = rnd.uniform(0, math.pi)
        for k in range(3):
            ya = aci0 + k * math.pi / 3 + rnd.uniform(-0.25, 0.25)
            gen = rnd.uniform(0.34, 0.50) * olcek
            boyu = rnd.uniform(0.40, 0.70) * olcek
            ex, ey = math.cos(ya), math.sin(ya)
            # Kart normali yukarıya yatırılır: demet, zemin gibi yumuşak aydınlanır (kart kenarı belli olmaz).
            nrm = u.birim((-ey * 0.35, ex * 0.35, -1.0))
            kx, ky = ox + rnd.uniform(-0.04, 0.04), oy + rnd.uniform(-0.04, 0.04)
            a0 = cayir.kose((kx - ex * gen / 2, ky - ey * gen / 2, oz + 0.02), nrm, (0.0, 1.0))
            b0 = cayir.kose((kx + ex * gen / 2, ky + ey * gen / 2, oz + 0.02), nrm, (1.0, 1.0))
            c0 = cayir.kose((kx + ex * gen / 2, ky + ey * gen / 2, oz + 0.02 - boyu), nrm, (1.0, 0.0))
            d0 = cayir.kose((kx - ex * gen / 2, ky - ey * gen / 2, oz + 0.02 - boyu), nrm, (0.0, 0.0))
            cayir.ucgen(a0, b0, c0)
            cayir.ucgen(a0, c0, d0)

    for yama in range(13):
        while True:
            aci, uz = rnd.uniform(0, 2 * math.pi), rnd.uniform(5.5, 40.0)
            cx, cy = uz * math.cos(aci), uz * math.sin(aci)
            if serbest(cx, cy, 1.0):
                break
        yr = rnd.uniform(1.4, 3.2)
        for _ in range(int(5.0 * yr * yr)):
            a2, d2 = rnd.uniform(0, 2 * math.pi), yr * math.sqrt(rnd.random())
            obek(cx + d2 * math.cos(a2), cy + d2 * math.sin(a2), 1.0 - 0.35 * (d2 / yr) ** 2)
    for _ in range(46):   # dağınık tek öbekler
        while True:
            x, y = rnd.uniform(-30, 30), rnd.uniform(-30, 30)
            if serbest(x, y, -0.5):
                break
        obek(x, y, rnd.uniform(0.55, 0.9))
    return kum, kayalar[0], kayalar[1], cayir


def cayir_dokusu(u, n=256):
    """Yaprak demeti dokusu (sRGB, paletli; zemin saydam): alt ortadan yelpaze gibi açılan şerit yapraklar.
    Satır 0 yaprak uçları, son satır kök. Her yaprak yüksekliğin işlevi olarak (merkez, yarı genişlik)
    ile doldurulur; kenar yumuşatma yoktur (glTF alphaMode MASK)."""
    rnd = random.Random(23)
    ZEMIN = (0, 0, 0)
    pk = [[ZEMIN] * n for _ in range(n)]
    yapraklar = []
    for k in range(17):
        yapraklar.append((0.5 + rnd.uniform(-0.20, 0.20),       # kök x
                          rnd.uniform(-0.30, 0.30),              # uçtaki yatay kayma
                          rnd.uniform(0.50, 0.98),               # boy
                          rnd.uniform(0.012, 0.021),             # kökte yarı genişlik
                          rnd.uniform(0.75, 1.15),               # ton
                          rnd.random() < 0.18))                  # kahverengiye dönmüş yaprak
    yapraklar.sort(key=lambda y: y[2])   # uzunlar en son (öne) çizilsin
    for kx, kay, boyu, yg, ton, kuru in yapraklar:
        for j in range(n):
            h = (n - 1 - j) / (n - 1) / boyu          # 0 kök … 1 uç
            if h > 1.0:
                continue
            xc = kx + kay * h * h * boyu
            w = yg * (1.0 - h ** 2.2) + 0.004
            x0, x1 = int(round((xc - w) * n)), int(round((xc + w) * n))
            for i in range(max(0, x0), min(n, x1 + 1)):
                kenar = abs((i + 0.5) / n - xc) / w
                isik = (0.42 + 0.62 * h) * ton * (1.0 - 0.28 * kenar) * (1.12 if kenar < 0.18 else 1.0)
                if kuru:
                    renk = (0.42 * isik, 0.36 * isik, 0.14 * isik)
                else:
                    renk = (0.16 * isik, 0.46 * isik, 0.12 * isik)
                # Renk basamakları (palet ≤ 256): 1/24 adım; zemin rengi (0,0,0) yapraklarda kullanılmaz.
                pk[j][i] = tuple(max(8, min(255, int(round(c * 24)) * 255 // 24)) for c in renk)
    veri = bytearray()
    for j in range(n):
        for i in range(n):
            veri += bytes(pk[j][i])
    return u.png_yaz(n, n, bytes(veri), saydam=ZEMIN)
