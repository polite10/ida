# W5-neon3 · Kayıt uçları, izleme sürücüsü ve dalga önbelleği düzeltme turu (rapor)

| | |
|---|---|
| Görev | Neon incelemesi 3'ün (`docs/gorevler/inceleme/W5-neon-inceleme-3.md`) kayıt/izleme ve dalga bulguları: Ö-6, Ö-7, Ö-8, Ö-9, K-3, K-4, Ö-10, K-5; uçtan uca denemeden B2 ve N3 (`docs/olcumler/W5-kayit-izleme-deneme.md`) |
| Uygulayan | `ida-hafif-uygulayici` (Sonnet; Sol kullanım sınırına takıldığı için) |
| Taban | `claude/fable-improvements-review-124bc4` ucu `bb614e3` (bu dal ondan `--ff-only` ile alındı) |
| Makine | Apple M3 Pro, macOS, `host-release` (AppleClang). Makine boş değildi (yük ortalaması 2–8; başka oturumların süreçleri çalışıyordu) |
| Niteliği | **Elle yapılan deneme; kabul testi değildir.** Test yazılmadı, `ctest`/`npm test` koşturulmadı (K35). Sayılar "ölçüm, SIL, bu Mac"; çoğu tek koşu ya da birkaç koşudur, dağılım yoktur |
| Derleme | `cmake --build build/host-release --target ida_sim ida_kayit_dok`: hatasız, **derleyici uyarısı 0** (taban ve her yeniden derleme) |
| Dokunulmayanlar | `sim/kopru/`, `bilesik_komut.*`, `sunucu.cpp`'nin manual/bileşik komut satırları, `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `docs/sozlesmeler/`, `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/`; acil durdurma / silahlandırma / atış izni yolları |

## 1. Özet

