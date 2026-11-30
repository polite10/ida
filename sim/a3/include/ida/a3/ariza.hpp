// ida/a3/ariza.hpp — arıza kataloğu, etkin arızalar ve elle enjeksiyon hizmet arayüzü
// (W5-ariza-enjeksiyon; A3 §3.6, A3-K81…K88).
//
// A3 kitaplığı A5 doğrulayıcısını ve sim'in sensör/aktüatör/güç modellerini bilmez: katalog,
// etkin liste, A5 doğrulaması ve emniyet/sınıf süzgeci sim sunucusunun (`ArizaDagitici`) işidir.
//
// İş parçacığı: bütün işlevler A3 G/Ç iş parçacığından çağrılır. Dünya iş parçacığı etkin listeyi
// kilitsiz üçlü tamponla günceller; `hazirla` ile kurulan sabit boyutlu adaylar dünya iş parçacığı
// tarafından bellek ayırmadan ve kilit almadan alınır (W4-K27 (5)).
#pragma once

#include <cstdint>
#include <string>
#include <string_view>

namespace ida::a3 {

struct ArizaHazirlik {
    enum class Sonuc : std::uint8_t {
        hazir,             // doğrulandı; aday_id ve fault_id (E<n>) hazır
        gecersiz_deger,    // 422 gecersiz_deger (A3-K83, desteklenmeyen sınıf, emniyet/fırlatıcı hedefi)
        senaryo_gecersiz,  // 422 senaryo_gecersiz + ayrinti.rapor (A3-K81)
        bulunamadi,        // 404 bulunamadi
        mesgul,            // 503 mesgul (aday havuzu / kapasite dolu)
    };
    Sonuc sonuc = Sonuc::gecersiz_deger;
    std::uint64_t aday_id = 0;
    std::string fault_id;       // hazir: "E<n>"; ret: ariza_degisti için güvenli kimlik (≤ 32 bayt)
    std::string ileti;          // hata iletisi / ariza_degisti nedeni
    std::string rapor_json;     // senaryo_gecersiz: A5 doğrulama raporu JSON nesnesi
    bool olay_yayinla = false;  // true: ariza_degisti (islem = "reddedildi") yayınlanır
};

enum class ArizaKaldirma : std::uint8_t { bulunamadi, izinli, yasak };

class ArizaHizmeti {
public:
    virtual ~ArizaHizmeti() = default;

    // GET /api/v1/arizalar/katalog -> ariza_katalogu JSON nesnesi.
    virtual std::string katalog_json() = 0;
    // GET /api/v1/arizalar/etkin -> yanit_ariza_etkin JSON nesnesi.
    virtual std::string etkin_json() = 0;
    // POST /api/v1/arizalar ön doğrulama ve hazırlık (G/Ç iş parçacığında).
    virtual ArizaHazirlik hazirla(std::string_view tanim_json, std::int64_t sim_t_ns, std::string_view run_id) = 0;
    // G/Ç: sıradaki E<n> numarasını yalnız 202 yanıtı verildiğinde tüketir.
    virtual void aday_kabul_et() = 0;
    // Kuyruğa alınamayan ya da vazgeçilen adayı serbest bırakır.
    virtual void aday_birak(std::uint64_t aday_id) = 0;
    // POST /api/v1/arizalar/{fault_id}/kaldir eşzamanlı varlık denetimi (A3-K87).
    virtual ArizaKaldirma kaldirma_durumu(std::string_view fault_id) = 0;
    // A3 G/Ç'nin reddettiği bir arıza olayını (ariza_degisti: reddedildi) kayıt için de bildirmek.
    virtual void red_olayi_bildir(std::string_view fault_id, std::string_view neden, std::uint32_t komut_no,
                                  std::uint32_t istemci_id, std::int64_t sim_t_ns, std::uint64_t adim_no,
                                  std::string_view run_id)
    {
        (void)fault_id;
        (void)neden;
        (void)komut_no;
        (void)istemci_id;
        (void)sim_t_ns;
        (void)adim_no;
        (void)run_id;
    }
};

}  // namespace ida::a3
