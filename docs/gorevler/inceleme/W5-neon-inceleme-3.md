# W5 Karşı İnceleme 3 (Neon — `2649991`, `3e60b5e`, `3c02d1b`)

- **İnceleyici:** Gemini 4 Neon (karşı inceleyici; salt okuma incelemesi)
- **İncelenen commit'ler (Sol / `gpt-6.2-sol`):**
  1. `2649991` — Görev yükleme, parametre uygulama/kaydetme ve elle kumanda (`build/inceleme-girdi/2649991-gorev-yukleme.diff`)
  2. `3e60b5e` — Kayıt uçları ve izleme sürücüsü (`build/inceleme-girdi/3e60b5e-kayit-izleme.diff`)
  3. `3c02d1b` — Dalga basınç integrali hızlandırması (`build/inceleme-girdi/3c02d1b-dalga.diff`)
- **Dayanak belgeler:** `AGENTS.md`, `docs/gorevler/W5-gorev-yukleme.md`, `docs/gorevler/inceleme/W5-gorev-yukleme-rapor.md`, `docs/gorevler/W5-kayit-izleme.md`, `docs/gorevler/inceleme/W5-kayit-izleme-rapor.md`, `docs/gorevler/W5-dalga-hiz.md`, `docs/sozlesmeler/A1-kart-baglantisi.md`, `docs/sozlesmeler/A3-web.md`, `docs/sozlesmeler/sema/a3-kanallar.json`, `protocol/komutlar.json`, `protocol/ida.xml`.
- **Yöntem notu:** Çalışma kuralı gereği hiçbir kabuk/derleme/test komutu çalıştırılmadı; tüm değerlendirme kaynak dosyaların statik incelemesine dayanır. Çalışma zamanı ya da Windows API ayrıntısı gibi statik okumayla kesinleştirilemeyen noktalar `doğrulanmadı` olarak işaretlenmiştir.

---

## Emniyet Zinciri (K21) Ön Değerlendirmesi

Üç commit içinde **K21 sınıfında (acil durdurma, silahlandırma ya da atış izni girdisinin uygulanmaması, geç uygulanması ya da bir gevşetmenin yanlış kabul edilmesi) doğrudan bir ihlal bulunmadı**:

- `2649991`: `manual`, `mission_upload`, `param_apply` ve `param_save` komutlarının tamamı `protocol/komutlar.json` ve A1 Tablo 3.6'da `notr` (`onay: false`) sınıfındadır. Kısıtlayan emniyet girdileri ve daraltıcı yer istasyonu komutları A3 çekirdeğinde `mandallar` üzerinden, alıcıda `kisit_[9]` yuvalarından, dünyada `a3_emniyet_ver` / `sinir_isle` aşamasında ve köprüde `dar_hizmet()` içinde `a3_sinir_sonrasi`, `a3_bilesik_hizmet`, `a3_manual_hizmet` ve `toplu` yollarından **önce** işlenir.
- A1-K129 (genişletici komutun revizyon denetimi) atlanmamıştır; A3-K101 (bağlantı emülatörü) dışında karta komut gönderen yeni bir yan yol açılmamıştır (`a3_bilesik_hizmet` emülatör varken `emu_gonder`, `a3_manual_hizmet` `a3_yi_uygula -> emu_yukari` yolunu kullanır; oturum `kosuyor` değilken köprü komutu karta yazmadan yerel `LINK_SESSION_END` ile reddeder).
- Bununla birlikte `A3Giris` yapı boyutunun ~8 KiB'ye şişmesi (Ö-3) ve `kopru_parti.cpp:466` satırındaki korumasız `toplu.pop_front()` değişmezi (Ö-4) emniyet yollarına komşu önemli risklerdir ve aşağıda ayrıntılandırılmıştır.

---

## Bulgular (Önem Sırasıyla)

### Kritik

Doğrudan kritik ya da K21 sınıfında bulgu saptanmadı.

---

### Önemli

#### Ö-1 (`2649991`): Üçlü tamponda ezilen `manual` komutları hiçbir zaman `komut_sonucu` almıyor; `duraklatildi` ve `hazirlaniyor` durumlarında `manual` sessizce askıda kalıyor (A3-K57, A3-K58)

- **Konum:**
  - `sim/sunucu/src/a3_baglanti.cpp:223-232`, `472-474`
  - `sim/sunucu/src/sunucu.cpp:3750-3752`, `3920-3945`
- **Somut hata senaryosu:**
  1. HTTP katmanı (`POST /api/v1/yer_istasyonu/komut`, `komut: "manual"`) her geçerli isteğe `komut_no` atayıp `KomutDurum::kuyrukta` kaydeder ve `202 kuyrukta` döner. `A3Alici::kuyruga` ise `manual` isteklerini tek yuvalı üçlü tampona (`manual_[3]`, `manual_orta_.exchange(...)`) yazar. Dünya iş parçacığı önceki örneği `manual_cek` ile çekmeden önce yeni bir `manual` geldiğinde (örneğin 50 Hz+ gönderimde, duraklatma sırasında ya da `a3_manual_hizmet` emülatör/köprü beklerken), önceki `A3Giris` üçlü tamponda sessizce ezilir. Ezilen isteğin `komut_no` değeri hiçbir zaman `a3_sonuc(...)` / `komut_sonucu` olayı almaz ve `GET /api/v1/komutlar/{komut_no}` kalıcı olarak `"kuyrukta"` durumunda kalır (A3-K57 ihlali).
  2. `a3_baglanti.cpp:472` canlılık denetimi `canli(a.durum)` (`hazirlaniyor`, `kosuyor`, `duraklatildi`) üzerinden yapıldığı için `manual` bu üç durumda da `202` ile kabul edilir. Ancak `sunucu.cpp:3750` `if (!duran && !a3_yeniden_ertelenen_) a3_manual_hizmet(b);` diyerek `duraklatildi` durumunda `manual` tüketimini tamamen atlar (`hazirlaniyor` sırasında da hiç çağrılmaz). Sonuç: duraklatma sırasında kabul edilen `manual` komutları `komut_sonucu` alamaz (A3-K58 ihlali) ve `surdur` çağrıldığında duraklatma sırasında bırakılmış bayat eksen değeri aniden karta uygulanır.
