# W5 Web Panelleri Arayüz Kusurları — İnceleme ve Düzeltme Raporu

Kaynak: `docs/olcumler/W5-canli-uctan-uca.md` §5 madde 6 ve `docs/DURUM.md` (Girdiler paneli gözlemi).

## 1. Onay jetonu iletilerinin yersiz görünmesi

- **Kök neden:**
  1. `web/src/a3/emniyet-istek.ts` içindeki `EmniyetIstekleri` sınıfı tek ve paylaşılan bir `jetonNedeni_` alanı tutuyor, düşen/kullanılan jetonun hangi bölüme (`'emniyet'` mi `'yer_istasyonu'` mu) ve yer istasyonu için hangi komuta ait olduğunu kaydetmiyordu.
  2. `web/src/paneller/emniyet.ts` içinde hem `onayCiz` hem `yerCiz` bu paylaşılan `em.jetonNedeni()` değerini bölüm ayrımı yapmadan okuyordu. Bu nedenle emniyet girdileri bölümünde `gevset` ile jeton tüketildiğinde `"Onay jetonu kullanıldı (tek kullanımlık)."` iletisi hiç komut gönderilmemiş yer istasyonu bölümüne sızıyor; tersi durumda ya da bir bölümde tutulan jeton bağlantı kopmasıyla düştüğünde `"Bağlantı koptu; onay jetonu düştü."` iletisi öteki bölüme sızıyordu. (Not: hiç jeton tutulmazken bağlantı kopması durumunda ileti yazılmaması için `jetonuDusur` içindeki `if (this.jeton_ === null) return;` koruması mevcut çalışma ağacında zaten bulunuyordu ve korundu.)
  3. Ayrıca `onayCiz` boş durum dalında `.onay-ileti.uyari` öğesi neden boşaldığında kaldırılmıyor ve `yerJeton` metni güncellenmiyordu; `yerCiz` ise `yerIleti` üzerindeki neden kaynaklı yazıyı yeni jeton alındığında ya da neden temizlendiğinde sıfırlamıyordu.
- **Değişen dosya ve işlevler:**
  - `web/src/a3/emniyet-istek.ts`: `EmniyetIstekleri` (`jetonNedeniTuru_`, `jetonNedeniKomut_`, `kapat`, `jetonuDusur`, `jetonNedeni(tur?, komut?)`, `jetonAl`). İki adımlı gevşetme ve onay süresi mantığına dokunulmadı; `jetonNedeni()` argümansız çağrılarla geriye dönük uyumlu bırakıldı.
  - `web/src/paneller/emniyet.ts`: `onayCiz`, `alanlariCiz`, `yerCiz`, `parametreOku`, `yerJetonIste` (`em.jetonNedeni('emniyet')` ve `em.jetonNedeni('yer_istasyonu', k.ad)` ayrımı, `yerIletiNedenden` izleme, boş durumda uyarının temizlenmesi).

## 2. Haritada yinelenen yol noktası etiketlerinin üst üste binmesi

- **Kök neden:** `web/src/paneller/harita.ts` içindeki çizim döngüsü her yol noktasını (`yolNoktalari.forEach`) ayrı bir daire, sıra numarası ve derinlik etiketiyle çiziyordu. Aynı dört noktayı birden çok tur boyunca yineleyen görevlerde (ör. 4 nokta × 6 tur = 24 nokta) tüm daireler ve etiketler aynı piksel konumunda üst üste biniyordu.
- **Değişen dosya ve işlevler:**
  - `web/src/paneller/harita.ts`: `YolKumesi`, `yolEtiketi` yardımcısı ve yol noktası çizim bloğu.
    - Kesikli güzergâh çizgisi tüm yol noktaları sırasıyla korunarak çizilir.
    - Ekran koordinatlarında `YOL_BIRLES_PX` (14 px) içinde çakışan noktalar tek `YolKumesi` içinde birleştirilip tek işaret (ilk geçiş numarasıyla) ve tek birleşik etiketle (`1, 5, 9… (+3) · 1,5 m`, derinlikler farklıysa `min–maks m`) gösterilir.
    - Küme içinde listelenen sıra numarası sayısı `YOL_ETIKET_ADET` (3), ekranda çizilen toplam yol noktası etiketi sayısı `YOL_AZAMI_ETIKET` (24) ile sınırlandı; çizim sonunda `ctx.textAlign` ve `ctx.font` sonraki hedef çizimi için sıfırlandı.

## 3. Durum panelinde `istemci_gecersiz_alan` sayacının sürekli artması

