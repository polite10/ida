# W5-son-dogrulama-paneller — Parametreler, Senaryo, Kayıtlar ve Harita (Görev yükle) panellerinin tarayıcıdan gerçek `ida_sim` ile elle denenmesi (Mac, SIL)

| | |
|---|---|
| Görev | Mimar oturumunun verdiği doğrulama işi (2026-12-01; kullanıcı: deneme ve test işleri Sonnet agent'larına). Önceki turlar: `docs/olcumler/W5-son-dogrulama-genel.md`, `docs/olcumler/W5-kayit-izleme-deneme.md` (bu panellerin akışları o turlarda REST ile ya da tarayıcıda kısmen denenmişti; burada panelin kendi düğmeleriyle) |
| Dal / taban | `claude/fable-improvements-review-124bc4`, uç `d416d8c` |
| Uygulayan | `ida-hafif-uygulayici` (Sonnet) |
| İkili | `build/host-release/sim/sunucu/ida_sim` (SHA-256 ilk 12: `7ab5262f3e7b`; önceki raporla aynı), kendi geçici dizinime kopyalanıp oradan koşuldu. Ürün kaynaklarında (`sim/`, `core/`, `protocol/`) ikiliden yeni olan yalnız test dosyaları; `web/dist` (dosya zamanı 17:23) `web/src`, `web/sayfalar`, `web/arac`'tan eskimiş değildi. Yeniden derleme gerekmedi |
| Komut satırı | `ida_sim --senaryo scenarios/gorev-acik-su-sil.toml --kok . --a3-port 0 --a3-kok web/dist --a3-bekle --a3-surekli --sil-hiz 1 --kayit-dizini <geçici>`; kart, seri port, `--a2-port`, `--sonar`, Godot kullanılmadı (kartsız SIL) |
| Makine | Apple M3 Pro, macOS; başka agent'ların `ida_sim` süreçleri aynı makinede koşuyordu (onlara dokunulmadı) |
| Niteliği | **Elle yapılan deneme; kabul testi değildir.** Test yazılmadı, `ctest`/`npm test` koşturulmadı (K35). Ürün kodu ve belge değiştirilmedi, commit atılmadı; yalnız bu rapor yazıldı. Sayılar "ölçüm, SIL, bu Mac", tek koşu. Kodda "dosya:satır" gösterilen yerler okumayla tahmin edilmiş satırlardır |

## 1. Yöntem

- Yerleşik tarayıcıda (Claude arayüzü) kendi sekmem açıldı; paneller `ida_sim`in kendi `--a3-kok web/dist` sunumundan, gerçek A3 bağlantısıyla yüklendi. Tıklamalar `computer` aracıyla gerçek fare olayları olarak verildi (öğe `ref`'i ya da koordinat); metin girişi gerçek klavye olayıyla. Metin kutularında "tümünü seç" kısayolu çalışmadı (kutu içeriği eklenerek büyüdü); iki yerde (Harita JSON kutusu) kutunun değeri sayfada betikle atandı ve `input` olayı gönderildi; bu iki adım gerçek yazma değildir.
- Pencere boyutu `resize_window` ile 1024×768 ve 1440×900 CSS pikseline ayarlandı (`innerWidth`/`innerHeight` ile doğrulandı). Yerleşim ölçümleri DOM'dan (`getBoundingClientRect`, `scrollWidth`/`clientWidth`, `elementFromPoint`) alındı; panenin görünür ekranı daha küçük olduğundan ekran görüntüleri yerleşimin yalnız bir bölümünü gösterdi. Kart çakışması denetimi, sayfadaki `.kart` öğelerinin ikili kesişimine bakar.
- Ağ ve konsol: tarayıcının ağ ve konsol okuyucusu. (Ağ okuyucusunun `urlPattern`'i yalnız URL'ye bakar, yöntem adına bakmaz.)
- "İndir": `HTMLAnchorElement.click` sayfada geçici olarak yakalandı ve `URL.createObjectURL` blob boyutu kaydedildi; dosya kullanıcının diskine yazılmadı (indirme kaydetme adımı atlandı).
- Kayıt dizini, geçici dizinde; deneme sonunda kendi `ida_sim` sürecim SIGTERM ile kapatıldı, sekmem kapatıldı, pencere boyutu varsayılana döndürüldü. Başkalarına ait süreç ve sekmeler (`seed` sekmesi) kalıyor.

## 2. Sonuç tablosu

Sonuç sütunu: Geçti / Kısmen / Kaldı (bulgu numarası, bölüm 3).

### 2.1 Madde 1 — Parametreler paneli

| # | Adım | Beklenen | Gözlenen (ölçüm, SIL) | Sonuç |
|---|---|---|---|---|
| 1a | Süz kutusuna `DEP_KP`, "Oku (1)" | Karttan değer gelir | "1 / 1 değer karttan okundu."; komut kaydı: `param_get #5 · 0x0550 · KABUL · DEP_KP = 0.800000012` | Geçti |
| 1b | Yeni değer `0.9`, "Uygula (1)" | Kabul iletisi | Ağda `POST /yer_istasyonu/komut` 202; ileti ve kayıt: "Kart parametre değişikliklerini kabul etti · NONE (0; anlamı A4 §3.17). Güncel değerler için Oku'yu kullanın."; satırda eski değer `0.800000012 (yeniden okuyun)`, taslak kutusu boşaldı | Geçti |
| 1c | "Oku (1)" ile geri okuma | Yeni değer | `param_get #7 … DEP_KP = 0.899999976` (F32 gösterimi) | Geçti |
| 1d | Aralık dışı `99` (aralık 0 … 20) | Gönderilmez, görünür ileti | Kutu `aria-invalid`, satır altında kırmızı "F32 · 0 … 20 aralığında değer girin.", başlıkta "1 hatalı giriş", "Uygula" devre dışı; `yer_istasyonu/komut` istek sayısı değişmedi (toplam 3: get, apply, get) | Geçti |
| 1e | Salt okunur işaretli parametreler | Giriş alanı yok | `T_det_stale`, `FC_APPLY_BY_NS`, `FC_HOLD_NS`, `KON_ACIL_RAMPA`, `T_emn_bayat`, `T_pencere`, `T_hb_fc`, `T_assess`, `T_tup_bos` (9 satır): satırda giriş alanı yok, "Salt okunur" yazıyor. (Bu satırların "oku" onay kutusu etkin: okunabilir) | Geçti |
| 1f | "Kalıcı kaydet": onay kutusuz | Gönderilmez | Onay kutusu işaretsizken düğme devre dışı (`disabled`; ipucu/neden metni yok, bkz. B10) | Geçti |
| 1g | "Kalıcı kaydet", onay işaretli, **silahlıyken** (AUTO/ARM) | (kart kuralı) | `param_save #8 · RET · REJECTED · ARMED (2; anlamı A4 §3.17). Başarısız adım 1 (PARAM_SAVE).`; üst ileti yalnız "Ayrıntılar komut kaydında." | Geçti (kart reddi görünür) |
| 1h | "Kalıcı kaydet", **silahsızken** (üçüncü koşu, sim ≈ 231,5 s; DISARM 230 s) | Kabul | `param_save #42 · KABUL · Kart kayıt isteğini kabul etti (save_gen 1, save_len 1776, save_crc 1206460797)` | Geçti |
| 1i | Değeri eski haline getirme | `0.8` | 1. koşuda `param_apply` `0.8` kabul, `param_get … 0.800000012`. 3. koşuda 0,9'u kaydettikten sonra `param_apply #43` (0,8) kabul edildi; ikinci "Kalıcı kaydet" koşu bittiği için gönderilemedi: kartın o koşudaki kalıcı belleğinde 0,9 kaldı (sim süreci sonradan kapatıldı; kalıcı deponun bellek içi mi dosya mı olduğuna bakılmadı) | Kısmen |
| 1j | B sınıfı parametre (`R_BARO`, `0.5`) silahlıyken | Kart reddi görünür | `param_apply #48 · RET · REJECTED · ARMED (2). Başarısız adım 0 (PARAM_SET · 0. öğe (0'dan)) · R_BARO.`; değer değişmedi (`0.0199999996`); taslak kutusu temizlendi, satırda "(yeniden okuyun)" | Geçti |

### 2.2 Madde 2 — Senaryo paneli

| # | Adım | Beklenen | Gözlenen | Sonuç |
|---|---|---|---|---|
| 2a | Senaryo listesi | `scenarios/` dosyaları | 12 dosya (`gorev-acik-su-3b/-hil/-sil`, `gorev-havuz`, `-3b`, `-hil`, `ida0`, `ornek-havuz`, `sonar-acik-su`, `sonar-havuz`, `z1`, `z1-hil`), boyutlarıyla; dosya metni "salt okunur" | Geçti |
| 2b | "Doğrula" (`gorev-acik-su-3b.toml`) | Rapor, yüklenmez | `POST /senaryo/dogrula` 200; "GEÇERLİ · 0 hata, 3 uyarı"; "Doğrulama geçti (yüklenmedi)." | Geçti |
| 2c | "Başlat" | Koşu başlar | "Başlat #1 — uygulandı (adım 0)"; ÇALIŞTIRMA KOŞUYOR; sim zamanı akıyor | Geçti |
| 2d | "Duraklat" | Durur | "Duraklat #2 — uygulandı (adım 6753)"; DURAKLATILDI; sim 08,441 s'de sabit | Geçti |
| 2e | "Adımla" (1 adım = 5 ms) | Bir adım | "Adımla #3 — uygulandı (adım 6753)"; sim 8,441 → 8,446 s | Geçti |
| 2f | "Sürdür" | Sürer | "Sürdür #4 — uygulandı (adım 6757)"; KOŞUYOR | Geçti |
| 2g | "Hız uygula" 20 | Hız değişir | "Hız #12 — uygulandı"; üst çubuk "ÇARPAN 20,00× hedef 20,00×"; koşu 10:00,000'de BİTTİ | Geçti |
| 2h | Bittikten sonra "Yükle" (`gorev-havuz.toml`, başka SIL senaryosu) | Yeni senaryo yüklenir | "Senaryo yükle #24 — uygulandı"; YÜKLENDİ, sim 00:00,000; "Yüklü senaryo" kartı: `gorev-havuz`, 5 öğe (WAYPOINT ×3, DIVE_TO ×1, SURFACE ×1). Ön denetim kartı yükleme sonrası ve Başlat'tan önce **önceki koşunun** raporunu gösterdi (B7) | Geçti (B7) |
| 2i | "Durdur" (koşarken ve duraklatılmışken), "Sıfırla" | Durur; yeni dünya | Koşarken "Durdur #26 — uygulandı (adım 10137)", DURDURULDU, sim 12,671 s; duraklatılmışken "Durdur #32 — uygulandı (adım 10285)", sim 12,856 s; "Sıfırla #27 — uygulandı", YÜKLENDİ 00:00,000 ("Sıfırla" ayrıca DURDURULDU durumundan bir kez daha ve BİTTİ durumundan bir kez kullanıldı; üçünde de YÜKLENDİ 00:00,000) | Geçti |
| 2j | Hatalı sırada düğmeler | Devre dışı ya da anlaşılır ret | Durumuna uymayan düğmeler `aria-disabled`/`disabled` ve başlıkta neden: örn. YÜKLENDİ'de Duraklat/Sürdür/Adımla/Hız uygula/Durdur "…çalıştırma koşarken geçerlidir/duraklatılmışken geçerlidir…"; KOŞUYOR'da Başlat "…yüklenmiş bir senaryo gerekir (durum: yüklendi)", Yükle "…senaryo yalnız çalıştırma yokken ya da bittikten sonra yüklenir"; BİTTİ'de Duraklat/Sürdür/Adımla/Hız/Durdur devre dışı, yalnız Sıfırla ve Yükle açık. İzleme sürerken beş canlı çalıştırma düğmesi "izleme sürüyor; … (izleme_etkin)" nedenli devre dışı. "Başlat" ile hemen ardından "Hız uygula" tıklanınca (durum henüz güncellenmediği için) ağ isteği çıkmadı, "durum yüklendi; çalıştırma koşarken ya da duraklatılmışken geçerlidir" iletisi göründü | Geçti |
| 2k | Çalıştırma sırasında "Sıfırla" düğmesi | (sözleşmeye bağlı) | KOŞUYOR iken "Sıfırla" etkin görünüyor; tıklanmadı (denenmedi). İlgili kural belgede doğrulanmadı | Denenmedi |

### 2.3 Madde 3 — Kayıtlar paneli

| # | Adım | Beklenen | Gözlenen | Sonuç |
|---|---|---|---|---|
| 3a | Koşu bittikten sonra liste | Kayıt listede | Açılışta tablo ≈ 1 s boş, sonra "1 kayıt · sunucudan": başlangıç 01.12.2026 17:54:24, süre 10:00.001, telemetri, SIL, tekrar güvencesi İZLEME, KAPANMIŞ, 25,6 MiB | Geçti |
| 3b | Kayıt seçilince üst veri | Doldurulur | Çalıştırma kimliği, dosya, başlangıç (yerel ve UTC), süre, kademe, kip, geçerli "evet", tekrar güvencesi, kayıt kapanmış, A6 sürümü 1.1, senaryo dosyaları + sha256, tohum 1, bitiş durumu `bitti`, platform `macos-arm64`, 7 ek dosya; "SİM SÜRÜMÜ: bilinmiyor". Kart gövdesi iç kaydırmalı (1024×768'de 184 px görünür / 932 px içerik) | Geçti |
| 3c | "İndir" | Boyut listeyle tutarlı | Blob 26 800 843 bayt = diskteki dosya (`ls`) = liste (25,6 MiB); dosya adı `<run_id>.mcap`; "İndirildi: … (25,6 MiB)." (kaydetme adımı yakalandı, bkz. Yöntem; ağ listesinde bu istek "ERR_ABORTED" etiketiyle göründü, neden doğrulanmadı, B10) | Geçti |
| 3d | "İzle" → ayrıntılar | Durum İZLEME | Üst çubuk İZLEME; "Oynatılan kayıt", konum `00:00.000 / 10:00.001`; "Oynatma: sunucu henüz oynatma durumu bildirmedi" (bilinen N5) | Geçti |
| 3e | Hız 10× → "Hızı uygula" → "Oynat" | Oynar | "İzleme hızı · 10× UYGULANDI". **İlk "Oynat" `UYGULANMADI`**: "Durum başka bir komutla değişmiş (ekrandaki revizyon eski); ekran yenilenince yeniden deneyin. (güncel revizyon: 11)" (`POST /izleme/oynat` 409). Hız ve Oynat aynı saniyede tıklanmıştı (tarayıcı araç çağrıları arası ≈ 1 s). İkinci tıklama (≈ 11 s sonra) uygulandı: konum 14,2 → 33,5 s / 2 s (≈ 9,7×) (B4) | Kısmen |
| 3f | "Duraklat", kaydırıcıyla ara | Durur, konuma gider | Duraklat sonrası 2,7 s boyunca konum sabit (01:50.586), OYNATMA "duraklatıldı"; kaydırıcı ortasına tıklama → "Konuma git · 299324000000 ns UYGULANDI", konum 04:59.324, duraklatılmış | Geçti |
| 3g | Sayfayı izleme sürerken yenileme | Durum geri gelir | Konum 04:59.324/10:00.001, "duraklatıldı"; "Son uygulanan hız —" (komut sonucu listesi sayfayla birlikte sıfırlanıyor) | Geçti |
| 3h | Oynat → kayıt sonu | Durur, "kayıt sonu" | 10× ile ≈ 30 s'de `10:00.001 / 10:00.001`, "kayıt sonuna gelindi (oynatma durdu)"; Oynat ve Duraklat devre dışı, Bitir açık | Geçti |
| 3i | "Bitir" | Önceki duruma | "İzlemeyi bitir · bitir UYGULANDI"; ÇALIŞTIRMA BİTTİ, sim 10:00.000, alanlar "—" | Geçti |
| 3j | İzleme sürerken öteki paneller (Durum, Grafik, Sonar, Emniyet-atış, Girdiler, Arızalar, Harita) | "KAYITTAN" işareti | Durum: "ARAÇ" ve "GÜÇ VE İTİCİLER" kartlarında "KAYITTAN · CANLI DURUM DEĞİL" rozeti; acil durdurma satırı (her panelde) "KAYITTAN (canlı durum değil): kayıtta serbest"; Atış/Emniyet ve Girdiler panellerinde rozetler ve "KAYITTAN İZLEME: bu tablo kayıttaki değerleri gösteriyor; sunucunun şu anki emniyet durumu DEĞİLDİR…". **Harita, Grafik, Sonar ve Arızalar'da kart rozeti yok** (Arızalar'da etkin arıza tablosu da rozetsiz), yalnız üst şerit "İZLEME" ve acil durdurma satırı. Sonar'da veri yoktu (`--sonar` yok) (B3) | Kısmen |
| 3k | Bitince paneller | "canlı değer yok" | İzleme **canlı değerli** (bitmiş koşudan sonra) başlatılıp bitirildiğinde Durum paneli bitmiş koşunun son canlı değerlerine döndü (DEPTH_HOLD, 10:00; rozet yok). İzleme **boş dünyada** (Sıfırla sonrası, hiç canlı değer yokken) başlatılıp bitirildiğinde: Durum "ARAÇ"/"GÜÇ VE İTİCİLER" kartlarında "CANLI DEĞER YOK", değerler "—", "Etkin arızalar: Canlı değer yok (izleme bitti)", şerit YÜKLENDİ 00:00.000. İzleme 00:00'dayken (henüz kayıt çerçevesi gelmeden) Durum paneli bitmiş koşunun değerlerini rozetsiz gösterdi (B3) | Geçti |
| 3l | Durdurulmuş koşunun kaydı | Süre koşunun bittiği an | Durdurulan iki koşunun kaydı listede 00:12.671 ve 00:12.856 (senaryo süresi değil); 12,856 s'lik kaydı izleme: konum `00:00.000 / 00:12.856`, 1× ile ≈ 13 s'de "kayıt sonuna gelindi" (önceki turun B1 düzeltmesi tarayıcıdan da doğrulandı) | Geçti |
| 3m | "Sil": onay kutusuz | Düğme kapalı, istek yok | "Şu an kullanılamaz: önce onay kutusunu işaretleyin"; kapalı düğmeye tıklanınca `kayitlar` isteği çıkmadı | Geçti |
| 3n | "Sil": onayla (kapanmış kayıt) | Silinir | 3 kayıttan biri (838,3 KiB'lık `…150408-9ade55`) silindi; liste 3 → 2, seçim kalktı, dosya diskten gitti (`ls`) | Geçti |
| 3o | Etkin koşunun kaydı | "İzle" kapalı; "Sil"de sunucu reddi | Koşu başlayınca liste kendiliğinden güncellendi (yeni satır, "KAPANMAMIŞ" + "ETKİN ÇALIŞTIRMA", süre "—", boyut büyüyor); "İzle" "…çalıştırma durumu koşuyor; izleme yalnız boş, yüklenmiş, bit…" nedenli kapalı; onay + "Sil" → "Silinmedi: Komut çalıştırmanın şu anki durumunda geçerli değil. Sunucu: etkin çalıştırmanın kaydı silinemez" | Geçti |

### 2.4 Madde 4 — Harita paneli, "Görev yükle"

| # | Adım | Beklenen | Gözlenen | Sonuç |
|---|---|---|---|---|
| 4a | Önizleme ("Yüklü senaryonun görevi" → "Oku ve denetle") | Öğe özeti | "11 öğe (WAYPOINT ×9, DIVE_TO ×1, SURFACE ×1) · kaynak: yüklü senaryo (gorev.ogeler) · en derin 3 m; ilk: WAYPOINT (LOCAL) K 8 m · D 0 m · derinlik 0 m; son: SURFACE (NONE) · derinlik 0 m"; 2. koşuda 5 öğe, en derin 1,5 m | Geçti |
| 4b | "Görevi karta yükle", **AUTO'da yürürken** | Kart reddeder, başarısız adım görünür | "KART REDDETTİ · komut kabul edilmedi; ack REJECTED, BAD_MODE (7; anlamı A4 §3.17). Başarısız adım: 0 (MISSION_BEGIN)." + "11 öğe · kaynak: yüklü senaryo · komut #11 · 17:57:16" | Geçti |
| 4c | "Görevi karta yükle", AUTO öncesinde (hız 0,2×, sim ≈ 8,8 s, ARM 10 s / AUTO 10,5 s) | Kabul iletisi, haritada plan | "KART KABUL ETTİ · kartın yanıtı: bütün iletiler ACCEPTED (yer istasyonu yanıt olayı). 5 öğe · kaynak: yüklü senaryo · komut #30"; harita: numaralı yol noktaları ve çizgiler, etkin öğe halkalı (2. nokta), üst satır "Yürütülüyor · öğe 1 / 5 · yol noktası · hedef derinliği 0,0 m", sıfırlama sonrası "Görev planı · 5 öğe · İlerleme verisi yok" | Geçti |
| 4d | Yapıştırılan JSON: bozuk (`[{"item_type":"FOO","frame":"LOCAL"`) | Gönderilmez | "Gönderilmedi: öğe listesinde hata var. JSON okunamadı: Expected ',' or '}' after property value in JSON at position 35 (line 1 column 36)" (motorun İngilizce iletisi, B8); "Görevi karta yükle" `aria-disabled` + ipucu "önce görevi okuyup denetleyin"; kapalı düğmeye tıklanınca yeni `yer_istasyonu/komut` isteği çıkmadı | Geçti (B8) |
| 4e | Yapıştırılan JSON: biçimce geçerli, içeriği hatalı (bilinmeyen `item_type`, `depth` 999) | Yerel ret | "Öğe 0: item_type: şunlardan biri olmalı: WAYPOINT, DIVE_TO, SURFACE, HOLD, SCAN_LINES, SCAN_POINT, WAIT_GNSS" ve "Öğe 1: depth: en çok 100 olmalı"; yükleme kapalı | Geçti |
| 4f | Denetlenmeden yükleme | Gönderilmez | "Gönderilmedi: önce görevi okuyup denetleyin." (yanlışlıkla "Görevi karta yükle"ye tıklanınca) | Geçti |

### 2.5 Madde 5 — Konsol ve "gönder düğmesi sessizce engelleniyor mu"

| Bakılan | Gözlenen | Sonuç |
|---|---|---|
| JavaScript istisnası, "invalid form control" / "not focusable" uyarısı | Oturum boyunca konsolda yalnız iki satır: (1) `GET /api/v1/on_denetim` → 404 (Senaryo paneli, ilk koşu başlamadan; sözleşmeye uygun; `W5-son-dogrulama-genel.md`'deki B3 ile aynı bilinen gürültü); (2) `POST /api/v1/izleme/oynat` → 409 (3e'deki bayat revizyon). İstisna ve form uyarısı yok | Geçti |
| `<form>` ve gizli kısıtlı girdi kalıbı | Parametreler, Senaryo, Kayıtlar, Harita panellerinde `document.forms.length` = 0; `checkValidity()` yanlış olan girdi yok. Kısıt taşıyan girdiler: Harita elle kumanda aralık kutuları (`min=-1 max=1 step=0.05`, varsayılan 0: geçerli) ve Kayıtlar konum kaydırıcısı. Dolayısıyla önceki bulgudaki (Arızalar `<form>` + `step`) kalıp bu dört panelde yok. Her gönder/uygula/yükle/oku/sil eylemi ağ isteğini çıkardı (3 param POST'u, `senaryo/dogrula`, `calistirma/*`, `senaryo/yukle`, `izleme/*`, görev yükleme POST'u) | Geçti |
| Arızalar paneli (kapsam dışı, ek bakış) | `<form>` var, `checkValidity()` doğru (önceki düzeltme geçerli); "Arıza enjekte et" varsayılan alanlarla `POST /arizalar` 202, "Arıza ekle #49 — uygulandı", "Arıza enjeksiyonu (E1) uygulandı (adım 37.245)" (1440×900) | Geçti |

### 2.6 Madde 6 — İki pencere boyutunda yerleşim

Ölçüm: her panel için `.kart` çiftlerinin kesişimi, görünür düğmelerin ekran dışına taşması, `.serit` (durum şeridi) ve `nav.sekmeler` taşması, sayfa yatay taşması.

| Panel | 1024×768 | 1440×900 |
|---|---|---|
| Parametreler | Kart kesişimi yok (`W5-son-dogrulama-genel.md`'deki B2 çakışması bu ikilide görülmedi: ana alan 576 px görünür / 724 px içerik, kaydırılıyor). Durum şeridi kırpılıyor (B2) | Kesişim yok; şerit sığıyor |
| Senaryo | Kesişim yok; **"Doğrula" ve "Yükle" kartın görünür alanının dışında** (B1) | Aynı: kart gövdesi 342 px görünür / 431 px içerik, "Doğrula" düğmesi y = 602, kart alt kenarı y = 560 (B1) |
| Kayıtlar | Kesişim yok; "Seçilen kayıt" kartı 220 px, iç kaydırma 184/932 px (ayrıntı tablosu çoğunlukla gizli, düğmeler üstte görünür) | Kesişim yok |
| Harita | Kesişim yok; "Görev yükle · Elle kumanda" kutusu harita üstüne biniyor (tasarım gereği yer paylaşımı, yol noktası 1'i örtüyor) | Kesişim yok |
| Durum, Grafik, Sonar, Emniyet-atış, Girdiler, Arızalar | Kesişim yok, yatay sayfa taşması yok; durum şeridi kırpılıyor | Kesişim yok, şerit ve sekme çubuğu sığıyor |
| Sekme çubuğu | `nav.sekmeler` 839 px görünür / 1003 px içerik, `scrollbar-width: none`: **10. sekme (Parametreler) görünmüyor, kaydırma çubuğu yok** (B2) | 1255 / 1255: hepsi sığıyor |
| Durum şeridi (`.serit`) | 1024 px görünür / 1119 px içerik (`overflow: hidden`): koşu sürerken sağ uçtaki hücre (çalıştırma kimliği) kırpılıyor; koşu yokken (yalnız YÜKLENDİ) 1024/1024 sığıyor (B2) | 1440/1440 |

## 3. Bulunan hatalar (önem sırasıyla)

Satır numaraları tahmindir. Hiçbiri düzeltilmedi.

**B1 — Orta. Senaryo panelinde "Doğrula" ve "Yükle" düğmeleri her iki boyutta da kartın görünür alanında değil.**
Yer: `web/src/paneller/senaryo.ts:55` (düğmeler `ul.senaryo-liste`nin altında, aynı kart gövdesinde); `web/src/ortak/paneller.css:858` (`.senaryo-liste` yükseklik sınırı yok, kart gövdesi iç kaydırmalı).
Belirti: 12 dosyalık liste kartın görünür alanını dolduruyor; düğmeler kart gövdesinin kaydırılmış kısmında. 1440×900: kart gövdesi 342 px görünür / 431 px içerik, "Doğrula" y = 602 > kart alt kenarı 560; 1024×768: y = 695 > 492. Kullanıcı bir kaydırma ipucu görmüyor; düğmenin bulunduğu yerde başka kartın başlığı (`elementFromPoint` = "GÖREV ÖGELERİ" başlığı) var. Doğrulama sırasında düğmeye `ref` ile tıklayınca kart kendiliğinden kaydı.
Etki: panelin iki ana eylemi (doğrula, yükle) ilk bakışta bulunamıyor.
Öneri (uygulanmadı): düğmeleri liste kartının başlığına ya da listenin üstüne almak ya da listeye `max-height` + kaydırma vermek.

**B2 — Orta-düşük. 1024 px genişlikte sekme çubuğunun son sekmesi ve durum şeridinin sağ ucu görünmüyor.**
Yer: `web/src/ortak/tema.css:159-170` (`.sekmeler { overflow-x: auto; scrollbar-width: none }`, `::-webkit-scrollbar { display: none }`), `web/src/ortak/tema.css:237-246` (`.serit { overflow: hidden }`; 784. satır dolayında dar pencere kuralı).
Belirti: 1024 px'te `nav.sekmeler` 839 px görünür / 1003 px içerik; "10 Parametreler" sekmesi kaydırma çubuğu ve ipucu olmadan görünmüyor (9. sekme "Kayıt" da kısmen kesik). `.serit` koşu sürerken 1024 / 1119 px: sağ uçtaki "ÇALIŞTIRMA KİMLİĞİ" hücresi (≈ 95 px) kırpılıyor; kaydırma yok. 1440×900'de ikisi de sığıyor.
Not: ölçüm koşu sürerken (A1 oturumu hücresi görünürken) yapıldı; koşu yokken şerit 1024/1024 sığdı.

**B3 — Orta-düşük. Kayıttan izleme sırasında Harita, Grafik (ve Sonar) kartları "KAYITTAN" rozeti taşımıyor.**
Yer: Durum paneli rozeti `web/src/paneller/durum.ts` ve Atış/Girdiler panelleri; Harita `web/src/paneller/harita.ts` (araç kutusu), Grafik `web/src/paneller/grafik.ts`: tahmin.
Belirti: İzleme sürerken Harita'nın "ARAÇ" kutusu ve harita izi, Grafik çizgileri kayıttaki değerleri rozetsiz gösteriyor; yalnız üst şeritteki "İZLEME" ve acil durdurma satırındaki "KAYITTAN (canlı durum değil)…" yazısı uyarıyor. Durum/Atış/Girdiler panellerinde kart rozeti var. Ayrıca izleme başlayıp henüz çerçeve gelmeden (konum 00:00) Durum paneli bitmiş koşunun son canlı değerlerini rozetsiz, "İZLEME" şeridiyle birlikte gösteriyor (sim izleme öncesi canlı değerleri yeniden yolluyor; beklenen, ama kafa karıştırıcı). Sonar'da `--sonar` verilmediği için görülecek veri yoktu.

**B4 — Düşük. Kayıtlar: "Hızı uygula"dan hemen sonra "Oynat" sunucuda 409 `durum_rev_uyusmuyor` ile reddedildi; ileti yanıltıcı.**
Yer: `web/src/a3/kayit-istek.ts:571` (`beklenen_durum_rev` ekranın gösterdiği değerden gider), `web/src/a3/hata.ts:23` ("Durum başka bir komutla değişmiş…").
Belirti: iki komut aynı saniyede verildi (araç çağrıları ≈ 1 s arayla); ikincisi, birincinin kendi yükselttiği revizyonu görmeden gönderildi ve reddedildi: "Durum başka bir komutla değişmiş (ekrandaki revizyon eski); … (güncel revizyon: 11)". Başka bir komut yoktu; kendi komutuydu. Yeniden tıklama çalıştı. Gerçek kullanıcı için pencere ≈ 1 s'den kısa olabilir; ölçülmedi. Aynı kalıp "Başlat" ardından "Hız uygula" tıklamasında da görüldü (durum güncellenene kadar düğme kapalı olduğundan istek hiç çıkmadı; ileti açıklayıcıydı).

**B5 — Düşük. Komut sonuç iletisi satırı göründüğünde sayfa içeriği ≈ 12–13 px aşağı kayıyor; tıklama ıskalıyor.**
Yer: ortak üst kabuk (`web/src/ortak/kabuk.ts`; ileti satırı yer ayırmadan ekleniyor: tahmin).
Belirti: Parametreler ("Oku"dan sonra), Harita ("Yükle"den sonra) ve Kayıtlar'da ("Oynat"tan sonra) ilk ileti çıkınca alttaki öğeler kaydı; koordinatla verilen üç tıklama hedefi ıskaladı (Yeni değer kutusu, Bitir, bir düğme). Yalnız fare kullanıcısını etkiler.

**B6 — Düşük. A1 oturumu etiketi Türkçe harf hataları içeriyor ("KAPALİ", "KOSUYOR").**
Yer: `web/src/ortak/kabuk.ts:162` (`buyuk(ot.replace('_', ' '))`), `web/src/ortak/bicim.ts:157` (`toLocaleUpperCase('tr-TR')`). Ham enum adı (`kapali`, `kosuyor`) Türkçe harf (ı, ş) içermediği için büyütülünce "KAPALİ"/"KOSUYOR" oluyor ("KAPALI"/"KOŞUYOR" olmalı).

**B7 — Düşük. Senaryo panelinde yeni senaryo yüklendikten sonra, Başlat'tan önce "Ön denetim raporu" önceki koşunun raporunu gösteriyor.**
Gözlem: `gorev-havuz` yüklendikten sonra ön denetim kartı "GEÇTİ · kip sil · 2026-12-01T14:54:24Z · 903a280bdd480051" (ilk koşunun raporu) gösterdi; yeni koşu başlayınca `537c492d3b142fc1`. Yer: `web/src/paneller/senaryo.ts` ön denetim kartı (`/on_denetim` 200 önceki raporu dönüyor olabilir ya da panel önbelleği; hangisi olduğu ayrıştırılmadı).

**B8 — Düşük. Harita "Görev yükle": JSON ayrıştırma hatası motorun İngilizce iletisiyle gösteriliyor** ("JSON okunamadı: Expected ',' or '}' after property value in JSON at position 35 …"). Yer: `web/src/paneller/gorev-yukle.ts` (tahmin). Öğe düzeyi hatalar Türkçe ve açık.

**B9 — Bilgi. Olay günlüğünde ham JSON.** Kayıttan izleme sırasında Durum panelinin olay günlüğünde "KAYITTAN A1 oturumu {\"onceki\":\"kapali\",\"sonraki\":\"kosuyor\",\"sess\":34178,…}" ve "KAYITTAN Kayıt {\"islem\":\"basladi\",\"dosya\":…}" biçiminde ham alanlar görünüyor.

**B10 — Bilgi.**
- "Kalıcı kaydet" onay kutusuz devre dışıyken `title` boş; neden metni yok (öteki devre dışı düğmelerde var).
- Bir "Uygula"dan sonra onay kutusunu işaretleyip bakınca kutu işaretsizdi (bir kez; neden doğrulanmadı: `web/src/paneller/parametreler.ts:281` bağlam (`run_id`/A1 oturumu) değişince `onay.checked = false` yapıyor; A1 oturumu değişmiş olabilir). İkinci denemede işaret kaldı ve "Kalıcı kaydet" çalıştı.
- Karttan reddedilen "Uygula"da (B sınıfı, `ARMED`) taslak kutusu boşalıyor; kullanıcı yazdığı değeri yeniden girmek zorunda.
- İndir isteği ağ okuyucusunda "200 OK [FAILED: net::ERR_ABORTED]" göründü; blob 26 800 843 bayttı. Yakalanan `a.click`'ten ya da okuyucudan mı kaynaklandığı ayrıştırılmadı.
- Her koşu başında `ida_sim` günlüğü "parametre bloğu uyuşmuyor: hazırlık oturumu (A1-K19)" yazıyor (3 koşuda); davranış sözleşmeli görünüyor (kapanış satırında "hazırlık 1"), doğrulanmadı.
- Başlat sonrası ilk ≈ 1–2 s üst çubuk "ÇARPAN 0,00× hedef 1,00×" gösterip sonra 1,00×'e geçiyor.

## 4. Denenmeyenler / doğrulanmayanlar

- Başka tarayıcılar (kullanıcının Chrome'u, Safari, Firefox) ve yerleşik panenin motor sürümü; gerçek dosya kaydetme penceresi (İndir'in kaydetme adımı yakalandı, dosya yazılmadı). Pane gizliyken canvas çizimleri gecikiyor: Grafik/Harita akıcılığı ve kare hızı değerlendirilmedi.
- 800×600 yerleşim, mobil genişlik; yalnız istenen iki boyut denendi. Kart çakışması denetimi DOM ölçümüdür; görsel doğrulama yalnız birkaç ekran görüntüsüyle yapıldı.
- Senaryo: "Doğrula"nın "geçmedi" yolu (hatalı senaryo dosyası elde yoktu), HIL (`-hil`) senaryosunun yüklenmesi, "Yükle"nin reddi, KOŞUYOR iken "Sıfırla" (2k), hız 0 (azami), aralık dışı hız.
- Parametreler: tüm 219 parametrenin "Oku"su (bu turda yalnız 1'er satır), çoklu seçimle toplu "Oku"/"Uygula", U32/I32 türleri, "Seçimi temizle", ikinci "Kalıcı kaydet" (1i), kaydedilen değerin kart yeniden başlatınca korunması (SIL'de anlamsız), AB-277 (yarıda kesilen `param_apply` zinciri).
- Kayıtlar: izlenen kaydı silme, izleme hızı 0,1×/0,25×/0,5×/1×/2×/5×, `tam`/`olaylar` kademeleri, yarım ve bozuk kayıt, kayıt dizini dolu/yok senaryoları, çok büyük kayıt; 3k'de yalnız iki boş/dolu başlangıç durumu denendi.
- Harita: yapıştırılan, biçimce ve içerikçe geçerli bir listenin karta kabulü (yalnız senaryo kaynağı kabul edildi), geçerli ama kart kurallarını (422 `gecersiz_deger`) ihlal eden öğe, 129 öğe sınırı, kabul sonrası yükleme sırasında koşunun AUTO'ya geçişi (kabul edilen görevin gerçekten yürütüldüğü; yalnız "öğe 1/5" gözlendi), "Elle kumanda".
- Kapsam dışı olarak bırakılanlar: emniyet paneli komutları, atış paneli, acil durdurma düğmesi, elle kumanda; hiçbirine tıklanmadı. Yalnız acil durdurma "düğmesi" bir kez `find` sonucunda listelendi, tıklanmadı.
- Windows, kartlı (HIL) çalışma, 3B/Godot, `--a2-port`, `--sonar`.
- Hiçbir sonuç tekrarlanmadı; "Geçti" tek koşuya dayanır.

## 5. Ortam notları (mimara)

- Kendi `ida_sim`im tek süreç olarak ≈ 24 dakika koştu ve 5 koşu yaptı (600 s tam, 240 s tam, 3 durdurulmuş); kayıt dosyaları (`*.mcap`, silinen biri dışında ≈ 41 MB) benim geçici dizinimde (oturum scratchpad'i altında `pn/`), depoya girmedi; geçici dizin silinemedi (silme izni verilmedi), orada kaldı. Süreç ve sekmem kapatıldı; `git status` bu rapor dışında benim değiştirdiğim dosya göstermiyor.
- `seed` sekmesine ve başka agent'ların `ida_sim` süreçlerine (`sd/` dizini ve `w5-sonar-isci` çalışma ağacı) dokunulmadı.
- Test araçlarının kısıtları: metin kutularında "tümünü seç" tuşu çalışmadı; `form_input` aracı bir JSON dizgesini nesneye çevirip kutuya "[object Object]" yazdı (araç kusuru, panel değil).

## Düzeltme turu

**Durum notu:** Bu turda hiçbir komut çalıştırılmadı; değişiklikler **derlenmedi ve tarayıcıda denenmedi**. Yalnız `web/` altındaki kaynak dosyalar (emniyet, atış ve elle kumanda dosyalarına dokunulmadan) ve bu rapor eki düzenlendi.

### Bulgu başına durum

- **B1 (Senaryo panelinde "Doğrula" ve "Yükle" düğmeleri görünür alanın dışında)**
  - **Yarım kalan ajanın yaptığı:** `web/src/ortak/paneller.css` içinde `.senaryo-izgara .a-liste .kart-govde` dikey flex düzenine alındı; `.senaryo-liste` kendi içinde kaydırılır (`flex: 1 1 auto; min-height: 72px; overflow: auto;`), `.senaryo-eylem` ve `.senaryo-ileti` sabit (`flex: none`) yapıldı.
  - **Tamamlama / düzeltme:** Yerleşim hesabı 1024×768, 1440×900 ve `max-width: 1000px` için denetlendi; mevcut düzeltme yeterli ve eksiksiz bulundu, ek değişiklik yapılmadı.
  - **Değişen dosyalar:** `web/src/ortak/paneller.css`.

- **B2 (1024 px'te sekme çubuğunda "10 Parametreler" görünmüyor ve durum şeridinin sağ ucu kırpılıyor)**
  - **Yarım kalan ajanın yaptığı:** `web/src/ortak/tema.css` içinde `.ust` `min-height`'a çevrildi, `.sekmeler`'de gizli yatay kaydırma kaldırılıp `flex-wrap: wrap` verildi, `.serit` `flex-wrap: wrap` yapıldı, `.serit-hucre.genis` `flex: 1 1 140px` oldu ve `@media (max-width: 1200px)` kuralında sekme numaraları gizlenip sekme ve şerit hücre dolguları daraltıldı. `web/src/ortak/kabuk.ts` içinde çalıştırma kimliği hücresine tam değer için `title` ipucu eklendi.
  - **Tamamlama / düzeltme:** 1024 px ve 1440 px genişlik hesapları ve `title` güncellemesi denetlendi; mevcut düzeltme yeterli ve eksiksiz bulundu, ek değişiklik yapılmadı.
  - **Değişen dosyalar:** `web/src/ortak/tema.css`, `web/src/ortak/kabuk.ts`.

- **B3 (Kayıttan izlemede Harita, Grafik, Sonar ve Arızalar kartlarında "KAYITTAN · canlı durum değil" rozeti yok)**
  - **Yarım kalan ajanın yaptığı:** `web/src/ortak/kaynak.ts`'ye `gizle()` eklendi; `web/src/paneller/harita.ts` ("Araç"), `web/src/paneller/grafik.ts` (her grafik kartı), `web/src/paneller/sonar.ts` ("Ping360", "Ping1D", "Okumalar") ve `web/src/paneller/ariza.ts` ("Etkin arızalar") kartlarına `kaynakIsareti()` rozeti bağlandı.
  - **Tamamlama / düzeltme:**
    - `web/src/ortak/kaynak.ts`: Birden çok kanalı birleştiren kartların birbirini ezmemesi için `kayittan()` yöntemi eklendi (`cerceve` geriye uyumlu kaldı).
    - `web/src/paneller/harita.ts`: `fizik/durum` ve `kart/durum` kaynak durumları ayrı izlenip tek `aracKaynak` rozetinde birleştirildi; izleme bitip `arac === null` olduğunda `bilgiGuncelle()` eski kayıt sayılarını ekranda bırakıyordu (`else` dalı yoktu) — değerler `'—'` ile temizlenecek biçimde düzeltildi ve `yok` geri çağrılarında hemen güncellendi.
    - `web/src/paneller/grafik.ts`: Tek paylaşımlı `sonKaynak` yerine kanal başına kaynak haritası (`kanalKaynak`) ve her `Cizim`'in kendi `isaret` rozeti tutuldu; ayrıca `boyutZamanlayici`'nin `b.abone(...)` sonrasındaki tanımından doğabilecek TDZ riski tanım yukarı alınarak giderildi.
    - `web/src/paneller/sonar.ts`: "Okumalar" kartı için `sonar/ping360` ve `sonar/ping1d` kaynak durumları birleştirildi; `sonar/ping360` `yok` geri çağrısında eski kayıt değerleri (`oAci`, `oMenzil`, `oFrekans`, `oHiz`, `oDusen`, `oGecersiz` ve sayaçlar) da temizlendi.
    - `web/src/paneller/ariza.ts`: `ariza/etkin` `yok` geri çağrısında rozet hemen gizlenmek yerine `listeKaynak.yok()` ("CANLI DEĞER YOK") gösterilecek, `listeKaynak.gizle()` ise ancak `etkinleriYukle()` sunucudan canlı listeyi başarıyla aldığında çağrılacak biçimde düzeltildi; `ariza/etkin` dinleyicisinde `!bagli` denetimi rozet güncellemesinin önüne alındı; izlemeye geçerken (`yeniDurum === 'izleme'`) ve kayıttan gelen `senaryo_yuklendi` olaylarında canlı HTTP yenilemesi engellendi.
    - `web/src/paneller/durum.ts`: Tutarlılık için "Etkin arızalar" kartına da `arizaKaynak` rozeti eklendi.
  - **Değişen dosyalar:** `web/src/ortak/kaynak.ts`, `web/src/paneller/harita.ts`, `web/src/paneller/grafik.ts`, `web/src/paneller/sonar.ts`, `web/src/paneller/ariza.ts`, `web/src/paneller/durum.ts`.

- **B4 (Kayıtlar panelinde ardışık izleme komutlarının bayat revizyonla 409 alması)**
  - **Yarım kalan ajanın yaptığı:** `web/src/a3/kayit-istek.ts` içinde `KayitIstekleri.izlemeKomutu` komutları `this.onceki` üzerinden sıraya dizdi, önceki komutun sonucunu (4 s sınırla) ve ardından `durum_rev` artışını 25 ms yoklamayla (3 s sınırla) bekledi.
  - **Tamamlama / düzeltme:** Yarım kalan uygulamada beş hata saptandı ve `web/src/a3/kayit-istek.ts` içinde giderildi: (1) Önceki komut beklemesi `gonder` içindeki `istek` işlevinde olduğundan HTTP süre sınırı (`istekSureMs`) kuyruk beklemesi sırasında dolup erken `zaman_asimi` verebiliyor ve yine de HTTP isteği çıkarabiliyordu — `KayitKomutTakibi.gonder`'e isteğe bağlı `hazirla` adımı eklendi, `istekSureMs` yalnız gerçek HTTP gönderiminde başlar; (2) `kapat()` çağrıldığında bekleyen komutlar uyanmıyor ve kapanış sonrası HTTP isteği çıkabiliyordu — `KayitIstekleri.kapat()` bekleyen tüm revizyon bekleyicilerini iptal eder ve gönderimi durdurur; (3) bekleme sırasında bağlantı koptuğunda `this.kaynak.beklenen() ?? ilk` eski revizyonla istek gönderiyordu — `beklenen === null` ise istek gönderilmeden yerel ret (`durum_yok`, `gonderildi_mi: false`) ile kapatılır; (4) 4 s'lik erken kesme ve temizlenmeyen `setTimeout` kaldırıldı, önceki komutun sunucudan gelen gerçek sonucu (`onceki.sonuc`) beklenir; (5) revizyon beklemesi hem `calistirma/durum` / `durumDinle` abonelikleriyle anında uyanır hem de sahte `BeklenenKaynagi` için 25 ms yoklama yapar ve çıkarken tüm abonelik/zamanlayıcıları temizler (revizyon hiçbir zaman tahmin edilmez).
  - **Değişen dosyalar:** `web/src/a3/kayit-istek.ts`.

- **B6 (Etiketlerde Türkçe büyük harf hatası: "KAPALİ", "KOSUYOR")**
  - **Yarım kalan ajanın yaptığı:** `web/src/ortak/bicim.ts`'ye `oturumAdi` ve `arizaSinifAdi` eklendi; `web/src/ortak/kabuk.ts` ve `web/src/paneller/durum.ts` A1 oturumu etiketlerinde `buyuk(oturumAdi(...))` kullanacak biçimde, `web/src/paneller/ariza.ts` ipucu metni Türkçe harfleriyle güncellendi.
  - **Tamamlama / düzeltme:** Katalogdaki altı `a1_oturum` değerinin tamamı (`kapali`, `el_sikisma`, `hazir`, `kosuyor`, `kopuk`, `uygulanamaz`) ve öteki etiketler denetlendi; mevcut düzeltme eksiksiz bulundu, ek değişiklik yapılmadı.
  - **Değişen dosyalar:** `web/src/ortak/bicim.ts`, `web/src/ortak/kabuk.ts`, `web/src/paneller/durum.ts`, `web/src/paneller/ariza.ts`.

- **B7 (Yeni senaryo yüklenince ön denetim kartı önceki koşunun raporunu gösteriyor)**
  - **Yarım kalan ajanın yaptığı:** Yalnız `web/src/paneller/senaryo.ts`'de `odNesli` nesil sayacı ve `onDenetimTemizle()` eklendi; `senaryo_yukle` uygulandığında ve `senaryo_yuklendi` olayında kart temizlendi. `web/src/paneller/durum.ts` hiç güncellenmemişti.
  - **Tamamlama / düzeltme:**
    - `web/src/paneller/durum.ts`: Ön denetim kartına `odNesli` nesil sayacı ve `onDenetimTemizle()` eklendi; `senaryo_yuklendi` olayında (başka panelden senaryo yüklenip Durum'a geçildiğindeki geçmiş olaylar dahil) kart temizlenir, `on_denetim_sonucu` olayında yeniden yüklenir, `kaynak_kayit` (kayıttan) olaylar yok sayılır ve hata durumunda eski madde listesi temizlenir.
    - `web/src/paneller/senaryo.ts`: `b.olaylar` dinleyicisine `o.kaynak_kayit` süzgeci eklendi (izleme sırasında kayıttaki `senaryo_yuklendi` / `on_denetim_sonucu` olayları canlı kartı etkilemez).
  - **Değişen dosyalar:** `web/src/paneller/senaryo.ts`, `web/src/paneller/durum.ts`.

- **B8 (Harita "Görev yükle" JSON ayrıştırma hatası İngilizce)**
  - **Yarım kalan ajanın yaptığı:** `web/src/a3/gorev-istek.ts` içinde `gorevMetniniOku` yakalama dalı Türkçe kısa iletiyi öne, tarayıcı motorunun iletisini `Ayrıntı (tarayıcının iletisi): …` olarak sona koyacak biçimde güncellendi.
  - **Tamamlama / düzeltme:** Denetlendi; mevcut düzeltme yeterli ve eksiksiz bulundu, ek değişiklik yapılmadı.
  - **Değişen dosyalar:** `web/src/a3/gorev-istek.ts`.

### Derleyip deneyecek kişinin bakması gereken yerler

1. **Derleme ve tip denetimi:** `web/` altında `npm run denetle` (hem `tsconfig.json` hem `tsconfig.node.json`) ve `npm run derle` çalıştırılıp `web/dist` güncellenmeli; özellikle `web/src/a3/kayit-istek.ts`'deki `ReturnType<typeof setInterval>` / `abone` tipleri iki tsconfig'de de doğrulanmalı.
2. **B1 (Senaryo paneli, 1024×768 ve 1440×900):** 12+ dosya varken "Doğrula" ve "Yükle" düğmelerinin kartın görünür alanında kaldığı, dosya listesinin kendi içinde kaydırıldığı ve uzun bir hata/doğrulama iletisi çıktığında düğmelerin taşmadığı doğrulanmalı.
3. **B2 (1024×768 ve 1440×900):** 1024 px'te "Parametreler" dahil 10 sekmenin tamamının göründüğü, koşu sürerken (`A1 oturumu` görünürken) durum şeridindeki "Çalıştırma kimliği" hücresinin kırpılmadan alt satıra geçtiği ya da ipucunda tam `run_id` gösterdiği doğrulanmalı.
4. **B3 (Kayıttan izleme ve izleme bitişi):** İzleme sürerken Harita ("Araç"), Grafik (veri alan her grafik kartı ve izleme sürerken yeni eklenen bir grafik kartı), Sonar ("Ping360", "Ping1D", "Okumalar" — `--sonar` ile alınmış bir kayıtta), Arızalar ("Etkin arızalar") ve Durum ("Etkin arızalar") kartlarında `KAYITTAN · CANLI DURUM DEĞİL` rozetinin göründüğü; boş dünyada izleme bitirildiğinde Harita araç okumalarının ve Sonar Ping360 okumalarının `'—'` olarak temizlenip `CANLI DEĞER YOK` gösterdiği, Arızalar panelinde canlı liste sunucudan dönünce rozetin kapandığı doğrulanmalı.
5. **B4 (Kayıtlar ardışık komutlar):** İzleme sırasında "Hızı uygula"nın hemen ardından "Oynat" (ve ardından "Duraklat" / konum kaydırıcısı) hızlıca tıklandığında 409 `durum_rev_uyusmuyor` alınmadan sırayla `UYGULANDI` olduğu, ağ trafiğinde ikinci isteğin birincinin yeni `durum_rev`'iyle çıktığı ve sayfa kapanırken / bağlantı koparken askıda istek kalmadığı doğrulanmalı.
6. **B6 (Türkçe büyük harf):** Üst durum şeridinde ve Durum panelinde A1 oturumu etiketinin `KAPALI`, `KOŞUYOR`, `HAZIR`, `EL SIKIŞMA` biçiminde doğru göründüğü doğrulanmalı.
7. **B7 (Ön denetim temizleme):** Bir koşu bittikten sonra yeni senaryo yüklendiğinde Başlat'a basmadan önce hem Senaryo panelindeki hem Durum panelindeki ön denetim kartının önceki koşunun raporunu göstermediği, ayrıca Senaryo panelinde yükleyip Durum sekmesine geçildiğinde de eski raporun temizlendiği ve Başlat sonrası yeni raporun geldiği doğrulanmalı.
8. **B8 (Harita Görev yükle JSON hatası):** Bozuk JSON yapıştırılıp "Oku ve denetle" tıklandığında Türkçe kısa iletinin başta, tarayıcı iletisinin ayrıntı olarak sonda göründüğü doğrulanmalı.
