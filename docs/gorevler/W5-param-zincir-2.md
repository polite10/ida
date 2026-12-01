# W5-param-zincir-2: `PARAM_DISCARD` komutu ve oturum sonunda bekleyenlerin atılması (AB-277)

- Kaynak: kullanıcı, 2026-12-01 ("bütün adımları tamamlamış ol"; kalan işler). Mimar kararı (2026-12-01): `docs/gorevler/inceleme/W5-param-zincir-rapor.md` §2.1'deki **Seçenek A** uygulanır; A4 ve A1 küçük sürüm artışıdır (K20: sözleşme hataları uygulama sırasında bulunur ve küçük sürümle düzeltilir).
- Yazan: Sol (`gpt-6.2-sol`). Derleme, deneme, test, kart yükleme: Claude Sonnet. Sözleşme metninin güncellenmesi: mimar oturumu ayrıca verecek; Sol sözleşme belgelerine DOKUNMAZ, yalnız raporunda değişmesi gereken maddeleri sayar.
- Sınıf: emniyet dışı (parametre yazımı; B sınıfı parametre silahlıyken zaten reddedilir). Emniyet zinciri kodu değişmez.
- Olgu: `param_apply` zinciri ortada reddedilince ya da hat/oturum kesilince çekirdekte kabul edilmiş `PARAM_SET` değerleri "bekleyen" kalıyor ve sonraki ilgisiz zincirin `PARAM_COMMIT`'iyle uygulanıyor (`docs/olcumler/W5-gorev-yukleme-deneme.md` K4).

## Kapsam (raporun §2.1'iyle aynı; ayrıntı orada)

1. **Çekirdek (`core/`):** yeni nötr komut `IDA_CMD_PARAM_DISCARD` (17): `bekleyen_var[]` bayraklarını atar; silahlıyken de kabul edilir; `yururluk`, `param_ok`, `commit_uygulandi`, `kayit_gen` DEĞİŞMEZ; `IDA_LOG_PARAM_COMMIT` üretmez; sonuç `ACCEPTED / NONE`. Aynı çağrıda sırayla işlenir (kendinden önceki `PARAM_SET`'leri atar, sonrakileri bırakır). `SESSION_END` daraltma adımında bekleyenler atılır (yürürlükteki değerlere dokunulmaz). `IDA_PORT_VERSION_MINOR` 0 → 1.
2. **Protokol (`protocol/`):** `IDAW_CMD_TYPE_PARAM_DISCARD` (17; `CMD_SIMPLE`, `arg = 0`, nötr sınıf) `ida.xml`, `ayna.json`, `ida_link` eşlemesi ve geçerlilik denetimi; `komutlar.json`'da `param_apply` ve `param_save` adım dizilerinin başına `PARAM_DISCARD` (adım numaraları bir kayar; `adim` üst sınırları buna göre).
3. **Ağ geçidi (`sim/sunucu/src/bilesik_komut.{hpp,cpp}`):** zincirin 0. adımı `PARAM_DISCARD`; "ilk `ACCEPTED` olmayan sonuçta dur" kuralı aynen; hata yolunda ek temizlik YOK.
4. **Web (`web/`):** yalnız üretilen katalog/sabit dosyaları yeniden üretilir (üretim betiği varsa onunla; elle düzenleme yok) ve bileşik sonuçta `adim` etiketlerinin kayması (`web/src/a3/gorev-istek.ts` / `param-istek.ts` adım adlandırması katalogdan geliyorsa değişiklik gerekmez; gerekiyorsa en dar düzeltme).
5. `core/TASARIM.md` ilgili madde; `sim/sunucu/BENIOKU.md`.

## Sınır (bağlayıcı)

- Geriye uyum: eski kart yazılımı yeni simülatörle çalışmaz (yeni komut türünü tanımaz): bu bilinçli; sürüm el sıkışmasının bunu AÇIK bir hatayla bildirdiğini doğrula (sessiz bozulma olmasın) ve rapora yaz.
- Acil durdurma, silahlandırma, atış izni kod yolları, `core/src/emniyet`, `core/src/atis`, `fc_*` komutları DEĞİŞMEZ. `PARAM_DISCARD` hiçbir emniyet denetimini etkilemez ve hiçbir parametreyi UYGULAMAZ.
- `docs/sozlesmeler/`, `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/`, `firmware/app/` (kart yazılımı çekirdeği ve protokolü kullanır; yalnız yeniden derlenir), `viz/` değişmez.
- Parametre tablosu DEĞİŞMEZ (özet ve altın değerler aynı kalır).
- Dünya döngüsünde bellek ayırma ve kilit yok. C11 (çekirdek, MISRA'ya yakın), C++20; MSVC `/W4 /analyze` ve Clang uyarısız.

## Kurallar

Test yazma (testleri Sonnet yazacak); var olan testlerin bu değişiklikle bayatlayan beklentilerini (ör. `adim` numaraları, komut türü aralığı 1–16) DÜZELTME, yalnız raporda say. Derleme: `ida_sim` ve çekirdek kitaplığı (PC); kart derlemesi Sonnet'te. Commit yok, ağ yok.

## Rapor

`docs/gorevler/inceleme/W5-param-zincir-2-rapor.md`: değişen dosyalar, sözleşmede değişmesi gereken maddelerin listesi (A4 ve A1 madde numaralarıyla), bayatlayan testler, derleme sonucu, Sonnet'in denemesi gereken senaryolar (sızıntının kapandığı; `PARAM_DISCARD`'ın silahlıyken kabulü; oturum sonu temizliği; eski kart + yeni sim el sıkışması).