| Bulgu | Güncel kodda doğru mu | Yapılan | Nasıl denendi |
|---|---|---|---|
| Ö-6 izlenen kayıt silinebiliyor; silme `etkin_m_` kilidini disk G/Ç boyunca tutuyor | Doğru (gerçek sim'de eski ikiliyle yeniden üretildi) | İzlenen kayıt 409 `gecersiz_durum` ile korunur; silme kilit dışında, `siliniyor_` işaretiyle | Eski/yeni ikili, 288 MB ve 10,9 MB kayıtlar |
| Ö-7 `sonuc`/`uyari` sınırları, halka dolunca sessiz düşme | Doğru (kod okuması); doğal tetik yok | `neden` ≤ 64 kod noktası; `uyari` ileti ≤ 200 kod noktası/400 bayt, geçerli UTF-8; `olay`/`sonuc` sınırlı yeniden deneme | Yardımcı işlev depo dışı betikle; sim'de yan etkisizlik |
| Ö-8 büyük kayıtta dünya iş parçacığı bloklanıyor; `halka_bekle` sonsuz | Doğru, ama şiddeti iddiadan düşük (ölçüm aşağıda) | `izleme/ara` taraması 8 ms dilimlere bölündü; `halka_bekle` 3 s sınırlı | Eski/yeni ikili, 288 MB kayıt |
| Ö-9 asenkron/indirme bağlantısı yer açmak için kapatılabiliyor | Doğru, **gerçek sim'de yeniden üretildi** (eski ikili 5/5 kesik indirme) | `dogrulanmis_suren` korumasına eklendi | Eski/yeni ikili |
| K-3 (1)(2) | Doğru ama **dokunulmadı** (emniyet yolu / uygulanmayan uç) | — | — |
| K-3 (3)(4)(5) | (3) doğru; (4) mekanizma doğru, denemede tetiklenmedi; (5) Windows'a özgü | (3) `t_ns` ≥ 0 kırpması; (4) bayrak denetimi; (5) kök yolu denetimi | (3)(5) okuma + derleme; (4) denendi, tekrar görülmedi |
| K-4 (1) v1 kanalı uyarısız atlanıyor | Doğru (kod okuması) | Oturum başına kanal başına bir `uyari` (`kayit_kanal_surumu`) | Yalnız yanlış pozitif yok denendi |
| K-4 (2) `izleme/bitir` sonrası `a1_oturum` sıçraması | Doğru, gerçek sim'de görüldü (`255 → 0`) | Önceki kod `bitir`de geri yazılır | Eski/yeni ikili |
| Ö-10 geri getirici önbellek anahtarı eksik | Doğru **ama bugün tetiklenmiyor** (kurulumdan sonra kütle/yoğunluk/ağ/dalga değiştiren yöntem yok) | Anahtara parmak izi + `geri_getirici_nesil`; `geri_getirici_gecersiz_kil()` | `cmp`: iki koşunun CSV'si bayt bayt aynı |
| K-5 `span` ve boş tampon denetimi | Doğru, bugün tetiklenmiyor | Boyut denetimi + `ω·t` yedeği; boş tamponun `yeni_poz`da kurulması | `cmp` (yukarıdaki) |
| B2 `kayit_durumu` olayı üretilmiyor | Doğru; sözleşme **tanımlıyor** (A3 Tablo 3.5 tür 15; `olay_kayit_durumu`: `basladi`, `kapandi`, …) | Açılışta `basladi`, kapanışta `kapandi` üretilir | Eski/yeni ikili; olaydan hemen sonra `GET /kayitlar` |
| N3 `GET /kayitlar` her çağrıda tüm dosyaları tarıyor | Doğru (ölçüldü) | Boyut + değişiklik zamanı + dosya kimliği anahtarlı küçük önbellek | Eski/yeni ikili |

## 2. Ayrıntılar

Satır numaraları taban (`bb614e3`) içindir. "Eski ikili": değişiklikten önce derlenip kopyalanan `ida_sim`; "yeni ikili": değişikliklerden sonraki.

### Ö-6 · İzlenen kaydın silinmesi ve kilit

**Doğrulama (güncel kod):** `KayitUclari` yalnız canlı koşunun kaydını (`etkin_run_id_`) korur (`kayit_uclari.cpp:385-391`); `IzlemeSurucu` açtığı kaydı `KayitUclari`'na bildirmiyordu (`izleme_surucu.cpp:376-401`). `isle(sil)` `etkin_m_` kilidini `Dosya::sil` boyunca tutuyordu; aynı kilidi dünya iş parçacığı kayıt açarken/kapatırken alır (`etkin_kayit`, `kayit_uclari.cpp:312-316`).

**Gerçek sim, eski ikili:** izleme sürerken `POST /kayitlar/{A}/sil {onay:true}` → 200; dosya diskten gitti, `GET /kayitlar` listesinden düştü, oynatma açık tanıtıcıdan sürdü (`ara` uygulandı); `bitir`den sonra aynı kimlik 404.

**Yapılan:**
- `KayitUclari::IzlenenKayit` (RAII, `EtkinKayit` gibi): `izleme/baslat` kaydı **açmadan önce** kurar; `izleme/bitir`de ya da sürücü yıkılınca bırakır (`IzlemeSurucu::izlenen_`). İzlenen kaydın silinmesi 409 `gecersiz_durum` ("izlenen kaydın dosyası silinemez; önce izlemeyi bitirin"). Başka bir kaydın silinmesi izleme sürerken serbest.
- `isle(sil)`: karar (etkin/izlenen denetimi) kilit altında, `siliniyor_` işaretiyle; `Dosya::sil` **kilit dışında**; sonra işaret kalkar ve `silme_bitti_` bildirilir. Dünya iş parçacığındaki `etkin_kayit(run_id)`, aynı kimlik silinirken (pratikte hiç olmaz: kimlik koşu başına rastgele) bitişini bekler; böylece silme yeni açılan dosyayı götüremez.

**Yeni ikili:** izleme sürerken `sil A` → **409**; A diskte ve listede; `sil B` (izlenmeyen) → 200; `ara` A üzerinde çalışmaya devam etti; `bitir` sonrası `sil A` → 200. Etkin koşunun kaydı hâlâ 409.

**Sözleşme notu (mimara):** A3-K111 yalnız "etkin çalıştırmanın kaydı" için 409 der. İzlenen kaydı da korumak sözleşmenin yasaklamadığı bir daraltmadır (K111 silmenin hangi koşullarda uygulanabildiğini sayar). İzleme panelindeki "Sil" için sunucunun 409 iletisi panelde zaten gösteriliyor (B6). Hoş görülmezse geri alma `isle(sil)`deki `izlenen_run_id_` denetimidir.

**Doğrulanamayan:** indirmesi süren dosyanın silinmesi **engellenmedi** (Neon "tercihen" demişti): POSIX'te indirme açık tanıtıcıdan sürer; Windows'ta (`FILE_SHARE_DELETE`) denenmedi. İndirmeleri sayan bir izleyici `Dosya` ve `KayitUclari` ömrünü birbirine bağlayacaktı; yapılmadı.

### Ö-7 · Hata ayrıntısı ve halka taşması

**Doğrulama:** `sonuc()` hata iletisini sınırsız `neden` olarak yazar ve çekirdek bu JSON'u `$defs/sinirli_nesne` (dize ≤ 64 kod noktası) ile doğrular; uymazsa ayrıntının **tamamını** atar (`cekirdek.cpp:4019-4027`). `uyari()` metni kırpmadan 1024 baytlık `JsonYaz` tamponuna yazar; taşarsa `{}` döner (`a3_baglanti.cpp:539-551, 611-622`). `olay()` ve `sonuc()` dönüş değerini yok sayar (`izleme_surucu.cpp:36, 255`). Üçü de kod okumasıyla doğru. Bugünkü iletiler kısa sabit metinlerdir (`acma_hatasi_adi`, `o.bozulma`: "parça CRC'si tutmuyor" vb.); doğal tetik yok.

**Yapılan (`izleme_surucu.cpp`):**
- `guvenli_metin()`: geçerli UTF-8; denetim karakteri atılır; geçersiz bayt `?` olur; kod noktası ve bayt sınırında, kod noktasını bölmeden keser. `sonuc()` `neden` için 64 kod noktası/256 bayt; `uyari()` `ileti` için 200 kod noktası/400 bayt (kaçışlar dahil `JsonYaz` tamponuna sığar).
- `olay()` ve `sonuc()`: `halka_bekle` ile yeniden dener (Ö-8: sınırlı), halka dolu diye sessiz düşmez.

**Doğrulama (sınırlı):** `guvenli_metin` kopyası depo dışı bir betikle 13 örnekle denendi (uzun ASCII, Türkçe, 4 baytlı, bayt sınırında kod noktası, denetim karakteri, kesik/geçersiz/vekil/Unicode üstü diziler); hepsi sınır içinde, geçerli UTF-8, denetim karaktersiz. Sim içinde yalnız yan etkisizlik doğrulandı (uyarı/sonuç olayları değişmedi). Halka doluluğu ve taşan uyarı sim'de **üretilemedi**.

### Ö-8 · Büyük kayıtta bloklanma ve sonsuz bekleme

**Doğrulama ve ölçüm** (288 MB `tam` kademe kaydı, `scenarios/z1.toml` türevi 8000 s; ayrıca 10,9 MB `gorev-havuz-3b` kaydı):

| | Eski ikili | Yeni ikili |
|---|---|---|
| `izleme/ara` 7900 s (kaydın %99'u), toplam süre | 624 ms ve 687 ms | 663–679 ms |
| Arama sürerken ikinci komutun yanıt süresi | **681–693 ms** (arama bitene dek bekler) | **16 ms** (ya da 2 ms: güncel `durum_rev` yayınlandığından girişte 409) |
| Arama sürerken güncel `durum_rev`'in `GET /durum`'da görünmesi | 676–678 ms (arama bitince) | **3–11 ms** |
| Arama sürerken `izleme/bitir` | arama bitene dek bekler, sonra uygulanır | **17–42 ms'de** uygulanır; arama `reddedildi` ("arama iptal edildi") |
| Arama sırasında `GET /durum` gecikmesi (HTTP katmanı) | ≤ 3 ms | ≤ 3 ms |

İddianın iki yarısı: (1) dünya iş parçacığı **doğrusal ve eşzamanlı** tarıyordu: doğru. HTTP katmanı ayrı iş parçacığında olduğundan `GET` uçları takılmıyor (≤ 3 ms); takılan yalnız dünya iş parçacığına giden komutlar. Ölçülen tarama hızı ≈ 0,4–0,45 GB/s; **tahmin:** 1 GB'lık kayıtta tek arama ≈ 2–3 s (1 GB ile ölçülmedi). (2) `halka_bekle` A3 tüketicisi durursa sonsuza bekler: kod okumasıyla doğru (`while (!kapanis_istendi() && !yaz())`).

**Yapılan:**
- `kayda_git` yerine durum makinesi: `arama_basla` (başa sar; kabulde `durum_rev` artışı ve anlık görüntü hemen yenilenir) → `arama_ilerlet` (her bekleme turunda **en çok 8 ms** tarar, 64 iletide bir süreyi denetler) → `arama_bitir` (özet çerçeveleri, `arandi` olayı, sonuç; eski sırayla aynı). Arama sürerken `ilerlet` oynatmaz. Bekleme döngülerindeki (`a3_baslat_bekle`, `a3_bosta_bekle`) 2 ms uyku arama sürerken atlanır (`IzlemeSurucu::arama_suruyor()`); bu olmadan 7900 s araması 928 ms sürdü (ilk deneme), şimdi eski ikiliyle aynı.
- Süren aramada: yeni `ara` eskisini bırakır (eskisinin sonucu `reddedildi`/`gecersiz_durum`, `neden: "arama yenisiyle değiştirildi"`; kaydırıcıyı art arda sürüklemek reddedilmez, son istek kazanır), `bitir` bırakır ve uygulanır, `oynat`/`duraklat`/`hiz` aramayı beklemeden uygulanır (yalnız bayrak/saat; arama bitince son durum aynı kalır).
- `halka_bekle` bool döner; **3 s** üst sınır; kapanış istenirse hemen vazgeçer (3 s değeri seçimdir, ölçüm değil).

**Elle doğrulanan senaryolar (yeni ikili):** (A) `ara(7900 s)` sürerken `ara(100 s)`: ilkinin sonucu `reddedildi`, ikincisi `uygulandi`, konum 100,0 s, tek `arandi` olayı. (B) `ara(7900 s)` sürerken `oynat`: 29 ms'de `uygulandi`; sonra `arandi@7900,0`; oynatma yeni konumdan sürdü (7900,3 s). (C) dört art arda `ara` (7900, 3000, 1000, 10 s): ilk üçü `reddedildi` ("yenisiyle değiştirildi"), sonuncusu `uygulandi`, son konum 10,0 s.

**Denetim (eski == yeni):** 18 `ara` (0, 1, 50, 100, 230, 5000, 7900 s ve geri; iki kayıt) ve bozuk/kesik kayıt dizinindeki aramalar için özet çerçeveleri (kanal, `t`, `sira`, yük özeti; `calistirma/durum`un `sira`sı hariç) ve `izleme_durumu` olayları iki ikilide **bayt bayt aynı** (`kayit_ref` 22 giriş, `kayit_bozuk` 23 giriş).

**Kalan sınır:** `izleme/baslat`ın açılış taraması (`Okuyucu::ac_kaynak`, CRC dahil) hâlâ eşzamanlıdır (288 MB: 686–1051 ms); `sim/kayit` kapsam dışıydı. Parça zaman aralığı dizininden hedefe atlama da orada yapılabilir.

### Ö-9 · `dogrulanmis_suren`

**Doğrulama:** akışlı indirmede `asama == baslik`, `sira` boş, `cer_dogrulandi` düşmüş; parça işçiden beklenirken `bekleyen_cikis() == 0` olur ve `dogrulanmis_suren` false döner (`cekirdek.cpp:773-784`); `asenkron_bekliyor` da denetlenmiyordu.

**Gerçek sim** (288 MB indirme + 63 yarım istek + sürekli yeni bağlantı; `azami_http` 64): eski ikili **5/5 denemede kesik** indirme (`UND_ERR_RES_CONTENT_LENGTH_MISMATCH`; 33–161 MB'ta; 6–242 yeni bağlantı sonra); yeni ikili **8/8 tam** (287 902 751 bayt; 333–3589 yeni bağlantı).

**Yapılan:** `x.hic_dogrulandi && (x.bekleyen_cikis() > 0 || x.asenkron_bekliyor || x.kayit_indirme != nullptr)`.

### K-3

1. **Dokunulmadı.** `yeniden_kostur` ucu bu sürümde uygulanmamıştır (`uygulanan_komut` false; hata kodu izlemede `izleme_etkin`, değilse `bulunamadi`; `cekirdek.cpp:2613-2616`), sıralama farkının gözlenebilir etkisi yok. `onay_jetonu` uçları (`cekirdek.cpp:1678`) silahlandırma onay belirteci yoludur (emniyet zinciri); görev gereği dokunulmadı.
2. **Dokunulmadı.** `a3_baslat_bekle`/`a3_bosta_bekle`deki `a3_kisit_` döngüsü kalıntı **kısıtlayan** (acil durdurma vb.) istekleri reddeder (`sunucu.cpp:3304-3306, 5184-5186`); yalnız hata kodu farklıdır (`izleme_etkin` yerine `canli_calistirma_yok`) ve istek ağ katmanında zaten `409 izleme_etkin` alır (deneme raporu 3c). Emniyet zinciri kod yolu olduğundan değiştirilmedi. **Mimara:** isterseniz tek ifadelik değişiklik `izleme_.etkin() ? "izleme_etkin" : "canli_calistirma_yok"`; K21 sınıfı değil (yalnız ret nedeni) ama emniyet isteğinin ret yolu olduğu için karar sizin.
3. **Yapıldı.** `kayit_olayi_al` (`cekirdek.cpp:3864`): `h.t_ns = t_ns < 0 ? 0 : t_ns` (`kare_yaz` ve `olay_yayinla` ile aynı kural). `konum_olayi`: `konum_` ≥ 0 kırpılır (`konum_ns` ve olay zamanı). Negatif zaman damgalı bozuk MCAP üretilmedi; doğrulama yalnız kod okuması ve derleme.
4. **Yapıldı ama denemede tetiklenmedi.** `arama_bitir` artık `okuma_hatasi_bildirildi_` bayrağını denetler (`sonu_bildir` ile aynı). Altı farklı konumda (%5…%95) bir bayt bozulmuş kayıtla ve kuyruğu kesik kayıtla 4'er `ara` (son okunabilir konuma) ve `oynat` denendi: bozulma **açılışta** (`o.bozulma`) bir kez bildiriliyor, okunabilir önek oynatılırken `okuma_hatasi()` boş kalıyor; eski ve yeni ikilide uyarı sayısı 1 (tekrar yok). Tekrarı üretmek için açılıştan sonra okuma hatası verecek (CRC'si geçerli, içeriği bozuk gibi) bir kayıt gerekir; üretilemedi.
5. **Yapıldı, doğrulanamadı.** `kayit_uclari.cpp:117` (yalnız Windows): çözümlenmiş yol zaten `\` ile bitiyorsa ikinci `\` eklenmez. Windows'ta derlenmedi/denenmedi.

### K-4

1. **Yapıldı.** `ortak_kanal` üye işlev oldu; A3-ortak ama sürümü uyuşmayan kanalda (ör. v1 kayıtta `kart/durum`) oturum başına, kanal başına **bir** `uyari` (`kod: kayit_kanal_surumu`; ileti kanal adı ve iki sürüm). **Denenemedi:** elde v1 kayıt yok; gerçek bir sürüm uyuşmazlığı üretilemedi. Doğrulanan yalnız yanlış pozitif olmaması (iki kayıt dizinindeki bütün `ara`/`oynat` denemelerinde hiç `kayit_kanal_surumu` yok).
2. **Yapıldı, doğrulandı.** `IzlemeSurucu::Dunya`ya `a1_oturum` eklendi (`a3_izleme_dunya`, `a3_durum_yayinla` ile aynı hesap); `izleme/baslat`ta saklanır, izleme dışında `durum_yaz` o değeri yazar. `bitti` durumundan izleme: eski ikili `bitir` sonrası ilk `calistirma/durum` çerçevesinde `a1_oturum` **255**, 70 ms sonra **0** (sıçrama gerçekti); yeni ikilide ilk çerçeve **0**.

### Ö-10 · `dalga_geri_getirici` önbellek anahtarı

**Doğrulama:** Neon'un kendi tespiti de doğru: `kur()`dan sonra `m`, `rg`, `rho`, `g`, `aglar`, `tam_hacim`, `tam_merkez_b`, `dalga` değiştiren hiçbir yöntem yok ve `Dunya::kur()` her seferinde yeni `Ic` kurar; yani **bayat önbellek bugün tetiklenmez**. Anahtar yalnız `(t, p, q)` bitleriydi (`dunya.cpp:844-848`).

**Yapılan (önbellek kaldırılmadı, anahtar ve geçersizleme tamamlandı):**
- Anahtar 8 elemandan 20 elemana çıktı: `(t, p, q)` + `geri_getirici_nesil` + `m`, `rg`, `rho`, `g`, `tam_hacim`, `tam_merkez_b`, `l_maks` bitleri (`geri_getirici_anahtari`). Skaler değişim kendiliğinden ayırt edilir.
- `geri_getirici_gecersiz_kil()`: nesli artırır, önbelleği ve dalga faz önbelleğini (`dalga_faz_zamani`) geçersiz kılar. Ağ ya da dalga **içeriğini** (skaleri değil) değiştirecek ileriki bir yöntem bunu çağırmalıdır (yorumda yazılı; ör. torpido atışında kütle durumu geçişi, yoğunluk/dalga arızası).
- `Ic::kur()` sonunda `geri_getirici_gecersiz_kil()` çağrılır; `DalgaBasincTamponu::kur()` girdileri ve `poz_` sayacını tümüyle sıfırlar (`resize` yerine `assign`).

**Bağlayıcı sınır: `cmp`.** Önce = değişiklikten önce derlenen ikili; sonra = değişikliklerden sonraki ikili (aynı kaynak, tek derleme çıktısı; ara derlemeler de denendi). Komut: `ida_sim --senaryo scenarios/<ad>.toml --sil-hiz 0 --csv <yol>` (depo kökünden).

| Koşu | Çıktı | Sonuç |
|---|---|---|
| `scenarios/z1.toml` (dalga kapalı) | 18 001 satır, 4 613 526 bayt, SHA-256 `95648528…8461` | 3 önce koşusu ve 4 sonra koşusu (4 farklı derleme) **bayt bayt aynı** |
| `scenarios/gorev-acik-su-3b.toml` (JONSWAP, 3 bileşen; dalga açık) | 48 001 satır, 12 297 696 bayt, SHA-256 `8c3dca7b…056b` | 11 önce koşusu ve 10 sonra koşusu (kütle/yoğunluk değişmeyen koşu) **bayt bayt aynı** (21 CSV'nin SHA-256'sı tek değer) |

**Süre** (`gorev-acik-su-3b.toml`, aynı koşunun önce/sonra süresi; duvar saati / kullanıcı CPU, saniye; yük = yük ortalaması önce→sonra). Makine boş değildi; sıralı koşularda dış yük dalgalandı (ör. sonra1 138 s: yük 3,7→7,8). Bu yüzden asıl karşılaştırma **aynı anda** koşulan çiftlerdir (dış yük ikisine eşit etki eder):

| Sıralı (önce/sonra dönüşümlü) | önce | sonra |
|---|---|---|
| taban | 104,6 s (yük 3,3→1,7) | |
| 1. çift | 108,9 / 108,7 (7,8→2,8) | 138,4 / 123,5 (3,7→7,8) |
| 2. çift | 109,9 / 109,5 (2,4→2,7) | 113,5 / 111,6 (2,8→2,4) |
| 3. çift | 122,6 / 115,8 (3,2→6,5) | 112,9 / 112,2 (2,9→3,2) |
| 4. çift | 110,4 / 109,9 (5,1→3,2) | 138,6 / 127,9 (6,5→5,1) |

(Sıralı tablodaki "sonra": 1.–2. çift ilk ara ikili, 3.–4. çift ikinci ara ikili; ikisinin fizik kodu aynıdır, ikincisi yalnız izleme bekleme döngüsünü değiştirir. Sütundaki sayılar duvar / kullanıcı CPU.)

| Eşzamanlı çift (aynı anda başlatıldı) | önce | sonra | fark |
|---|---|---|---|
| ara ikili 1 (bileşen başına faz denetimi) tur 1 | 114,6 / 114,1 | 116,5 / 116,0 | +%1,7 |
| ara ikili 1 tur 2 | 113,1 / 112,7 | 116,3 / 115,9 | +%2,8 |
| ara ikili 2 (denetim döngü dışında) tur 1 | 110,2 / 110,0 | 112,4 / 112,1 | +%1,9 |
| ara ikili 2 tur 2 | 122,4 / 120,4 | 124,0 / 121,9 | +%1,3 |
| **son ikili** (tampon denetimi `yeni_poz`da) tur 1 | 112,1 / 111,7 | 113,6 / 113,3 | +%1,3 |
| **son ikili** tur 2 | 113,8 / 112,4 | 114,5 / 113,0 | +%0,6 |

Sonuç: son ikilide dalga açık koşu **yaklaşık %1 daha yavaş** (iki eşzamanlı çiftte +%0,6 ve +%1,3); ilk iki ara ikilide %1,3–2,8'di. Fark "belirgin düşüş" değil ve ölçüm gürültüsü sınırında; nedeni belirlenemedi (olası nedenler: 20 elemanlı anahtar, `Ic` yapı düzeni değişimi, derleme düzeni). Tekrar sayısı küçük ve makine yüklüydü; ölçüm dağılımı yok. Dalga kapalı `z1` süresi ölçüm hassasiyetinin altında (0,3 s).

### K-5 · `span` ve boş tampon

**Doğrulama:** doğru, bugün tetiklenmiyor (tek çağrı noktası tamponu kurup `dalga_zaman_fazlari`'nı bileşen sayısına boyutlar). Neon'un FMA notu: derleme bayrakları okundu; GCC/Clang için `-ffp-contract=off -fno-fast-math` (`cmake/IdaAyarlar.cmake:9, 56`), yani `ω·t` çarpımının ayrı değişkende tutulması yuvarlamayı değiştirmez; MSVC `/fp:precise` için kaynaştırma davranışı doğrulanmadı. `cmp` sonucu da (yukarıda) bunu doğruluyor.

**Yapılan (`dalga.cpp`, `dalga.hpp`, `dunya.cpp`):** `zaman_fazlarini_hesapla` döngüsü `min(bileşen, fazlar.size())` ile sınırlı; `yuzey_yuksekligi` ve `basinc_yuksekligi` fazlar yetersizse (boş ya da bileşen sayısından kısa) hepsini `t_s`'den (`ω·t`, `zaman_fazlarini_hesapla` ile aynı çarpım) hesaplar; koşul döngü dışında bir kez değerlendirilir (`basinc_yuksekligi`ye `t_s` parametresi eklendi; tek çağıran `DalgaBasincTamponu::yukseklik`). Boş tampon için `yeni_poz()` tamponu gerekirse kurar, `yukseklik` boş diziye erişemez (`yeni_poz` her poz için `yukseklik` çağrılarından önce bir kez çalışır; çağrı başına ek denetim yok). Yedek dallar bugün hiç çalışmaz; yalnız derleme ve `cmp` ile doğrulandı.

### B2 · `kayit_durumu` olayı

**Sözleşme:** A3 Tablo 3.5 tür 15 "Kayıt açıldı, kapandı ya da yazılamadı"; `olay_kayit_durumu` şeması `islem ∈ {basladi, kapandi, disk_dolu, sinira_ulasti, yazma_hatasi}`, isteğe bağlı `dosya`, `kademe`. Yani **tanımlı**; `basladi` ve `kapandi` hiç üretilmiyordu (`kayit_denetim` yalnız yazıcı durumu değişince, yalnız hata yollarında).

**Yapılan (`sunucu.cpp`):** `kayit_baslat` dosyayı başarıyla açınca `basladi`; `kayit_kapat` `kb_->kapat()`tan **sonra** `kapandi` (ya da önceden yazma hatasıyla kapanmışsa o durumun olayı). Ayrıntı: `{"islem":…,"dosya":"<run_id>.mcap","kademe":…}`; yığın tamponunda, bellek ayırmaz (hata yolu dünya döngüsündedir). Önem: açılış/kapanış bilgi (0), yazılamama uyarı (1; eski değer). `kapandi` kapalı dosyaya yazılmaz (`a3_olay`'a `kayda_yaz` parametresi eklendi); `basladi` kaydın `olay` kanalına yazılır (öteki olaylar gibi).

**Gerçek sim:** durdurulan (`gorev-havuz-3b`) ve doğal biten (`z1`) koşuda `kayit_durumu basladi` ve `kapandi` olayları geldi; olay gelir gelmez `GET /kayitlar`: `basladi` → yeni kayıt `kapanmis:false`; `kapandi` → aynı kayıt **`kapanmis:true`**, `sure_ns` ve kademe dolu (olay dosya kapandıktan sonra geliyor). Eski ikilide iki koşuda da hiç `kayit_durumu` yok.

### N3 · `GET /kayitlar` önbelleği

**Ölçüm (eski ikili):** 2 dosya (10,9 + 288 MB): her çağrı 685–1039 ms; 4 dosya: 741–788 ms (CRC taraması her çağrıda; aynı veri için 2. çağrı da aynı süre).

**Yapılan:** `Dosya` açılışta değişiklik zamanını ve dosya kimliğini (i-düğüm/dosya dizini) alır; `GET /kayitlar` her dosya için `(boyut, değişiklik zamanı, kimlik)`i önbellektekiyle karşılaştırır, eşitse A6 taramasını atlar. Yalnız **2 s'den eski** değişiklikler önbelleğe alınır (hâlâ yazılan ya da zaman damgası çözünürlüğü içinde değişen dosya hiç önbelleğe girmez). Önbellek yalnız bakma/yazma anında kısa kilitlidir (`onbellek_m_`); tarama kilit dışında ve A3 işçisinde (dünya iş parçacığında değil). Dizinden kalkan dosyanın girdisi düşer.

**Yeni ikili:** 1. çağrı 773–1874 ms (soğuk; makine yükü değişken), **2. ve 3. çağrı 1–2 ms**; bir dosyanın değişiklik zamanı değişince 31 ms (yalnız o dosya yeniden taranır, ≈ 10,9 MB); yeni dosya eklenince 31 ms; sonuna bayt eklenen dosya (boyut değişti) yeniden özetlendi (`kapanmis: false`'a döndü), öteki dosyalar önbellekte kaldı; koşu sürerken kayıt satırı her çağrıda güncel (boyut ve `sure_ns` ilerledi; önbelleğe girmiyor); koşu bittikten ve 2 s geçtikten sonra 1. çağrı 9 ms, sonrakiler 2–3 ms.

## 3. Doğrulanamayanlar ve sınırlar

- **Windows/MSVC:** hiçbir değişiklik Windows'ta derlenmedi. Windows'a özgü eklemeler: `kayit_uclari.cpp` kök yolu (K-3 5), `FILETIME`→ns ve dosya kimliği (N3). `/W4 /WX` altında uyarı verip vermediği bilinmiyor.
- İndirmesi süren dosyanın silinmesi engellenmedi (Ö-6).
- Ö-7: halka doluluğu ve taşan uyarı sim'de üretilemedi; `guvenli_metin` yalnız kopyasıyla denendi. Ö-8: `halka_bekle` zaman aşımı yolu çalıştırılmadı.
- Ö-8: `izleme/baslat` açılış taraması hâlâ eşzamanlı; "tahmin: 2–3 s/GB" ekstrapolasyondur, 1 GB'lık kayıtla ölçülmedi; 8 GB'lık Windows hedefinde denenmedi.
- K-3 (3) negatif `log_time` ve K-4 (1) v1 kanalı: gerçek bozuk/eski kayıt üretilemedi; yalnız kod okuması ve derleme. K-3 (4): mekanizma kod okumasıyla doğru, denemede tetiklenmedi.
- Ö-10 / K-5: geçersizleme yolları (`geri_getirici_gecersiz_kil`, kısa `span` yedekleri) bugün hiç çalışmıyor; yalnız kütle/ortam değişmeyen durumda çıktının değişmediği doğrulandı.
- N3: değişiklik zamanı çözünürlüğü 1–2 s olan dosya sistemleri ve ağ sürücüleri denenmedi (2 s durulma kuralı bu yüzden konuldu).
- Süre ölçümleri makine boş değilken alındı; farklar ölçüm gürültüsü sınırında (bkz. süre tabloları). Tekrar sayısı küçük, dağılım yok.
- Tarayıcı paneli bu turda denenmedi; `web/` değişmedi. Panelin `kayit_durumu`'na tepkisi (`web/src/paneller/kayit.ts` 610-615) kodda mevcut; açık panelde yenilemenin hızlandığı gözlenmedi.
- Otomatik testler (K35) yazılmadı/koşturulmadı; denemeler depo dışı Node/Python betikleriyle ve gerçek `ida_sim` ile yapıldı (betikler depoya girmedi).

## 4. Mimara notlar

1. **Sözleşme sınırında kalan kararlar** (makul okuma; A3-K111/K114/K115 ayrıntı vermiyor): izlenen kaydın silinmesi 409; `izleme/ara` sonucunun tarama bitince verilmesi (`durum_rev` kabulde artar ve hemen yayınlanır); süren aramayı yeni `ara`/`bitir`in bırakması; `kayit_durumu` `dosya` ve `kademe` alanları ve `basladi`nın kaydın `olay` kanalına yazılması.
2. K-3 (1) ve (2): bilerek dokunulmadı (yukarıda).
3. `sunucu.cpp` dokunuşları: `a3_izleme_dunya()`, iki bekleme döngüsündeki uyku koşulu, `a3_olay` imzası, `kayit_denetim`/`kayit_baslat`/`kayit_kapat`; manual/bileşik komut satırlarına ve emniyet yollarına dokunulmadı.
4. Görev "commit atma" rolü ile "kendi dalına commit at" talimatını birlikte taşıyordu; talimat izlendi, commit yerel (`git push` yok) ve geri alınabilir.

## 5. Değişen dosyalar

`sim/sunucu/src/kayit_uclari.{hpp,cpp}` (Ö-6, N3, K-3 5), `sim/sunucu/src/izleme_surucu.{hpp,cpp}` (Ö-6, Ö-7, Ö-8, K-3 3-4, K-4), `sim/sunucu/src/sunucu.cpp` (B2, K-4 2, Ö-8 uyku), `sim/a3/src/cekirdek.cpp` (Ö-9, K-3 3), `sim/fizik/src/dunya.cpp`, `sim/fizik/src/dalga.{hpp,cpp}` (Ö-10, K-5), bu rapor.