- **Önerilen düzeltme:**
  - Üçlü tamponda eski bir örnek ezildiğinde (`(onceki & 4u) != 0u`), ezilen `komut_no` için `a3_sonuc` (ör. `uygulandi` + birleştirme bilgisi veya eşdeğer nihai sonuç) üretilecek şekilde ezilen kimlikleri bildiren bir yol ekleyin ya da `manual` isteklerini birleştirirken A3 komut sonucunu `cekirdek`/`alici` sınırında sonuçlandırın.
  - `duraklatildi` durumunda (`duran == true`) ya `a3_manual_hizmet` içinde `manual_cek` yapıp A3-K58'e uygun nihai sonuç (`uygulandi` / köprüde `duran` kuyruğu ya da açık bir ret) verin, ya da `hazirlaniyor`/`duraklatildi` durumlarında `manual` girişini `A3Alici::al` içinde tutarlı biçimde yönetin; `surdur` anında bayat eksen değeri uygulanmasın.

---

#### Ö-2 (`2649991`): `a3_manual_hizmet` emülatördeki önceki `manual` teslim edilene dek yenisini engelliyor; yüksek gecikmeli bağlantıda gecikme ikiye katlanıyor ve köprü birleştirmesi ölü kod kalıyor

- **Konum:**
  - `sim/sunucu/src/sunucu.cpp:3923-3938`
  - `sim/kopru/src/kopru_parti.cpp:894-903`
- **Somut hata senaryosu:**
  - `a3_manual_hizmet`, `k_->manual_bekliyor()` doğruysa **veya** `emu_->bekleyen` içinde aynı `sess` değerine sahip bir `manual` komutu varsa erken döner (`sunucu.cpp:3923-3934`).
  - L2 gibi yüksek gecikmeli bir bağlantı emülatörü profilinde (ör. 500 ms tek yön gecikme) operatör önce ileri itki `manual` gönderip 20 ms sonra eksenleri sıfırlayan (`[0,0,0,0,0,0]`) durdurma `manual` komutu gönderdiğinde, ikinci komut emülatöre bile giremez; ilk komutun 500 ms emülatör gecikmesini + köprü penceresini bitirmesini bekler, ardından kendisi de 500 ms gecikmeyle gider. Böylece operatörün durdurma tepkisi ~2× gecikir ve `manual` akış hızı 50 Hz yerine `1 / (gecikme + pencere)` hızına düşer.
  - Ek olarak `k_->manual_bekliyor()` kontrolü yüzünden A3 yolundan `Kopru::komut_manual` hiçbir zaman bekleyen bir `manual_bekleyen` varken çağrılamaz; `kopru_parti.cpp:895-899`'daki `IDAW_REASON_COALESCED` birleştirme mantığı A3 üzerinden erişilemez hâle gelir.
- **Önerilen düzeltme:**
  - `a3_manual_hizmet` içindeki 20 ms (`kManualPeriyotNs`) hız sınırlaması zaten gönderim sıklığını 50 Hz ile sınırlar. Emülatörde uçuşta olan önceki `manual` için yeni `manual`'ı bekletmek yerine (veya `k_->manual_bekliyor()` engelini kaldırıp köprüdeki birleştirmeyi kullanarak) 20 ms periyodu dolan en güncel `manual` komutunu emülatöre/köprüye verin; emülatör kuyruk taşması zaten `kEmuAzami` ile korunmaktadır.

---

#### Ö-3 (`2649991`): `A3Giris` yapı içinde ~8 KiB `std::optional<BilesikIstek>` taşıyor; kısıtlayan emniyet yolları dahil her komutta ~8 KiB kopyalanıyor ve sabit kuyruklar ~6 MiB büyüyor

- **Konum:**
  - `sim/sunucu/src/bilesik_komut.hpp:22-31`
  - `sim/sunucu/src/a3_baglanti.hpp:121-126`, `238`, `241`, `245`, `250`
  - `sim/sunucu/src/sunucu.cpp:3164-3171`
- **Somut hata senaryosu:**
  - `BilesikIstek` içinde `std::variant<std::array<kopru::GorevOgesi, 128>, std::array<ParametreAdimi, 997>>` yer alır (`ParametreAdimi` 8 bayt × 997 = 7976 B, toplam ~8 KiB). Bu tip trivially copyable olduğundan `std::optional<BilesikIstek>` de ~8 KiB boyutunda ve trivially copyable olur.
  - `A3Giris`, `std::optional<BilesikIstek>` alanını değer olarak tuttuğu için:
    - `A3Alici::halka_` (`257 × ~8 KiB ≈ 2 MiB`), `a3_genel_` (`784 × ~8 KiB ≈ 6 MiB`), `a3_ariza_istek_`, `a3_emniyet_bekleyen_`, `a3_atama_`, `a3_degisen_` sabit vektörleri toplamda onlarca megabayta yaklaşır (düşük donanımlı 8 GB Windows hedefinde, K16).
    - `bilesik == std::nullopt` olan acil durdurma, silahlandırma fişi, emniyet pimi, daraltıcı `disarm` ve `manual` dahil **her** `A3Giris` taşıma/kopyalama işlemi (`kuyruga`, `kisitlayanlari_cek`, `std::sort(a3_kisit_)`, `a3_calistirma_isle` sıkıştırması, `manual_cek`, `a3_emniyet_ver`) ~8 KiB `memcpy` yapar; 800 Hz HIL döngüsünde gereksiz önbellek baskısı ve gecikme üretir (gerçek gecikme etkisi ölçülmedi: `doğrulanmadı`).
