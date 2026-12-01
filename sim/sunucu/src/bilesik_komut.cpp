#include "bilesik_komut.hpp"

#include "a3_baglanti.hpp"
#include "ida/port.h"

#include <nlohmann/json.hpp>

#include <bit>
#include <cmath>
#include <limits>
#include <utility>

namespace ida::sunucu::a3b {
namespace {

using nlohmann::json;

double sayi(const json& j)
{
    return j.is_number() ? j.get<double>() : std::numeric_limits<double>::quiet_NaN();
}

template <typename T>
bool sayi_coz(const json& j, T& cikti, double alt, double ust)
{
    const double deger = sayi(j);
    if (!(alt <= deger && deger <= ust)) {
        return false;
    }
    if constexpr (std::numeric_limits<T>::is_integer) {
        if (std::trunc(deger) != deger) {
            return false;
        }
    }
    cikti = static_cast<T>(deger);
    return true;
}

template <std::size_t N>
bool dizi_coz(const json& j, std::array<float, N>& cikti, double sinir)
{
    if (!j.is_array() || j.size() != N) {
        return false;
    }
    for (std::size_t i = 0; i < N; ++i) {
        if (!sayi_coz(j[i], cikti[i], -sinir, sinir)) {
            return false;
        }
    }
    return true;
}

template <std::size_t N>
bool enum_coz(const json& j, const std::pair<std::string_view, std::uint8_t> (&sozluk)[N], std::uint8_t& cikti)
{
    const auto* metin = j.get_ptr<const std::string*>();
    if (metin == nullptr) {
        return false;
    }
    for (const auto& [ad, kod] : sozluk) {
        if (*metin == ad) {
            cikti = kod;
            return true;
        }
    }
    return false;
}

constexpr double kF32Azami = static_cast<double>(std::numeric_limits<float>::max());

bool gorev_coz(const json& j, kopru::GorevOgesi& oge)
{
    static constexpr std::pair<std::string_view, std::uint8_t> kTurler[] = {
        {"WAYPOINT", IDA_MI_WAYPOINT}, {"DIVE_TO", IDA_MI_DIVE_TO}, {"SURFACE", IDA_MI_SURFACE},
        {"HOLD", IDA_MI_HOLD}, {"SCAN_LINES", IDA_MI_SCAN_LINES}, {"SCAN_POINT", IDA_MI_SCAN_POINT},
        {"WAIT_GNSS", IDA_MI_WAIT_GNSS},
    };
    static constexpr std::pair<std::string_view, std::uint8_t> kCerceveler[] = {
        {"NONE", IDA_MI_FRAME_NONE}, {"LOCAL", IDA_MI_FRAME_LOCAL}, {"GLOBAL", IDA_MI_FRAME_GLOBAL},
    };
    // Tür ve çerçeveye bağlı koşulları A3 katalog şeması denetler (A3-K100, A1 Tablo 3.6a).
    return enum_coz(j.at("item_type"), kTurler, oge.item_type) && enum_coz(j.at("frame"), kCerceveler, oge.frame) &&
           dizi_coz(j.at("p"), oge.p, kF32Azami) && sayi_coz(j.at("depth"), oge.depth, 0, 100) &&
           sayi_coz(j.at("lat_e7"), oge.lat_e7, -900'000'000, 900'000'000) &&
           sayi_coz(j.at("lon_e7"), oge.lon_e7, -1'800'000'000, 1'800'000'000) &&
           sayi_coz(j.at("north_m"), oge.north_m, -10'000, 10'000) &&
           sayi_coz(j.at("east_m"), oge.east_m, -10'000, 10'000);
}

bool parametre_coz(const json& j, ParametreAdimi& param)
{
    static constexpr std::pair<std::string_view, std::uint8_t> kTipler[] = {
        {"I32", IDA_PT_I32}, {"U32", IDA_PT_U32}, {"F32", IDA_PT_F32},
    };
    if (!sayi_coz(j.at("param_id"), param.id, 0, UINT16_MAX) ||
        !enum_coz(j.at("param_type"), kTipler, param.tip)) {
        return false;
    }
    const auto& deger = j.at("value");
    if (param.tip == IDA_PT_I32) {
        std::int32_t v = 0;
        if (!sayi_coz(deger, v, INT32_MIN, INT32_MAX)) {
            return false;
        }
        param.bitler = std::bit_cast<std::uint32_t>(v);
        return true;
    }
    if (param.tip == IDA_PT_U32) {
        return sayi_coz(deger, param.bitler, 0, UINT32_MAX);
    }
    float v = 0.0F;
    if (!sayi_coz(deger, v, -kF32Azami, kF32Azami)) {
        return false;
    }
    param.bitler = std::bit_cast<std::uint32_t>(v);
    return true;
}

}  // namespace

bool bilesik_coz(std::string_view metin, BilesikIstek& istek, bool gorev, bool kaydet)
{
    const auto p = json::parse(metin, nullptr, false);
    const auto ogeler = p.find(gorev ? "items" : "params");
    if (ogeler == p.end() || !ogeler->is_array() || ((gorev || !kaydet) && ogeler->empty())) {
        return false;
    }
    try {
        if (gorev) {
            auto& depo = istek.ogeler.emplace<BilesikIstek::Gorev>();
            if (ogeler->size() > depo.size()) {
                return false;
            }
            for (std::size_t i = 0; i < ogeler->size(); ++i) {
                depo[i].index = static_cast<std::uint16_t>(i);
                if (!gorev_coz((*ogeler)[i], depo[i])) {
                    return false;
                }
            }
        } else {
            auto& depo = istek.ogeler.emplace<BilesikIstek::Parametreler>();
            if (ogeler->size() > depo.size()) {
                return false;
            }
            for (std::size_t i = 0; i < ogeler->size(); ++i) {
                if (!parametre_coz((*ogeler)[i], depo[i])) {
                    return false;
                }
            }
        }
    } catch (const json::exception&) {
        return false;
    }
    istek.adet = static_cast<std::uint16_t>(ogeler->size());
    istek.kaydet = kaydet;
    return true;
}

bool manual_coz(std::string_view metin, std::array<float, 6>& eksenler)
{
    const auto p = json::parse(metin, nullptr, false);
    const auto axes = p.find("axes");
    return axes != p.end() && dizi_coz(*axes, eksenler, 1.0);
}

void BilesikKomut::baslat(const BilesikIstek& istek, const char* ad, std::uint32_t komut_no,
                          std::uint32_t istemci_id, std::uint16_t sess)
{
    istek_ = istek;
    ad_ = ad;
    komut_no_ = komut_no;
    istemci_id_ = istemci_id;
    sess_ = sess;
    adim_ = 0;
    cmd_id_ = 0;
    yerel_ret_ = 0;
    etkin_ = true;
    yolda_ = false;
    oturum_yok_ = false;
}

std::uint16_t BilesikKomut::son_adim() const
{
    const bool kaydetme_adimi = !istek_.gorev_mi() && istek_.kaydet;
    return static_cast<std::uint16_t>(1u + istek_.adet + (kaydetme_adimi ? 1u : 0u));
}

bool BilesikKomut::siradaki(YiKarsilik& y)
{
    if (!etkin_ || yolda_) {
        return false;
    }
    y.ad = ad_;
    y.bilesik_adim = true;
    y.tur = YiTur::basit;
    if (istek_.gorev_mi()) {
        if (adim_ == 0u) {
            y.a1_tur = IDA_CMD_MISSION_BEGIN;
            y.arg = istek_.adet;
        } else if (adim_ <= istek_.adet) {
            y.tur = YiTur::gorev_ogesi;
            y.gorev = std::get<BilesikIstek::Gorev>(istek_.ogeler)[adim_ - 1u];
        } else {
            y.a1_tur = IDA_CMD_MISSION_END;
        }
    } else if (adim_ == 0u) {
        y.a1_tur = IDA_CMD_PARAM_DISCARD;
        y.arg = 0u;
    } else if (adim_ <= istek_.adet) {
        y.tur = YiTur::param_set;
        y.param = std::get<BilesikIstek::Parametreler>(istek_.ogeler)[adim_ - 1u];
    } else {
        y.a1_tur = adim_ == istek_.adet + 1u ? IDA_CMD_PARAM_COMMIT : IDA_CMD_PARAM_SAVE;
    }
    yolda_ = true;
    return true;
}

std::optional<BilesikSonuc> BilesikKomut::sonuc_al(const kopru::Kopru& k, bool kapanis)
{
    if (!etkin_) {
        return std::nullopt;
    }
    auto r = cmd_id_ != 0u ? k.komut_sonucu(cmd_id_) : std::nullopt;
    if (r && r->ack == IDA_ACK_ACCEPTED && adim_ != son_adim()) {
        ++adim_;
        cmd_id_ = 0;
        yolda_ = false;
        r.reset();
    }
    if (!r && (yerel_ret_ != 0u || kapanis || k.sess() != sess_ || k.durum() != kopru::OturumDurumu::kosuyor)) {
        r.emplace();
        r->ack = IDA_ACK_REJECTED;
        r->reason = yerel_ret_ != 0u ? yerel_ret_ : kLinkSessionEnd;
        r->yerel = true;
    }
    if (!r) {
        return std::nullopt;
    }
    BilesikSonuc sonuc{komut_no_, istemci_id_, ad_, *r, std::nullopt};
    // `ACCEPTED` dışındaki her sonuç (IN_PROGRESS dahil) zinciri bitirir ve adımı başarısız sayar. IN_PROGRESS bir
    // bekleme değil, nihai sonuç sayılır: çekirdek hiçbir komutta IN_PROGRESS üretmez (`core/` içinde yalnız
    // `IDA_ACK_IN_PROGRESS` tanımı vardır) ve köprü her `cmd_id` için A1-K109'dan geçen ilk sonucu tutar
    // (A1-K67). `bilesik_yanit_yaz`'daki "suruyor" dalı bu yüzden bugün erişilemez; çekirdek bir gün IN_PROGRESS
    // üretirse bu karar yeniden verilmelidir (K-1).
    if (r->ack != IDA_ACK_ACCEPTED) {
        sonuc.basarisiz_adim = adim_;
    }
    etkin_ = false;
    return sonuc;
}

void bilesik_yanit_yaz(const BilesikSonuc& sonuc, JsonYaz& olay)
{
    const auto& r = sonuc.kart;
    JsonYaz veri;
    veri.metin("ack", ack_adi(r.ack)).sayi_u("reason", r.reason);
    if (sonuc.basarisiz_adim) {
        veri.sayi_u("adim", *sonuc.basarisiz_adim);
    } else {
        veri.ham("adim", "null");
        if (r.kind == IDA_RES_PARAM_SAVE) {
            veri.sayi_u("save_gen", r.save_gen).sayi_u("save_len", r.save_len).sayi_u("save_crc", r.save_crc);
        }
    }
    const char* durum = r.ack == IDA_ACK_ACCEPTED ? "kabul" : r.ack == IDA_ACK_IN_PROGRESS ? "suruyor"
                        : r.ack == IDA_ACK_DUPLICATE ? "yineleme" : r.ack == IDA_ACK_UNSUPPORTED ? "desteklenmiyor" : "ret";
    olay.sayi_u("komut_no", sonuc.komut_no).metin("komut", sonuc.ad).metin("sonuc", durum).ham("veri", veri.bitir());
}

}  // namespace ida::sunucu::a3b
