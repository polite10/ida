# W5-viz-astra uygulama raporu

## 1. Araç görünümü

İki kehribar yan yüzdürücü arasından açık güverte, enine bağlantılar ve servis kapağı görülür. Koyu alt kaplama ve alttaki metal batarya tüpü, kaldırma elemanlarıyla ağır parçaları görsel olarak ayırır. Sekiz nozulun merkezi ve yönü araç tanımından gelir. Daha açık pervanelerin uçları 38 mm yarıçap içinde kalır. Renkler ve yüzdürücü biçimi görsel tasarım seçimleridir. İlk takip kadrajı araca önden çapraz, 1,08 m uzaklıktan bakar. Kaynaklar `scenarios/ida0.toml`, `viz/arac/model-uret/uret.py` ve `viz/proje/betikler/operator_kamerasi.gd`.

`uret.uret()` ve `havuz.uret_kume()` ile iki ürün kümesi üretildi ve ikinci üretim diskteki dosyalarla bayt bayt karşılaştırıldı. İki kümedeki `ida0.glb` aynı çıktı. Manifest farkında araç girdisinin yalnız boyutu ve SHA-256 özeti değişti. `scenarios/gorev-acik-su-3b.toml`, `scenarios/gorev-havuz-3b.toml` ve `scenarios/sonar-havuz.toml` içindeki manifest özetleri yenilendi.

Üretilen GLB'nin opak gövde üçgenlerinden geçici bir önizleme çizildi. Önden çapraz bakışta iki yüzdürücü, aralarındaki kapak ve ayrı itici ağızları seçiliyor. Önizleme saydam kubbeyi, suyu ve Godot aydınlatmasını içermiyor. Görsel onay bekliyor. Depo kökünde `viz/calistir.sh --sim scenarios/gorev-havuz-3b.toml` ile başlangıç kadrajında ve dalışta yüzdürücüleri, açık güverteyi ve itici ağızlarını kontrol edin. Bu oturumda senaryo çalıştırılmadı ve ekran görüntüsü alınmadı.

## 2. Deniz, havuz ve su çizgisi

- `viz/proje/betikler/su.gd` ve `varlik_yukleyici.gd` havuzun su düzlemini gizli `COL_taban` ağının iç ölçüsünden ve dünya dönüşümünden kurar. Derzlerin kontrastı düşürüldü. Serbest kamera havuzun yanından geçtiğinde su altı etkisi yalnız su alanında açılır.
- `ana.gd` su altında da senaryonun doğrusal ortam ışığı rengini ve enerjisini kullanır. Göğün parlaklığı güneş ışınımını izler. İki ortam aynı göğü ve pozlamayı paylaşır. Sade kademede sis, kameranın yakın kırpma mesafesi boyunca artar. `operator_kamerasi.gd` ortam seçimini o karedeki kamera hareketinden sonra tetikler.
- `viz/proje/golgelendiriciler/{su_ust_tam,su_alt,su_alti_son}.gdshader` ve `su_ayrinti.gdshaderinc` üstten ve alttan bakışa ortak ince yüzey normalleri verir. Tam kademede kırılma ekran eksenlerinde hesaplanır. Yakın kırpma düzlemi suyu keserken havadaki geometriye uygulanan soğurma, ışının su içinde kalan bölümüyle sınırlanır. Sim'de dalga geometrisi A2 kümesi boş olduğu için düzdür. Sade kademe tek düzlemle başlar. Görsel varsayılan kuralı `viz/BENIOKU.md` içinde kayıtlıdır.
- Godot 4.7.2 geçici proje kopyasında değişen dört GDScript dosyasının `--headless --check-only --script` derleme denetimi başarılı. Dört su malzemesi başsız dosya üretiminde yüklendi, uniform listeleri okundu ve geçici `.tres` dosyaları yazıldı. İlk editör içe aktarımı kapanışta kullanıcı ayarlarını yazamadı ve sinyal 11 ile bitti. Geçici, taşınabilir editör kopyasıyla ikinci girişim çıkış kodu 137 ile sonlandı. Başsız malzeme üretimi sistem sertifikası uyarısıyla tamamlandı. GPU üzerinde çizim ve hedef Windows performansı doğrulanmadı.
- Görsel onay için depo kökünden `viz/calistir.sh --sim scenarios/gorev-acik-su-3b.toml` ve `viz/calistir.sh --sim scenarios/gorev-havuz-3b.toml`. Takipte sol fareyle su çizgisini geçin. Açık denizde ufka ve kumlu zemine, havuzda duvar dibindeki su sınırına ve karoların derinden görünüşüne bakın. Bu oturumun senaryo görüntüsü yok.

