// cekirdek.hpp — A3 sunucusunun soketten bağımsız çekirdeği. Bağlantılar bayt akışı olarak
// beslenir, çıkış baytları alınır; soket döngüsü (sunucu.cpp) bunu sarar. Sınamalar ve dayanıklılık
// sınaması çekirdeği soketsiz, aynı süreçte sürer. Yalnız tek iş parçacığından kullanılır.
#pragma once

#include "http.hpp"
#include "ida/a3/katalog.hpp"
#include "ida/a3/komut.hpp"
#include "ida/a3/sunucu.hpp"
#include "json.hpp"
#include "sema.hpp"
#include "yayinci_ic.hpp"

#include <array>
#include <chrono>
#include <cstdint>
#include <deque>
#include <functional>
#include <map>
#include <memory>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace ida::a3 {

using Zaman = std::chrono::steady_clock::time_point;
using BagId = std::uint64_t;
enum class KabulKarari : std::uint8_t { kabul, bekle, reddet };

// Mimari seçimleri (A3 §8 md.1; tahmin) ve bu uygulamanın sınırları.
namespace sinir {
inline constexpr std::size_t govde = std::size_t{1} << 20u;          // A3-K51
inline constexpr std::size_t senaryo_govde = std::size_t{4} << 20u;  // A3-K51
inline constexpr std::size_t govde_onizleme = 4096;                  // A3-K51
inline constexpr std::size_t ws_ileti = 64 * 1024;                   // A3-K47 (istemciden)
inline constexpr std::size_t ikili_ileti = std::size_t{1} << 20u;    // A3-K20
inline constexpr std::size_t olay_kuyrugu = 4096;                    // A3-K42
inline constexpr std::size_t olay_gecmisi = 65536;                   // A3-K45
inline constexpr std::size_t olay_gecmisi_bayt = std::size_t{64} << 20u;  // bu uygulama: bellek tavanı
inline constexpr std::size_t komut_gecmisi = 10000;                  // A3-K60
inline constexpr std::size_t yineleme_kaydi = 10000;                 // A3-K53
inline constexpr std::size_t onay_jetonu = 1024;                     // bu uygulama
inline constexpr std::size_t istemci = 1024;                         // bu uygulama
inline constexpr std::size_t birlesen_kayit = 64;                    // W4-K22: mandal başına birleşen sonuç kaydı
inline constexpr std::size_t birlesik_sonuc = 1024;                  // W4-K22: bekleyen birleşik sonuç kaydı
inline constexpr std::size_t baski_esigi = 256 * 1024;               // A3-K39: bu kadar bekleyen çıkış varsa veri eklenmez
inline constexpr std::size_t okuma_esigi = std::size_t{4} << 20u;    // çıkış bu kadar birikirse girdi okunmaz
// Bağlantı başına çerçevelenmiş ama sırası gelmemiş HTTP istekleri (bu uygulama; W4-K23 3):
// aşılırsa bağlantı kapanır.
inline constexpr std::size_t http_sira = 32;
inline constexpr std::size_t statik_azami = std::size_t{16} << 20u;  // A3-K11 statik dosya (bu uygulama)
// Bağlantı başına bekleyen HTTP çıkışının kesin tavanı (W4-K23 3'): sıra yalnız çıkış eşiğinin
// altındayken işlenir; en büyük tek yanıt statik dosyadır.
inline constexpr std::size_t http_cikis_tavani = okuma_esigi + statik_azami + (std::size_t{64} << 10u);
// Kimliği doğrulanmamış bağlantıların bekleyen çıkış toplamı (W4-K23 3''; hedef bilgisayar 8 GB, K16).
inline constexpr std::size_t dogrulanmamis_cikis_toplami = std::size_t{64} << 20u;
inline constexpr std::size_t http_sira_bayt = std::size_t{8} << 20u;
}  // namespace sinir

