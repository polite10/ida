// Kartın `IDA_STATUS` çerçevelerinden `mission_item` ve `mission_state` izleme (A5 §3.10).
#include "gorev_izleyici.hpp"

#include "ida/port.h"

// Üretilmiş MAVLink başlığı yalnız mesaj yapıları ve kimlik sabitleri için (sim/kopru/src/mavlink_ic.hpp ile aynı).
#define MAVLINK_EXTERNAL_RX_STATUS 1
#define MAVLINK_EXTERNAL_RX_BUFFER 1
#include "mavlink/mavlink_types.h"
extern "C" {
extern mavlink_status_t m_mavlink_status[MAVLINK_COMM_NUM_BUFFERS];
extern mavlink_message_t m_mavlink_buffer[MAVLINK_COMM_NUM_BUFFERS];
}
#include "mavlink/ida/mavlink.h"

namespace ida::sunucu {

GorevDurumIzleyici::GorevDurumIzleyici() noexcept
{
    sifirla_akis();
}

void GorevDurumIzleyici::sifirla_akis() noexcept
{
    (void)ida_link_alici_kur(&alici_, IDA_LINK_ROL_SIM);
    var_ = false;
    sess_ = 0;
    oge_ = 0;
    durum_ = 0;
    bekleyen_var_ = false;
    bekleyen_sess_ = 0;
    bekleyen_oge_ = 0;
    bekleyen_durum_ = 0;
}

void GorevDurumIzleyici::besle(const std::uint8_t* veri, std::size_t n, bool sil, bool kosuyor,
                               std::uint16_t sess) noexcept
{
    if (!kosuyor || (var_ && sess_ != sess)) {
        var_ = false;
        sess_ = 0;
        oge_ = 0;
        durum_ = 0;
    }
    if (!kosuyor || (bekleyen_var_ && bekleyen_sess_ != sess)) {
        bekleyen_var_ = false;
        bekleyen_sess_ = 0;
        bekleyen_oge_ = 0;
        bekleyen_durum_ = 0;
    }
    if (veri == nullptr || n == 0u) {
        return;
    }
    std::size_t k = 0;
    while (k < n) {
        std::size_t tuketilen = 0;
        ida_link_cerceve_t fr{};
        const ida_link_rc_t rc = ida_link_al(&alici_, veri + k, n - k, &tuketilen, &fr);
        k += tuketilen;
        if (rc != IDA_LINK_CERCEVE) {
            if (tuketilen == 0u) {
                break;
            }
            continue;
        }
        if (!kosuyor) {
            continue;
        }
        if (sil && (fr.msgid == MAVLINK_MSG_ID_IDA_ACTUATOR || fr.msgid == MAVLINK_MSG_ID_IDA_SESSION_CLOSE ||
                    fr.msgid == MAVLINK_MSG_ID_IDA_BOARD_HELLO)) {
            if (bekleyen_var_ && bekleyen_sess_ == sess) {
                var_ = true;
                sess_ = bekleyen_sess_;
                oge_ = bekleyen_oge_;
                durum_ = bekleyen_durum_;
            }
            bekleyen_var_ = false;
            continue;
        }
        if (fr.msgid != MAVLINK_MSG_ID_IDA_STATUS) {
            continue;
        }
        mavlink_ida_status_t m{};
        if (ida_link_coz(&fr, MAVLINK_MSG_ID_IDA_STATUS, &m, sizeof m) != IDA_LINK_TAMAM) {
            continue;
        }
        // sim/kopru/src/kopru.cpp:545-553 ile aynı alan ve oturum doğrulaması + mission_state aralığı.
        if (m.sess != sess || m.mode > 7u || m.fs_level > 5u || m.link_state > 2u || m.armed > 1u ||
            m.param_ok > 1u || m.events_ok > 1u || m.mission_state > static_cast<std::uint8_t>(IDA_MS_ABORTED)) {
            continue;
        }
        if (sil) {
            bekleyen_var_ = true;
            bekleyen_sess_ = m.sess;
            bekleyen_oge_ = m.mission_item;
            bekleyen_durum_ = m.mission_state;
        } else {
            var_ = true;
            sess_ = m.sess;
            oge_ = m.mission_item;
            durum_ = m.mission_state;
        }
    }
}

std::optional<std::uint16_t> GorevDurumIzleyici::etkin_oge(std::uint16_t sess) const noexcept
{
    if (!var_ || sess_ != sess) {
        return std::nullopt;
    }
    if (durum_ != static_cast<std::uint8_t>(IDA_MS_RUNNING) &&
        durum_ != static_cast<std::uint8_t>(IDA_MS_PAUSED)) {
        return std::nullopt;
    }
    return oge_;
}

}  // namespace ida::sunucu
