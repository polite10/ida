# W5-gorev-yukleme: yer istasyonu ağ geçidinde bileşik komutlar ve elle kumanda

- Kaynak: kullanıcı, 2026-12-01 ("bunları hızlı bir şekilde tamamla"); `docs/gorevler/W5-kalan-isler.md` 2026-12-01 güncellemesi; `sim/sunucu/BENIOKU.md` ("`manual` (köprüde yol yok) ve bileşik komutlar (`mission_upload`, `param_apply`, `param_save`) `desteklenmiyor` alır").
- İki parça, iki ayrı çalışma ağacı: **(S) sim tarafı** — yazan Sol (`gpt-6.2-sol`), inceleyen Claude tarafı; **(W) web tarafı** — yazan Claude Sonnet (`ida-hafif-uygulayici`), inceleyen Sol.
- Sınıf: **emniyet dışı dilim** (K23), aşağıdaki sınırla. İncelemede K21 sınıfı bulgu çıkarsa dar denetim açılır.
- Dayanak: `docs/sozlesmeler/A3-web.md` yer istasyonu komut kataloğu ve bileşik komut kuralı (§ "Yinelenmeyen öğeler tam bir kez gönderilir…": iletiler sırayla, her biri `ACCEPTED` alındıktan sonra; ilk başarısızda durur, `veri.adim`), A3-K100, K101, K121; `docs/sozlesmeler/A1-kart-baglantisi.md` `IDA_CMD_MANUAL` (46041; toplu sınıf; 50 Hz profil), A1-K69 (görev öğesi), A1-K70 (HEARTBEAT), A1-K129, Tablo 3.6 ve 3.6a; `docs/sozlesmeler/A4-*.md` A4-K49 (MANUAL eksenleri), A4-K51 (görev yüklemesinin atomikliği); `sim/kopru/include/ida/kopru/kopru.hpp` (`komut_basit`, `komut_guided`, görev öğesi komutu, `komut_fc`).

## (S) Sim tarafı — kapsam

1. **`mission_upload`**: A3 yer istasyonu ağ geçidinde bileşik komut yürütücüsü: `MISSION_BEGIN` → öğeler → `MISSION_END`, her adımda kartın `ACCEPTED` yanıtı beklenerek; ilk başarısızda durur ve nihai `yer_istasyonu_yaniti`'nda sonucu ve `adim`'ı bildirir. Yürütme dünya iş parçacığında, adım sınırlarında ilerler; beklerken dünya döngüsünü durdurmaz.
2. **`param_apply`, `param_save`**: aynı yürütücüyle, katalogdaki adım dizisiyle.
3. **`manual`**: köprüde `IDA_CMD_MANUAL` yolu (`komut_manual`; toplu sınıf, A1 kodlaması var olan kodlayıcılarla) ve ağ geçidinde `manual` komutu. Eksenler [−1, 1] dışında ise eşzamanlı denetimde ret; hız sınırı A1 bütçesine uyar (≤ 50 Hz; fazlası en yeniyle değiştirilir, kuyruk büyümez).
4. Bağlantı emülatörü açıkken bu komutlar öteki yer istasyonu komutlarıyla **aynı yoldan** geçer; yeni bir yan yol açılmaz.
5. `sim/sunucu/BENIOKU.md`'deki ilgili cümle güncellenir.

## (W) Web tarafı — kapsam

1. Görev yükleme: harita panelinin yanında ya da komut bölümünde "Görev yükle": yüklü senaryonun görevini (senaryo özetinden) ya da kullanıcının yapıştırdığı öğe listesini `mission_upload` olarak gönderir; sonuç ve başarısız `adim` komut kaydından gösterilir.
2. Elle kumanda: küçük bir "Elle kumanda" bölümü: altı eksen için kaydırıcı ya da klavye (ileri/yan/dikey/yön yeter; ötekiler 0), "gönder" basılıyken ≤ 20 Hz `manual`, bırakılınca bir kez sıfır eksen. Yalnız araç MANUAL kipindeyken ve sunucunun bildirdiği duruma göre etkin (W5-K44).
3. `param_apply` / `param_save`: var olan parametre arayüzü varsa ona bağlanır; yoksa yazılmaz (rapora yaz).
4. Sahte A3 sunucusunda bileşik komutun en yalın karşılığı.
5. `web/src/paneller/harita.ts`'de yalnız dar ekleme; `emniyet.ts`, `ariza.ts`, `kayit.ts` (başka iş yazıyor) değişmez.

## Sınır (bağlayıcı)

- Acil durdurma, silahlandırma (`arm`/`disarm` yolları), atış izni, `fc_*` komutları ve `core/src/atis` **değişmez**. `manual` komutu silahlandırma ya da emniyet denetimlerinin hiçbirini atlamaz: araç silahsızken ya da acil durdurma etkinken itki üretmemesi çekirdeğin var olan kapılarından gelir; sim tarafında bunu gevşeten hiçbir şey yazılmaz.
- `core/`, `protocol/`, `firmware/`, `viz/`, `docs/sozlesmeler/` değişmez. Sözleşmede olmayan alan ya da komut icat etme.
- `sim/sunucu/src/sunucu.cpp` çok büyük ve başka işler de düzenliyor: yeni mantık ayrı dosyada (`bilesik_komut.{hpp,cpp}`), `sunucu.cpp`'ye yalnız çağrı noktaları. (S) `web/`'e, (W) `sim/`'e dokunmaz.
- Dünya döngüsünde bellek ayırma ve kilit yok (W4-K27 (5)): depolar başlangıçta ayrılır (görev ≤ 128 öğe, parametre ≤ 997).

## Kurallar

- **Test yok (K35):** test yazma, değiştirme, koşturma yok. Derleme denetimi: (S) `ida_sim`; (W) `cd web && npm run denetle`.
- C++20; MSVC `/W4` ve Clang uyarısız. Web TypeScript strict.
- `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/` yazılmaz. Ağ yok. (S) commit atmaz, dal değiştirmez.

## Rapor

(S) `docs/gorevler/inceleme/W5-gorev-yukleme-rapor.md`, (W) `docs/gorevler/inceleme/W5-web-gorev-rapor.md`: komut başına durum, seçilen okumalar, derleme sonucu, doğrulanamayanlar.
