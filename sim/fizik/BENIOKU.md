# sim/fizik — fizik çekirdeği (`ida_fizik`)

Başsız ve belirlenimci 6 serbestlik dereceli fizik kitaplığı (W3-fizik, dilim 1; görev belgesi `docs/gorevler/W3-fizik.md`). İş parçacığı, dosya, saat ve ağ kullanmaz. Dayanak: iskelet §3.1, §4, §5; `docs/mimari/04-simulator-cekirdegi.md` §2.1–§2.4, §2.7, §2.10; A5 §3.2–§3.5, §3.9, §3.13, Ek A.

| Dosya | İçerik |
|---|---|
| `include/ida/fizik/parametreler.hpp` | `AracParametreleri`, `OrtamParametreleri`, `BaslangicDurumu` (alan adları A5 anahtarlarıyla aynı), `SayisalAyarlar`; `ida0_arac()`, `havuz_ortami()` |
| `include/ida/fizik/kutle_durumu.hpp` | Üç kütle durumunun türetilmesi (A5-K23, K24) |
| `include/ida/fizik/dunya.hpp` | `Dunya`: kurulum, `adim()`, `itici_komutu_ver(adim_no, pwm_us)`, `durum()` anlık görüntüsü |
| `src/` | Hidrostatik (kapalı ağ kırpma), dalga alanı (`dalga.*`), itici ve ESC modeli, en küçük güç modeli, hareket denklemi ve RK4 |
| `deneme/ida_fizik_deneme.cpp` | Açık çevrim PWM profilini koşturup CSV yazan araç |
| `test/` | CTest testleri (`sim.fizik.*`), kabul maddeleri 1–9 dahil |

Bu sürümde yok: rüzgâr gövdesi, çarpışma ve temas (havuz tabanı yok), torpido ayrılması, B0/B1 30Q batarya hücre haritaları (A5 1.0 yalnız `ideal` kaynak kabul eder), sensörler, zaman yöneticisinin gerçek zaman kısmı. Yüzerlik geometrisi A7 gelene kadar 04 §2.6'daki yer tutucu kutu ve tüplerdeki torpidolar için sferoid ağlarıdır.

## Dalga modeli — 04 §2.5'ten sapmalar ve rastgele sayı sayaç ataması (A5-K110)

`src/dalga.cpp` içindeki doğrusal (Airy) sonlu derinlik dalga üreteci (`pierson_moskowitz`, DNV düzeltmeli `jonswap`; `tek_yon`, `cos2s`; bağlayıcı faz `θ_i = ω_i t − k_i (x cos β_i + y sin β_i) + φ_i`, 04 §2.4, AB-190) iki noktada `docs/mimari/04-simulator-cekirdegi.md` §2.5 formülünden bilinçli olarak ayrılır:

1. **Bileşen başına tek rastgele yön:** 04 §2.5 genliği iki boyutlu `(ω, β)` ızgarasında `a_{ij} = sqrt(2 S(ω_i) D(β_j) Δω Δβ)` ile tanımlar. Bu gerçeklemede `N` bileşen (1–256) yalnız frekans ekseninde `[0,5 ω_p, 3,0 ω_p]` aralığına eşit genişlikli `N` bant (`Δω = 2,5 ω_p / N`) olarak bölünür; `yayilim = cos2s` ve `N > 1` iken her bileşen için `D(δβ) ∝ cos^(2s)(δβ / 2)` dağılımından `[−π, π]` içinde 256 adımlı parçalı doğrusal ters CDF ile tek bir rastgele yön `β_i = β_0 + δβ_i` çekilir (`tek_yon` ya da `N == 1` iken `β_i = β_0`).
2. **Bant enerjisinin `H_s`'ye yeniden ölçeklenmesi:** Her bileşenin ham enerjisi `e_i = S(ω_i) Δω` (`N == 1` için `H_s² / 16`) hesaplandıktan sonra toplam ham enerji `m_{0,ham} = Σ e_i` hedef enerjiye (`m_{0,hedef} = H_s² / 16`) oranlanır (`olcek = m_{0,hedef} / m_{0,ham}`) ve bileşen genliği `a_i = sqrt(2 e_i · olcek)` alınır. Böylece `[0,5 ω_p, 3,0 ω_p]` bant kesmesi ve sonlu `N` ayrıklaştırması altında `4 √m₀ = H_s` tam korunur.

**Rastgele sayı sayaç ataması (A5 Ek D; A5-K83, K110, K111):**

- **Akış adı:** `"fizik/dalga"` (`SHA-256("IDA-A5-RNG-1\0" || le64(ana_tohum) || "fizik/dalga\0")` çıktısının ilk 8 baytı küçük-uçlu 2 × `uint32` olarak Philox4x32-10 anahtarıdır).
- **Sayaç (bileşen `i = 0 … N − 1`):** `n = uint64(i)` (`c0 = low32(i)`, `c1 = high32(i)`), `c2 = 0`, `c3 = 0`.
- **Sözcük ataması (`u(w) = (w + 0,5) · 2⁻³²`):**
  - `w[0]` → `u_frek`: `i`. frekans bandı içi konum (`ω_i = w_min + (i + u_frek) Δω`; `N == 1` iken `ω_0 = ω_p`),
  - `w[1]` → `u_faz`: başlangıç fazı (`φ_i = 2π · u_faz`),
  - `w[2]` → `u_yon`: `cos2s` ters CDF yön örneklemesi (`β_i = β_0 + δβ(u_yon, s)`),
  - `w[3]` → kullanılmaz (ayrılmış).

Deneme: `build/host-release/sim/fizik/ida_fizik_deneme --sure 120 --cikti cikti.csv` (yerleşik profil) ya da `--profil profil.csv` (her satır `t_s, pwm0, …, pwm7`, kanal sırası, µs).
