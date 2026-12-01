# W5-hil-emulator-2 salt inceleme (Gemini 4 Neon)

- İncelenen fark: `build/inceleme-girdi/emulator-2.diff` (5 dosya: `sim/sunucu/BENIOKU.md`, `baglanti_emulatoru.{hpp,cpp}`, `senaryo_plani.cpp`, `sunucu.cpp`; yasaklı dizin/dosyalara dokunulmamış).
- Yöntem: salt kod incelemesi; komut, derleme, test ve L0 `cmp` çalıştırılmadı (bunlar aşağıda `doğrulanmadı` olarak işaretlendi).
- K21 sınıfı bulgu: **yok** (emniyet girdisinin uygulanmadığı, geç uygulandığı ya da bir gevşetmenin yanlış kabul edildiği yol saptanmadı).

---

## (1) Komut üretme, çoğaltma, öne alma veya reddedilmesi gerekeni teslim etme

**Hayır.**

- **Üretme / çoğaltma yok:** Yukarı yönde `emu_gonder` yalnızca kabul edilen panel komutlarından (`emu_yukari`, `sim/sunucu/src/sunucu.cpp:4029-4030`) ve bileşik komutun sıradaki adımından (`a3_bilesik_hizmet`, `sim/sunucu/src/sunucu.cpp:3951`) çağrılır. Her girdi `yeni_` → (isteğe bağlı `paket_`) → `bekleyen` hattında tek kez ilerler ve `yeni_.clear()` (`sim/sunucu/src/baglanti_emulatoru.hpp:176`), `paket_.erase` (`sim/sunucu/src/baglanti_emulatoru.hpp:205`) ve `bekleyen.erase` (`sim/sunucu/src/sunucu.cpp:4259-4260`) ile tüketilir.
- **Öne alma yok:** `emu_yukari_karar` (`sim/sunucu/src/sunucu.cpp:4187`) her kabul edilen teslim damgasını `std::max(kr.teslim_ns, emu_->bekleyen.back().teslim_ns)` ile kelepçeleyip sona ekler (FIFO). Kapanmamış `paket_` varken yeni profildeki çerçeveler de `paket_`'in arkasına alınır (`sim/sunucu/src/baglanti_emulatoru.hpp:168-171`). Köprü kuyruğu doluyken ertelenen komutların arkadan gelen nötr/genişletici komutlarca geçilmesi `kalan != 0` denetimiyle engellenmiştir (`sim/sunucu/src/sunucu.cpp:4249`); yalnızca daraltıcı komutlar 1. dilimin kuralı gereği köprü geri basıncında beklemez.
- **Reddedilmesi gerekenin teslimi yok:** Bayt bozma (`sim/sunucu/src/baglanti_emulatoru.cpp:231-234`), paket kaybı, kuyruk taşması ve kesinti terminal `kayip`/`kuyruk_dolu`/`kopuk` kararıyla düşürülür (`sim/sunucu/src/sunucu.cpp:4177-4186, 4243-4248`); bozuk çerçeve karta gitmez. Teslim öncesi canlı çalıştırma/oturum/bileşik-adımı ve genişletici revizyon denetimi sürer (`sim/sunucu/src/sunucu.cpp:4227-4242`).

---

## (2) Yedi Emniyet kararının durumu

