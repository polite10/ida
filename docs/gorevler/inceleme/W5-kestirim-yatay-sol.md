# sol incelemesi: fark.diff

## Hüküm

**Düzeltme gerekli.** Farkın tamamı okundu. Aşağıdaki iki sayısal hata güncel çalışma ağacında (`557a22d`) hâlâ geçerli.

K21 sınıfında bir emniyet girdisinin uygulanmaması, geç uygulanması veya bir gevşetmenin yanlış kabul edilmesi bu incelemede somut olarak kanıtlanmadı. Bulgular statik inceleme ve bağımsız hesaplara dayanıyor; derleme, test veya kart denemesi yapılmadı. Hiçbir dosya değiştirilmedi.

## Düzeltilmesi gerekenler

| # | Yer | Sorun | Doğrusu / önerilen düzeltme | Önem |
|---|---|---|---|---|
| 1 | `core/src/kestirim/kes_yatay.c:615`, `:633`, `:678`; `blok_sifirla`, `:200` | **GNSS’e sıfırlama montaj kolunun belirsizlik katkısını siliyor.** Konum `p_a − Rl_a` ile hesaplanırken konum kovaryansı yalnız `σ_g² I` yapılıyor; tutumla çapraz kovaryans da siliniyor. Hız sıfırlamasında `v_a − R(ω × l_a)` kullanıldığı hâlde yalnız `R_GNSS_V² I` yazılıyor; tutum ve gyro sapması katkıları yok. Böylece belirsiz bir dönüşümden elde edilen durum gereğinden kesin bildiriliyor. Bu, `docs/mimari/02-ortak-cekirdek.md` §2.3.4’teki “R + kol belirsizliği” gereğine de uymuyor. | İlk kurulum ve geri dönüş sıfırlamalarında dönüştürülmüş ölçümün kovaryansını Jacobian’larla hesapla. Konumda tutum; hızda tutum ve gyro sapması katkılarını kapsa. Çapraz kovaryansları silme yaklaşımı korunacaksa belirsizliği muhafazakâr biçimde sınırla. Düşük GNSS gürültüsü ve sıfır olmayan kolla sınama ekle. | kritik |
| 2 | `core/src/kestirim/kestirim.c:324`, `:827`, `:834` | **Ping1D ölçümü yanlış zamandaki yönelimle düşeye izdüşürülüyor.** `ping_ornegi` ham menzili saklıyor; `irtifa_guncelle` bunu sonraki çağrıların güncel `q_o` değeriyle yeniden dönüştürüyor. Araç örnekler arasında dönerse, derinliği değişmese bile bildirilen irtifa değişiyor ve gerçek mesafeden büyük çıkabiliyor. Eğim kabulü de ölçüm anı yerine güncel duruşa uygulanıyor. DVL montaj kolu düzeltmesinde aynı zaman karışıklığı var. | İzdüşümü, eğim kabulünü ve montaj kolu düzeltmesini ölçümün `t_meas` anındaki yönelimle yap. Saklanan irtifayı güncel ana taşıyacaksan bunu ayrı bir hareket düzeltmesiyle yap. Gecikmeli ölçüm sırasında yalpa değişimini sınayan test ekle. | kritik |

## Yeniden hesaplananlar

- **Bulgu 1 — konum:** `R = I`, anten kolu `(2, 0, 0)` m, yön belirsizliği `0,1 rad`, GNSS eksen belirsizliği `0,01 m` olsun. Anten kolunun doğu konumuna katkısı yaklaşık `2 × 0,1 = 0,2 m` olur. Bağımsız hatalar için doğru standart sapma `√(0,01² + 0,2²) = 0,20025 m`; kod sıfırlamada **0,01 m** yazıyor. Bu, kol hatasının ilk mertebe hesabıdır; çalıştırılmış kabul testi değildir. Kullanılan dönme Jacobian’ı [Solà §4.3.4](https://arxiv.org/html/1711.02508v1) ile uyumludur.
- **Bulgu 1 — hız:** aynı 2 m kol, ilgili gyro sapmasında `0,01 rad/s` belirsizlik ve `R_GNSS_V = 0,005 m/s` için yalnız bu iki katkı bile `√(0,005² + 0,02²) = 0,02062 m/s` verir; kod **0,005 m/s** yazıyor.
- **Bulgu 2:** düz dipte O_b irtifası 10 m, ölçüm anında yalpa 35°, yunuslama sıfır ve varsayılan Ping kolu `(-0,08; 0,08; 0,14)` m olsun. Kolun düşey bileşeni `0,160567 m`, ölçülen menzil **12,011729 m** olur. Ölçüm anındaki dönüşüm doğru olarak **10 m** verir. Yeni ping gelmeden araç düz duruşa dönerse mevcut kod **12,151729 m** bildirir: **2,151729 m fazla**. Ölçüm anındaki eğim kosinüsü `0,819152` olduğundan örnek 0,8 eşiğini de sağlar.
- Beş örneğin 5 Hz’de nitelendirilmesi için ilk ve son örnek arası **0,8 s**. Üçüncü ret için aynı aralık **0,4 s**; 150 ms ufuk gecikmesiyle yaklaşık **0,55 s**. İlgili test beklentileri bu hesaplarla uyumlu.
- `KAPI_G2 = 11,83` için iki serbestlik dereceli ki-kare dağılımında birikimli olasılık `1 − exp(−11,83/2) = 0,99730134`.
- Farktaki birleşik parametre sayısı: `159 + 32 + 5 = 196`.

## İskelete ya da diğer bölümlere notlar

- Bulgu 2, iskelet §3.1’in ölçüm zamanı ayrımıyla ilişkilidir. Belgelenmiş “son örnekten beri derinlik değişimini eklememe” sınırı, eski menzili yeni yönelimle dönüştürmeyi açıklamıyor.
- W5-K24/K25’te kabul edilmiş ölü hesap sınırları ve önceki incelemeden sonra düzeltilmiş sorunlar yeniden bulgu yapılmadı.
- Dönüşüm kabulleri [ESA Navipedia](https://gssc.esa.int/navipedia/index.php/Transformations_between_ECEF_and_ENU_coordinates) üzerinden denetlendi. NGA WGS‑84 sayfası ve UPC’deki Solà PDF’si zaman aşımına uğradı; Solà’nın arXiv HTML metnine erişildi. FAA PDF’si açıldı fakat sabitlere yönelik metin araması zaman aşımına uğradı; bu erişilemeyen içeriklerden doğrulama sonucu çıkarılmadı.
- Depodaki performans ve kart ölçümü kayıtları bu incelemede bağımsız olarak doğrulanmadı.