- **Önerilen düzeltme:**
  - `A3Giris` içinde `BilesikIstek` değerini doğrudan gömmek yerine, G/Ç iş parçacığında ayrılıp dünya iş parçacığına sahipliği devredilen bir gösterici (`std::unique_ptr<BilesikIstek>` ya da önceden ayrılmış küçük bir havuz dizini — ör. 4–8 yuvalı sabit havuz; dünya iş parçacığında bellek ayırma/serbest bırakma olmadan) taşıyın. Böylece `A3Giris` eski küçük boyutuna döner ve kısıtlayan emniyet yolu 8 KiB kopyalamaz.

---

#### Ö-4 (`2649991`): `kopru_parti.cpp:pencere_ac` içinde A1-K129 ret dalı `manual` seçiliyken `toplu.pop_front()` çağırıyor (kırılgan kuyruk değişmezi)

- **Konum:**
  - `sim/kopru/src/kopru_parti.cpp:458-468`
- **Somut hata senaryosu:**
  - `pencere_ac` döngüsü `Komut& k = manual ? *manual_bekleyen : toplu.front();` seçiminin hemen ardından A1-K129 denetimini yapar:
    ```cpp
    if (k.sinif == Sinif::genisletir && k.rev != emn.emniyet_revizyonu) {
        yerel_sonuc(...);
        ++say.komut_bayat_yetki;
        toplu.pop_front();
        continue;
    }
    ```
  - Bugünkü kodda `Kopru::komut_manual` yeni `Komut` nesnesini varsayılan `Sinif::notr` ile bıraktığından `manual == true` iken bu dala girilmez. Ancak dal `!manual` ile korunmamıştır: `manual_bekleyen` yuvasına gelecekte `Sinif::genisletir` sınıfında bir komut düşerse ya da bu yuva başka bir komutla paylaşılırsa, `toplu` boşken `toplu.pop_front()` tanımsız davranış (UB), `toplu` doluyken ilgisiz bir komutun kuyruktan silinmesi ve `manual_bekleyen`'in temizlenmemesi nedeniyle sonsuz döngü oluşur.
- **Önerilen düzeltme:**
  - Satır 466'yı satır 490–495 ile tutarlı biçimde değiştirin (`if (manual) { manual_bekleyen.reset(); } else { toplu.pop_front(); }`) ya da `if (!manual && k.sinif == Sinif::genisletir && k.rev != emn.emniyet_revizyonu)` koşulunu açıkça yazın.

---

#### Ö-5 (`2649991`): Bekletilen bileşik komutun arkasındaki yer istasyonu komutları öne geçiyor (A3-K57 sıra bozulması) ve senaryo görevi operatör görevini ezebiliyor

- **Konum:**
  - `sim/sunucu/src/sunucu.cpp:3755-3779`
  - `sim/sunucu/src/sunucu.cpp:1779-1818`
- **Somut hata senaryosu:**
  1. Panel bir `mission_upload` (veya etkin bir `param_apply` sürerken ikinci bir `mission_upload`) gönderip hemen ardından `mission_ctl` (`START`) gönderdiğinde, `a3_sinir_sonrasi` ikinci bileşik komutu `a3_genel_` başında tutar (`kalan++`, `continue`), ancak döngüyü kesmediği için hemen arkasındaki `mission_ctl(START)` komutunu **önce** karta iletir (`sunucu.cpp:3761-3776`). Araç yeni görev yüklenmeden eski görevle başlar; A3-K57 komut uygulama sırası bozulur.
  2. Senaryoda zamanlanmış bir görev (`plan_.gorev_var`) varken operatör `plan_.gorev_yukleme_ns` öncesinde veya sırasında A3'ten `mission_upload` başlattığında, `gorev_hizmet` (`sunucu.cpp:1781`) yalnız `bilesik_.gorev_yukluyor()` sürerken bekler; operatörün yüklemesi biter bitmez `gorev_gonderilen_ == 0` olduğundan senaryonun görevini karta yazarak operatörün görevini sessizce ezer.
- **Önerilen düzeltme:**
  - `a3_sinir_sonrasi` içinde bekletilen bir bileşik komut (`bilesik_bekliyor == true`) varken aynı genel kuyruktaki sonraki nötr/genişletici komutları öne geçirmeyip sırayı koruyun (kısıtlayan/daraltıcı komutlar zaten ayrı `a3_kisit_` yolundan `a3_emniyet_ver` ile geçtiği için bundan etkilenmez).
  - Operatör başarılı bir `mission_upload` tamamladığında senaryonun henüz başlamamış varsayılan görev yüklemesini iptal edin (`gorev_bitti_ = true` / açık kural) ya da sözleşmede önceliği netleştirin.

---

#### Ö-6 (`3e60b5e`): İzleme (`izleme`) sürerken açık olan kayıt dosyası silinebiliyor ve `KayitUclari::isle(sil)` disk G/Ç boyunca `etkin_m_` kilidini tutuyor

- **Konum:**
  - `sim/sunucu/src/kayit_uclari.cpp:380-386`
  - `sim/sunucu/src/izleme_surucu.cpp:376-401`, `458-462`
  - `sim/a3/src/cekirdek.cpp:1715-1722`
