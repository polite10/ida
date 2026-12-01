# W5-tekrar-fizik: kaydın `fizik` düzeyinde yeniden koşturulması (A6 §4.6 (b))

- Kaynak: kullanıcı, 2026-12-01 ("bütün adımları tamamlamış ol"; teslim 16:00). Önceki dilim: `docs/gorevler/W5-kayit-izleme.md` (izleme düzeyi).
- Yazan: Sol (`gpt-6.2-sol`). İnceleyen: Claude tarafı. Sınıf: emniyet dışı (K23). Ayrı dalda yazılır (`is/w5-tekrar-fizik`); derlenip elle denenmeden PR 62'ye alınmaz.
- Dayanak: `docs/sozlesmeler/A6-kayit.md` §3.3 (`fizik/adim_sonucu`, `a3/komut`, `a3/komut_sonucu`, `emniyet/girdiler`, `senaryo/oge_uygulama`, `hil/bariyer` satırları), §4.6 Tablo 4.6 (`fizik` düzeyinin gerektirdiği kademe ve kanallar, verdiği güvence), A6-K38, K53; `docs/sozlesmeler/A3-web.md` A3-K68 (`yeniden_kostur` denetim sırası), K120 ve Tablo 4.15, Tablo 4.7a/4.7b; `sim/sunucu/BENIOKU.md` "Güvence (W5-K41)".

## Kapsam

1. Kayıtta eksik olan `fizik` düzeyi kanallarının üretilmesi: `fizik/adim_sonucu` ve `a3/komut` (SIL koşusunda). Üretici çağrıları kaydın bugünkü yerleşimine uyar (`Uretici::yaz` beklemez). Bu kanallar varken kapanış kaydının güvencesi `fizik` olabilir; tavan nedeni (`kanal_uretilmiyor:…`) buna göre güncellenir.
2. `POST /api/v1/calistirma/yeniden_kostur` `duzey = fizik`: A3-K68 denetim sırası (kayıt yok 404; okunamıyor 422; kademe/kanal gereği sağlanmıyor 422 `gecersiz_deger` + `ayrinti.gereken`; sürüm/platform/özet koşulu 409 `tekrar_kosulu_saglanmiyor`, `guvencesiz: true` ile kabul). Kabulde kaydın çözümlenmiş senaryosu yüklenir, kip `tekrar_fizik` olur, kayıtlı komutlar ve emniyet girdileri kayıttaki uygulama ADIMINDA yeniden uygulanır, fizik yeniden koşar.
3. Doğrulama çıktısı: tekrar koşusunun `fizik/durum` kanalı özgün kayıtla karşılaştırılır; ilk ayrışan adım `olay` ile bildirilir (sözleşmede tanımlı olay varsa o; yoksa rapora yaz, olay uydurma).
4. `tekrar_fizik`'te müdahale kuralı (A3-K120): arıza ve sanal emniyet girdisi kabul, ilk müdahalede `tekrar_mudahalesi` olayı ve güvence `yok`; yer istasyonu komutu 409 `kipte_gecersiz`.
5. `girdi` ve `yeniden_kurma` düzeyleri YAZILMAZ; bugünkü ret sürer.

## Sınır (bağlayıcı)

- Canlı koşuların (kayıt kapalıyken ve açıkken) CSV çıktısı bayt bayt aynı kalır: `scenarios/z1.toml --sil-hiz 0 --csv` önce/sonra `cmp`.
- Acil durdurma, silahlandırma, atış izni kod yollarına ve `core/src/atis`'e dokunma. `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `docs/sozlesmeler/`, `sim/kopru/`, `sim/sunucu/src/bilesik_komut.*`, `baglanti_emulatoru.*`, `ariza_dagitici.*` değişmez. Yeni mantık ayrı dosyada (`tekrar_surucu.{hpp,cpp}`); `sunucu.cpp`, `a3_baglanti.*`, `kayit_baglanti.cpp`, `sim/a3/`'de yalnız dar çağrı noktaları.
- Dünya döngüsünde bellek ayırma ve kilit yok.

## Kurallar

Test yok (K35); derleme (`ida_sim`, `ida_kayit_dok`) ve elle koşu serbest. C++20, MSVC `/W4` ve Clang uyarısız. `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/` yazılmaz. Commit yok, ağ yok.

## Rapor

`docs/gorevler/inceleme/W5-tekrar-fizik-rapor.md`: madde başına durum, sözleşmede seçilen okumalar, `cmp` sonucu, elle koşu (bir kayıt al, yeniden koştur, ayrışma var mı), doğrulanamayanlar.
