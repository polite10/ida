#pragma once

#include "ida/kopru/kopru.hpp"

#include <array>
#include <cstdint>
#include <optional>
#include <string_view>
#include <variant>

namespace ida::sunucu::a3b {

class JsonYaz;
struct YiKarsilik;

struct ParametreAdimi {
    std::uint16_t id = 0;
    std::uint8_t tip = 0;
    std::uint32_t bitler = 0;
};

struct BilesikIstek {
    using Gorev = std::array<kopru::GorevOgesi, 128>;
    using Parametreler = std::array<ParametreAdimi, 997>;
    // İstekle birlikte taşınan sabit sığalı depo. Etkin dizinin yalnız ilk `adet` öğesi kullanılır.
    std::variant<Gorev, Parametreler> ogeler;
    std::uint16_t adet = 0;
    bool kaydet = false;

    bool gorev_mi() const { return std::holds_alternative<Gorev>(ogeler); }
};

bool bilesik_coz(std::string_view json, BilesikIstek& istek, bool gorev, bool kaydet);
bool manual_coz(std::string_view json, std::array<float, 6>& eksenler);

struct BilesikSonuc {
    std::uint32_t komut_no = 0, istemci_id = 0;
    const char* ad = "";
    kopru::KomutSonucu kart;
    std::optional<std::uint16_t> basarisiz_adim;
};

inline constexpr std::uint16_t kLinkDropped = 128u, kLinkSessionEnd = 129u;
void bilesik_yanit_yaz(const BilesikSonuc& sonuc, JsonYaz& olay);

// Dünya iş parçacığı: aynı anda bir bileşik komut ve onun bir A1 adımı yoldadır.
// Parametre dizisi: DISCARD (0), SET (1..adet), COMMIT ve isteğe bağlı SAVE.
class BilesikKomut {
public:
    bool etkin() const { return etkin_; }
    bool gorev_yukluyor() const { return etkin_ && istek_.gorev_mi(); }
    void baslat(const BilesikIstek& istek, const char* ad, std::uint32_t komut_no,
                std::uint32_t istemci_id, std::uint16_t sess);
    bool siradaki(YiKarsilik& y);
    void iletildi(std::uint32_t cmd_id) { cmd_id_ = cmd_id; }
    void dustu(std::uint16_t neden) { yerel_ret_ = neden; }
    std::uint32_t komut_no() const { return komut_no_; }
    // K-1 (A3-K102): `yer_istasyonu_komutu` `oturum_yok` aşaması zincir başına bir kez bildirilir. Bildirilmediyse
    // işaretler ve true döner (çağıran olayı yayınlar); zaten bildirilmişse false.
    bool oturum_yok_isaretle()
    {
        const bool yeni = !oturum_yok_;
        oturum_yok_ = true;
        return yeni;
    }
    std::uint32_t istemci_id() const { return istemci_id_; }
    std::uint16_t sess() const { return sess_; }
    std::optional<BilesikSonuc> sonuc_al(const kopru::Kopru& k, bool kapanis);

private:
    std::uint16_t son_adim() const;

    BilesikIstek istek_;
    const char* ad_ = "";
    std::uint32_t komut_no_ = 0, istemci_id_ = 0, cmd_id_ = 0;
    std::uint16_t sess_ = 0, adim_ = 0, yerel_ret_ = 0;
    bool etkin_ = false, yolda_ = false, oturum_yok_ = false;
};

}  // namespace ida::sunucu::a3b
