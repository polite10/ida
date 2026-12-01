# W5-kayit-izleme: A3 kayıt uçları, izleme sürücüsü, web "Kayıtlar" paneli

- Kaynak: kullanıcı, 2026-12-01 ("bunları hızlı bir şekilde tamamla"); `docs/gorevler/W5-kalan-isler.md` 2026-12-01 güncellemesi.
- Sınıf: **emniyet dışı dilim** (K23). Aşağıdaki sınır bunu korur.
- İki parça, iki ayrı çalışma ağacı: **(S) sim tarafı** — yazan Sol (`gpt-6.2-sol`), inceleyen Claude tarafı; **(W) web tarafı** — yazan Claude Sonnet (`ida-hafif-uygulayici`), inceleyen Sol. Arayüz dondurulmuş sözleşmedir; iki parça birbirini beklemez.
- Dayanak: `docs/sozlesmeler/A3-web.md` §4.13 (A3-K108–K115), uç tablosu (`/api/v1/kayitlar*`, `/api/v1/izleme/*`), Tablo 4.7a (`izleme` sütunu ve satırı), A3-K27, K28 (`kaynak_kayit`, `ozet`), K69, K112–K115, K122–K124, `izleme_durumu` olayı, `yanit_kayit_listesi`, `yanit_kayit_ust_verisi`, `istek_kayit_sil`, `istek_izleme*` şemaları; `docs/sozlesmeler/A6-kayit.md` §3.3 ("A3 ortak" sütunu), §4.6 (`izleme` düzeyi), §5 (bozuk/yarım kayıt); `sim/kayit/BENIOKU.md` (sıralı okuyucu `okuyucu.hpp`, üst veri `ust_veri.hpp`); `sim/sunucu/BENIOKU.md` "Kayıt" bölümü.

## (S) Sim tarafı — kapsam

1. **Kayıt uçları** (`sim/a3`, `sim/sunucu`): `GET /kayitlar` (A3-K110), `GET /kayitlar/{run_id}`, `GET /kayitlar/{run_id}/dosya`, `POST /kayitlar/{run_id}/sil` (A3-K111). Dizin `--kayit-dizini`'dir; bayrak yoksa liste boştur ve öteki uçlar 404 `kayit_yok` döner (makul okuma; rapora yaz). `run_id` yol parçası dosya adına çevrilmeden önce sözleşmedeki biçime göre denetlenir (dizin dışına çıkış yok).
2. **İzleme sürücüsü**: altı `izleme/*` ucu. `baslat` kaydı `sim/kayit` okuyucusuyla açar, durumu `izleme` yapar (K112, K124); "A3 ortak = evet" kanallar aynı kanal kimliği ve yükle, `kaynak_kayit` bayrağıyla, `log_time` aralıklarına ve hız çarpanına göre yayınlanır; `ara` (K114) durum sınıfı kanalların o andaki son değerini `ozet` ile gönderir; kayıt sonunda `izleme_durumu` (`kayit_sonu`) (K115); `bitir` önceki duruma döner. İzlemede fizik, köprü ve kart koşmaz (K113); canlı çalıştırma, arıza, emniyet ve yer istasyonu komutları 409 `izleme_etkin` (K69). Bozuk ya da yarım kayıtta A6 §5: okunabilen önek izlenir, neden olayla bildirilir.
3. `yeniden_kostur`'un `fizik`, `girdi`, `yeniden_kurma` düzeyleri **bu dilimde yazılmaz**; bugünkü ret davranışı değişmez (bu sim'de her kaydın güvencesi zaten `izleme`'dir: W5-K41).
4. `sim/sunucu/BENIOKU.md`'ye kısa "İzleme" bölümü.

## (W) Web tarafı — kapsam

1. İstek kurucuları `web/src/a3/kayit-istek.ts`; yeni panel `web/src/paneller/kayit.ts`, kabuğa kayıt.
2. Panel: kayıt listesi (tarih, senaryo, süre, kademe, `tekrar_guvencesi`, `kapanmis`), seçilen kaydın üst verisi, "indir" bağlantısı, "sil" (onay kutusuyla; etkin kayıtta sunucunun 409'u gösterilir); izleme: başlat, oynat/duraklat, konum kaydırıcısı (ara), hız seçimi, bitir. Konum ve durum yalnız sunucunun bildirdiğinden gösterilir (`calistirma/durum`, `izleme_durumu` olayı; W5-K44); sonuç iletileri komut kaydından (`komutlar.dinle` kalıbı, `senaryo.ts`/`ariza.ts` örnek). İzleme sürerken öteki panellerde "kayıttan" göstergesi için `kaynak_kayit` bayrağı zaten çerçevede; yeni gösterge yazma.
3. Sahte A3 sunucusunda (`web/arac/sahte-a3`) aynı uçların en yalın karşılığı (iki örnek kayıt, izleme durumu, konum ilerlemesi).

## Sınır (bağlayıcı)

- Acil durdurma, silahlandırma, atış izni kod yollarına ve `core/src/atis`'e dokunma. `core/`, `protocol/`, `firmware/`, `viz/`, `docs/sozlesmeler/` değişmez. Sözleşmede olmayan alan ya da uç icat etme; sözleşme belirsizse makul okumayı seç ve rapora yaz.
- (S) `web/`'e, (W) `sim/`'e dokunmaz.
- `sim/sunucu/src/sunucu.cpp` çok büyük ve başka işler de düzenliyor: yeni mantık ayrı dosyalarda (`kayit_uclari.{hpp,cpp}`, `izleme_surucu.{hpp,cpp}`), `sunucu.cpp` ve `a3_baglanti.cpp`'ye yalnız çağrı noktaları. Var olan satırları yeniden biçimlendirme.
- Dünya döngüsünde bellek ayırma ve kilit yok (W4-K27 (5)); izleme okuması dünya iş parçacığını canlı koşuda etkilemez.

## Kurallar

- **Test yok (K35):** test yazma, var olan testi değiştirme, test koşturma yok. Yalnız derleme denetimi: (S) `ida_sim` hedefi; (W) `cd web && npm run denetle`.
- C++20; MSVC `/W4` ve Clang uyarısız. Web TypeScript strict.
- `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/` yazılmaz.
- Ağ yok. (S) commit atmaz, dal değiştirmez.

## Rapor

(S) `docs/gorevler/inceleme/W5-kayit-izleme-rapor.md`, (W) `docs/gorevler/inceleme/W5-web-kayit-rapor.md`: uç başına durum, sözleşmede seçilen okumalar, derleme sonucu, doğrulanamayanlar.