| Karar | Durum | Dayanak (`dosya:satır`) |
|---|---|---|
| 1. Kabul denetimleri değişmez; sanal emniyet girdileri (acil durdurma, fiş, pim) ve laboratuvar komutları emülatörden GEÇMEZ ve gecikmez | **sağlanıyor** | Sanal emniyet girdileri doğrudan `k_->emniyet_ata` yolunda (`sim/sunucu/src/sunucu.cpp:3713-3718, 3741-3746`; senaryo atamaları `sim/sunucu/src/sunucu.cpp:2029-2040`). Laboratuvar komutları `a3_calistirma_isle` (`sim/sunucu/src/sunucu.cpp:3467-3580`) ve `a3_ariza_isle` (`sim/sunucu/src/sunucu.cpp:4706-4740`) ile doğrudan işlenir. Yer istasyonu kabul denetimleri (`canli`, `run_id`, `kisitlama_hakim`, `emniyet_rev`) emülatör girişinden önce koşar (`sim/sunucu/src/sunucu.cpp:3826-3852, 3868-3870`). |
| 2. Daraltıcı komutta emniyet revizyonu kabul edildiği sınırda artar (komut kaybolsa da) ve teslimde ikinci kez artmaz | **sağlanıyor** | Daraltıcı komutlar `a3_emniyet_ver` içinde (`sim/sunucu/src/sunucu.cpp:3720`, `sinir_isle`'den önce) `emu_yukari`'ya girer; `k_->daraltici_say()` kuyruk/kayıp/kesinti/bozma kararlarından önce çağrılır (`sim/sunucu/src/sunucu.cpp:4022-4026`). `k_->sinir_isle` aynı sınırda revizyonu artırır (`sim/sunucu/src/sunucu.cpp:2099`; `sim/kopru/src/kopru_sinir.cpp:931-934`). Teslimde `z.daraltici` `revizyon_sayildi` olarak geçirilir (`sim/sunucu/src/sunucu.cpp:4253`), köprü ikinci kez artırmaz (`sim/kopru/src/kopru_parti.cpp:904-907`). |
| 3. Genişletici komut kabul edildiği revizyon değiştiyse, revizyon doyduysa ya da işlenmemiş daraltıcı artışı varsa atılır | **sağlanıyor** | `emu_teslim` teslimden önce `z.genisletici && (k_->daraltici_bekliyor() \|\| k_->emniyet_rev_doydu() \|\| k_->emniyet_revizyonu() != z.kabul_rev)` denetimini yapar ve komutu `bayat_yetki` ile düşürür (`sim/sunucu/src/sunucu.cpp:4237-4242`). Köprünün A1-K129 denetimi ayrıca korunur (`sim/kopru/src/kopru_parti.cpp:461-468`). |
| 4. Teslim yalnız ilerleyen sınırda, `sinir_isle`'den sonra; duraklatmada teslim yok | **sağlanıyor** | `emu_teslim` yalnız `sinir_isle`'den sonra (`sim/sunucu/src/sunucu.cpp:2099`) ve `!duran` koşuluyla çağrılır (`sim/sunucu/src/sunucu.cpp:2101-2109, 3777-3782`). Duraklatmada (`duran == true`) yalnızca `emu_giris_isle(t, false)` ile giriş kabul edilir (`sim/sunucu/src/sunucu.cpp:3814-3816`); paket kapatma ve teslim yapılmaz. (`a3_hazirlik_kisit_bitir`, `sim/sunucu/src/sunucu.cpp:5261-5264`, hazırlıkta ertelenmiş sıfırlama için `sinir_isle(0)` sonrası `a3_sinir_sonrasi(0, ss, false)` çağırır; bu yolda `a3_genel_` reddedilmiştir, yalnız önceki kısıtlayanlar işlenir ve dünya hemen kapanır.) |
| 5. Oturum yoksa doğrudan yol (`oturum_yok`); teslimde canlı değilse/oturum bittiyse atılır; kapanışta bekleyen komut sonuçsuz kalmaz | **sağlanıyor** | Kabulde `k_->durum() != kosuyor` ise doğrudan köprü yoluna gidilir (`sim/sunucu/src/sunucu.cpp:3868-3875`). Teslimde `!a3b::canli \|\| !kosuyor \|\| sess != k_->sess()` komutu `oturum_yok` ile düşürür (`sim/sunucu/src/sunucu.cpp:4231-4236`). Kapanışta `emu_iptal` hem `bekleyen`/`asagi_bekleyen` hem de `yukari_giris`/`asagi_giris` (`paket_` ve `yeni_`) içindeki tüm bekleyenleri sonlandırır (`sim/sunucu/src/sunucu.cpp:4321-4338, 5356, 6624-6626`). |
| 6. Kuyruk sınırı aşılınca komut atılır (atlanarak gönderilmiyor); daraltıcı ek payı (64) korunur | **sağlanıyor** | `kEmuAzami = 256`, `kEmuDaralticiPay = 64` (`sim/sunucu/src/sunucu.cpp:1024`). `emu_gonder` toplamı `bekleyen.size() + yukari_giris.size() >= azami` ile denetler ve taşan komutu `kuyruk_tasti` ile atıp döner; emülatörü atlayarak karta gönderim yoktur (`sim/sunucu/src/sunucu.cpp:4038-4050`). |
| 7. Kaybolan komut yeniden gönderilmiyor | **sağlanıyor** | `datagram_gonder` kayıp/kuyruk taşması, `bayt_bozma_orani` CRC reddi ve `kesik` kararları `emu_yukari_karar` (`sim/sunucu/src/sunucu.cpp:4177-4186`) ve `emu_teslim` (`sim/sunucu/src/sunucu.cpp:4243-4248`) içinde terminal düşüş olarak işlenir; yeniden kuyruklama/gönderim yolu yoktur. |

---

## (3) Kesinti ve profil değişiminde toplu, eski sıralı veya revizyon denetimsiz teslim

**Hayır.**

- **Kesinti sırasında ve sonunda:** Kesinti etkinleşmesi `emu_zaman_siniri` içinde teslimden önce uygulanır (`sim/sunucu/src/sunucu.cpp:3779-3781`, `sim/sunucu/src/baglanti_emulatoru.cpp:334-339`). Kesinti boyunca (`t < kesinti_bitis_ns_[yon]`):
  - Yeni gelen çerçeveler `kabul_et`'te `kopuk` olarak düşürülür (`sim/sunucu/src/baglanti_emulatoru.hpp:165-167`), `paket_`'e alınmaz.
  - Önceki sınırdan kapanmayı bekleyen hava paketleri `paketleri_kapat`'ta `kopuk` olarak düşürülür (`sim/sunucu/src/baglanti_emulatoru.hpp:192-196`).
  - `bekleyen` ve `asagi_bekleyen` içinde teslim zamanı kesintiye denk gelen çerçeveler `emu_teslim`'de `kopuk` olarak düşürülüp silinir (`sim/sunucu/src/sunucu.cpp:4243-4248, 4264-4266`).
  - Bu nedenle kesinti bitiminde kesinti boyunca birikmiş komutların toplu teslimi oluşmaz. (Teslim zamanı baştan kesinti bitişinden sonraya düşen yoldaki bir çerçeve ise kesinti bittikten sonra kendi `teslim_ns` sınırında, normal oturum ve revizyon denetimiyle teslim edilir.)
- **Profil değişiminde:** Yeni profil `emu_zaman_siniri` ile o sınırda etkinleşir; önceki sınırda açılmış `paket_` üyeleri saklanan `ilk.profil` modeliyle kapatılır (`sim/sunucu/src/baglanti_emulatoru.hpp:191`) ve `bekleyen`'deki yoldaki çerçevelerin kararları değişmez. Yavaş profilden hızlı profile geçişte yeni çerçeve `std::max(kr.teslim_ns, emu_->bekleyen.back().teslim_ns)` (`sim/sunucu/src/sunucu.cpp:4187`) nedeniyle önceki çerçevenin önüne geçemez; her iki çerçeve önceki çerçevenin `teslim_ns` anında FIFO sırasıyla ve ayrı ayrı revizyon/oturum/geri-basınç denetimiyle işlenir (`sim/sunucu/src/sunucu.cpp:4225-4258`). Revizyon denetimi hiçbir profil veya kesinti dalında atlanmaz.

---

## (4) L0 profilinde davranış değişimi

**Kod incelemesine göre hayır (çalışma anı `cmp` doğrulaması: `doğrulanmadı`).**

- `baglanti_plani_kur`, etkin profil `L0` ise `a.profiller`'ı boş bırakarak `true` döner (`sim/sunucu/src/baglanti_emulatoru.cpp:120-122`); `BaglantiAyari::etkin()` `false` olur (`sim/sunucu/src/baglanti_emulatoru.hpp:61`).
- `dosya_plani` emülatörü yalnızca `plan_.baglanti.etkin()` iken kurar (`sim/sunucu/src/sunucu.cpp:1674-1676`); `L0` ve yerleşik senaryolarda `emu_ == nullptr` kalır.
- L0 başlangıçlı senaryoda bağlantı olayı veya L0'a `profil_degisimi` başlamadan reddedilir (`sim/sunucu/src/baglanti_emulatoru.cpp:140-143, 166-169`); dolayısıyla L0'da `plan_.baglanti.gorev_ogesi_izle` de `false` kalır (`sim/sunucu/src/sunucu.cpp:1705`).
- `sunucu.cpp`'deki bütün yeni emülatör çağrıları `if (emu_)` kapısı arkasındadır (`sim/sunucu/src/sunucu.cpp:2103, 2511, 3777, 3814, 3868, 3947, 3964, 4862, 4865, 4926, 5130, 6593, 6624`).
- Yazarın raporundaki `scenarios/z1.toml --sil-hiz 0 --csv` `cmp` sonucu bu oturumda komut çalıştırılmadığı için **doğrulanmadı**.

---

## (5) Dünya döngüsünde bellek ayırma, kilit, sınırsız döngü ve dizi sınırı taşması

- **Bellek ayırma:** Dünya döngüsüne bellek ayırması eklenmemiş görünüyor:
  - `BaglantiModeli` (`baslayanlar_`, `profil_celiskisi_`), `BaglantiGirisKuyrugu` (`yeni_`, `paket_`, `uyeler_`), `Emulator` (`bekleyen`, `asagi_bekleyen`) ve `BaglantiYonu` (`hatta_`) kurulumda üst sınırlarına göre `reserve` edilir (`sim/sunucu/src/baglanti_emulatoru.cpp:185-187, 295-297`, `sim/sunucu/src/baglanti_emulatoru.hpp:149-154`, `sim/sunucu/src/sunucu.cpp:1052-1057`). Giriş kapıları (`bekleyen.size() + giris.size() < azami`, `sim/sunucu/src/sunucu.cpp:4039, 4283`) ve `hatta_.size() < kAzamiHatta` (`sim/sunucu/src/baglanti_emulatoru.cpp:250`) ayrılan kapasitenin aşılmasını önler.
  - `emu_profil_celiskisini_yaz` ve `emu_senaryo_sonucu` sabit tamponlu `std::array`, `DiziYaz`, `JsonYaz` kullanır (`sim/sunucu/src/sunucu.cpp:4081-4153`). `emu_zaman_sonu` (`s_.olay_sonuclari.push_back`) dünya döngüsünün dışındadır (`sim/sunucu/src/sunucu.cpp:6593-6595`).
  - A6 yazımı `kayit_yaz` → `KayitBaglanti::yaz` → `Uretici::yaz` beklemesiz/ayırmasız üretici yolunu kullanır (`sim/sunucu/src/kayit_baglanti.hpp:9-10, 102-107`); derleme zamanında üretilen `yukler.hpp` dosyası çalışma ağacında okunmadığı için üretilmiş yük tiplerinin son hali **doğrulanmadı** (`uret_kayit.py` A3 üreteciyle aynı `std::string_view` şablonunu kullanır).
- **Kilit:** Fark dünya döngüsüne yeni kilit eklemiyor.
- **Sınırsız döngü:** Eklenen döngülerin tamamı sonludur (`ayar_.olaylar.size() <= 4096`, `paket_.size() <= 320/512`, `BaglantiYonu::gonder` her adımda `adet >= 1` ilerler, `emu_giris_tasmalarini_kaydet` o sınırda taşan kabul sayısıyla sınırlıdır). Not: 1. dilimden kalan `BaglantiYonu::ge_iyi` (`sim/sunucu/src/baglanti_emulatoru.cpp:204-207`) `ge_lambda <= 1e5` ile sonludur ancak `profil_degisimi` ile uzun bir koşunun ileri bir anında ilk kez kullanılan yüksek hızlı bir L2 profili `t = 0`'dan `t_ns`'e kadar tek sınırda geçiş hesaplayacağı için gerçek zamanlı bütçeyi zorlayabilir (sonsuz değil; çalışma anı maliyeti **doğrulanmadı**).
- **Dizi sınırı taşması:** A5 doğrulamasından geçmiş senaryolar için saptanmadı. Savunma notu (bloklayıcı değil): `emu_profil_celiskisini_yaz` içindeki `profil_degeri` (`sim/sunucu/src/sunucu.cpp:4083-4090`) `std::array<char, 34>` tamponuna çalışma anı uzunluk denetimi yapmadan `std::copy` uygular; taşma olmaması A5 şemasının profil adını en çok 32 karakterle sınırlamasına (`scenarios/sema/a5.schema.json:4364`) dayanır. (Aynı işlevde `profil_degeri` tırnak eklediği için `DiziYaz::ekle` ve `JsonYaz::metin` ek tırnak/kaçış üretir; bu bellek taşması değil, biçim kusurudur.)

---

ANA DALA ALINABİLİR
