// Kartın telemetrideki etkin görev öğesi indisi izleyici (A5 §3.10 `kosul.buyukluk = gorev_ogesi`).
//
// `sim/kopru/` bu işte değiştirilmediği için (KartDurum henüz mission_item/mission_state taşımaz),
// gelen A1 bayt akışındaki `IDA_STATUS` çerçeveleri `ida_link` tel katmanıyla salt okunur olarak
// izlenir. Bellek ayırma ve kilit yoktur; yalnız `gorev_ogesi` koşulu içeren senaryolarda beslenir.
#pragma once

#include "ida_link/tel.h"

#include <cstddef>
#include <cstdint>
#include <optional>

namespace ida::sunucu {

class GorevDurumIzleyici {
public:
    GorevDurumIzleyici() noexcept;

    // Yeni taşıma akışı ya da bağlantı kopuşu: tel ayrıştırıcısı ve bekleyen durum sıfırlanır.
    void sifirla_akis() noexcept;

    // Köprünün (`Kopru::al`) tükettiği baytları aynı sırayla işler.
    // `sil`: W4-K14 tamponlama kuralı (IDA_STATUS, sonraki IDA_ACTUATOR / oturum sonu çerçevesinde
    //        yayımlanır; HIL'de hemen).
    // `kosuyor`: köprü oturumu KOSUYOR durumunda mı; değilse etkin durum temizlenir ama ayrıştırıcı
    //            akışla eşzamanlı kalmak için baytları tüketmeyi sürdürür.
    void besle(const std::uint8_t* veri, std::size_t n, bool sil, bool kosuyor, std::uint16_t sess) noexcept;

    // Kartın telemetrideki etkin görev öğesi indisi (`mission_state` RUNNING ya da PAUSED iken).
    std::optional<std::uint16_t> etkin_oge(std::uint16_t sess) const noexcept;

private:
    ida_link_alici_t alici_{};
    bool var_ = false;
    std::uint16_t sess_ = 0;
    std::uint16_t oge_ = 0;
    std::uint8_t durum_ = 0;
    // SIL (W4-K14): son IDA_STATUS sonraki ACTUATOR'a kadar bekler (tek yuva, ayırma yok).
    bool bekleyen_var_ = false;
    std::uint16_t bekleyen_sess_ = 0;
    std::uint16_t bekleyen_oge_ = 0;
    std::uint8_t bekleyen_durum_ = 0;
};

}  // namespace ida::sunucu
