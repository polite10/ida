// İDA sonar kümesi (W4-sonar, W5-sonar-isci-2): fizik durumundan ve sahneden zaman damgalı Ping1D ve
// Ping360 profilleri üretir; sade kademe (iskelet §6, §8; 05 §2.4).
//
// Başsız ve belirlenimcidir. Ping1D ve Ping360 ışın izleme ve alıcı hesabı ortak işçi iş
// parçacığında çalışır. Aynı ayar, aynı tohum, aynı sahne ve aynı fizik dizisiyle
// (`isci_bekle = true`: SIL ve HIL bariyer) aynı ikili ve platformda bit düzeyinde aynı kayıtları
// üretir; sonuç değeri ve teslim adımı işçinin süresinden bağımsızdır. Rastgele çekilişler sensör
// kümesinin A5 Ek D akışlarıyla yapılır; her sonarın akışları kendi adıyla anahtarlıdır, bir
// sonarın açılıp kapanması ötekilerin dizisini değiştirmez.
//
// Kullanım (her fizik adımında, adım sırasıyla; sensör kümesiyle aynı düzen):
//   kume.adim(dunya.durum(), dunya.adim_no());
//   kume.bosalt(t_n, kayitlar);      // t_teslim ≤ t_n olan kayıtlar, sıralı
//
// Zaman (05 §2.2): ping gönderim anı `t_tx` bir adım sınırıdır; geometri `t_tx` anının
// durumuyla ve sahne pozlarıyla hesaplanır (dur-ve-atla; 05 §2.4.5 md.1). Kayıt, fiziksel
// bitişe (`t_tx + T_dinleme + T_işlem + T_iletim`) eşit ya da sonraki ilk adım sınırında toplanır.
// İlk olası sınır `t_tx + adim_ns`, toplama anı `t_hazir`, teslim anı `max(fiziksel bitiş, t_hazir)`
// (W4-K9).
#pragma once

#include "ida/fizik/dunya.hpp"
#include "ida/sensor/ariza.hpp"
#include "ida/sensor/sensor_kumesi.hpp"
#include "ida/sonar/ayarlar.hpp"
#include "ida/sonar/olcum.hpp"
#include "ida/sonar/sahne.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace ida::sonar {

using sensor::AdimSonucu;
using sensor::ArizaTutamaci;
using sensor::ArmSonucu;
using sensor::EtkinAriza;
using sensor::KurulumSonucu;
using sensor::SensorArizasi;

struct SonarSayaclari {
    std::uint64_t uretilen = 0;            // kuyruğa giren kayıt
    std::uint64_t kayip = 0;               // kayıp arızasıyla teslim edilmeyen
    std::uint64_t kuyruk_tasma = 0;        // sonar başına 16 kayıt sınırı [T]
    std::uint64_t donma_onceki_cikti_yok = 0;
    std::uint64_t ping = 0;                // atılan ping (bütün sonarlar)
    std::uint64_t isin = 0;                // izlenen ışın
    std::uint64_t havada = 0;              // dönüştürücü havadayken atılan ping (05 §4; eko yok)
    // Yük tamponu havuzu boşken ayrılan tampon (SIL ve HIL bariyer: kayıt düşmez) ya da düşürülen kayıt
    // (HIL 1x: dünya iş parçacığı ayırma yapmaz) (W4-K27 (5)); `geri_al` çağıran kullanıcıda 0 beklenir.
    std::uint64_t tampon_yetersiz = 0;
    // Ortak işçinin düşürme sayaçları (W5-sonar-isci-2):
    std::uint64_t sonar_gec = 0;           // HIL 1x: t_hazir'da hazır olmadığı için düşürülen satır
    std::uint64_t isci_kuyruk_dolu = 0;    // sonar başına 4 bekleyen iş sınırı dolu olduğu için düşürülen ping
    // Mevcut Ping360 süre ölçümü (W5-sonar-isci):
    std::uint64_t isci_ping = 0;           // işçide tamamlanan Ping360 pingi (toplanan + geç geri kazanılan)
    std::int64_t isci_toplam_ns = 0;       // işçide Ping360 hesabının toplam duvar süresi (ns; ölçüm)
    std::int64_t isci_en_uzun_ns = 0;      // işçide tek Ping360 hesabının en uzun duvar süresi (ns; ölçüm)
    // Bariyer beklemesi (SIL ve HIL bariyer; ölçüm, W5-sonar-isci-2): dünya iş parçacığının `t_hazir`
    // sınırında işçiyi gerçekten beklediği (sonuç hazır değildi) sınır sayısı ve süreleri. Hazır sonuçta
    // saat okunmaz. `adim_bekleme_ns` yalnız en son `adim` çağrısınınkidir (dünyanın kendi işi =
    // adım süresi − bu değer).
    std::uint64_t bariyer_bekleme = 0;
    std::int64_t bariyer_bekleme_ns = 0;
    std::int64_t bariyer_bekleme_en_uzun_ns = 0;
    std::int64_t adim_bekleme_ns = 0;
};

