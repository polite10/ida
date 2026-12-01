// A3 sunucusunun `ida_sim`'e bağlanması (W4-bagla-a3): komut alıcısı ve dünya ↔ A3 aktarımı.
//
// İş parçacıkları (04 §2.12; A3-K38):
//   A3 G/Ç iş parçacığı (kitaplık)  `anlik()` ve `al()` çağırır: eşzamanlı denetimler (A3-K54,
//                                   K91, K118, K123, Tablo 4.7a/4.7b) son anlık görüntüye göre;
//                                   yer istasyonu komutunun A1 karşılığı da burada çözülür (JSON
//                                   ayrıştırma dünya iş parçacığına girmez: W4-K27 (5)).
//   Dünya iş parçacığı (Calistirici) `cek()` ile istekleri yalnız fizik sınırında (ve hazırlık ile
//                                   `yuklendi` beklemesinde) alır, kararını orada yeniden verir.
//
// Aktarım (EMNİYET; W4-K22, W4-K27 (2), (5)):
//   - Genel istekler: 256'lık sınırlı halka (A3-K59); üreticiler kısa bir kilitle yazar, tüketici
//     (dünya) kilit almaz. Doluyken `dolu` (kitaplık 503 `mesgul`).
//   - Kısıtlayan istekler (acil durdurma bas; tüp başına fiş çıkar, pim tak; dört daraltıcı yer
//     istasyonu komutu): etki başına taşmayan tek yuva. Doluyken `dolu` döner, kitaplığın etki
//     başına mandalı bekletir.
//   - Tutarlı kesim (W4-K27 (2)): `cek` önce genel halkanın o anki ucunu okur, sonra kısıtlayan
//     yuvaları boşaltır, sonra halkayı kesime kadar alır. Her istek G/Ç'de tek bir artan sıra
//     numarası alır; kesimdeki bir genel istekten önce teslim edilmiş her kısıtlayan aynı `cek`te
//     (ya da daha önce) alınır ya da yuvasında bekler (`bekleyen_kisit_en_kucuk`).
//   - Anlık görüntü: kilitsiz üçlü tampon (dünya yazar, kilit almaz, bellek ayırmaz; G/Ç okur).
#pragma once

#include "ida/a3/komut.hpp"
#include "bilesik_komut.hpp"

#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <vector>

