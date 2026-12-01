# W5-param-zincir: yarıda kesilen parametre zincirinin sonraki yazmaya sızması (AB-277)

- Kaynak: kullanıcı, 2026-12-01 ("Solün işleri şimdilik neona ver"). Yazan: Neon. Derleme ve test: Claude Sonnet. Sınıf: emniyet dışı; parametre yazımı silahlıyken zaten reddedilir.
- Olgu (`docs/olcumler/W5-gorev-yukleme-deneme.md` K4; `docs/gorevler/inceleme/W5-gorev-yukleme-duzeltme-rapor.md`): `param_apply` zinciri [geçerli, geçersiz] ikinci öğede reddedilince birinci öğenin değeri çekirdekte "bekleyen" olarak kalıyor ve SONRAKİ ilgisiz `param_apply`'ın `PARAM_COMMIT`'iyle uygulanıyor. Sözleşmede iptal adımı yok.
- Dayanak: `core/src/param/param_komut.c` (≈ satır 48, 172), A4 parametre komutları (`PARAM_SET`, `PARAM_COMMIT`, `PARAM_SAVE`; A4 §3.17 tablosu), A1-K68, `protocol/komutlar.json` (`param_apply`, `param_save` adım dizileri), `sim/sunucu/src/bilesik_komut.cpp` (`sonuc_al`).

## Kapsam

1. Önce sözleşmeyi oku ve şunu belirle: SÖZLEŞMEYİ DEĞİŞTİRMEDEN kapatmanın bir yolu var mı? Aday: ağ geçidi, zincir başarısız olunca bekleyen değerleri çekirdeğin bugün de tanıdığı bir yolla (ör. bekleyen her kimlik için o anki ETKİN değeri yeniden `PARAM_SET` edip boş etkili bir `PARAM_COMMIT`; ya da çekirdeğin bekleyenleri attığı var olan bir durum geçişi) nötrler. Böyle bir yol varsa onu `sim/sunucu/src/bilesik_komut.{hpp,cpp}` içinde uygula: hata yolunda temizlik adımları gönderilir, nihai yanıt özgün hatayı ve `adim`'ı bildirmeyi sürdürür; temizlik de başarısız olursa bu, yanıtın `veri`'sinde katalogdaki alanlarla ifade edilebiliyorsa bildirilir, edilemiyorsa yalnız olay günlüğüne yazılır.
2. Sözleşme değişmeden kapanmıyorsa KOD YAZMA; yalnız öneri yaz: en dar çekirdek/sözleşme değişikliği (ör. `PARAM_SET` dizisinin `PARAM_COMMIT`'siz yeni bir zincir başlangıcında atılması için kural; ya da yeni bir neden kodu), etkilediği A1/A4 maddeleri ve geriye uyum.

## Sınır (bağlayıcı)

`core/`, `protocol/`, `docs/sozlesmeler/`, `firmware/`, `web/` değişmez (2. durumda yalnız öneri belgesi). Acil durdurma, silahlandırma, atış izni yollarına ve atış kontrolüyle ilgili parametrelere dokunma. `sim/sunucu/src/sunucu.cpp`'ye dokunma. Dünya döngüsünde bellek ayırma ve kilit yok. Test yazma (Sonnet yazacak).

## Rapor

`docs/gorevler/inceleme/W5-param-zincir-rapor.md`: hangi yol seçildi ve neden; değişen dosyalar ya da öneri; derlenmediği; Sonnet'in denemesi gereken senaryo ([0x0546 = 0,7 geçerli, geçersiz kimlik] → ret; ardından ilgisiz `param_apply` → 0x0546 değişmemeli).
