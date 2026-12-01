# W5-kayit-izleme (W) web tarafı: rapor

- Görev: `docs/gorevler/W5-kayit-izleme.md` (W) bölümü. Yazan: `ida-hafif-uygulayici` (Sonnet). Sınıf: emniyet dışı dilim (K23).
- Dal: `worktree-agent-af7f91a3c41100532`. İş commit'i `1667832`; `origin/claude/fable-improvements-review-124bc4` (ucu `108e1a0`) ile birleştirme commit'i `7b2b916` (çakışma yalnız `web/src/ortak/kabuk.ts` ve `web/arac/derle.mjs`'de; iki panel de korundu).
- Kapsam dışı kalanlar: `sim/`, `core/`, `protocol/`, `firmware/`, `viz/`, `docs/sozlesmeler/`; yasak listedeki `harita.ts`, `emniyet.ts`, `ariza.ts`, `durum.ts`, `komut.ts`, `emniyet-istek.ts` değişmedi.

## Yapılan

| Dosya | İçerik |
|---|---|
| `web/src/a3/kayit-istek.ts` (yeni) | `KayitIstekleri` (liste, üst veri, dosya, sil, izleme: baslat/oynat/duraklat/ara/hiz/bitir), `KayitKomutTakibi` (202 → `komut_sonucu` → `GET /komutlar/{no}` → süre sınırı/kopma "bilinmiyor"), `IzlemeTakipcisi` (durum yalnız sunucudan), `kayitSonucMetni`; şema tipleri |
| `web/src/paneller/kayit.ts` (yeni) | Panel: kayıt listesi, seçilen kaydın özeti/üst verisi/ekleri, indir, sil (onay kutusu), izleme denetimi, komut sonuç günlüğü |
| `web/sayfalar/panel/kayit.html` (yeni) | Sayfa iskeleti |
| `web/src/a3/http.ts` | Yalnız yeni `ikiliAl(yol)` yöntemi (Bearer'lı ikili GET; dosya indirme) |
| `web/src/a3/index.ts` | `export * from './kayit-istek'` |
| `web/src/ortak/kabuk.ts`, `web/arac/derle.mjs` | Panel kaydı (`PanelAdi`, `PANELLER`, derleme listesi) |
| `web/src/ortak/paneller.css` | Dosya sonuna `kayit-*` sınıfları |
| `web/arac/sahte-a3/kayit.ts` (yeni) | İki örnek kayıt (biri kapanmamış), çalışan koşu için dinamik kayıt, izleme komut tabloları |
| `web/arac/sahte-a3/sunucu.ts`, `dunya.ts` | Dar kancalar: uç yolları, tablo birleştirme, `izleme_etkin`/`kayit_yok` denetimi; dünyada `izleme` durumu ve `izleme_*` komutları (yeni blok sınıf sonunda) |
| `web/BENIOKU.md` | "Kayıtlar ve izleme" bölümü; sahte sunucu paragrafındaki "kayıt ve izleme uçlarını uygulamaz" ibaresi güncellendi |

Uç başına durum (hepsi sözleşme alan adlarıyla; şema: `$defs/yanit_kayit_listesi`, `yanit_kayit_ust_verisi`, `istek_kayit_sil`, `istek_izleme_baslat`, `istek_izleme`, `istek_izleme_ara`, `istek_izleme_hiz`):

| Uç | Web | Sahte sunucu |
|---|---|---|
| `GET /kayitlar` | yazıldı | yazıldı |
| `GET /kayitlar/{run_id}` | yazıldı | yazıldı |
| `GET /kayitlar/{run_id}/dosya` | yazıldı (Blob) | yazıldı (gerçek MCAP değil) |
| `POST /kayitlar/{run_id}/sil` | yazıldı (`onay: true`) | yazıldı (etkin koşuda 409 `gecersiz_durum`) |
| `POST /izleme/baslat` `{run_id}` | yazıldı | yazıldı (404 `kayit_yok`, 409 `izleme_etkin`) |
| `POST /izleme/oynat`, `duraklat`, `bitir` | yazıldı | yazıldı |
| `POST /izleme/ara` `{t_ns}` | yazıldı | yazıldı (süreye kırpar) |
| `POST /izleme/hiz` `{carpan}` | yazıldı (0,1–20) | yazıldı |

## Doğrulanan

- `cd web && npm run denetle` hatasız bitti: önce kendi ağacımda, sonra birleşmiş ağaçta (`7b2b916`; `tsc` strict, `src` + `arac` + `test` tip denetimi).
- `node arac/derle.mjs` (esbuild üretim derlemesi) birleşmiş ağaçta hatasız: `dist/panel/kayit.js` ve `ariza.js` üretildi (`dist/` ve `.derleme/` gitignore'da).

## Doğrulanmayan

- **Hiçbir çalışma zamanı denemesi yapılmadı** (K35: test yok; sahte sunucu başlatılmadı, panel tarayıcıda açılmadı). Panel davranışı (kaydırıcı, düğme etkinliği, indirme, silme akışı, sonuç günlüğü), sahte sunucudaki izleme durum makinesi ve dosya indirme yalnız kod okumasıyla gözden geçirildi.
- Görünüm (CSS yerleşimi) hiç görülmedi; dar ekran kuralı yazıldı, denenmedi.
- Gerçek sim sunucusunun (S tarafı) yanıtlarıyla uyum denenmedi; sahte sunucu şema denetimini yalnız istek gövdesi için yapar.
- İndirme sınırı (512 MiB) bir önlemdir; tahmindir, ölçülmedi.

## Sözleşmede seçilen okumalar

1. **Liste şemasında senaryo alanı yok.** Görev belgesi listede "senaryo" sütununu söylüyor; `kayit_ozeti` böyle bir alan taşımıyor ve alan icat edilmedi. Senaryo (kaynak dosya adları: `senaryo_kaynak_ozetleri` anahtarları; `senaryo_ozeti` kısaltması) seçilen kaydın üst verisinde gösterilir. Liste sütunları: başlangıç (UTC → yerel), süre, kademe, kip (+ geçersiz işareti), `tekrar_guvencesi`, `kapanmis`, boyut.
2. **Kayıt dosyası adı `{run_id}.mcap`** (A6 §3.1: `run_id` dosya adıdır); indirmede sunucunun `dosya` metni kullanılmaz, yalnız gösterilir.
3. **İndirme:** A3-K06 her `/api/` isteğine Bearer ister, düz bağlantı olmaz; `fetch` ile `Blob` okunup `a[download]` ile kaydedilir (bellekte tutulur).
4. **`izleme_durumu` `basladi` oynatma durumunu bildirmez** (sözleşme `oynuyor`/`duraklatildi` işlemlerini ayrı sayıyor): panel "sunucu henüz bildirmedi" yazar ve Oynat ile Duraklat'ı birlikte açık bırakır. `arandi` yalnız konum bildirir; oynatma durumu son bildirilende kalır. `kayit_sonu` sonrası Duraklat kapanır.
5. **Konum:** `calistirma/durum` çerçevesi `durum = izleme` iken başlık `t_ns` (A3-K113). Kaydırıcı sürüklenirken yalnız "hedef" yazar; bırakılınca `izleme/ara` gider ve kaydırıcı hemen sunucunun bildirdiği konuma döner (iyimser konum yok). Kullanıcı kaydırıcıyı son 1,5 s içinde oynattıysa sunucu konumu onu ezmez. Kaydın süresi (`sure_ns`) listeden gelir; bilinmiyorsa (kapanmamış kayıt) kaydırıcı kapalıdır.
6. **Hız:** "Son uygulanan hız" yalnız `izleme/hiz` komutunun sonucu `uygulandi` olunca, istekteki çarpanla gösterilir; çerçevenin `hedef_carpan` alanına dayanılmaz (izlemede anlamı sözleşmede yok). İzleme bitince silinir. Aralık 0,1–20 (`istek_izleme_hiz`); A3-K66'nın canlı hız aralığından (0,01–100) farklıdır.
7. **İzleme başlatma etkinliği:** `izleme/baslat` yalnız sunucunun bildirdiği durum `bos, yuklendi, bitti, durduruldu, hata` iken açılır (Tablo 4.7a, A3-K69); öteki izleme düğmeleri yalnız durum `izleme` iken. Kapanmamış kayıtta uyarı yazılır (A6 §5), başlatma engellenmez; sunucu reddederse (`kayit_okunamadi`) kod ve ileti gösterilir.
8. **Silme:** onay kutusu hiçbir zaman önceden işaretli gelmez; her denemeden sonra ve seçim değişince sıfırlanır. Etkin koşunun kaydı için ön engel konmadı: sunucunun 409 iletisi gösterilir (görev belgesi). Yanıt gelmezse "SONUÇ BİLİNMİYOR" yazılır ve liste yenilenir.
9. **Liste yenileme:** bağlanınca, "Yenile" ile, silme sonrası ve `kayit_durumu` olayında (`kaynak_kayit` olmayan, geçmişten gelmeyen). Uç yoksa (404 `bulunamadi` / 405) bölüm bunu söyler ve yeniden denemez (W5-K45). Panel `gecmisOlay: 200` ile açılır ki izleme sürerken açılırsa oynatılan kayıt ve oynatma durumu son `izleme_durumu` olaylarından okunsun.

## Mimara bildirilecekler (dokunulmadı)

- **Ortak komut yöneticisi kullanılmadı.** `komut.ts` içindeki `KomutAdi` kapalı bir birleşimdir ve `komut.ts` yasak listesindeydi; üstelik `KomutYoneticisi.olay()` `komut_sonucu` olaylarını `kaynak_kayit` bayrağına bakmadan komut numarasına eşler. İzleme sırasında kayıttan yayınlanan `komut_sonucu` olayları (A3-K112) başka bir sim sürecinin numaralarını taşır ve yeni sürecin düşük numaralı komutlarıyla çakışabilir; bu, ortak yöneticide de yanlış sonuç eşlemesine yol açabilir. Öneri: `komut.ts` `olay()` içinde `o.kaynak_kayit` olanları dışlasın; isterse `KayitKomutTakibi` o zaman `gonderGenel`'e taşınır.
- **Sahte sunucuda** emniyet, arıza ve yer istasyonu komutları izleme durumunda A3-K69'un `izleme_etkin` kodunu vermiyor (kendi kodlarını veriyor); yalnız çalıştırma kontrolü komutları `izleme_etkin` döner. Arıza ve emniyet işleyicileri benim dosya alanımın dışındaydı.
- Sahte sunucuda izleme sırasında öteki kanallar kayıttan yeniden yayınlanmaz; paneller bayat son değeri gösterir.
- `web/BENIOKU.md` içindeki "Paneller: …" satırı ve yapı özeti yeni paneli (ve arıza panelini) saymıyor; satıra dokunmadım (başka işle çakışmamak için).
- Birleştirmede `kabuk.ts` (`PanelAdi`, `PANELLER`) ve `derle.mjs` (`PANELLER`) çakıştı; çözümde sıra `…, senaryo, ariza, kayit`.