namespace ida::sunucu {

// A3 ↔ A1 dönüşümleri ve olay ayrıntısı yazımı (bellek ayırmaz; sabit tampon).
namespace a3b {

// Tablo 4.7a: komutun bu durumda geçerli olup olmadığı (izleme ve tekrar kipleri bu dilimde yok).
// W4-duraklat: `duraklat` kosuyor'dan, `surdur` ve `adimla` duraklatildi'dan; kip kuralları (Tablo
// 4.7b: HIL'de adimla ve hiz `kipte_gecersiz`, duraklat `gecersizligi_onayla` ister) ayrıca.
bool gecis_gecerli(a3::CalistirmaDurumu d, a3::KomutTuru t);
bool canli(a3::CalistirmaDurumu d);   // hazirlaniyor, kosuyor, duraklatildi (A3-K91)
const char* durum_adi(a3::CalistirmaDurumu d);
bool calistirma_mi(a3::KomutTuru t);

// Tablo 4.8 bitleri (A3) kopru::Gecersizlik bitlerinden (A1-K79) ve modelin sayaçlarından.
std::uint32_t gecerlilik_bitleri(std::uint32_t kopru_bitleri, std::uint64_t beklenmeyen_sifirlama,
                                 std::uint64_t sensor_kuyruk_tasma);
// Kipte zamanlama bakımından geçersiz kılan ("G") bitler (Tablo 4.8).
std::uint32_t gecersiz_kilan(bool hil);
// Bit adı (Tablo 4.8); bilinmiyorsa boş.
std::string_view neden_adi(unsigned bit);

// Sınırlı JSON nesne yazıcısı: sabit tamponda, A3-K121 politikası (boşluksuz, yalnız ASCII ad ve
// değerler; çağıran ASCII verir).
class JsonYaz {
public:
    JsonYaz& metin(const char* ad, std::string_view v);
    JsonYaz& sayi(const char* ad, long long v);
    JsonYaz& sayi_u(const char* ad, unsigned long long v);
    JsonYaz& mantik(const char* ad, bool v);
    JsonYaz& ham(const char* ad, std::string_view json);   // önceden yazılmış JSON değeri
    std::string_view bitir();
    bool tasti() const { return tasti_; }

private:
    void ad_(const char* ad);
    void ekle_(std::string_view s);
    std::array<char, 1024> t_{};
    std::size_t n_ = 0;
    bool ilk_ = true;
    bool tasti_ = false;
};

// A3 tarafındaki kanonik yer istasyonu komutunun A1 karşılığı (protocol/komutlar.json).
enum class YiTur : std::uint8_t {
    basit,        // IDA_CMD_SIMPLE (tur, arg)
    guided,       // IDA_CMD_GUIDED
    fc,           // IDA_CMD_FC (op, tube)
    manual,       // IDA_CMD_MANUAL
    gorev_ogesi,  // IDA_CMD_MISSION_ITEM
    param_set,    // IDA_CMD_PARAM_SET
    bilesik,      // panel isteği; A1 karşılığı adım adım üretilir
    desteklenmiyor,
};
struct YiKarsilik {
    YiTur tur = YiTur::desteklenmiyor;
    const char* ad = "";        // kataloğun komut adı (durağan metin; dünya tarafında kopyalanmaz)
    std::uint8_t a1_tur = 0;    // IDAW_CMD_TYPE (basit) ya da IDAW_FC_OP (fc)
    std::uint16_t arg = 0;      // basit: arg; fc: tube (255: ikisi)
    std::uint8_t sp_mask = 0;   // guided
    std::array<float, 2> pos_ne{};
    float depth = 0.0F, altitude = 0.0F, yaw = 0.0F, yaw_rate = 0.0F;
    std::array<float, 3> vel_ned{};
    std::array<float, 6> eksenler{};
    kopru::GorevOgesi gorev;
    ParametreAdimi param;
    bool bilesik_adim = false;
};
// Kataloğun adı ve kanonik parametrelerinden A1 karşılığı; parametre çözülemezse false.
bool yi_karsilik(const std::string& komut, const std::string& parametreler_json, YiKarsilik& k,
                  std::optional<BilesikIstek>& bilesik);

// IDAW_ACK adı (önek olmadan); bilinmiyorsa boş.
std::string_view ack_adi(std::uint8_t ack);

// A3-K63: `YYYYMMDD-hhmmss-xxxxxx` (UTC başlangıç anı + 6 onaltılık rastgele karakter).
std::string run_id_uret();
// A1-K126 / A3-K63: kartlı kiplerde a1 run_id = run_id metninin SHA-256'sının ilk dört baytı
// (küçük uçlu; 0 ise 1).
std::uint32_t a1_run_id(const std::string& run_id);

}  // namespace a3b

class BilesikHavuzu;

// Bileşik komut yükü havuzundaki bir yuvanın hareket-yalnız sahibi (W5-gorev-yukleme düzeltme turu, Ö-3).
// `BilesikIstek` ~8 KiB'dir. `A3Giris`'e değer olarak gömülünce her istek (acil durdurma, silahlandırma fişi,
// daraltıcı komutlar ve `manual` dahil) taşınırken/sıralanırken ~8 KiB kopyalar ve sabit kuyrukların (genel
// halka, dünyanın `a3_genel_`i, emniyet ve değişen vektörleri) toplamı on megabayta çıkardı. Yük artık havuzun
// başlangıçta ayrılmış sabit yuvalarında durur; `A3Giris` yalnız bu tutacağı taşır (yük taşımayan istekte boş).
// Yıkılırken ya da başka bir tutacağa atanırken yuvayı atomik bir bayrakla bırakır: kilit ve bellek
// ayırma/serbest bırakma yoktur (dünya iş parçacığında yıkılabilir; W4-K27 (5)).
class BilesikTutacagi {
public:
    BilesikTutacagi() noexcept = default;
    BilesikTutacagi(const BilesikTutacagi&) = delete;
    BilesikTutacagi& operator=(const BilesikTutacagi&) = delete;
    BilesikTutacagi(BilesikTutacagi&& d) noexcept : havuz_(d.havuz_), yuva_(d.yuva_) { d.havuz_ = nullptr; }
    BilesikTutacagi& operator=(BilesikTutacagi&& d) noexcept
    {
        if (this != &d) {
            birak();
            havuz_ = d.havuz_;
            yuva_ = d.yuva_;
            d.havuz_ = nullptr;
        }
        return *this;
    }
    ~BilesikTutacagi() { birak(); }

