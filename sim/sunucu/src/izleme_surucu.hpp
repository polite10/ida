// A3 §4.13: yalnız dünyanın çalıştırma bekleme noktalarında çağrılan A6 oynatıcı.
#pragma once

#include "a3_baglanti.hpp"
#include "ida/a3/katalog.hpp"
#include "ida/a3/kaynak.hpp"
#include "ida/kayit/okuyucu.hpp"
#include "kayit_uclari.hpp"

#include <chrono>
#include <deque>
#include <map>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace ida::sunucu {

bool izleme_gecerli(a3::CalistirmaDurumu durum, a3::KomutTuru tur) noexcept;
std::optional<a3::AlimSonucu> izleme_canli_reddi(a3::CalistirmaDurumu durum, a3::KomutTuru tur);
std::optional<a3::AlimSonucu> izleme_giris_reddi(const a3::AnlikDurum& durum, a3::KomutTuru tur, bool bekliyor);
const char* izleme_komut_adi(a3::KomutTuru tur) noexcept;

class IzlemeBeklemesi {
public:
    explicit IzlemeBeklemesi(A3Alici& alici);
    ~IzlemeBeklemesi();
    IzlemeBeklemesi(const IzlemeBeklemesi&) = delete;
    IzlemeBeklemesi& operator=(const IzlemeBeklemesi&) = delete;

private:
    A3Alici& alici_;
};

class IzlemeSurucu {
public:
    struct Dunya {
        a3::CalistirmaDurumu& durum;
        bool& run_var;
        std::uint64_t& rev;
        AnlikPod& anlik;
        A3Alici& alici;
        a3::Yayinci& yayin;
        std::uint32_t son_komut_no;
        float canli_hiz;
        // Dünyanın şimdiki A1 oturum kodu (`calistirma/durum.a1_oturum`; 255: uygulanamaz). İzlemeden dönüşte
        // aynı değer yeniden yazılır (Neon-3 K-4).
        std::uint8_t a1_oturum = 255;
    };

    bool etkin() const noexcept { return okuyucu_ != nullptr; }
    // Bir `izleme/ara` taraması sürüyor: bekleme döngüsü dilimler arasında uyumaz.
    bool arama_suruyor() const noexcept { return arama_.has_value(); }
    void komut(const a3::Komut& k, KayitUclari& kayitlar, Dunya dunya, bool uygulanabilir);
    void ilerlet(Dunya dunya);

private:
    using Saat = std::chrono::steady_clock;
    struct OzetKaresi {
        std::int64_t t = 0;
        std::uint32_t sira = 0;
        std::vector<std::uint8_t> yuk;
    };
    // Sürmekte olan `izleme/ara` (Neon-3 Ö-8): tarama dünyanın bekleme turlarına dilimlenir; komutun sonucu
    // tarama bitince verilir.
    struct Arama {
        a3::Komut komut;
        std::int64_t hedef = 0;
        std::int64_t okunan_konum = 0;
        std::map<std::pair<std::uint16_t, std::uint64_t>, OzetKaresi> ozet;
    };

    void basa_sar();
    void sonraki();
    void durum_yaz(Dunya dunya);
    void konum_olayi(Dunya dunya, std::string_view islem, const a3::Komut* k = nullptr);
    void uyari(Dunya dunya, std::string_view kod, std::string_view ileti);
    void sonuc(Dunya dunya, const a3::Komut& k, std::string_view kod = {}, std::string_view ileti = {});
    void gecis(Dunya dunya, a3::CalistirmaDurumu eski, const a3::Komut& k);
    void bekleyen_sonuclari_dene(Dunya dunya);
    void saati_kur();
    void arama_basla(Dunya dunya, const a3::Komut& k);
    void arama_ilerlet(Dunya dunya);
    void arama_bitir(Dunya dunya);
    void arama_iptal(Dunya dunya, std::string_view neden);
    void kayit_durumu_oku(const kayit::Ileti& ileti);
    void sonu_bildir(Dunya dunya);
    const a3::KanalTanimi* ortak_kanal(Dunya dunya, const kayit::Ileti& ileti);

    std::unique_ptr<kayit::Okuyucu> okuyucu_;
    std::unique_ptr<KayitUclari::IzlenenKayit> izlenen_;   // oynatılan kaydın silinmesini engeller (Ö-6)
    std::optional<kayit::Ileti> siradaki_;
    std::optional<Arama> arama_;
    // Sol akşam-1201 #8: halka doluyken (bekleme süresi dolduğu için) yayımlanamayan nihai komut sonuçları. Sonuç
    // atılmaz: her bekleme turunda (`ilerlet`) beklemesiz yeniden denenir; sıra korunur (bekleyen varken yeni sonuç
    // da arkasına girer). Her girdi kabul edilmiş bir komuta aittir (A3 kuyruk sınırlarıyla sınırlı).
    struct BekleyenSonuc {
        a3::KomutSonucuGirdisi s;   // `hata_kodu` ve `sonuc_ayrinti_json` denemeden önce aşağıdaki dizgilere bağlanır
        std::string hata_kodu;
        std::string ayrinti;
    };
    std::deque<BekleyenSonuc> bekleyen_sonuclar_;
    std::vector<const kayit::KanalTanimi*> surum_uyarilan_;   // sürümü uyuşmayan, uyarısı verilen kanallar (K-4)
    AnlikPod onceki_{};
    std::uint8_t onceki_a1_oturum_ = 255;
    std::string run_id_;
    std::int64_t konum_ = 0;
    std::int64_t son_ = 0;
    std::int64_t bas_konum_ = 0;
    Saat::time_point bas_zaman_{};
    Saat::time_point son_durum_yayini_{};
    double hiz_ = 1.0;
    bool oynuyor_ = false;
    bool kayit_sonu_bildirildi_ = false;
    bool okuma_hatasi_bildirildi_ = false;
    std::uint8_t kademe_ = 0;
    std::uint8_t guvence_ = 0;
    std::uint64_t kayit_adimi_ = 0;
    bool kayit_gecerli_ = true;
    bool kayit_rt_kacirdi_ = false;
    std::uint32_t kayit_gecerlilik_nedenleri_ = 0;
};

}  // namespace ida::sunucu