- **Kök neden (sim tarafında — istemci kodu doğru):**
  - `docs/sozlesmeler/A3-web.md` (§3.1, §3.4 `yuk_fizik_durum`, A3-K24; 1.0.1–1.0.3 notları dahil) ve `docs/sozlesmeler/sema/a3-kanallar.json` (satır 829–858) tanımında `fizik/durum` yükündeki `iticiler[].akim_a` (`f32`), `paket_akimi_a` (`f32`) ve `soc` (`f32`, aralık `[0, 1]`) alanlarının hiçbirinde `yok_degeri: "NaN"` tanımlı değildir; A3 §3.1 gereği `yok_degeri` tanımlı olmayan alan her zaman geçerli (sonlu ve aralık içinde) değer taşımak zorundadır.
  - `web/src/a3/cerceve.ts` (`skalerOku`, satır 180–184) A3-K24'e uygun biçimde `alan.yok !== 'NaN'` iken sonlu olmayan (`NaN`) değerleri `gecersiz` listesine ekler ve `Cozucu.ileti` `istemci_gecersiz_alan` sayacını artırır.
  - Buna karşılık sim tarafında:
    - `sim/fizik/include/ida/fizik/parametreler.hpp` (satır 219): `SayisalAyarlar::guc_modeli_etkin` varsayılanı `false`.
    - `sim/sunucu/src/sunucu.cpp` (`Calistirici::kos_ic`, satır 5481–5491): `sayisal.guc_modeli_etkin` yalnızca `bas.batarya_soc < 1.0` ya da senaryoda `guc_direnc` / `guc_bara` arıza olayı varsa `true` yapılır. `scenarios/gorev-havuz-hil.toml` gibi `batarya_soc` belirtmeyen (varsayılan `1.0`) ve güç arızası içermeyen senaryolarda koşu boyunca `false` kalır.
    - `sim/sunucu/src/sunucu.cpp` (`Calistirici::fizik_yayinla`, satır 4486–4496): `d.guc_modeli_etkin == false` iken `bara_gerilimi_v` için `arac_.batarya.v_sabit` yayınlanırken, aşağıdaki **10 alan** her `fizik/durum` çerçevesinde `std::numeric_limits<float>::quiet_NaN()` olarak yayınlanır:
      1. `iticiler[0..7].akim_a` (8 alan, satır 4486–4487)
      2. `paket_akimi_a` (1 alan, satır 4494–4495)
      3. `soc` (1 alan, satır 4496)
    - Sonuç olarak `durum.ts` panelinde 10 Hz ile alınan her `fizik/durum` çerçevesi `istemci_gecersiz_alan` sayacını 10 artırır (saniyede +100).
- **Değişen dosya:** Yok (kusur sim tarafında olduğundan `sim/` ve `web/src/a3/cerceve.ts` değiştirilmedi).
- **Sim tarafında olması gereken düzeltme:**
  - Dondurulmuş A3 1.0 sözleşmesine uyum için `sim/sunucu/src/sunucu.cpp` içindeki `Calistirici::fizik_yayinla` (satır 4486–4496) işlevinde `!d.guc_modeli_etkin` dalında `quiet_NaN()` yerine sabit gerilim modeline uygun geçerli sonlu değerler yayınlanmalıdır: ör. `sim/sensor/src/modeller.cpp` içindeki `BataryaModeli` (satır 77–102, 1039–1043) gibi `itici_akimi`/`paket_akimi` hesabı (ya da akımlar için `0.0F`) ve `soc` için `static_cast<float>(std::clamp(d.batarya_soc, 0.0, 1.0))` (sabit modelde `1.0F`).
  - Alternatif olarak, güç modeli kapalıyken bu üç alanın "yok" (`NaN`) taşınması isteniyorsa bu ancak A3 sözleşmesinde (`docs/sozlesmeler/A3-web.md` ve `docs/sozlesmeler/sema/a3-kanallar.json`) `yok_degeri: "NaN"` eklenip katalogların yeniden üretilmesiyle (küçük sürüm artışıyla) yapılabilir; mevcut A3 1.0 şemasında `NaN` geçersizdir.

## Doğrulanamayanlar

- İstem gereği hiçbir komut çalıştırılmadı (`npm`, `tsc`, test, `git` dahil); bu nedenle TypeScript derlemesi (`npm run denetle` / `derle`), birim/entegrasyon testleri (`npm test`) ve tarayıcıda canlı görsel doğrulama **doğrulanmadı**.
- `sim/sunucu/src/sunucu.cpp` dışındaki olası nadir/arıza anı çerçevelerinin canlı koşuda `istemci_gecersiz_alan` üretip üretmediği çalışma zamanında **doğrulanmadı** (kod incelemesinde `durum.ts` ve `kabuk.ts` tarafından abone olunan diğer kanallarda sürekli geçersiz alan üreten başka kaynak görülmedi).
