# sol incelemesi: fark.diff

## Hüküm

Düzeltme gerekli. Güncel çalışma ağacında (`557a22d`) geçerli beş yeni bulgu var; ilki K21 sınıfında.

Farkın tamamı okundu; bulgular güncel kodla karşılaştırıldı. Dosya değiştirilmedi, kurulum, derleme veya test yapılmadı. Çalışma zamanı sonuçları ve gecikmeler ölçülmedi.

## Düzeltilmesi gerekenler

| # | Yer | Sorun | Doğrusu / önerilen düzeltme | Önem |
|---|---|---|---|---|
| 1 | `sim/sunucu/src/sunucu.cpp:5555`, `:1384` | **K21: evet — başlangıç emniyet girdisinin uygulanmaması.** `sifirla`, mevcut çözümlenmiş senaryoyu korumuyor; aynı dosya yollarını yeni dünyada tekrar çözüyor. Komut satırından yüklenmiş senaryonun dosyası arada değişirse sıfırlama farklı senaryoyu kuruyor. Örneğin başlangıçtaki `emniyet_girdileri.acil_durdurma = true` dosyada `false` yapılırsa, yalnız `sifirla` ve ardından `baslat` ile beklenen basılı başlangıç girdisi uygulanmıyor. Dosyanın silinmesi de sıfırlamanın süreci sonlandırmasına yol açabiliyor. A3-K67 “aynı çözümlenmiş senaryo ve tohum” ister. | Başarıyla yüklenen çözümlenmiş senaryoyu ve gerekli kaynak görüntüsünü süreç boyunca saklayın; sıfırlamada bu değişmez görüntüden dünya kurun. Diskteki değişiklikler ancak açık bir yükleme işlemiyle alınmalı. | kritik |
| 2 | `sim/sunucu/src/senaryo_hizmeti.cpp:224`, `:73`, `:279`; `sim/a3/src/cekirdek.cpp:1692` | **K21: hayır.** Yükleme adayının görüntüsü yalnız ana TOML dosyasını donduruyor; araç dosyası ve manifest diskten yeniden okunuyor. Hazırlama ile yeni dünyanın kurulması arasında bir bağımlılık değişirse dünya H₂ özetiyle kurulabilirken HTTP başarı yanıtı hazırlamadaki H₁ özetini ve raporunu döndürüyor. `SenaryoGoruntusu::ozet` ile gerçekten kurulan dünyanın özeti karşılaştırılmıyor. Böylece yükleme yanıtı, `GET /durum` ve çözümlenmiş senaryo farklı içeriği tanımlayabiliyor. | Doğrulamada kullanılan bütün bağımlılıkları adayla birlikte dondurun. Başarıyı bildirmeden önce kurulan dünyanın davranış özetinin adayla eşleştiğini denetleyin. | kritik |
| 3 | `sim/sunucu/src/sunucu.cpp:4389`; `web/src/paneller/durum.ts:321`, `web/src/paneller/senaryo.ts:313` | **K21: hayır.** Ön denetim raporu saklanıyor fakat A3-K62’nin zorunlu `on_denetim_sonucu` olayı üretilmiyor. Güncel paneller raporu bağlantı kurulunca ve bu olay gelince yeniliyor. Başlatmadan önce bağlanan panel ilk 404’ten sonra raporu otomatik alamıyor; sonraki çalıştırmalarda da eski rapor kalabiliyor. | Rapor hazır olduğunda aynı rapor kimliğini ve sözleşmedeki sınırlı özeti taşıyan olayı yayınlayın. Başarılı ve başarısız ön denetim yollarını kapsayın. | kritik |
| 4 | `sim/sunucu/src/sunucu.cpp:4398`, `:5091`; `sim/sunucu/src/kayit_baglanti.cpp:133` | **K21: hayır.** Yerleşik senaryoyla (`--senaryo z1 --a3-port …`) A5 çözümlemesi yapılmadığı hâlde rapora koşulsuz `senaryo_gecerli: gecti` ve “A5 doğrulamasından geçti” yazılıyor. Önceden yalnız doğrulanmış dosyalı kayıt girdisiyle kullanılan üretici, yeni A3 yolunda bu ön koşul olmadan çağrılıyor. W5-K50’ye aykırı biçimde yapılmamış denetim geçmiş gösteriliyor. | Üreticiye gerçek doğrulama durumunu aktarın. A5 doğrulaması yapılmayan yerleşik senaryoda maddeyi gerekçesiyle `atlandi` yazın. | kritik |
| 5 | `tests/butunleme/CMakeLists.txt:411–416` | **K21: hayır.** `list(GET _p 1 _arg)` argüman listesinin yalnız ilk öğesini alıyor. `dizin_mutlak` ve `dizin_ust` gerçekte `--a3-port --sure 1`; `dizin_a3_yok` ise `--senaryo-dizini --sure 1` çalıştırıyor. Üç test amaçlanan korumayı sınamadan, başka bir kullanım hatasının çıkış kodu 1 olmasıyla geçebiliyor. `GET` davranışı birincil [CMake belgesinden](https://cmake.org/cmake/help/v3.31/command/list.html#reading) doğrulandı. | Adı ayırdıktan sonra kalan listenin tamamını aktarın; örneğin `list(SUBLIST _p 1 -1 _arg)`. Beklenen hata iletisini de denetleyerek yanlış nedenle geçişi engelleyin. | kritik |

## Yeniden hesaplananlar

- Senaryo adı üst sınırı: 64 karakter gövde + 5 karakter `.toml` = **69 karakter**; uygulamadaki sınır doğru.
- Emniyet karesi: `1+2+2+8+1+1+2+2+1+4+1` = **25 bayt**; testteki uzunluk ve revizyonun 20. bayttan okunması doğru.
- `0xFFFFFFFE + 1 = 0xFFFFFFFF = 4.294.967.295`; doyma sınırı hesabı doğru.
- Yeni dört komut satırı testinin **üçünde** gerekli argümanlar kayboluyor; yalnız değersiz `--a3-surekli` örneği bu kesilmeden etkilenmiyor.
- Performans ve gecikme rakamları yeniden ölçülmedi; mevcut raporların ölçüm iddiaları bağımsız doğrulanmış sayılmadı.

## İskelete ya da diğer bölümlere notlar

- Birinci bulgu, iskelet §3.2’deki yetkili emniyet durumu ile A3-K67’nin değişmez çözümlenmiş senaryo gereğinin birlikte korunmasını gerektiriyor. Revizyonun süreç boyunca korunması, yanlış senaryodan alınan başlangıç girdisini düzeltmiyor.
- Önceden kayıtlı sorunlar yeni bulgu sayılmadı. Ancak `09-test-ve-is-akisi.md` §2.4’e göre **AB-254**’ün yanlış `mesgul` sonucu ve **AB-256**’nın başarısız yüklemede durum değiştirmesi sözleşme ihlalidir; önemleri **kritik**, K21 sınıfları **hayır** olmalıdır. **AB-259** da A3-K117’nin “bir kez” olay kuralını ihlal ettiğinden **kritik**, K21 dışıdır.
- **AB-260**, yalnız biçim/açıklama sorunu değildir: canlı çalıştırmada senaryo okuması aynı A3 G/Ç iş parçacığında eşzamanlı yürür (`sim/sunucu/src/senaryo_hizmeti.cpp:185–190`) ve bu sırada acil durdurma isteği okunamaz. Mevcut bulgunun sınıfı **K21 — geç uygulama yolu**, önemi **kritik** olmalıdır; gecikmenin büyüklüğü ölçülmedi.
- Dar denetimin özgün metni belirtilen inceleme belgesinde bulunmuyor; yalnız aktarılan özetine erişildi. Bu özet bağımsız doğrulama yerine kullanılmadı.