    explicit operator bool() const noexcept { return havuz_ != nullptr; }
    const a3b::BilesikIstek& operator*() const noexcept;
    const a3b::BilesikIstek* operator->() const noexcept { return &**this; }

private:
    friend class BilesikHavuzu;
    BilesikTutacagi(BilesikHavuzu* h, std::size_t y) noexcept : havuz_(h), yuva_(y) {}
    void birak() noexcept;

    BilesikHavuzu* havuz_ = nullptr;
    std::size_t yuva_ = 0;
};

// Bileşik komut yükü havuzu: `kYuva` sabit yuva, kurulumda ayrılır. Tek üretici (A3 G/Ç, `A3Alici::uretici_m_`
// altında) yuva alır ve yükü yazar; tek tüketici (dünya) yükü okur ve tutacağı yıkarak bırakır. Boş yuva yoksa
// `al` boş tutacak döner (alıcı 503 `mesgul` verir: A3-K59; yük taşıyan bileşik komut nötrdür, hiçbir emniyet
// girdisi bu havuza bağlı değildir).
class BilesikHavuzu {
public:
    static constexpr std::size_t kYuva = 32;   // ~256 KiB; öncekinin (halka + dünya vektörleri, ~10 MiB) yanında küçük

    BilesikHavuzu() : yuvalar_(std::make_unique<Yuva[]>(kYuva)) {}
    BilesikHavuzu(const BilesikHavuzu&) = delete;
    BilesikHavuzu& operator=(const BilesikHavuzu&) = delete;