## 3. AB-250, açık deniz tabanının yerel derinliği

`deniz_tabani` için eski `COL_taban` üst yüzeyi REF'ten geçiyordu. A7-K56 yerel alanı pozitif ister, A5-K36 ise dünya derinliğinde 1 mm fark kabul eder. Sabit 6 m sahne pozuyla her iki sözleşmeyi karşılamak için üst yüzeyi REF'in 0,5 mm altına yerleştirdim. Üretici hem çarpışma üst yüzeyini hem beyanı aynı sabitten yazar. Merkezde kum da bu yüzeye oturur. Dünya derinliği 6,0005 m olur. Bu ofset bir modelleme seçimidir. Kaynaklar `viz/arac/model-uret/uret.py`, `assets/acik_su/manifest.json`, `docs/sozlesmeler/A7-sahne.md` (K56) ve `docs/sozlesmeler/A5-senaryo.md` (K36).

Ürün dosyaları yeniden üretildi ve ikinci üretimle aynı bulundu. Yazılmış GLB'nin POSITION tamponundan okunan merkez kum köşesi ve çarpışma üst yüzeyi yerel 0,000500000024 m'de. `scenarios/gorev-acik-su-3b.toml` manifest özeti yenilendi. Sim'in yükleme yolunda kabul ve görsel onay bekliyor. Komut `viz/calistir.sh --sim scenarios/gorev-acik-su-3b.toml`.

## 4. AB-253, üretim baytlarının taşınabilirliği

Değişiklik öncesinde Python 3.9.6 ile aynı Mac'te ARM64 ve Rosetta x86-64 çıktıları karşılaştırıldı. İDA-0 GLB'sinde JSON erişimci sınırları ve motor/pervane ağlarında sıfıra çok yakın 24 normal bileşeni farklı çıktı. Windows'taki eski farkın nedeni ayrıca doğrulanmadı.

`viz/arac/model-uret/uret.py` trigonometrik ağların konumlarını 8, normallerini 7 ondalığa yuvarlar ve işaretli sıfırı tekilleştirir. JSON konum sınırları da aynı koordinatlardan hesaplanır. Gömülü kum PNG'sinin DEFLATE blokları sabit biçimde yazılır (RFC 1950 ve 1951). Bunun disk maliyeti, bir önceki hedefteki 805.880 baytlık taban GLB'sinin 925.680 bayta çıkmasıdır. Kumun 226 rengi kayıpsız paletle saklanır. Doku çözünürlüğü 512 × 512 pikseldir.

İki ürün kümesi macOS ARM64 Python 3.9.6, 3.12 ve 3.13 ile, ayrıca Rosetta x86-64 Python 3.9.6 ile yeniden üretildi. GLB ve manifestler disktekilerle bayt bayt aynı çıktı. Son manifest SHA-256 değerleri:

- `assets/acik_su/manifest.json` — `5d4ef111f640d5a64fd04bff7e14cf4c4ef0121cdfe12942b2d824760777544c`
- `assets/havuz/manifest.json` — `824e72260a25bd0c04da8daa10fdfa8e54a3619c34255bb133604c6dff0c9193`

Windows'ta bayt eşitliği henüz doğrulanmadı. Görsel onay maddeleri 1 ve 2. bölümlerde. Yalnız ürün dosyalarını karşılaştıran şu iki komut macOS'ta `denetim: aynı` sonucunu verdi. Mimar Windows'ta aynı komutları kullanabilir.

```powershell
python -IB viz/arac/model-uret/uret.py --yalniz-urun --denetle
python -IB viz/arac/model-uret/havuz.py --denetle
```

K35 uyarınca test yazılmadı, değiştirilmedi ve çalıştırılmadı.

## Devam turu (Gemini)

Bu turda komut çalıştırılmadan yalnız `viz/proje/betikler/*.gd` ve `viz/proje/golgelendiriciler/` dosyaları (komşu eklenti, sahne, senaryo ve manifest dosyalarıyla çapraz denetlenerek) gözden geçirildi. Yarım kalmış düzenleme, tanımsız değişken/işlev, eksik `#include` ya da betik–gölgelendirici arasında uyuşmayan uniform adı bulunmadı; aşağıda saptanan mantık, tür ve kademe tutarlılığı kusurları düzeltildi:

- **`viz/proje/betikler/ana.gd`:**
  - `_ready()` içinde `_ortami_hazirla()` çağrısı `su.kur(a2, kademe)` öncesinde kaldığı için başlangıçtaki `_ortam_uygula({})` adımında `su.optik()` erken dönüyordu; `su.kur()` öne alındı.
  - `_ortam_uygula()` ve `_su_alti_guncelle()` içinde A2 eklentisinden `PackedFloat64Array` olarak gelen `ortam_isigi`, `b_sonsuz`, `beta_b`, `beta_d` alanları `: Array` yerine `su._v3()` ile okunarak tür uyumsuzluğu riski ve kare başı dönüştürme kaldırıldı; renk ölçeklemede alfa bileşeninin bozulmaması sağlandı.
  - Sade kademede `env_alt.fog_density` değeri `_ortam_uygula()` içinde de başlatıldı ve `_su_alti_guncelle()` içinde `env_alt.fog_light_color` değerine tam kademedeki (`su_alti_son.gdshader`) ile aynı derinlik sönümü (`exp(-β_d · d · 0,6)`) uygulandı.
- **`viz/proje/betikler/su.gd`:**
  - `kur()` kademe değişiminde eski alt düğümleri `remove_child` ile ayırıp `transform` ve havuz taban sınırını sıfırlar.
  - `havuzu_ayarla()` ve `su_alaninda()` havuz tabanının dünya alt kotunu (`_havuz_taban_y`) kaydedip denetler; serbest kamera havuzun altına indiğinde su altı etkisi kapanır.
- **`viz/proje/betikler/varlik_yukleyici.gd`:**
  - `malzeme_uygula()` içinde `taban_rengi` eklentiden `PackedFloat64Array`, testten `Array` gelebildiği için `: Array` kısıtı kaldırıldı.
- **`viz/proje/golgelendiriciler/su_alti_son.gdshader`:**
  - `dunya.y > 0.0` koşulu, dalgalı yüzeyde (sahte A2 kaynağı, tam kademe) su altından görünen dalga tepelerinde de tetiklenip su içi yolu yanlış kısaltabiliyordu. Yerel yüzey kotu (`INV_VIEW_MATRIX[3].y + kamera_derinligi`) ve ters-Z yakın kırpma düzlemi mesafesi (`yakin_yol`) hesaplanarak geometri kırpması yalnız yakın kırpma kesimiyle sınırlandı.
- **`viz/proje/golgelendiriciler/su_ust_tam.gdshader`, `su_alt.gdshader`, `su_ust_sade.gdshader`:**
  - `su_ust_tam.gdshader` içinde kırılma ekran ofsetinin işareti içe bakan normale göre düzeltildi (`vec2(-1.0, 1.0)`).
  - Üç su gölgelendiricisinde Fresnel ve gökyüzü/güneş hesabındaki `pow(0.0, y)` tanımsız davranış riskleri (Metal/D3D12) açık çarpım ve alt sınırla giderildi.

**Doğrulanmayanlar:**
- Bu turda komut çalıştırılmadığı için GDScript sözdizimi (`--check-only`), gölgelendirici derlemesi (Metal/D3D12), GPU çizimi, kare süresi, `varlik_godot` ve görsel sonuçlar **doğrulanmadı**.
- `viz/arac/`, `assets/`, `scenarios/` ve `viz/test/` dosyalarına dokunulmadı; 1 ve 2. hedeflerin görsel onayı önceki bölümdeki komutlarla mimar ve kullanıcı denetimi bekler.

## Derleme düzeltmesi (Gemini)

- `viz/proje/betikler/ana.gd` içinde tipsiz `su` üzerinden yapılan beş `su._v3(...)` çağrısına (`amb`, `bs`, `bb`, `bd`, `bs`) açık `Vector3`, `kamera.near` kullanan `oran` bildirimine açık `float` tipi verildi; bu değişkenlerin sonraki tüm kullanımları `Vector3` (`x/y/z` erişimleri ve `set_shader_parameter`) ile uyumlu doğrulandı.
- `viz/proje/betikler/` altındaki yedi `.gd` dosyasının tamamında benzer Variant/`null` çıkarımlı `:=` bildirimleri tarandı; ek olarak `viz/proje/betikler/varlik_yukleyici.gd` içinde `null` dalı içeren `taban` bildirimine açık `MeshInstance3D` tipi verildi.
- Komut çalıştırılmadığı için Godot `--check-only` derleme sonucu bu turda doğrulanmadı.
