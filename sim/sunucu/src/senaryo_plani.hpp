// Senaryo planı (W4-sim-senaryo): `ida_sim`'in yürüttüğü kurulum ve zaman çizelgesi. İki kaynak
// aynı biçime çevrilir: A5 senaryo dosyası (`plan_kur`; yalnız `DogrulanmisSenaryo`) ve
// yerleşik senaryolar (`yerlesik_plan`; z1, bos). Yürütme sim/sunucu'dadır (Calistirici).
//
// Bu dilimde yürütülen olay sınıfları (A5 Tablo 3.10-A): `emniyet_girdisi` (kalıcı atama),
// `gcs_komutu` (ARM, DISARM, SET_MODE), `sensor` (sensör kümesinin gövdeli türleri; durumlu
// üçü sensör kümesinde reddedilir), `aktuator/itki_carpani`, `aktuator/esc_sinyal_kaybi`,
// `guc/ic_direnc_artisi`, `guc/bara_kopmasi`. Tetik: `zaman_ns` ya da `kosul.buyukluk`
// (`derinlik`, `gorev_ogesi`). Diğer sınıflar başlamadan açık hatayla reddedilir. L0 dışı bağlantı
// profili yalnız `datagram` ve senaryonun kendi yer istasyonu komutu/görevi yokken yürütülür
// (W5-hil-emulator).
#pragma once

#include "ida/kopru/kopru.hpp"
#include "ida/senaryo/fizik_yukleyici.hpp"
#include "ida/senaryo/senaryo.hpp"
#include "ida/sensor/ariza.hpp"
#include "ida/sensor/ayarlar.hpp"
#include "ida/sunucu/sunucu.hpp"
#include "baglanti_emulatoru.hpp"

#include <array>
#include <cstdint>
#include <map>
#include <optional>
#include <string>
#include <utility>
#include <vector>

