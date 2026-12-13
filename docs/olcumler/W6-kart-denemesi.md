# W6-kart-denemesi — W6 görevlerinin kartta (HIL) denenmesi

| | |
|---|---|
| Tarih | 2026-12-13; kullanıcı kartı taktı ve W6 güncellemelerini kartta denemeyi istedi (K53) |
| Yapan | mimar oturumu (Fable); elle ölçüm ve gözlem, kabul testi değildir (K35: otomatik test yazılmadı ve koşturulmadı) |
| Kart | STM32U5A9J-DK |
| Kart yazılımı | protokol 1.1, `fw_git 0xDF38909C`; 2026-12-01'de yüklenmişti, bu işte yeniden yüklenmedi |
| Simülatör | `build/host-release` (2026-12-01 derlemesi); W6 C/C++ kodunu değiştirmediği için yeniden derlenmedi |
| Ortak koşul | HIL 1×, sonar açık (Ping1D + Ping360), varlık kümesi `assets/kayalik` |
| Niteliği | **Her sayı tek koşudur**; dağılım ya da güven aralığı yoktur |

## 1. İnceleme görevi, canlı gösterimle

- Senaryo: `scenarios/inceleme-kayalik-hil.toml`, `tools/canli.sh` ile başlatıldı. Koşunun ilk ≈ 4 dakikasında web paneli ve 3B pencere de açıktı; kullanıcı izledi.
- Sonuç: 420 s, durum `bitti`, `gecerli = true`, geçerlilik nedeni yok.
- `parti_gonderilen` 84 000; `parti_kacirildi` 0; `sim_gecikmesi` 0; `oturum_kopma` 0.

## 2. Tarama görevi, başsız

- Senaryo: `scenarios/tarama-kayalik-hil.toml`; başsız (A3 açık; panel ve 3B yok; kayıt açık).
- Sonuç: 900 s, durum `bitti`, `gecerli = true`, geçerlilik nedeni yok.
- `parti_gonderilen` 180 000; `parti_kacirildi` 0; `sim_gecikmesi` 0; `oturum_kopma` 0.
- Kapanış satırı: Ping1D 18 000 ve Ping360 13 333 kayıt; kayıp 0, kuyruk taşması 0, tampon yetersiz 0; dünya sonar adımı en uzun 24,8 µs.
- Kayıttan görev ilerlemesi: `SCAN_LINES` 74–795 s; görev 819 s'de tamamlandı; DISARM 891 s. SIL koşusuyla aynı saniyeler.

## 3. Gönderilenler

Yalnız `baslat` komutu gönderildi. Atış, silahlandırma fişi ve kilitlenme komutu gönderilmedi.

## 4. Doğrulanmayanlar

- Kartın kendi ölçüm bloğu (ekran dilimi, `S_kart`, ana döngü turu) okunmadı.
- Tarama koşusunda panel ve 3B açık değildi; panel, 3B ve kayıt birlikte açıkken kartlı koşu denenmedi.
- Windows'ta denenmedi.
- Kayalık sahnenin 3B görünümü için kullanıcı sorun bildirmedi; mimar ayrıca görüntü almadı.
- Tek koşular; tekrarlanabilirlik ölçülmedi. Bağımsız doğrulanması gereken: iki sonucun yeniden koşuda da geçerli bitmesi.
