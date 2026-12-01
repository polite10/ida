// A3 §4.13: yalnız dünyanın çalıştırma bekleme noktalarında çağrılan A6 oynatıcı.
#pragma once

#include "a3_baglanti.hpp"
#include "ida/a3/kaynak.hpp"
#include "ida/kayit/okuyucu.hpp"

#include <chrono>
#include <optional>
#include <string>
#include <string_view>

namespace ida::sunucu {

class KayitUclari;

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
    };

    bool etkin() const noexcept { return okuyucu_ != nullptr; }
    void komut(const a3::Komut& k, const KayitUclari& kayitlar, Dunya dunya, bool uygulanabilir);
    void ilerlet(Dunya dunya);

private:
    using Saat = std::chrono::steady_clock;
    void basa_sar();
    void sonraki();
    void durum_yaz(Dunya dunya);
    void konum_olayi(Dunya dunya, std::string_view islem, const a3::Komut* k = nullptr);
    void uyari(Dunya dunya, std::string_view kod, std::string_view ileti);
    void sonuc(Dunya dunya, const a3::Komut& k, std::string_view kod = {}, std::string_view ileti = {});
    void gecis(Dunya dunya, a3::CalistirmaDurumu eski, const a3::Komut& k);
    void saati_kur();
    void kayda_git(Dunya dunya, std::int64_t hedef);
    void kayit_durumu_oku(const kayit::Ileti& ileti);
    void sonu_bildir(Dunya dunya);

    std::unique_ptr<kayit::Okuyucu> okuyucu_;
    std::optional<kayit::Ileti> siradaki_;
    AnlikPod onceki_{};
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
