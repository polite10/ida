# W7-atis-simulasyon — Hedef İmha Simülasyonu, Web Emniyet Paneli Ateşleme Kontrolü ve 3B Patlama Görselleştirmesi

Tarih: 2026-12-13. Dal: `is/w7-atis-simulasyon` (taban `origin/main` @ `5b0e4bb`).
Çalışma düzeni: Mimar koordinatör + üç ayrık uzman uygulayıcı (`ida-sim-uygulayici`, `ida-web-uygulayici`, `ida-viz-uygulayici`) + bağımsız doğrulama ve inceleme (`ida-inceleyici-dogrulayici`).

## 1. Amaç ve Kapsam

Uygulamanın mevcut mimarisini, sözleşmelerini (A1–A7), `core/`, `firmware/` ve `protocol/` katmanlarını bozmadan:

1. **Simülatörde hedefler ve torpido imha fiziği (`sim/`):**
   - Senaryodaki `[hedefler.<ad>]` girdilerinin fizik dünyasına, A2 3B sahnesine ve A3 `fizik/durum` akışına bağlanması.
   - Çekirdeğin mevcut emniyet zincirinden geçen onaylı `FIRE` olayı uygulandığında aracın kütle durumunun (`kutle_durumu`) anında güncellenmesi, geri tepme darbesinin uygulanması ve torpidonun ayrı bir dinamik gövde olarak fırlatılması.
   - Torpidonun su altı hareketi ve hedef gövdesiyle sürekli (tünellemesiz) çarpışma / isabet tespiti; isabet anında hedefin imha edilmesi ve A2 (`isabet`, `govde_oldu(isabet)`) ile A3 (`fizik/durum`, `olay` kod 22 `uyari` `kod="hedef_imha"`) bildirimlerinin yayınlanması.
   - Uzun canlı oturumlarda (`--a3-surekli`) `T_hb_fc` (2500 ms) zaman aşımını önlemek için 1 Hz yer istasyonu kalp atışının (`kCmdHeartbeat`) sürmesi.
   - Hemen denenebilecek iki örnek hedef-imha senaryosu (`scenarios/atis-hedef-sil.toml` ve `scenarios/atis-hedef-hil.toml`).

2. **Web Emniyet panelinden ateşleme kontrolü (`web/`):**
   - Mevcut etkileşimli Emniyet / Girdiler panelinin (`web/src/paneller/emniyet.ts`) genel yapısını ve iki adımlı onay jetonu (`onay_jetonu` + `beklenen_emniyet_rev`) güvenlik modelini koruyarak genişletilmesi.
   - `atis/durum` (emniyet zinciri `SAFE → ARMED → PERMIT_OPEN → FIRE_PENDING`, engel maskesi, tüp `f1`/`f2` doluluk ve izin durumu) görünümü ve tüp seçmeli `FC_ARM` (2 adımlı), `FC_FIRE` (2 adımlı), `FC_ABORT` (1 adımlı daraltıcı), `FC_DISARM` (1 adımlı daraltıcı), `FC_RESET` (2 adımlı) kontrollerinin eklenmesi.
   - Canlı hedefler (konum, araca mesafe, kerteriz, `AKTİF` / `İMHA EDİLDİ`) ve uçuşta olan torpido durumunun panelde gösterilmesi; `harita.ts` üzerinde uçan torpidoların (`tur === 1`) ve imha edilen hedeflerin anlık yansıtılması.
   - `web/arac/sahte-a3` geliştirme sunucusunda `fc_arm`/`fc_fire`/`fc_abort`/`fc_disarm` akışının ve sahte torpido/hedef isabetinin taklit edilmesi.

3. **3B Görselleştiricide hedef, torpido uçuşu ve su altı patlama efekti (`viz/`):**
   - `viz/a2` ve `viz/eklenti` (GDExtension) içinde şu an yutulan `SahneOlayiTuru::isabet` olayının operatör saati (`t_op`) ile eşzamanlı olarak `isabet(torpido, hedef, konum, normal, bagil_hiz)` Godot sinyaline bağlanması.
   - Godot sahnesinde (`viz/proje/betikler/patlama.gd`, `ana.gd`) isabet anında su altı patlama flaşı/ateş topu, genişleyen şok dalgası kabuğu, yükselen kabarcık bulutu ve batan enkaz parçaları ile hedefin imhasının görselleştirilmesi; uçan torpidonun su altı kabarcık izi; sade ve tam kalite kademeleriyle uyum.

