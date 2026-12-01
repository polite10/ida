# W5-hil-emulator-2: bağlantı emülatörünün kalan parçaları (AB-267), ikinci dilim

- Kaynak: kullanıcı, 2026-12-01 ("bütün adımları tamamlamış ol"; teslim 16:00). Birinci dilim: `docs/gorevler/W5-hil-emulator.md` (Değişmez kural ve yedi Emniyet kararı bu dilimde de AYNEN geçerlidir).
- Yazan: Sol (`gpt-6.2-sol`). İnceleyen: Claude tarafı. Sınıf: **emniyet zincirine dokunur** (A1-K129, A3-K101). Ayrı dalda yazılır (`is/w5-emulator-kalan`); inceleme geçmeden PR 62'ye alınmaz, bağımsız kabul testi olmadan `main`'e girmez (K20).
- Dayanak: A1-K59, K129; A3-K101, K102; A5 §3.11, K74, Ek D.4, D.5; A6 §3.3 (`yer_istasyonu/emulator`).

## Kapsam (yalnız kayıp ve gecikme EKLEYEN parçalar)

1. `bayt_bozma_orani` > 0: bozulan çerçeve alıcıda CRC ile düşer; modeli "çerçeve düşer" olarak uygula (bozuk çerçeveyi karta TESLİM ETME). Rastgelelik A5 Ek D.4/D.5 akışlarından.
2. `hava_paketi`: paketleme gecikmesi ve paket kaybında içindeki bütün çerçevelerin düşmesi.
3. Kesinti ve profil değiştirme olayları (senaryo `baglanti` sınıfı olaylarından yalnız bu ikisi): kesinti süresince iki yönde teslim yok; profil değişimi bir sonraki sınırda etkin. Öteki `baglanti` ve bütün `protokol` olayları bugünkü gibi başlamadan reddedilir.
4. A6 `yer_istasyonu/emulator` kanalı (A3-K101 (a)'nın kayıt kararı): her komut için giriş, çıkış/düşme ve nedeni.
5. `sim/sunucu/BENIOKU.md` "Bağlantı emülatörü" bölümü ve başlamadan reddedilenler listesi güncellenir.

## Bu dilimde YAZILMAYANLAR

`tasima = stream`, telsiz marjı, senaryonun kendi yer istasyonu komutlarının emülatörden geçirilmesi: sıra ve teslim anlamını değiştirir; başlamadan ret sürer.

## Sınır (bağlayıcı)

- Emülatör hiçbir koşulda bir komutu ÜRETMEZ, çoğaltmaz, sırasını öne almaz ya da reddedilmesi gereken bir komutu teslim etmez; bu dilimin her parçası yalnız düşürür ya da geciktirir.
- Sanal emniyet girdileri (acil durdurma, fiş, pim) ve laboratuvar komutları emülatörden GEÇMEZ; daraltıcı komutta emniyet revizyonu kabul edildiği sınırda artar (kaybolsa da); genişletici, revizyon değiştiyse atılır. Bu yolların koduna dokunma; yeni parçalar onların ÖNÜNE geçemez.
- L0 profilinde emülatör kurulmaz; L0 çıktısı bayt bayt aynı kalır (`scenarios/z1.toml --sil-hiz 0 --csv` önce/sonra `cmp`).
- `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `docs/sozlesmeler/`, `sim/kopru/`, `sim/fizik/`, `sim/kayit/` (kanal kataloğu zaten tanımlıysa yalnız üretici çağrısı), `sim/sunucu/src/bilesik_komut.*`, `kayit_uclari.*`, `izleme_surucu.*`, `ariza_dagitici.*` değişmez. Yeni mantık `baglanti_emulatoru.{hpp,cpp}` içinde; `sunucu.cpp` ve `senaryo_plani.cpp`'de yalnız dar çağrı noktaları.
- Dünya döngüsünde bellek ayırma ve kilit yok.

## Kurallar

Test yok (K35); yalnız derleme ve yukarıdaki `cmp`. C++20, MSVC `/W4` ve Clang uyarısız. `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/` yazılmaz. Commit yok, ağ yok.

## Rapor

`docs/gorevler/inceleme/W5-hil-emulator-2-rapor.md`: parça başına durum, emniyet kararlarının her birinin neden bozulmadığı (kod satırlarıyla), `cmp` sonucu, doğrulanamayanlar.