    BilesikTutacagi al(const a3b::BilesikIstek& istek);   // üretici; boşsa boş tutacak
    std::size_t dolu() const noexcept;                    // sınama/tanı: tutulan yuva sayısı

private:
    friend class BilesikTutacagi;
    struct Yuva {
        std::atomic<bool> dolu{false};
        a3b::BilesikIstek istek;
    };
    std::unique_ptr<Yuva[]> yuvalar_;
};

inline const a3b::BilesikIstek& BilesikTutacagi::operator*() const noexcept { return havuz_->yuvalar_[yuva_].istek; }

inline void BilesikTutacagi::birak() noexcept
{
    if (havuz_ != nullptr) {
        havuz_->yuvalar_[yuva_].dolu.store(false, std::memory_order_release);
        havuz_ = nullptr;
    }
}

// Dünya iş parçacığına aktarılan istek.
struct A3Giris {
    std::uint64_t sira = 0;        // G/Ç'nin verdiği teslim sırası (1'den, artan)
    a3::Komut k;
    a3b::YiKarsilik yi;            // yer istasyonu komutunun A1 karşılığı (G/Ç'de çözüldü)
    BilesikTutacagi bilesik;       // bileşik komutun yükü (havuz yuvası); öteki isteklerde boş (Ö-3)
};
// Ö-3'ün değişmezi: yük `A3Giris`'e gömülmez (gömülürse boyut ~8 KiB artardı). Sınır, farklı standart
// kitaplıklarının (`std::string` 24/32 bayt) en kötü durumunu da kapsayacak bol bir üst değerdir.
static_assert(sizeof(A3Giris) <= 2048, "A3Giris küçük kalmalı: bileşik komut yükü havuzda tutulur (Ö-3)");

// Çalıştırmanın anlık görüntüsü (dünya → G/Ç; bellek ayırmayan düz yapı).
struct AnlikPod {
    std::uint8_t durum = 1;        // a3::CalistirmaDurumu
    std::uint8_t kip = 1;          // a3::ZamanKipi
    bool run_var = false;
    std::array<char, 40> run_id{};
    std::int64_t sim_t_ns = 0;
    std::uint64_t adim_no = 0;
    bool gecerli = true;
    bool gercek_zamani_kacirdi = false;
    std::uint32_t gecerlilik_nedenleri = 0;
    bool ozet_var = false;
    std::array<char, 80> ozet{};
    std::uint32_t a1_run_id = 0;
    std::uint64_t durum_rev = 1;
    std::uint32_t emniyet_rev = 1;
    bool emniyet_rev_doydu = false;
    std::uint8_t acil = 0;
    std::array<std::uint8_t, 2> fis{0, 0};
    std::array<std::uint8_t, 2> pim{1, 1};
    bool son_degisim_var = false;
    std::uint64_t son_degisim_adimi = 0;
    bool kuruluyor = false;          // W5-K58: dünya yeniden kuruluyor (yeni dünya `yuklendi` olana dek)
    // parti_gonderilen, parti_kacirildi, oturum_kopma, sim_gecikmesi, a3_halka_tasma
    std::array<std::int64_t, 5> sayac{};
    std::uint8_t kademe_sonar = 0;   // W4-bagla-sonar: 0 kapali, 1 sade
    std::uint8_t kademe_gorunum = 0; // W5-bagla-a2: 0 kapali (A2 açılmadı), 1 sade, 2 tam
    std::uint8_t kademe_kayit = 0;
};

class A3Alici final : public a3::KomutAlicisi {
public:
    static constexpr std::size_t kGenelKuyruk = 256;   // A3-K59
    // Kısıtlayan etki yuvaları: 0 acil, 1–2 fiş f1/f2, 3–4 pim f1/f2, 5 disarm,
    // 6 set_mode_daraltici, 7 fc_disarm, 8 fc_abort.
    static constexpr std::size_t kKisitYuva = 9;
    static constexpr std::uint16_t kYiYuvalari = 0x1E0u;    // 5–8
    static constexpr std::uint16_t kButunYuvalar = 0x1FFu;
    // EMNİYET (W4-K28 sol-3 #1): çalıştırma denetimi istekleri genel halkadan ve dünyanın genel
    // deposundan bağımsız, sabit boylu iki yoldan geçer: `durdur` ve öteki denetimler (baslat,
    // hiz, sifirla). Her `cek` ikisini de bütünüyle alır (depo doluluğu sınırlamaz); `durdur`lar
    // önce eklenir (öteki denetimlere baskın). Yol doluysa `dolu` (kitaplık 503 `mesgul`):
    // kabul edilmiş bir istek hiçbir kuyruk durumu yüzünden alınmadan kalmaz.
    static constexpr std::size_t kDenetimYolu = 8;

    explicit A3Alici(bool hil, bool bariyer = false);
    ~A3Alici() override;
    A3Alici(const A3Alici&) = delete;
    A3Alici& operator=(const A3Alici&) = delete;

    // Zaman kipi (Tablo 4.7b denetimi): ilk dünya kurulurken ve senaryo/yukle ya da sifirla ile yeni dünya
    // başka kipte kurulduğunda dünya iş parçacığından verilir (yeni dünya hiçbir istek işlenmeden önce).
    void kip_ayarla(bool hil, bool bariyer = false);   // bariyer: hil_bariyer (denetimler HIL ile aynı)