- **Somut hata senaryosu:**
  1. `KayitUclari`, yalnızca canlı çalıştırmanın yazdığı dosyayı (`etkin_run_id_`) silinmeye karşı korur (`sunucu.cpp:5683`, `5276`). İzleme (`izleme`) kipinde açık olan kayıt dosyası (`IzlemeSurucu::okuyucu_`) `KayitUclari`'na bildirilmez ve `/api/v1/kayitlar/{run_id}/sil` ucu `izlemede_canli_uc` içinde değildir. İzleme sürerken aynı `run_id` için `POST /api/v1/kayitlar/{run_id}/sil` çağrıldığında:
     - POSIX'te `unlinkat` başarıyla dizin girdisini siler; izlenen kayıt `GET /api/v1/kayitlar` ve `GET /api/v1/kayitlar/{run_id}` uçlarından aniden kaybolur.
     - Windows'ta `Dosya::ac` dosyayı `FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE` ile açtığı için `Dosya::sil` içindeki `SetFileInformationByHandle(FileDispositionInfo)` açık dosyayı delete-pending durumuna alır; izleme bitene dek aynı dosyanın tekrar açılması (`GET /kayitlar/{id}`, indirme) `ERROR_ACCESS_DENIED` ile başarısız olur (`doğrulanmadı` — Windows çekirdek davranışı dosya paylaşım bayraklarına göre çıkarım).
  2. `KayitUclari::isle(I::sil)` (`kayit_uclari.cpp:381-385`) `std::lock_guard kilit(etkin_m_)` kilidini `Dosya::sil(...)` dosya sistemi çağrısı boyunca elinde tutar. Büyük dosya silinirken veya disk yavaşladığında, dünya iş parçacığının `kayit_baslat` / `kosu_bitir` içinde `etkin_m_` kilidini alması (`etkin_kayit`) işçi iş parçacığının disk G/Ç'sini bekler.
- **Önerilen düzeltme:**
  - `KayitUclari` içinde izlenen (ve tercihen etkin indirmesi süren) `run_id` için bir sayaç/küme tutun ve `izleme` açılırken kaydedip `izleme_bitir` / `~IzlemeSurucu` anında bırakın; izlenen kaydın silinmesini `409 gecersiz_durum` (ya da `izleme_etkin`) ile reddedin.
  - `etkin_m_` altında silme yerine "siliniyor" işareti/sayaç tutup kilidi bıraktıktan sonra `Dosya::sil` çalıştırın (veya silme tamamlanınca işareti kaldırın) ki dünya iş parçacığı disk G/Ç'sine kilitlenmesin.

---

#### Ö-7 (`3e60b5e`): `IzlemeSurucu::sonuc` ve `uyari` şema sınırları (`sinirli_nesne` 64 karakter, `JsonYaz` 1024 B) nedeniyle hata ayrıntısını düşürüyor; `olay`/`sonuc` halka taşmasını sessizce yok sayıyor

- **Konum:**
  - `sim/sunucu/src/izleme_surucu.cpp:25-37`, `225-230`, `239-256`
  - `sim/sunucu/src/a3_baglanti.hpp:61-78`
  - `sim/a3/src/cekirdek.cpp:4019-4027`
  - `docs/sozlesmeler/sema/a3-kanallar.json:4643-4655`
- **Somut hata senaryosu:**
  1. `IzlemeSurucu::sonuc` (`izleme_surucu.cpp:245`), hata durumunda `sonuc_ayrinti_json` içine `j.sayi_u("guncel_durum_rev", d.rev)` ile birlikte `j.metin("neden", ileti)` yazar. `cekirdek.cpp:4022` bu JSON'u `$defs/sinirli_nesne` şemasına göre doğrular ve **her dize değerini en çok 64 kod noktası (`maxLength: 64`) ve denetim karaktersiz** olarak zorunlu kılar. `kayitlar.izle` veya `Okuyucu::ac_kaynak` tarafından üretilen hata iletileri (ör. bozuk MCAP açılış iletisi) 64 karakteri aştığında `cekirdek.cpp:4025` `sonuc_ayrinti` nesnesinin **tamamını** atar; istemci hem `"neden"` hem `"guncel_durum_rev"` alanlarını kaybeder.
  2. `IzlemeSurucu::uyari` (`izleme_surucu.cpp:227-229`) `o.bozulma` veya `okuyucu_->okuma_hatasi()` metnini kırpmadan sabit 1024 baytlık `a3b::JsonYaz` tamponuna yazar. İleti ~980 baytı aşarsa (ya da kaçış karakterleriyle büyürse) `JsonYaz::tasti_` doğru olur ve `bitir()` `"{}"` döndürür; `olay_uyari` şemasının zorunlu `"kod"` ve `"ileti"` alanları olmadan geçersiz bir uyarı olayı yayınlanır.
  3. `olay()` (`izleme_surucu.cpp:36`) ve `sonuc()` (`izleme_surucu.cpp:255`), `yayin.olay(...)` / `yayin.komut_sonucu(...)` dönüş değerini yok sayar (telemetri için `halka_bekle` kullanılırken olay halkası için kullanılmaz). Olay halkası geçici olarak doluysa `komut_sonucu`, `calistirma_durumu_degisti`, `izleme_durumu` veya `uyari` olayı sessizce düşer; komut `GET /api/v1/komutlar/{no}` üzerinde sonsuza dek `"kuyrukta"` kalır.
- **Önerilen düzeltme:**
  - `sonuc()` içinde `"neden"` alanını UTF-8 kod noktası sınırına dikkat ederek ≤ 64 karakter ve denetim karaktersiz olacak biçimde kırpın; `uyari()` içinde `ileti` alanını `JsonYaz` tamponuna sığacak bir üst sınıra (ör. ≤ 512 B, `olay_uyari` şemasına uygun) kırpın.
  - `olay()` ve `sonuc()` çağrılarını da (kısa bir zaman aşımıyla veya `halka_bekle` ile) olay halkası doluluğunda yeniden deneyecek biçimde güvenli hâle getirin.

---

#### Ö-8 (`3e60b5e`): `IzlemeSurucu` büyük/bozuk kayıtta dünya iş parçacığını doğrusal dosya taramasıyla uzun süre blokluyor; `halka_bekle` A3 tüketicisi durursa sonsuz bekleyebilir

- **Konum:**
  - `sim/sunucu/src/izleme_surucu.cpp:42-47`, `264-298`, `376-401`
  - `sim/kayit/src/okuyucu.cpp:1321-1366`
