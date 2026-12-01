# W5-param-zincir-2: sözleşme metninin koda eşitlenmesi (A4 1.1, A1 1.1; AB-277)

- İş: `PARAM_DISCARD` (komut 17) ve oturum sonunda bekleyenlerin atılması kodda uygulanmıştı (commit `2156652`, birleştirme `8032431`); sözleşme metni 1.0'ı anlatıyordu. Bu işte yalnız `docs/sozlesmeler/A4-port.md` ve `docs/sozlesmeler/A1-kart-baglantisi.md` değişti. Kod, şema, test dosyasına dokunulmadı; test ve derleme koşturulmadı; commit atılmadı.
- Yazan: `ida-kritik-uygulayici` (Fable), 2026-12-01. Dayanak: `docs/gorevler/W5-param-zincir-2.md`, `docs/gorevler/inceleme/W5-param-zincir-rapor.md` §2.1, `docs/gorevler/inceleme/W5-param-zincir-2-rapor.md`.
- Yöntem: var olan kural metinleri silinmedi; tablo satırları ve sabitler (port ve tel sürümü değiştiği için) yerinde güncellendi, davranış kuralın altına "1.1 notu" olarak eklendi (1.0.x notlarının düzeni). İki belgenin "Sürüm" satırına ve "Sürüm geçmişi" tablosuna 1.1 satırı ve "1.1 notları" tablosu eklendi.

## A4 (`docs/sozlesmeler/A4-port.md`) — 7 madde

| Yer | Önce | Sonra | Doğrulama kaynağı |
|---|---|---|---|
| Sürüm satırı | 1.0.2; port sürümü ve `port.h` değişmedi | 1.1 satırı başa eklendi; port sürümü 1.1; eski ifade "1.0.x içindir" diye işaretlendi | `core/include/ida/port.h` |
| §3.4 `type` aralığı | `IDA_CMD_*` (1–16) | (1–17) | `port.h`: `IDA_CMD_PARAM_DISCARD 17u` |
| §3.4 komut tablosu | satır yok | `PARAM_DISCARD` (17), yük yok, nötr | `port.h`; `core/src/cerceve/komut.c` (genişletici/daraltıcı dalında değil) |
| §3.13 sabitler | `IDA_PORT_VERSION_MAJOR`, `MINOR` = 1, 0 | 1, 1 | `port.h`: `IDA_PORT_VERSION_MINOR 1u` |
| §3.14 `ida_cmd_t.u` seçicisi | üyesiz türler: `HEARTBEAT` … `FAILSAFE_RESET` | listeye `PARAM_DISCARD` eklendi | `port.h` açıklaması; `param_komut.c` (gövde okunmuyor) |
| §3.17 kapalı tablo | satır yok | `PARAM_DISCARD`: kendi ret koşulu yok; silahlıyken de `ACCEPTED` | `core/src/param/param_komut.c` (`ida_prm_komut`) |
| A4-K81 (altına 1.1 notu) | bekleyenler yalnız commit ile atılır | (1) `PARAM_DISCARD`: işlendiği anda bekleyenleri atar, `IDA_RES_ACK` / `ACCEPTED` / `NONE`, silahlıyken de kabul; yürürlükteki küme, `param_ok`, uygulanmış commit durumu, kayıt kuşağı değişmez (`yururluk`, `param_ok`, `commit_uygulandi`, `kayit_gen`); `IDA_LOG_PARAM_COMMIT` üretmez; aynı çağrıda sıraya bağlıdır. (2) `SESSION_END` taşıyan her çağrıda (b) adımında bekleyenler atılır | `param_komut.c`, `core/src/cerceve/cerceve.c` (b bloğu), `komut.c` (`ida_kom_sonuc_turu`) |

Sürüm geçmişi: 1.1 satırı, "1.1 notları" tablosu ve "Bu sürümde yapılmayanlar" paragrafı eklendi.

## A1 (`docs/sozlesmeler/A1-kart-baglantisi.md`) — 11 madde

