# W5-viz-astra: 3B görünümün iyileştirilmesi

Kaynak: karar günlüğü K35, K30. Yazan: `gpt-6.2-astra` (Codex). İnceleyen: mimar (Claude). Sınıf: emniyet dışı dilim.

Kullanıcının kayıtlı geri bildirimi (K30): "ne denizaltı ne de deniz düzgün görünüyor". Daha önceki görsel dilim (`docs/gorevler/W5-viz-gorsel.md`, `docs/olcumler/W5-viz-gorsel.md`) yapıldı; kullanıcı sonucu henüz onaylamadı. Önce `AGENTS.md`, `viz/BENIOKU.md`, `docs/mimari/07-gorsellestirme.md`, A2 ve A7 sözleşmelerini ve o iki belgeyi (ekran görüntüleri `docs/olcumler/W5-viz-gorsel-ekran/` altındadır; bakabilirsin) oku.

## Bağlayıcı kurallar

- **Test yok (K35):** yeni test yazma, var olan testi değiştirme ve test koşturma yok. Yalnız derleme ya da dosya üretimi denetimi yapabilirsin. Ağ erişimin yoktur; bir şey indirmen gerekiyorsa indirme, rapora yaz.
- **Dokunulabilen:** `viz/`, `assets/`; varlık kümesi değişirse yalnız ilgili `scenarios/*.toml` dosyalarındaki `manifest_ozeti` satırları; rapor `docs/gorevler/inceleme/W5-viz-astra-rapor.md`. `viz/test/` değişmez.
- **Dokunulmayan:** `core/`, `sim/`, `protocol/`, `firmware/`, `web/`, `tests/`, `docs/sozlesmeler/`, `docs/mimari/`, `docs/research/`.
- **Kapsam dışı:** kamera sensörü hattı ve algılama; torpido fırlatma görseli, silah, hedefleme ya da nişan arayüzü.
- Görselleştirici fizik yapmaz; sim'de olmayan bir şeyi (dalga, akıntı) sim verisi gibi göstermez (W5-K61: dalgalı geometri yalnız sahte A2 kaynağında; sim'de yüzey düzdür). Uydurma ölçüm ya da performans rakamı yazılmaz.
- Hedef bilgisayar düşük donanımlıdır (8 GB bellek, dahili ekran kartı; K16): `sade` kademe ucuz kalır; ağır etkiler yalnız `tam` kademededir.
- Varlıklar `viz/arac/model-uret/uret.py` ile üretilir; yeni dış model, doku ya da lisanslı dosya eklenmez. Üretim değişirse manifest özetleri tutarlı kalır.
- Commit, push, dal değiştirme yok.

## Hedefler (sırayla)

1. **Araç görünümü:** İDA-0'ın gövdesi bir hibrit insansız su üstü/su altı aracı olarak okunmalı (gövde biçimi, iticiler, kaldırma ve ağırlık oranları, malzemeler, ölçek). Fiziksel boyutlar araç tanımıyla (`scenarios/ida0.toml`, A7 manifesti) tutarlı kalır.
2. **Deniz ve su altı görünümü:** açık deniz (`gorev-acik-su-3b`) ve havuz (`gorev-havuz-3b`) senaryolarında su yüzeyi, su altı rengi ve derinlik hissi, taban, gökyüzü ve aydınlatma; kamera su yüzeyinden geçerken kabul edilebilir geçiş. Senaryonun `ortam.su_optigi` ve `ortam.isik` değerleri aynen kullanılır (görsel varsayılan kuralı: `viz/BENIOKU.md`).
3. **AB-250:** `assets/acik_su/manifest.json`'da `deniz_tabani` için A7-K56 `taban_derinligi_m` alanı (üreticiyle birlikte).
4. Zaman kalırsa **AB-253:** `uret.py` çıktısının platformdan bağımsız olması.

## Rapor

Her hedef için ne değişti (dosya), hangi denetim gerçekten koşturuldu ve sonucu, görsel olarak doğrulanmayanlar (ekran görüntüsü alamıyorsan açıkça yaz), kullanıcının bakarak onaylaması gerekenler ve bunun için çalıştırılacak komut.