- **Somut hata senaryosu:**
  1. `IzlemeBeklemesi` yalnız canlı çalıştırma yokken (`a3_baslat_bekle`, `a3_bosta_bekle`) etkin olduğundan, `IzlemeSurucu` 800 Hz canlı fizik/HIL döngüsünü etkilemez. Ancak izleme açıkken `izleme_baslat` (`kayitlar.izle`: MCAP açılışı/kurtarma taraması) ve `izleme_ara` (`kayda_git`: `basa_sar()` ile dosyanın başından `hedef` anına dek tüm parçaların zstd açılımı + `std::map`/`std::vector` bellek ayırmaları) **dünya iş parçacığında eşzamanlı ve engelleyici** olarak çalışır. Yüzlerce MB / GB boyutunda bir kayıtta (ör. Ping360 tam kaydı) sona doğru arama saniyelerce dünya iş parçacığını kilitler; `kayitlar.izle` içinde `kapanis_istendi()` bile denetlenmez ve bu sürede gelen komutlar 8 yuvalı `denetim_` yolunu doldurup `503 mesgul` alır.
  2. `halka_bekle` (`izleme_surucu.cpp:42-47`), `while (!kapanis_istendi() && !yaz()) sleep(1ms);` döngüsüyle bekler. A3 G/Ç iş parçacığı `kapanis_istendi()` kurulmadan durursa (ör. test/hata kapanışı ya da sunucu durdurma sırasında) dünya iş parçacığı bu döngüden çıkamaz.
- **Önerilen düzeltme:**
  - `kayda_git` taramasını dilimlere bölerek (her bekleme turunda belirli sayıda ileti/süre işleyip `a3_cek` ile yeni `ara`/`bitir` komutlarını alabilen durum makinesi) veya arka plan okuma işçisinde yürütün; mümkünse MCAP parça zaman aralığı dizininden (`parcalar[i].en_kucuk_t` / `en_buyuk_t`) yararlanıp hedefe yakın parçalara atlayın.
  - `halka_bekle` döngüsüne `sinyal_kesti()` ile birlikte bir üst bekleme sınırı ya da A3 sunucusu çalışma bayrağı kontrolü ekleyin.

---

#### Ö-9 (`3e60b5e`): `Cekirdek::Ic::dogrulanmis_suren` asenkron kayıt indirme/silme bağlantılarını korumuyor; `azami_http` sınırında etkin kayıt indirmesi kesiliyor

- **Konum:**
  - `sim/a3/src/cekirdek.cpp:773-795`, `838-869`, `4203-4264`
- **Somut hata senaryosu:**
  - `GET /api/v1/kayitlar/{run_id}/dosya` akışlı indirmesi sırasında `b.asenkron_bekliyor == true` ve `b.kayit_indirme != nullptr` olur; `b.asama == Asama::baslik` ve `b.sira` boştur. Sunucu 64 KiB parçayı sokete tamamen yazıp bir sonraki parçayı işçi iş parçacığından beklediği anda `b.bekleyen_cikis() == 0` olur.
  - `dogrulanmis_suren(x)` (`cekirdek.cpp:773-784`) ne `x.asenkron_bekliyor` ne de `x.kayit_indirme` alanını kontrol eder; bu yüzden `false` döner. Aynı anda yeni HTTP bağlantıları `ayar.azami_http` sınırına ulaşırsa `ac()` bu kimliği doğrulanmış etkin indirme (veya `POST /kayitlar/{id}/sil`) bağlantısını `tahliye_edilebilir` sayıp zorla kapatır ve istemciye kesik MCAP dosyası gider.
- **Önerilen düzeltme:**
  - `dogrulanmis_suren(const Baglanti& x)` içine `x.hic_dogrulandi && (x.asenkron_bekliyor || x.kayit_indirme != nullptr || x.bekleyen_cikis() > 0)` koşulunu ekleyin.

---

#### Ö-10 (`3c02d1b`): `dalga_geri_getirici` önbellek anahtarı yalnız `(t_s, p, q)` içeriyor; kütle durumu (`m`, `rg`, `aglar`), su yoğunluğu (`rho`) ve dalga parametreleri anahtar/geçersizleme dışında

- **Konum:**
  - `sim/fizik/src/dunya.cpp:219-226`, `552-555`, `720-821`, `836-857`
  - `sim/fizik/include/ida/fizik/dunya.hpp:104-136`
- **Somut hata senaryosu:**
  - Mevcut `Dunya` arayüzünde (`dunya.hpp:104-136`) `kur()` çağrısından sonra `m`, `rg`, `rho`, `g`, `aglar`, `tam_hacim`, `tam_merkez_b` veya `dalga` parametrelerini değiştiren bir yöntem henüz yoktur ve `Dunya::kur()` her seferinde yeni bir `Ic` nesnesi oluşturur (`dunya.cpp:1196`). Bu nedenle **bugünkü kod tabanında bayat önbellek çarpışması tetiklenmez**.
  - Ancak `geri_getirici_dalga` çıktısı (`kuvvet`, `moment`, `batik`) doğrudan `m`, `rg`, `rho`, `g`, `tam_hacim`, `tam_merkez_b`, `aglar` ve `dalga` verilerine bağlıdır (`dunya.cpp:722-739, 757, 818-819`) ve `Dunya::kur()` halihazırda dört torpido kütle durumunun tamamını çalışma zamanı geçişi için önceden doğrulamaktadır (`dunya.cpp:496-502`).
  - İleride bir adım sınırında kütle durumu değişimi (torpido atışı: `m`, `rg`, `aglar`, `tam_hacim` değişimi) veya ortam/su yoğunluğu arızası (`rho` ya da dalga parametresi değişimi) eklendiğinde, adım `n` sonunda `turev(t_son, yeni, ...)` eski parametrelerle `(t_son, yeni[0..6])` anahtarını önbelleğe yazar; adım `n+1` başında sınır olayı uygulandıktan sonra `turev(t0, d.x, ...)` **bit düzeyinde aynı `(t0 == t_son, d.x[0..6] == yeni[0..6])` anahtarıyla** önbelleğe isabet edip ilk RK4 aşaması `k1`'i eski kütle/yoğunluk/ağ kuvvet ve momentiyle hesaplar.
  - Benzer biçimde `Ic::kur()` içinde `dalga_geri_getirici.gecerli = false` ve `dalga_faz_zamani = NaN` sıfırlaması yoktur; `Dunya::kur()` ileride `ic_` nesnesini yeniden kullanacak şekilde değiştirilirse önceki dünyanın önbelleği `t = 0` anında eşleşebilir.
