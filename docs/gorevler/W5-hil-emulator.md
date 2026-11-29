# W5-hil-emulator — bağlantı emülatörü, ilk dilim

- Yazan: mimar oturumu (K35, K37). İnceleyen: sol (borç). Sınıf: **emniyet zincirine dokunur** (A1-K129, A3-K101); bağımsız kabul testi olmadan `main`'e birleştirilmez (K20).
- Testler durduğu sürece yalnız derlenir (K35).
- Dayanak: A1-K59, K129; A3-K101, K102; A5 §3.11, K74, Ek D.4, D.5; `docs/mimari/06-protokol-ve-hil.md` §2.11 (taslak; sözleşme geçerlidir: A1'de `IDA_GCS_IN` yoktur, emülatör panel komutlarının yolundadır).

## Değişmez kural

Etkin profil **L0** ise (varsayılan) emülatör kurulmaz; komut ve yayın yolu bugünküyle aynıdır.

## Kapsam

- `tasima = datagram`. Yön başına: `gecikme_taban_ns`, `titresim_ns`, `bant_genisligi`, `kuyruk_siniri`, `kayip_modeli` = `yok` / `bernoulli` / `gilbert_elliott`. Sim zamanıyla sürülür; rastgelelik A5 Ek D.4 ve D.5 (`baglanti/<profil>/<yukari|asagi>/{cerceve,gecis}`).
- Yukarı yön: **yalnız panelin `yer_istasyonu/komut` komutları** (A1-K59). Sanal emniyet girdileri (acil durdurma, fiş, pim) fiziksel girdidir; emülatörden **hiçbir zaman** geçmez. Laboratuvar komutları (A1-K19) geçmez.
- Aşağı yön: `kart/durum` örnekleri emülatörden geçip `yer_istasyonu/durum` olarak yayınlanır.
- Sayaçlar: `baglanti/durum.emulator[]`, `d_asagi_ort_ns`, `sayac/gercek_zaman.bayat_yetki`.

## Başlamadan reddedilenler (sessiz atlama yok)

L0 dışı profilde: `tasima = stream`; `bayt_bozma_orani` > 0; `hava_paketi`; senaryonun kendi yer istasyonu komutu (`gcs_komutu`, güdümlü hedef) ya da görevi (bunlar henüz emülatöre yönlendirilmiyor). `baglanti` ve `protokol` olayları bugünkü gibi reddedilir.

## Emniyet kararları

1. **Kabul denetimleri değişmez** (canlı çalıştırma, `run_id`, revizyon, kısıtlama hâkim). Emülatöre yalnız kabul edilen komut girer.
2. **Daraltıcı komutta emniyet revizyonu kabul edildiği sınırda artar** (A3-K101 son cümle), bağlantı komutu kaybetse bile. Teslimde ikinci kez artmaz. Bunun için köprüde "revizyonu say" ve "sayılmış daraltıcıyı gönder" yolu eklenir.
3. **Genişletici komut kabul edildiği revizyona bağlıdır** (A3-K101 (a)): emülatörden çıkarken revizyon farklıysa **ya da henüz işlenmemiş bir daraltıcı artışı varsa** atılır; karta gitmez; `bayat_yetki` olayı ve sayacı. Köprünün A1-K129 denetimi ayrıca sürer.
4. Teslim yalnız ilerleyen sınırda, `sinir_isle`'den sonra yapılır (o sınırın kısıtlayanları önce işlenmiş olur). Duraklatmada sim zamanı durur, teslim olmaz.
5. Kabul anında A1 oturumu koşmuyorsa bugünkü doğrudan yol kullanılır (`oturum_yok`). Teslim anında çalıştırma canlı değilse komut atılır (`oturum_yok`). Çalıştırma biterken bekleyen komut sonuçsuz kalmaz.
6. Bekleyen komut belleği sınırlıdır (256). Daraltıcılar için ek pay vardır (64). Sınır aşılırsa komut `kuyruk_tasti` ile atılır; emülatör hiçbir komutu atlanarak karta gönderilmez (A3-K101).
7. Emülatörde kaybolan komut yeniden gönderilmez (A3-K102).

## Yapılmayanlar (açık iş)

`stream` taşıması, bayt bozma, hava paketi, kesinti ve profil değiştirme olayları, telsiz marjı, senaryo komutları ve görev yüklemenin emülatörden geçirilmesi, A6 `yer_istasyonu/emulator` kanalı.

## Kabul testi yazarı için

L0'da çıktı ve A1 akışı bu dilimden önceki sürümle aynı; A5 D.6 vektörleri; genişletici beklerken acil durdurma ya da daraltıcı → karta gitmez; daraltıcı kaybolsa da revizyon artar; sanal acil durdurma %100 kayıplı profilde de aynı sınırda uygulanır; kuyruk sınırı; duraklatmada teslim yok; **kaybolan bir daraltıcıdan sonra yeni revizyonla kabul edilen genişletici** (sözleşmeye göre teslim edilir: kayıp komut yeniden gönderilmez, kart daraltıcıyı hiç görmemiştir; panelin `emulator_dusurdu` aşamasını görünür kıldığı doğrulanmalı); köprü kuyruğu doluyken daraltıcının beklememesi.

## Yazım durumu (2026-11-29)

Kapsam yazıldı. macOS tam PC derlemesi 0 hata, 0 derleyici uyarısı; Windows doğrulanmadı. Test koşulmadı; hiçbir L1/L2 senaryosu çalıştırılmadı. `L0` yolunun değişmediği yalnız kod okunarak denetlendi.