## 2. Ortak Arayüz ve Sözleşme Sabitleri

- **Değiştirilmeyenler:** `core/`, `firmware/`, `protocol/`, `docs/sozlesmeler/sema/a3-kanallar.json`, `assets/*/manifest.json` (mevcut `acik_su` kümesindeki `hedef_samandira` ve `torpido_ida0` varlıkları kullanılacak).
- **A1/A4 Atış Akışı (mevcut çekirdek):**
  1. Önkoşullar: araç `ARM`, kip `GUIDED`, kestirim `OK`, `acil_durdurma = serbest`, seçilen tüpte `silahlandirma_fisi = takili` ve `emniyet_pimi = cikarilmis`, tüp `dolu`, 1 Hz GCS `HEARTBEAT`.
  2. `POST /api/v1/yer_istasyonu/komut` → `fc_arm` (`{ tube: 0 | 1 }`, 2 adımlı onay jetonu) → `SAFE → ARMED`.
  3. `POST /api/v1/yer_istasyonu/komut` → `fc_fire` (`{ tube: 0 | 1 }`, 2 adımlı onay jetonu) → çekirdek `SAFETY_OPEN` → sim izin açar → çekirdek `PERMIT_OPEN` geri okumasıyla `FIRE` üretir → sim tüpü boşaltır, torpidoyu fırlatır, araç kütle durumunu günceller → çekirdek `LOADED = 0` geri okumasıyla `ASSESS → SAFE`.
  4. İptal: `fc_abort` (`{}`) ve `fc_disarm` (`{}`) tek adımlı daraltıcı komutlardır.
- **A2 Olay Sırası (Adım Sınırı `b`, `adim_siniri`'nden önce):**
  - Fırlatma: `kutle_durumu(b, arac_id, yeni_tupler)` → `sureklilik_kir(b, arac_id)` → `govde_dogdu(b, torpido_kayit, kaynak_tup)` → `adim_siniri(b, anlar)`.
  - İsabet/İmha: `isabet(b, torpido_id, hedef_id, nokta_n, normal_n, bagil_hiz_n)` → `govde_oldu(b, torpido_id, OlumNedeni::isabet)` → `govde_oldu(b, hedef_id, OlumNedeni::isabet)` → `adim_siniri(b, kalan_anlar)`.
- **A3 Bildirimleri (mevcut 1.0 şemasına tam uyumlu):**
  - `fizik/durum` `govdeler[]`: araç (`tur=0`, güncel `kutle_durumu`), uçuşta olan torpidolar (`tur=1`, `kutle_durumu=255`), imha edilmemiş hedefler (`tur=2`, `kutle_durumu=255`, `govde_id = hedef.kimlik` veya sunucu kimliği; web eşlemesi için `hedef.kimlik` ile `govde_id` tutarlı olacak: `hedef` için A3'te `govde_id = senaryo_kimligi`, araç için `govde_id = 0`, torpidolar için `govde_id = 10000 + sira` veya benzersiz kimlik).
  - `olay` kanalı kod `22` (`uyari`, `olay_uyari` şeması `{ kod, ileti }`):
    - Torpido fırlatıldığında: `kod: "torpido_firlatildi"`, `ileti: "Tüp f1 (veya f2) ateşlendi; torpido #..."`
    - Hedef vurulduğunda: `kod: "hedef_imha"`, `ileti: "Hedef <ad> (kimlik=<k>) torpido isabetiyle imha edildi [N=..., E=..., D=... m]"`
    - Torpido isabetsiz sonlandığında: `kod: "torpido_sonlandi"`, `ileti: "Torpido #... isabet etmeden sonlandı (neden=...)"`

## 3. Dosya Sınırları (Çakışmasız Paralel Çalışma)

| Uzman Agent | Sahip Olduğu Dosyalar |
|---|---|
| `ida-sim-uygulayici` | `sim/fizik/**`, `sim/sunucu/**`, `scenarios/atis-hedef-*.toml` |
| `ida-web-uygulayici` | `web/**` (`web/src/paneller/atis.ts` salt-gösterim olarak korunur) |
| `ida-viz-uygulayici` | `viz/a2/**`, `viz/eklenti/**`, `viz/proje/**` |
| `ida-inceleyici-dogrulayici` | Salt okunur inceleme, derleme ve canlı doğrulama |