// Ping360'ın gerçekleşen darbe süresi, µs: açık değer (1–1000) aynen; 0 (otomatik) ise
// 4 · T_s µs'ye yuvarlanır ve cihaz aralığına (1–1000 µs, ping-protocol Ping360 `transducer`)
// kırpılır (W4-bagla-sonar sol #2: otomatik = "geçerli bir değer seç").
std::uint16_t ping360_darbe_us(const Ping360Yapilandirmasi& y);

class SonarKumesi {
public:
    SonarKumesi();
    ~SonarKumesi();
    SonarKumesi(SonarKumesi&&) noexcept;
    SonarKumesi& operator=(SonarKumesi&&) noexcept;
    SonarKumesi(const SonarKumesi&) = delete;
    SonarKumesi& operator=(const SonarKumesi&) = delete;

    // Ayarları doğrular (A5 §3.6, K41, K48, K65, K78; bu kümenin koşulları). İşçi, sahneyi
    // adımlar arasında da okuyabilir. Sahne kurulumdan işçi durana kadar değişmez (05 §2.4.1).
    KurulumSonucu kur(const SonarKumesiAyari& ayar, std::shared_ptr<const Sahne> sahne);

    // `adim_no` numaralı fizik adım sınırındaki durum (`d.t_ns = adim_no · adim_ns`).
    AdimSonucu adim(const fizik::DurumAnlik& d, std::uint64_t adim_no);

    std::size_t bekleyen() const;
    // Çağırana bağımsız kayıt kopyaları verir. Bu iki arayüz bellek ayırabilir.
    bool siradaki(std::int64_t t_kadar_ns, SonarOlcumu& cikti);
    void bosalt(std::int64_t t_kadar_ns, std::vector<SonarOlcumu>& cikti);

    // Sabit bellekli kullanım (W4-K27 (5); W4-bagla-sonar sol #5). Çalışma tamponları ve kayıt
    // yük tamponlarının havuzu `kur`da ayrılır; aşağıdaki düzenle `adim` ve boşaltma bellek
    // ayırmaz (havuz boşalırsa `tampon_yetersiz` artar; HIL 1x'te o kayıt düşürülür, SIL ve bariyerde
    // tampon ayrılır ve kayıt korunur):
    //   cikti.reserve(kume.teslim_kapasitesi());   // kurulumda bir kez
    //   kume.geri_al(cikti);                        // her sınırda: önceki kayıtların tamponları havuza
    //   kume.adim(...);  kume.bosalt(t_n, cikti, kume.teslim_kapasitesi());
    // `bosalt` `cikti`'ya en çok `azami` kayıt ekler (`cikti.capacity()` ≥ `azami` olmalı); sığmayan
    // hazır kayıtlar düşürülür, tamponları havuza döner ve sayıları döner.
    std::size_t bosalt(std::int64_t t_kadar_ns, std::vector<SonarOlcumu>& cikti, std::size_t azami);
    // Boşaltılmış kayıtların yük tamponlarını havuza geri verir; `v` boşalır (kapasitesi kalır).
    void geri_al(std::vector<SonarOlcumu>& v);
    // Bir sınırda teslim edilebilecek en çok kayıt: etkin sonar sayısı × sonar başına kuyruk sınırı.
    std::size_t teslim_kapasitesi() const;

    // A1 kapasite ön denetimi için (W4-bagla-sonar sol #1): etkin her Ping1D'nin iki gönderimi
    // arasındaki en kısa ortalama süre, ns: max(adım, (1 + ppm·10⁻⁶) · max(ping_araligi_ns,
    // T_dinleme + T_işlem)); T_dinleme en kısa pencereyle (otomatik menzilde 0,5 m ya da daha kısa
    // ilk pencere). Ardışık gönderim anları adım ızgarasına yuvarlandığından tek tek aralıklar
    // bundan bir adımın yarısı kadar kısa olabilir; uzun dönem ortalaması bunu aşmaz.
    std::vector<std::int64_t> ping1d_en_kisa_aralik_ns() const;

    // Cihaz yapılandırması (05 §2.4.5 komut tablosu): süren ping tamamlanır, yeni yapılandırma
    // sonraki pingte geçerli olur; bekleyenin yerini en yenisi alır. Aralık dışı alan reddedilir,
    // önceki yapılandırma sürer.
    bool ping360_yapilandir(const std::string& ad, const Ping360Yapilandirmasi& y);
    bool ping1d_yapilandir(const std::string& ad, const Ping1dYapilandirmasi& y);

    // Arıza denetimi (sensör kümesiyle aynı anlam ve RNG yerleri; A5 Tablo 3.10-A, Ek D.4–D.5).
    // Gövdeli: donma, donma_zaman_damgasi, yanlis_gecerlilik, kendini_bildiren, kayip,
    // gec_teslim. Ötekiler yer tutar (arm reddeder; gerekçe iletide).
    ArmSonucu arm(const SensorArizasi& ariza);
    bool disarm(ArizaTutamaci tutamac);
    std::vector<EtkinAriza> active() const;

    bool kuruldu() const;
    std::int64_t zaman_ns() const;
    double ses_hizi() const;               // sahnenin nominal ses hızı (m/s)
    SonarSayaclari sayaclar() const;

private:
    struct Ic;
    std::unique_ptr<Ic> ic_;
};

}  // namespace ida::sonar