- **Önerilen düzeltme:**
  - `Dunya::Ic` içinde kütle/ortam/dalga değişimlerini izleyen bir `std::uint64_t geri_getirici_nesil = 0` sayacı (ya da açık `dalga_onbellegi_temizle()` yardımcısı) tanımlayıp `anahtar` içine katın; `Ic::kur()` içinde de `dalga_geri_getirici.gecerli = false`, `dalga_faz_zamani = NaN` ve `dalga_basinc_tamponu.yeni_poz()` sıfırlamasını açıkça yapın.

---

### Küçük

#### K-1 (`2649991`): `BilesikKomut::sonuc_al` `IDA_ACK_IN_PROGRESS` sonucunu bitirici hata gibi kapatıyor; oturum kopmasında bileşik adım için `oturum_yok` aşama olayı eksik kalıyor

- **Konum:**
  - `sim/sunucu/src/bilesik_komut.cpp:214-241`, `256-259`
  - `sim/sunucu/src/sunucu.cpp:3817-3821`, `3897-3918`, `4022-4024`
- **Somut hata senaryosu:**
  1. `bilesik_yanit_yaz` (`bilesik_komut.cpp:256`) `IDA_ACK_IN_PROGRESS` için `"suruyor"` durumunu biçimlendirir; ancak `sonuc_al` (`236-239`) `r->ack != IDA_ACK_ACCEPTED` olan her yanıtı `basarisiz_adim = adim_` ile kaydedip `etkin_ = false` yapar. Kart `IDA_CMD_PARAM_SAVE` için önce `IN_PROGRESS` sonra nihai `IDA_RES_PARAM_SAVE` (`ACCEPTED`) döndürürse zincir ilk yanıtta erken biter ve `save_gen`/`save_len`/`save_crc` alınamaz (köprünün `IN_PROGRESS` çerçevesini `sonuclar` haritasına yazıp yazmadığı bu incelemede ayrıca kontrol edilmedi: `doğrulanmadı`).
  2. Bileşik komut oturum kapalıyken (`k_->durum() != kosuyor`) başlatıldığında `a3_yi_uygula:3818` `bilesik_.baslat` + `a3_sonuc(true)` çağırır; bir sonraki sınırda `sonuc_al` `LINK_SESSION_END` ile `yer_istasyonu_yaniti` üretir ama hiç `yer_istasyonu_komutu` (`oturum_yok`) aşama olayı yayınlanmaz. Aynı durum emülatörde bekleyen bir bileşik adım varken oturum koptuğunda da görülür: `a3_bilesik_sonuc` `etkin_ = false` yaptıktan sonra `emu_teslim:4022` yetim adımı `oturum_yok` olayı üretmeden sessizce atlar.
- **Önerilen düzeltme:**
  - `IDA_ACK_IN_PROGRESS` köprüden gelebiliyorsa `sonuc_al` içinde `etkin_` kapatılmadan nihai sonucu bekleyin; gelmiyorsa ölü `"suruyor"` dalını ve varsayımı belgeleyin.
  - Oturum yokken başlatılan veya emülatörde oturum kopmasına yakalanan bileşik adımlar için A3-K102 ile tutarlı `yer_istasyonu_komutu` (`oturum_yok`) olayını yayınlayın.

---

#### K-2 (`2649991`): `kopru_parti.cpp:498` ertelenen `manual_bekleyen` komutunu saymıyor; `sunucu.cpp:3941` reddedilen `manual` sonraki geçerli komutu 20 ms geciktiriyor

- **Konum:**
  - `sim/kopru/src/kopru_parti.cpp:498`
  - `sim/sunucu/src/sunucu.cpp:3940-3944`
- **Somut hata senaryosu:**
  1. `pencere_ac` sonunda `say.komut_ertelendi` yalnız `toplu.front().t_hazir <= t_onceki` koşulunu sayar (`kopru_parti.cpp:498`). `toplu` boşken `manual_bekleyen` hazır olduğu hâlde kredi/kova/4-komut sınırı nedeniyle sonraki pencereye kalırsa sayaç artmaz.
  2. `a3_manual_hizmet` (`sunucu.cpp:3941`), `manual_son_ns_ = t;` atamasını `a3_yi_uygula` öncesinde yapar. İstek `a3_yi_uygula` içinde reddedilirse (ör. bayat `beklenen_run_id`), hemen ardından gelen geçerli `manual` komutu gereksiz yere 20 ms bekler.
- **Önerilen düzeltme:**
  - `say.komut_ertelendi` kontrolüne `manual_bekleyen && manual_bekleyen->t_hazir <= t_onceki && t_onceki - manual_son_t_ns >= Kopru::kManualPeriyotNs` koşulunu ekleyin.
  - `manual_son_ns_ = t` güncellemesini yalnız `a3_yi_uygula` komutu kabul edip ilettiğinde yapın.

---

#### K-3 (`3e60b5e`): İzleme uçlarında tutarsız erken ret sırası, negatif `log_time` kırpılmaması ve tekrarlayan `kayit_okunamadi` uyarısı