    // ---- A3 G/Ç iş parçacığı ----
    a3::AnlikDurum anlik() override;
    a3::AlimSonucu al(const a3::Komut& k) override;
    std::optional<a3::AlimSonucu> on_denetim(const a3::Komut& k) override;   // W5-K57

    // ---- Dünya iş parçacığı (kilitsiz, bellek ayırmaz; vektörler çağıranın ayırdığı kapasitede) ----
    void anlik_yaz(const AnlikPod& p);
    void izleme_bekleme_ayarla(bool etkin) noexcept { izleme_bekliyor_.store(etkin, std::memory_order_release); }
    bool izleme_bekliyor() const noexcept { return izleme_bekliyor_.load(std::memory_order_acquire); }
    // Tutarlı kesimle alır (W4-K27 (2)): kesim, kısıtlayan yuvalar (`atla` maskesindekiler hariç;
    // sıra numarasıyla), sonra genel halka kesime kadar (en çok `genel_azami` istek); ardından
    // çalıştırma denetimi yolları `genel`e eklenir (önce durdur; en çok 2 · kDenetimYolu). W5-K64: denetim
    // yollarının uçları da kesimle birlikte, yuvalardan ÖNCE okunur ve yollar yalnız oraya kadar alınır:
    // görülen bir denetim isteğinden önce kabul edilmiş her kısıtlayan aynı çekişte görünür.
    void cek(std::vector<A3Giris>& kisitlayan, std::vector<A3Giris>& genel, std::uint16_t atla = 0,
             std::size_t genel_azami = kGenelKuyruk);
    // Yalnız kısıtlayan yuvaları alır (`atla` maskesindekiler hariç; sıra numarasıyla; genel halkaya ve denetim
    // yollarına dokunmaz). `cek`in yuva adımıdır. W5-K65: hazırlıkta (yuvalar `cek`te atlanır) kabul edilen
    // `sifirla`/`senaryo/yukle`den önceki kısıtlayanları eski dünya için almakta kullanılır.
    void kisitlayanlari_cek(std::vector<A3Giris>& kisitlayan, std::uint16_t atla = 0);
    // `maske`deki dolu kısıtlayan yuvalardaki isteklerin en küçük sıra numarası (yoksa 0).
    std::uint64_t bekleyen_kisit_en_kucuk(std::uint16_t maske) const;
    std::size_t genel_dolu() const;
    bool manual_var() const { return (manual_orta_.load(std::memory_order_acquire) & 4u) != 0u; }
    bool manual_cek(A3Giris& g);
    // Ö-1 (W5-gorev-yukleme düzeltme turu): üçlü tamponda daha yeni bir `manual` yüzünden hiç çekilmeden ezilen
    // isteğin kimliği. G/Ç, ezme anında kimliği bu sınırlı halkaya yazar (üretici kilidi altında); dünya her
    // sınırda halkayı boşaltır ve her kimliğe nihai `komut_sonucu` verir (A3-K57: kuyruğa alınan hiçbir komut
    // sonuçsuz kalmaz). Halka doluysa yeni `manual` kabul edilmez (503 `mesgul`; tampon ezilmez).
    struct EzilenManual {
        std::uint32_t komut_no = 0;
        std::uint32_t istemci_id = 0;
    };
    static constexpr std::size_t kEzilenKapasite = 1024;   // 2'nin kuvveti
    bool ezilen_manual_cek(EzilenManual& e);
    // Yalnız sınama: `cek`in evreleri arasında (1: kesimden sonra, 2: yuvalardan sonra) çağrılır.
    std::function<void(int evre)> cek_kancasi;
    // EMNİYET (W4-K28 (3)): `al` anlık görüntüyü okumaktan kuyruğa koymaya dek üretici kilidini
    // tutar. Dünya, koşu dışındaki bir iç geçişte (hazırlık tamamlandı → kosuyor) bu kilidi alıp son
    // bir çekiş yapar ve yeni görüntüyü yazar: eski görüntüyle denetlenmiş her istek ya bu çekişte
    // alınır ya da yeni görüntüyle denetlenir (iç geçiş kabul edilmiş isteği bayatlatamaz). Sınır
    // döngüsünde alınmaz (W4-K27 (5)); tek istisna SIL'de `adimla`'nın iç geçişidir (adımlama bitti →
    // duraklatildi; mimar kararı, W4-duraklat düzeltme turu): yalnız SIL'de, kısa süre ve sim zamanı
    // durmuşken alınır (HIL döngüsünde hiçbir zaman).
    std::unique_lock<std::mutex> gecis_kilidi() { return std::unique_lock<std::mutex>(uretici_m_); }

private:
    static int etki_yuvasi(const a3::Komut& k);
    a3::AlimSonucu kuyruga(const a3::Komut& k, const a3b::YiKarsilik& yi,
                          const std::optional<a3b::BilesikIstek>& bilesik = std::nullopt);   // uretici_m_ tutulurken
    // Çalıştırma denetimi komutunun giriş denetimi (`al` ve `on_denetim` ortak; uretici_m_ tutulurken).
    std::optional<a3::AlimSonucu> calistirma_denetle_(const a3::Komut& k, const a3::AnlikDurum& a) const;