namespace sure {
inline constexpr auto yayin_tiki = std::chrono::milliseconds(20);     // A3-K33 (50 Hz)
inline constexpr auto ping = std::chrono::seconds(5);                 // A3-K46
inline constexpr auto canlilik = std::chrono::seconds(15);            // A3-K46
inline constexpr auto onay_jetonu = std::chrono::seconds(10);         // A3-K94
inline constexpr auto yineleme = std::chrono::minutes(10);            // A3-K53
inline constexpr auto baslik = std::chrono::seconds(2);               // bu uygulama (döngü arabirimi; sol W4-a3-2 #2 a)
inline constexpr auto govde = std::chrono::seconds(30);               // bu uygulama
inline constexpr auto bosta = std::chrono::seconds(30);               // bu uygulama (HTTP keep-alive)
inline constexpr auto kapanis = std::chrono::seconds(5);              // bu uygulama: kapanırken çıkışı okumayan karşı taraf
inline constexpr auto erisim_olayi = std::chrono::seconds(1);         // A3-K12
// EMNİYET (K21 üçüncü tur): emniyet payındaki (genel kapasite yuvası tutmayan) kimliği doğrulanmış
// bağlantının yeni bağlantı uğruna kapatılmama süresi; isteğin ilk baytından sayılır. Mimari seçimi
// (ölçüm değil): döngü arabiriminde küçük bir emniyet isteği tek okumada tamamlanır; 250 ms, G/Ç
// döngüsünün 20 ms'lik turunun on katından fazladır.
inline constexpr auto emniyet_korumasi = std::chrono::milliseconds(250);
}  // namespace sure

class Cekirdek {
public:
    Cekirdek(const SunucuAyari& ayar, KomutAlicisi& alici, Yayinci::Ic& yayin, std::string jeton, std::uint16_t port);
    ~Cekirdek();

    // Katalogları çözer ve şemaları denetler; başarısızsa sunucu başlamaz.
    bool hazirla(std::string& hata);

    // Yeni bağlantı; sınır dolu ve yer açılamıyorsa 0 (çağıran soketi kapatır). `kapatilacak`
    // yer açmak için kapatılan boştaki bağlantıların kimlikleri.
    BagId ac(Zaman simdi, std::vector<BagId>& kapatilacak);
    void gelen(BagId id, const std::uint8_t* veri, std::size_t n, Zaman simdi);
    void karsi_kapatti(BagId id, Zaman simdi);
    std::string_view cikis(BagId id) const;
    void yazildi(BagId id, std::size_t n);
    bool okumali(BagId id) const;
    bool kapatilmali(BagId id) const;
    void kapandi(BagId id);
    std::vector<BagId> baglantilar() const;

    // Halkaları boşaltır, zaman aşımlarını ve bekleyen kısıtlayanları işler, vakti geldiyse yayın tikini çalıştırır.
    void dongu(Zaman simdi);
    // Bir sonraki yayın tikine kalan süre (yoklama zaman aşımı için).
    std::chrono::milliseconds tike_kalan(Zaman simdi) const;
    // Dış tik: açıkken `dongu` yayın tikini kendi çalıştırmaz; tik `tik()` ile verilir (sunucu
    // bunu yüksek çözünürlüklü zamanlayıcılı tik iş parçacığından alır: A3-K33).
    void dis_tik(bool acik);
    void tik();
    // AB-260 (EMNİYET, K21): senaryo dosyası okuma, listeleme, doğrulama ve yükleme hazırlığı
    // işçi iş parçacığında yürütülür; A3 G/Ç iş parçacığı acil durdurma isteğini bekletmez.
    // İş bitince `uyandir` çağrılır (sunucunun yoklama döngüsünü uyandırır). Soketsiz birim
    // testleri bu işlevi çağırmaz ve çekirdeği tek iş parçacığında eşzamanlı sürer.
    void senaryo_isci_ac(std::function<void()> uyandir);
    void senaryo_isci_durdur();
    // A3-K49: bütün WebSocket bağlantılarına 1001; yeni isteklere 503.
    void kapaniyor(Zaman simdi);

    SunucuSayaclari sayaclar() const;
    // Sınamalar: bağlantının okumadığı (ya da okunmamış) çıkış baytı ve gövde okuma sayacı.
    std::size_t okunan_govde_bayti(BagId id) const;
    // Soketten bir seferde okunacak en çok bayt (A3-K51; ayrıştırma aşamasına bağlı); 0: okuma.
    std::size_t okuma_butcesi(BagId id) const;
    // Bağlantı sınırı dolu ve kapatılabilecek bağlantı yokken yeni bağlantıya yazılacak 503 yanıtı.
    std::string dolu_yaniti() const;
    // Dinleyicide bekleyen bir bağlantının bu turda kabul edilip edilmeyeceği (W4-K23 2'').
    KabulKarari kabul_karari(Zaman simdi) const;

private:
    struct Ic;
    std::unique_ptr<Ic> ic_;
};

}  // namespace ida::a3
