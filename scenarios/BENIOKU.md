# scenarios/ — senaryo ve araç tanım dosyaları (A5)

Senaryo dosyaları (TOML), araç tanımı (`ida0.toml`, İDA-0), JSON şeması (`sema/a5.schema.json`) ve altın çözümlenmiş senaryo (`ornek-havuz.cozumlenmis.json`) bu dizindedir (iskelet §7; A5 sözleşmesi). Buradaki dosyalar sözleşmenin parçasıdır ve yalnız sözleşme işiyle değişir. Altın dosyalar bayt düzeyinde karşılaştırıldığı için `.gitattributes` bu dizinde satır sonu çevirisini kapatır (`-text`). A5 doğrulayıcısı ve çözümleyici ilgili uygulama işinde (W5) yazılır.

## Görev senaryoları (W6)

- `tarama-kayalik-sil.toml` — Alan taraması SIL eşi (900 s): yüzeyde kısa seyir, 4 m dalış, 4 şeritli `SCAN_LINES` taban taraması, yüzeye çıkış (`acik_su` kümesiyle geçici; `kayalik` kümesine geçiş bütünleştirmede yapılacak).
- `tarama-kayalik-hil.toml` — Alan taraması HIL 1x eşi: `tarama-kayalik-sil.toml` ile aynı görev içeriği (`calistirma.kip = "hil_1x"`).
- `inceleme-kayalik-sil.toml` — Nokta inceleme SIL eşi (420 s): 4 m dalış, kaya K1 ve kaya sırtı K2 bakış noktalarında iki `SCAN_POINT` taraması, kısa `HOLD` ve yüzeye çıkış (`acik_su` kümesiyle geçici; `kayalik` kümesine geçiş bütünleştirmede yapılacak).
- `inceleme-kayalik-hil.toml` — Nokta inceleme HIL 1x eşi: `inceleme-kayalik-sil.toml` ile aynı görev içeriği (`calistirma.kip = "hil_1x"`).