namespace ida::sunucu {

enum class Karsilastirma : std::uint8_t { buyuk, buyuk_esit, kucuk, kucuk_esit, esit };
enum class KosulBuyuklugu : std::uint8_t { derinlik, gorev_ogesi };

// A5-K63: `derinlik` yer gerçeği O_b derinliği (m), `gorev_ogesi` kartın telemetrideki etkin
// görev öğesi indisi; her fizik adımı sonunda değerlendirilir.
struct Kosul {
    KosulBuyuklugu buyukluk = KosulBuyuklugu::derinlik;
    Karsilastirma k = Karsilastirma::buyuk;
    double deger = 0.0;
    bool sagliyor(double olcum) const;
};

enum class PlanOlayTuru : std::uint8_t { emniyet, gcs, guided, sensor, itici, esc_kayip, guc_direnc, guc_bara };
enum class EmniyetGirdisi : std::uint8_t { acil_durdurma, fis, pim };

struct PlanOlayi {
    std::string kimlik;                    // olaylar[i].kimlik (yerleşikte üretilmiş ad)
    PlanOlayTuru tur = PlanOlayTuru::gcs;
    std::optional<std::int64_t> zaman_ns;  // ya zaman ya koşul (A5-K61)
    std::optional<Kosul> kosul;
    std::int64_t sure_ns = 0;              // geçici arızada; 0 süresiz
    // emniyet_girdisi
    EmniyetGirdisi girdi = EmniyetGirdisi::acil_durdurma;
    int tup = -1;                          // fis/pim: 0 = f1, 1 = f2
    bool deger = false;                    // true: basılı / takılı
    // gcs_komutu
    std::uint8_t komut = 0;                // IDAW_CMD_TYPE
    std::uint16_t arg = 0;
    // yerleşik GUIDED_SP (A5'te yok; yalnız yerleşik z1)
    kopru::GuidedHedef guided{};
    int guided_no = 0;
    // sensor
    sensor::SensorArizasi ariza{};
    // aktuator/itki_carpani
    std::uint8_t kanal_maskesi = 0;        // bit i: t(i+1)
    double carpan = 1.0;
};

// Kısıtlayan emniyet ataması mı (acil durdurma basılı, fiş çıkık, pim takılı; A5-K62, K63).
bool kisitlayan(const PlanOlayi& o);
// Emniyet alanının A5 anahtar yolu (ör. "emniyet_girdileri.pim.f1").
std::string emniyet_alani(const PlanOlayi& o);

// Senaryodaki hedef gövdesi (W7-atis-simulasyon: fizik çarpışma, A2 sahne ve A3 yayın).
struct HedefPlani {
    std::string ad;
    std::uint16_t kimlik = 0;
    std::string varlik;
    fizik::Vek3 konum{};
    fizik::Kuaterniyon yonelim{1.0, 0.0, 0.0, 0.0};
    fizik::HedefHareketTuru hareket_turu = fizik::HedefHareketTuru::sabit;
    fizik::Vek3 hiz_ned{};
    fizik::Vek3 genlik_ned{};
    double periyot_s = 0.0;
    double faz = 0.0;
    fizik::Vek3 kutu_min{-0.5, -0.25, -0.25};
    fizik::Vek3 kutu_maks{0.5, 0.25, 0.25};
};

struct Plan {
    bool dosyadan = false;
    Kip kip = Kip::sil;
    bool bariyer = false;                  // calistirma.kip = hil_bariyer (kip == hil; A1-K75)
    BaglantiAyari baglanti;                // etkin profil L0 dışıysa `etkin` (W5-hil-emulator)
    std::int64_t sure_ns = 0;
    std::uint64_t tohum = 1;
    // SIL hız ayarları (A5 §3.8): yerleşikte olabildiğince hızlı; dosyada senaryodan (CLI `--sil-hiz` öncelikli, W5-K38).
    double sil_hiz_carpani = 1.0;
    bool sil_azami_hiz = true;
    // Yalnız dosyada (yerleşikte koddaki İDA-0 kurulumu).
    std::optional<senaryo::FizikKurulumu> fizik;
    std::optional<sensor::SensorKumesiAyari> sensor;
    std::vector<std::pair<std::string, double>> parametreler;   // otopilot.parametreler (ad, değer)
    // Başlangıç emniyet durumu (A5-K86, K87).
    bool acil_durdurma = false;
    std::array<bool, 2> fis{false, false};
    std::array<bool, 2> pim{true, true};
    std::array<bool, 2> dolu{true, true};
    // Görev (A5-K55–K57).
    bool gorev_var = false;
    std::int64_t gorev_yukleme_ns = 0;
    std::vector<kopru::GorevOgesi> gorev;
    // Zaman çizelgesi; dizideki sıra dosyadaki sıradır (A5-K62).
    std::vector<PlanOlayi> olaylar;
    // Hedefler (A5 §3.10; W7-atis-simulasyon).
    std::vector<HedefPlani> hedefler;
    std::string davranis_ozeti;
    std::map<std::string, std::string> kaynak_ozetleri;
    std::vector<std::string> uyarilar;      // yürütme uyarıları (ör. SIL hız çarpanı uygulanmaz)
};

// Dosyadan plan. false: bu dilimde yürütülemeyen bir öğe var (hata: olay kimliği ve neden).
// `komut_sil_hizi` / `komut_sil_hizi_verildi`: komut satırındaki `--sil-hiz` geçersiz kılması
// (0 dahil; `komut_sil_hizi > 0` da verilmiş sayılır). Verilmişse senaryonun SIL hız alanlarının
// uygulanmama uyarısı gerçek durumu söyler (W5-K38).
bool plan_kur(const senaryo::DogrulanmisSenaryo& dz, const senaryo::DogrulamaRaporu& rapor, Plan& p,
              std::string& hata, double komut_sil_hizi = 0.0, bool komut_sil_hizi_verildi = false,
              const senaryo::DosyaKaynagi* kaynak = nullptr);

// Yerleşik senaryo (z1, bos) ve komut satırı atamaları (--acil, --acil-kalk).
Plan yerlesik_plan(const Ayar& a);

}  // namespace ida::sunucu