| Yer | Önce | Sonra | Doğrulama kaynağı |
|---|---|---|---|
| Sürüm satırı | 1.0.2; `proto_minor` = 0 ve `dialect_hash` değişmedi | 1.1 satırı başa eklendi; eski ifade "1.0.x içindir" diye işaretlendi | `protocol/ida_link/include/ida_link/tel.h` |
| §3.1 sabitler | `proto_major`, `proto_minor` = 1, 0 | 1, 1 | `tel.h`: `IDA_LINK_PROTO_MINOR 1u` |
| §3.2 `dialect_hash` | `0x3939788984A5FF80`; 37 + 334 + 194 = 565 satır | `0x54F6FB66DEE796ED`; 37 + 334 + 195 = 566 satır (1.0 değeri geçmiş olarak korundu) | `protocol/ida_link/veri/dialect_beklenen.json`; ayrıca `protocol/ida.xml`'den üretici betiğin `kanonik_metin` ve `dialect_hash` işlevleriyle bellekte yeniden hesaplandı (aynı değer); XML'den bağımsız sayım 37 / 334 / 195 |
| §3.6 `IDA_CMD_SIMPLE` satırı | `type`: 1, 2, 3, 4, 7, 9, 10, 12, 13, 14, 15 | sonuna 17 eklendi | `protocol/ida_link/src/ust_esleme.c` (`simple_turu_gecerli`) |
| §3.6 komut sınıfları tablosu | `PARAM_SET, PARAM_GET, PARAM_COMMIT, PARAM_SAVE` nötr | satıra `PARAM_DISCARD` eklendi (nötr; `CMD_SIMPLE`, `arg` = 0) | `protocol/ida.xml` (`[sinif: notr]`), `sim/sunucu/src/bilesik_komut.cpp` (`arg = 0`) |
| §3.8 `IDA_SIM_HELLO` | `proto_minor` (0) | (1; 1.0'da 0) | `sim/kopru/src/kopru.cpp` (`IDA_LINK_PROTO_MINOR`) |
| A1-K03 | 21 numaralandırma, 136 eşitlik | 137 eşitlik (1.0'da 136) | `protocol/ayna.json` girdileri sayıldı: 21 grup, 137 girdi |
| §7.1 K03 satırı | 136 eşitlik | 137 eşitlik | aynı |
| §7.3 (C başlıkları maddesi) | 136 girdi; (iii) toplam 136 | tarihsel cümleler korundu, "(1.1'de 137)" ve maddenin sonuna 1.1 notu eklendi | aynı; derlemenin 137 ürettiği bilgisi uygulama raporundan aktarıldı |
| §9.1 U15 satırı | 136 eşitlik denetimi | "; 1.1'de 137" eklendi | aynı |
| A1-K125 tablo ve `adim` aralıkları | `param_apply`: `PARAM_SET`, `PARAM_COMMIT`; yinelenen dizin 0; `adim` 0–997. `param_save`: …; yinelenen dizin 0; `adim` 0–998 | 0. adım `PARAM_DISCARD`, yinelenen dizin 1; `adim` 0–998 ve 0–999; durma kuralı ve "hata yolunda ek temizlik yok" cümlesi eklendi; katalog `surum` 1.0 kalır | `protocol/komutlar.json` (`a1.tur` dizileri; `sonuc.adim.maximum` 998 ve 999; `params` 1–997 ve 0–997), `bilesik_komut.cpp` (`siradaki`, `son_adim`) |

Sürüm geçmişi: 1.1 satırı, "1.1 notları" tablosu ve "Bu sürümde değişmeyenler" paragrafı eklendi.

## Doğrulanamayan sayılar

Yok: değiştirilen her sayı (17, port 1.1, tel 1.1, 137, 195, 566, özet, 998, 999) depodaki dosyadan okundu ya da sayıldı. Sınırlar:

- `dialect_hash` deponun kendi üretici işleviyle yeniden hesaplandı; bağımsız ikinci bir uygulamayla hesaplanmadı. Bu çalışma ağacındaki `build/` altındaki üretilmiş `dialect.h` dosyaları değişiklikten eskidir (eski özeti taşır); kullanılmadı.
- "Derleme 137 eşitlik üretti" ve "eski 1.0 kart `REJECT_PROTO` alır" bu işte koşturularak doğrulanmadı; uygulama raporundan aktarıldı (ikincisi A1-K14'ün değişmeyen metninden de çıkar; fiziksel eski imajla denenmediği o raporda yazılıdır).

## Yapılmayanlar ve mimara notlar

- **A4-K73 ve §3.11 (b) satırı** (raporların listesinde vardı): metinlerine dokunulmadı; görev emniyet zinciri maddelerine dokunmayı yasaklıyor. Oturum sonunda bekleyenlerin atılması A4-K81'in 1.1 notunda, bu iki maddeye çapraz atıfla yazıldı. İstenirse iki maddeye tek cümlelik çapraz not ayrı bir kararla eklenir.
- **A4-K78**: metni değişmedi; "discard uygulanmış commit sayılmaz" A4-K81 notundadır.
- **A4 §3.15** (`PARAM_COMMIT` günlüğü): değişmedi; discard'ın günlük üretmediği A4-K81 notundadır.
- **A1-K14, A1-K64**: metinleri genel olduğu için değişmedi (sürüm eşitliği; `arg` = 0 Tablo 3.6'da).
- **A1-K19** (hazırlık oturumu): değişmedi; uygulamada da hazırlık zinciri `PARAM_DISCARD` göndermiyor.
- **A1 Ek B** `IDA_SIM_HELLO` altın örneği (`proto_minor = 0`): altın bayt dizisi olduğu için değişmedi.
- **A3, A6, A8**: dokunulmadı.
- Okuma notu (K20, küçük belirsizlik): A4-K81'in 1.0 metnindeki "komutların girdideki sırası sonucu değiştirmez" hükmü `PARAM_DISCARD` için geçerli değildir; notta bu "bilinçli istisna, not geçerlidir" diye yazıldı (kod ve birim testlerindeki davranış: `SET a, DISCARD, SET b, COMMIT` yalnız `b`; `SET a, COMMIT, DISCARD` hiçbiri).
- Uygulama raporundaki 1 numaralı bulgu (üretici betikte kaldırılan "eşitlik sayısı sözleşmedeki sayıya eşit mi" denetimi): sözleşme artık 137 dediği için denetim geri konabilir; bu iş kod değiştirmedi.
- `protocol/ida_link/veri/dialect_beklenen.json` içindeki "sözleşme metni mimarca ayrıca güncellenecek" açıklaması artık eskidi; dosyaya dokunulmadı.