- **Konum:**
  - `sim/a3/src/cekirdek.cpp:1678-1683`, `2613-2617`, `3864`
  - `sim/sunucu/src/sunucu.cpp:3304-3306`, `5184-5186`
  - `sim/sunucu/src/izleme_surucu.cpp:217-222`, `285-291`
  - `sim/sunucu/src/kayit_uclari.cpp:117`
- **Somut hata senaryosu:**
  1. `POST /api/v1/calistirma/yeniden_kostur` (`cekirdek.cpp:2614`) ve `POST /api/v1/{emniyet,yer_istasyonu}/onay_jetonu` (`cekirdek.cpp:1678`), `409 izleme_etkin` denetimini `Content-Type`, JSON, şema ve yineleme (ve `onay_jetonu` için `Ida-Istemci`) denetimlerinden **önce** yapar; öteki tüm durum değiştiren uçlardan farklı sıra izler.
  2. `a3_baslat_bekle` (`sunucu.cpp:3305`) ve `a3_bosta_bekle` (`sunucu.cpp:5185`), `a3_kisit_` içindeki kalıntı kısıtlayan istekleri `izleme_.etkin()` doğru olsa bile `"canli_calistirma_yok"` ile reddeder (`"izleme_etkin"` yerine).
  3. `kayit_olayi_al` (`cekirdek.cpp:3864`) `h.t_ns = t_ns;` atamasında `t_ns < 0` kırpması yapmaz (`kare_yaz:3622` ve `olay_yayinla:4101` yapar); `konum_olayi` (`izleme_surucu.cpp:219`) da `konum_ >= 0` denetlemez. Bozuk bir MCAP dosyası negatif `log_time` içerirse başlıkta/olayda negatif zaman damgası yayınlanır (`x_ida_cerceve_basligi` ve `olay_izleme_durumu` `minimum: 0` kuralına aykırı).
  4. `kayda_git` (`izleme_surucu.cpp:289`), `okuma_hatasi_bildirildi_` bayrağını denetlemeden her aramada yeniden `uyari("kayit_okunamadi", ...)` yayınlar (`sonu_bildir:303` ise bu bayrağı denetler).
  5. `kayit_uclari.cpp:117` (Windows): `GetFinalPathNameByHandleW` sonucu bir sürücü kökü olup zaten `\` ile bitiyorsa `yol += L'\\'` çift ters eğik çizgi üretir (Win32 `CreateFileW`'de çoğu durumda tolere edilse de kök dizin senaryosu `doğrulanmadı`).
- **Önerilen düzeltme:**
  - `kayit_olayi_al` ve `konum_olayi` içinde `std::max<std::int64_t>(0, ...)` uygulayın; `kayda_git` içinde `okuma_hatasi_bildirildi_` bayrağını `sonu_bildir` ile tutarlı kullanın; `sunucu.cpp:3305, 5185` satırlarında `izleme_.etkin() ? "izleme_etkin" : "canli_calistirma_yok"` kullanın; `kayit_uclari.cpp:117`'de `if (!yol.empty() && yol.back() != L'\\') yol += L'\\';` ekleyin.

---

#### K-4 (`3e60b5e`): `ortak_kanal` eski v1 `kart/durum` ve `yer_istasyonu/durum` kanallarını uyarısız atlıyor; `izleme/bitir` sonrasında `a1_oturum` geçici olarak `255` yayınlanıyor

- **Konum:**
  - `sim/sunucu/src/izleme_surucu.cpp:50-57`, `208`, `466`
  - `docs/sozlesmeler/sema/a3-kanallar.json:3455`, `3471`
- **Somut hata senaryosu:**
  1. A3 1.0.4 ile `kart/durum` ve `yer_istasyonu/durum` `kanal_surumu = 2` olmuştur. `ortak_kanal` (`izleme_surucu.cpp:56`) `k->kanal_surumu == i.kanal_surumu` eşitliğini aradığı için, önceki sürümlerle (v1) alınmış bir kayıt izlendiğinde bu iki kanal sessizce atlanır ve kullanıcıya hiçbir uyarı verilmez.
  2. `izleme_bitir` (`izleme_surucu.cpp:466`) `durum_yaz(d)` çağırır ve `durum_yaz:208` her zaman `y.a1_oturum = 255` (`uygulanamaz`) yazar. Önceki durum `bitti`/`durduruldu`/`hata` ise `a3_bosta_bekle` içindeki 100 ms periyodik `a3_durum_yayinla` (`sunucu.cpp:4527`) `k_` hâlâ mevcut olduğu için `a1_oturum = 0` (`kapali`) yayınlar; arayüzde 100 ms'lik kısa bir `uygulanamaz → kapali` sıçraması oluşur.
- **Önerilen düzeltme:**
  - `izleme_baslat` sırasında sürümü uyuşmayan A3-ortak kanallar varsa tek bir `uyari` olayı yayınlayın (ya da v1→v2 uyumluluk dönüşümü ekleyin).
  - `IzlemeSurucu::onceki_` içinde `a1_oturum` kodunu da saklayıp `izleme_bitir` anında geri yazın.

---

#### K-5 (`3c02d1b`): `DalgaAlani` zaman fazı yardımcılarında `std::span` boyut denetimi ve `DalgaBasincTamponu::yukseklik` içinde boş tampon denetimi yok

- **Konum:**
  - `sim/fizik/src/dalga.cpp:353-391`
  - `sim/fizik/src/dunya.cpp:52`, `62-74`
- **Somut hata senaryosu:**
  - Bugünkü tek çağrı noktası (`dunya.cpp:552-555`), `dalga.etkin()` doğruysa `dalga_basinc_tamponu.kur()` (`4096` girdi) ve `dalga_zaman_fazlari.resize(dalga.bilesenler().size())` çağırır; bu yüzden mevcut kodda sınır taşması oluşmaz (`h >> (64 - 12)` her zaman `[0, 4095]` aralığındadır).
  - Ancak `zaman_fazlarini_hesapla`, `yuzey_yuksekligi` (boş olmayan ama `on_.size()`'dan kısa `span` verildiğinde) ve `basinc_yuksekligi` (`fazlar`/`zaman_fazlari` uzunluğunu denetlemeden `fazlar[i]` erişir) ile `DalgaBasincTamponu::yukseklik` (`girdiler_` boşsa `girdiler_[...]` erişir) savunmasızdır; başka bir çağrı noktası ya da birim testi eksik boyutlu `span` verdiğinde sınır dışı bellek erişimi (UB) oluşur.
  - Not: `o.omega * t_s` çarpımının `th` ifadesinden ayrılması, önceki derlemede FMA birleştirmesi (`-ffp-contract=fast` vb.) açıktıysa en çok 1 ULP yuvarlama farkı doğurabilir (derleyici bayrakları okunmadı: `doğrulanmadı`).
- **Önerilen düzeltme:**
  - `dalga.cpp` içinde `zaman_fazlari.size() < on_.size()` durumunda `o.omega * t_s` yedeğine dönün (ve `zaman_fazlarini_hesapla` döngüsünü `std::min(on_.size(), fazlar.size())` ile sınırlayın); `DalgaBasincTamponu::yukseklik` içinde `if (girdiler_.empty()) return dalga.basinc_yuksekligi(p, fazlar);` ekleyin.

---

## Temiz Doğrulanan Denetim Noktaları (Özet)

- **Dizin dışına çıkış (`3e60b5e`):** `yol_eslesir` (`cekirdek.cpp:1494-1499`) karakter kümesini `[A-Za-z0-9_.-]` ile sınırlar; `kayit::run_id_gecerli` (`ust_veri.cpp:271-289`) kesin `^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$` (22 karakter) biçimini zorunlu kılar; POSIX tarafı `openat(O_DIRECTORY, O_NOFOLLOW | O_NONBLOCK)` + `S_ISREG && st_nlink == 1`, Windows tarafı `GetFinalPathNameByHandleW` + kök kimliği yeniden doğrulaması + `FILE_FLAG_OPEN_REPARSE_POINT` + `!DIRECTORY && !REPARSE_POINT && nNumberOfLinks == 1` kullanır.
- **`izleme_etkin` uç kapsamı (`3e60b5e`):** `x_ida_uclar` tablosundaki canlı çalıştırma (`/api/v1/calistirma/*`), senaryo yükleme (`/api/v1/senaryo/yukle`), arıza (`/api/v1/arizalar`, `/api/v1/arizalar/{fault_id}/kaldir`), emniyet (`/api/v1/emniyet/degistir`, `/api/v1/emniyet/onay_jetonu`) ve yer istasyonu (`/api/v1/yer_istasyonu/komut`, `/api/v1/yer_istasyonu/onay_jetonu`) uçlarının tamamı `izlemede_canli_uc` ve `A3Alici::al` (`izleme_canli_reddi`) ile kapsanmıştır (uygulanmamış `PUT /senaryolar/{ad}` ve `POST /surecler/*` uçları 404 döner).
- **`kaynak_kayit` bayrağı ve önceki duruma dönüş (`3e60b5e`):** Kayıttan yayınlanan tüm `durum`, `dizi`, `olay` ve `ozet_gonder` çerçeveleri `bayrak::kaynak_kayit` bitini taşır (`cekirdek.cpp:3628, 3869`); `kaynak_kayit` çerçevelerinde canlı `baglanti/durum` son-20-bayt yaması atlanır (`cekirdek.cpp:3634`); `izleme/bitir` sonrasında `son` önbelleği `izleme_onceki_son` ile, anlık durum `onceki_` ile geri yüklenir ve canlı `gecmis` olay listesi izleme olaylarıyla kirletilmez.
- **Canlı koşuda kayıt silme (`3e60b5e`):** `EtkinKayit` bekçisi `kayit_baslat` (`sunucu.cpp:5683`) anında kurulur ve `kosu_bitir` (`sunucu.cpp:5276`) içinde `kayit_kapat` sonrasında serbest bırakılır; canlı çalıştırmanın kendi kayıt dosyası silinemez (`409 gecersiz_durum`).
- **Köprü kredi/kova ve oturum sonu (`2649991`):** `IDA_CMD_MANUAL` yükü `protocol/ida.xml`'de 31 B (+12 B MAVLink2 = `kBoyKomutManual = 43` B) olarak doğrulanmıştır; kredi ve kova kesintisi A1-K36/K119 ile uyumludur; `Kopru::Ic::oturum_bitir` (`kopru.cpp:193-198`) bekleyen `manual_bekleyen`'i `LINK_SESSION_END` ile sonlandırır.
- **Dalga tamponu taşması ve `poz_` sarması (`3c02d1b`):** `DalgaBasincTamponu::yeni_poz()` (`dunya.cpp:54-60`) `uint32_t` sarmasında tüm girdileri temizler; `kDizinBitleri = 12` (`kBoyut = 4096`) ile `h >> 52` dizini kesin `[0, 4095]` aralığındadır; `geri_getirici_dalga` içinde kaldırılan `BatikSonuc::moment` alanının `turev` ve çağırıcılarında kullanılmadığı doğrulandı.

---

## Bulgu Sayısı Özeti

| Önem | Adet | Kimlikler |
|---|---:|---|
| **Kritik** | 0 | — |
| **Önemli** | 10 | Ö-1, Ö-2, Ö-3, Ö-4, Ö-5, Ö-6, Ö-7, Ö-8, Ö-9, Ö-10 |
| **Küçük** | 5 | K-1, K-2, K-3, K-4, K-5 |
| **K21 (emniyet zinciri)** | 0 | — |
| **Toplam** | **15** | `2649991`: 7 (5 Önemli, 2 Küçük) · `3e60b5e`: 6 (4 Önemli, 2 Küçük) · `3c02d1b`: 2 (1 Önemli, 1 Küçük) |