    bool hil_ = false;
    // Bileşik komut yükü havuzu (Ö-3). Üyelerin EN ÜSTÜNDE tanımlıdır: `halka_` (ve havuz tutacağı taşıyabilecek
    // öteki alanlar) bundan ÖNCE yıkılır, tutacaklar canlı havuza bırakır.
    BilesikHavuzu bilesik_havuz_;
    std::atomic<bool> izleme_bekliyor_{false};
    // Üçlü tampon: dünya `arka_`'ya yazar ve `orta_` ile değiştirir; okuyucu `on_`'u okur.
    std::array<AnlikPod, 3> tampon_{};
    std::atomic<unsigned> orta_{1u};
    unsigned arka_ = 0;
    std::mutex okuyucu_m_;   // yalnız okuyucular arası (G/Ç ve sınama kancası); dünya almaz
    unsigned on_ = 2;
    struct Yuva {
        std::atomic<bool> dolu{false};
        std::atomic<std::uint64_t> sira{0};
        A3Giris g;
    };
    std::array<Yuva, kKisitYuva> kisit_;
    std::mutex uretici_m_;   // üreticiler arası (G/Ç ve sınama kancası) ve gecis_kilidi
    std::uint64_t sira_ = 0;
    std::vector<A3Giris> halka_;
    std::atomic<std::size_t> bas_{0};   // tüketici
    std::atomic<std::size_t> son_{0};   // üretici
    // G/Ç → dünya: yalnız son MANUAL isteği; üçlü tamponun 4 biti yeni örneği belirtir.
    std::array<A3Giris, 3> manual_{};
    std::atomic<unsigned> manual_orta_{1u};
    unsigned manual_yazan_ = 0u, manual_okuyan_ = 2u;
    // Ezilen `manual` kimlikleri (Ö-1): tek üretici (G/Ç; uretici_m_ altında), tek tüketici (dünya; kilitsiz).
    // Sayaçlar sınırsız artar (indeks = sayaç & (kapasite − 1)); doluluk = son − baş.
    std::array<EzilenManual, kEzilenKapasite> ezilen_{};
    std::atomic<std::size_t> ezilen_bas_{0}, ezilen_son_{0};
    // Çalıştırma denetimi yolları (tek üretici kilit altında, tek tüketici kilitsiz).
    struct DenetimYolu {
        std::array<A3Giris, kDenetimYolu + 1u> g{};
        std::atomic<std::size_t> bas{0};
        std::atomic<std::size_t> son{0};
    };
    DenetimYolu durdur_, denetim_;
    static bool yola_koy(DenetimYolu& y, A3Giris&& g);
    static void yoldan_al(DenetimYolu& y, std::vector<A3Giris>& cikti, std::size_t son);
};

}  // namespace ida::sunucu
