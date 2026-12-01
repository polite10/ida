// W5-tekrar-fizik — kaydın `fizik` düzeyinde yeniden koşturulması (A6 §4.6 (b); A3-K68, A3-K120, Tablo 4.15):
// bütünleme testleri (docs/gorevler/W5-tekrar-fizik.md). Kodu Sol ve Neon yazdı; bu dosyayı Claude (Sonnet)
// bağımsız olarak yazdı (K20). Karşı uç gerçek HTTP istemcisidir (tests/butunleme/a3_istemci); sim
// `ida::sunucu::kos` ile ayrı bir iş parçacığında koşar. Eşzamanlama sabit uykuyla değil olayla yapılır
// (`GET /durum` ve `GET /olaylar` yoklaması; her bekleyişin asılma sınırı vardır, ölçüt değildir).
//
//   tekrar_fizik_esitlik   SIL koşusu kaydedilir (güvence `fizik`); `yeniden_kostur` `duzey = fizik` kabul edilir,
//                          kip `tekrar_fizik`, koşu biter; tekrar dosyasının `fizik/durum` ve `fizik/adim_sonucu`
//                          iletileri özgün kayıtla bayt bayt aynıdır (iki kez art arda); kapanış alanları
//                          (`kaynak_run_id`); tekrardan sonra `sifirla` + `baslat` özgün koşuyla aynı fizik izini verir
//   tekrar_fizik_ret       A3-K68 ret sırası: şema 400; olmayan kayıt 404 `kayit_yok`; çöp ve bozuk dosya 422
//                          `kayit_okunamadi`; `olaylar` kademesi 422 `gecersiz_deger` + `ayrinti.gereken`; kayıtta
//                          elle arıza varsa 422 (yazılmadı sınırı); canlı koşuda 409 `gecersiz_durum`; bayat
//                          `beklenen_run_id`; `girdi` düzeyi kabul edilmez
//   tekrar_fizik_kaynaklar Kaynak türleri: yarıda durdurulmuş koşunun kaydı (durduruldu) bayt bayt aynı tekrar edilir;
//                          erken kapanan dosya (A6-K12, önek güvencesi) güvence önekinin son adımına dek tekrar edilir
//   tekrar_fizik_mudahale  A3-K120, Tablo 4.15: `tekrar_fizik`'te elle arıza kabul edilir, `tekrar_mudahalesi` olayı
//                          bir kez üretilir, kapanışta `canli_mudahale_adimi`, `guvence_nedenleri = canli_mudahale` ve
//                          `tekrar_guvencesi = yok`; yer istasyonu komutu 409 `kipte_gecersiz`; ilk ayrışma bildirilir
//
// Sınırlar (rapora yazıldı): sürüm/platform/özet uyuşmazlığı (409 `tekrar_kosulu_saglanmiyor`, `guvencesiz: true`)
// bu süreçte üretilemez: kayıt ve tekrar aynı derleme kimliğini taşır; o yol elle (eski ikiliyle alınmış kayıt)
// denendi. Sanal emniyet girdisi müdahalesi (A3-K120) bu testte YOKTUR: emniyet kod yoluna dokunulmadı ve bugünkü
// davranış sözleşmeden ayrıdır (rapora yazıldı).
#include "a3_istemci.hpp"
#include "ida/kayit/katalog.hpp"
#include "ida/kayit/okuyucu.hpp"
#include "ida/sunucu/sunucu.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <functional>
#include <iterator>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <thread>
#include <utility>
#include <vector>

#ifdef _WIN32
#include <process.h>
#else
#include <unistd.h>
#endif

#ifndef IDA_DEPO_KOKU
#define IDA_DEPO_KOKU "."
#endif

namespace {

namespace fs = std::filesystem;
namespace sunucu = ida::sunucu;
namespace kayit = ida::kayit;
using nlohmann::json;
using Http = ida::test::a3::HttpSonuc;

int g_hata = 0;

void dogrula(bool kosul, const std::string& ileti)
{
    std::printf("%s %s\n", kosul ? "GECTI " : "KALDI ", ileti.c_str());
    if (!kosul) {
        ++g_hata;
    }
}

// JSON alanı metinse değeri, yoksa ya da null ise boş (`run_id` `yuklendi`'de null'dır; `value` null'da istisna atar).
std::string metin(const json& j, const char* alan)
{
    return j.is_object() && j.contains(alan) && j[alan].is_string() ? j[alan].get<std::string>() : std::string();
}

std::string dosya_oku(const fs::path& p)
{
    std::ifstream f(p, std::ios::binary);
    return std::string((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
}

void dosya_yaz(const fs::path& p, const std::string& s)
{
    std::ofstream f(p, std::ios::binary);
    f.write(s.data(), static_cast<std::streamsize>(s.size()));
}

// Geçici depo kökü: `<kök>/scenarios`, `<kök>/assets/ornek/manifest.json`, `<kök>/protocol` (kayıt ekleri için)
// ve `<kök>/kayitlar`. `z1-olaylar.toml`, z1'in kayıt kademesi `olaylar` olan kopyasıdır.
struct GeciciKok {
    fs::path yol;
    explicit GeciciKok(const std::string& ad)
    {
#ifdef _WIN32
        const int pid = _getpid();
#else
        const int pid = static_cast<int>(::getpid());
#endif
        yol = fs::temp_directory_path() / ("ida_tekrar_fizik_" + ad + "_" + std::to_string(pid));
        std::error_code ec;
        fs::remove_all(yol, ec);
        fs::create_directories(yol / "scenarios");
        fs::create_directories(yol / "assets" / "ornek");
        fs::create_directories(yol / "protocol");
        const fs::path depo = IDA_DEPO_KOKU;
        for (const char* d : {"z1.toml", "ida0.toml"}) {
            fs::copy_file(depo / "scenarios" / d, yol / "scenarios" / d);
        }
        fs::copy_file(depo / "assets" / "ornek" / "manifest.json", yol / "assets" / "ornek" / "manifest.json");
        fs::copy_file(depo / "protocol" / "komutlar.json", yol / "protocol" / "komutlar.json");
        fs::copy_file(depo / "protocol" / "ida.xml", yol / "protocol" / "ida.xml");
        std::string z1 = dosya_oku(depo / "scenarios" / "z1.toml");
        const std::string anahtar = "[kalite]\nkamera = \"kapali\"\n";
        const std::size_t k = z1.find(anahtar);
        if (k != std::string::npos) {
            z1.insert(k + anahtar.size(), "kayit = \"olaylar\"\n");
        }
        dosya_yaz(yol / "scenarios" / "z1-olaylar.toml", z1);
        fs::create_directories(yol / "kayitlar");
    }
    ~GeciciKok()
    {
        std::error_code ec;
        fs::remove_all(yol, ec);
    }
    GeciciKok(const GeciciKok&) = delete;
    GeciciKok& operator=(const GeciciKok&) = delete;
    std::string dizge() const { return yol.generic_string(); }
    fs::path kayit_dizini() const { return yol / "kayitlar"; }
    fs::path kayit_yolu(const std::string& run_id) const { return kayit_dizini() / (run_id + ".mcap"); }
};

// `ida::sunucu::kos`u ayrı iş parçacığında koşturur; HTTP istemcisi.
class Oturum {
public:
    explicit Oturum(sunucu::Ayar a) : a_(std::move(a))
    {
        a_.a3_acik = true;
        a_.a3_port = 0;
        a_.gunluk = 0;
        a_.csv_uret = false;
        a_.a3_kapanis_bekleme_s = 0.0;
        a_.a3_hazir = [this](std::uint16_t p, const std::string& j) {
            std::lock_guard<std::mutex> kl(m_);
            port_ = p;
            jeton_ = j;
            cv_.notify_all();
        };
    }
    ~Oturum() { kapat(); }
    Oturum(const Oturum&) = delete;
    Oturum& operator=(const Oturum&) = delete;

    bool baslat(int bekle_ms = 60000)
    {
        sunucu::kapanis_sifirla();
        is_ = std::thread([this] {
            sonuc_ = sunucu::kos(a_);
            bitti_ = true;
            std::lock_guard<std::mutex> kl(m_);
            cv_.notify_all();
        });
        {
            std::unique_lock<std::mutex> kl(m_);
            if (!cv_.wait_for(kl, std::chrono::milliseconds(bekle_ms), [this] { return port_ != 0 || bitti_.load(); })) {
                return false;
            }
        }
        if (port_ == 0) {
            return false;
        }
        const Http y = ida::test::a3::http_istek(port_, jeton_, "POST", "/api/v1/istemciler", "{\"ad\":\"tekrar_fizik\"}");
        const auto k = y.govde.find("\"istemci_id\":");
        if (k == std::string::npos) {
            return false;
        }
        istemci_ = "Ida-Istemci: " + std::to_string(std::atoi(y.govde.c_str() + k + 13)) + "\r\n";
        return durum_bekle("yuklendi", 60000);
    }

    void kapat()
    {
        if (is_.joinable()) {
            sunucu::kapanis_iste();
            is_.join();
            sunucu::kapanis_sifirla();
        }
    }

    Http get(const std::string& yol, int bekle_ms = 15000)
    {
        return ida::test::a3::http_istek(port_, jeton_, "GET", "/api/v1" + yol, {}, {}, bekle_ms);
    }
    // Gövde `{` ile başlar; `istek_kimligi` eklenir.
    Http post(const std::string& yol, const std::string& govde, int bekle_ms = 60000)
    {
        char kimlik[32];
        std::snprintf(kimlik, sizeof kimlik, "%024x", static_cast<unsigned>(++istek_));
        const std::string g = "{\"istek_kimligi\":\"" + std::string(kimlik) + "\"," + govde.substr(1);
        return ida::test::a3::http_istek(port_, jeton_, "POST", "/api/v1" + yol, g, istemci_, bekle_ms);
    }

    json durum()
    {
        const Http y = get("/durum");
        const json j = json::parse(y.govde, nullptr, false);
        return j.is_object() ? j : json::object();
    }

    bool durum_bekle(const std::function<bool(const json&)>& kosul, int bekle_ms = 120000)
    {
        const auto son = std::chrono::steady_clock::now() + std::chrono::milliseconds(bekle_ms);
        while (std::chrono::steady_clock::now() < son) {
            if (kosul(durum())) {
                return true;
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
        }
        return false;
    }
    // `yuklendi`, yeni dünyanın kuruluşu bitince sayılır (özet null değil; W5-K58).
    bool durum_bekle(const std::string& ad, int bekle_ms = 120000)
    {
        return durum_bekle([&](const json& d) {
            return metin(d, "durum") == ad &&
                   (ad != "yuklendi" || (d.contains("senaryo_ozeti") && d["senaryo_ozeti"].is_string()));
        }, bekle_ms);
    }

    // Çalıştırma denetimi (güncel run_id ve durum_rev ile).
    Http kontrol(const std::string& ad, const std::string& ek = {})
    {
        const json d = durum();
        const std::string run =
            d.contains("run_id") && d["run_id"].is_string() ? "\"" + d["run_id"].get<std::string>() + "\"" : "null";
        son_beklenen_rev_ = d.value("durum_rev", std::uint64_t{0});
        std::string g = "{\"beklenen_run_id\":" + run + ",\"beklenen_durum_rev\":" + std::to_string(son_beklenen_rev_);
        g += ek.empty() ? "}" : "," + ek + "}";
        const Http y = post("/calistirma/" + ad, g);
        if (y.durum != 202) {
            std::printf("  KONTROL %s: HTTP %d %s\n", ad.c_str(), y.durum, y.kod().c_str());
        }
        return y;
    }

    // `hiz` komutu uygulanınca `durum_rev` artar (A3-K122): uygulanana dek beklenir.
    bool hiz(double carpan, int bekle_ms = 60000)
    {
        const Http y = kontrol("hiz", "\"carpan\":" + std::to_string(carpan));
        const std::uint64_t once = son_beklenen_rev_;
        return y.durum == 202 &&
               durum_bekle([&](const json& d) { return d.value("durum_rev", std::uint64_t{0}) > once; }, bekle_ms);
    }

    // Etkin çalıştırma kimliği (yoksa boş).
    std::string run_id() { return metin(durum(), "run_id"); }

    // `bitti` durumu kayıt dosyasının kapanışından önce görünür (A3-K108: kayıt koşu bitince kapanır, sonrasında):
    // dosyayı okumadan önce `GET /kayitlar` listesinde `kapanmis: true` görülene dek beklenir.
    bool kayit_kapandi_bekle(const std::string& id, int bekle_ms = 60000)
    {
        const auto son = std::chrono::steady_clock::now() + std::chrono::milliseconds(bekle_ms);
        while (std::chrono::steady_clock::now() < son) {
            const json j = json::parse(get("/kayitlar").govde, nullptr, false);
            if (j.is_object() && j.contains("kayitlar") && j["kayitlar"].is_array()) {
                for (const json& e : j["kayitlar"]) {
                    if (metin(e, "run_id") == id && e.value("kapanmis", false)) {
                        return true;
                    }
                }
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
        }
        return false;
    }

    // Bir SIL koşusunu baştan sona kaydeder: `baslat`, en hızlıya al, `bitti`. Dönen değer kaydın `run_id`'si.
    std::string kaydet()
    {
        if (kontrol("baslat").durum != 202 || !durum_bekle("kosuyor", 60000) || !hiz(0.0)) {
            return {};
        }
        std::string id;
        if (!durum_bekle([&](const json& d) {
                id = metin(d, "run_id");
                return metin(d, "durum") == "bitti" && !id.empty();
            })) {
            return {};
        }
        return kayit_kapandi_bekle(id) ? id : std::string();
    }

    // `yeniden_kostur` (düzey `fizik` ya da verilen); gövde ek alanlarla.
    Http tekrar(const std::string& kaynak, const std::string& duzey = "fizik", const std::string& ek = {})
    {
        std::string e = "\"run_id\":\"" + kaynak + "\",\"duzey\":\"" + duzey + "\"";
        if (!ek.empty()) {
            e += "," + ek;
        }
        return kontrol("yeniden_kostur", e);
    }

    // Kabul edilen tekrarın koştuğunu bekler (kip `tekrar_fizik`, `kosuyor`); dönen değer tekrarın `run_id`'si.
    std::string tekrar_kosuyor(const std::string& onceki, int bekle_ms = 60000)
    {
        std::string id;
        if (!durum_bekle([&](const json& d) {
                id = metin(d, "run_id");
                return metin(d, "durum") == "kosuyor" && metin(d, "kip") == "tekrar_fizik" &&
                       !id.empty() && id != onceki;
            }, bekle_ms)) {
            return {};
        }
        return id;
    }

    // Kabul edilen tekrarın bitişini bekler; dönen değer tekrar koşusunun `run_id`'si (kip `tekrar_fizik`).
    std::string tekrar_bitir(const std::string& onceki, int bekle_ms = 120000)
    {
        std::string id;
        if (!durum_bekle([&](const json& d) {
                id = metin(d, "run_id");
                return metin(d, "durum") == "bitti" && metin(d, "kip") == "tekrar_fizik" &&
                       !id.empty() && id != onceki;
            }, bekle_ms)) {
            return {};
        }
        return kayit_kapandi_bekle(id) ? id : std::string();
    }

    // `GET /olaylar` içinde, adı `tur` olan olaylar (sıra düzeniyle).
    std::vector<json> olaylar(const std::string& tur)
    {
        const Http y = get("/olaylar?sonra=0&en_cok=1000");
        const json j = json::parse(y.govde, nullptr, false);
        std::vector<json> r;
        if (j.is_object() && j.contains("olaylar") && j["olaylar"].is_array()) {
            for (const json& o : j["olaylar"]) {
                if (o.value("tur", std::string()) == tur) {
                    r.push_back(o);
                }
            }
        }
        return r;
    }

private:
    sunucu::Ayar a_;
    std::thread is_;
    std::mutex m_;
    std::condition_variable cv_;
    std::uint16_t port_ = 0;
    std::string jeton_, istemci_;
    std::atomic<int> istek_{0};
    std::uint64_t son_beklenen_rev_ = 0;
    std::atomic<bool> bitti_{false};
    sunucu::Sonuc sonuc_;
};

sunucu::Ayar dosya_ayari(const GeciciKok& k, const std::string& senaryo, double hiz = 0.0, std::uint32_t ilk_sira = 1)
{
    sunucu::Ayar a;
    a.senaryo_dosyasi = "scenarios/" + senaryo;
    a.depo_koku = k.dizge();
    a.a3_bekle = true;
    a.a3_surekli = true;
    a.kayit_acik = true;
    a.kayit_dizini = k.kayit_dizini().generic_string();
    if (hiz > 0.0) {
        a.sil_hiz = hiz;
        a.sil_hiz_verildi = true;
    }
    a.kayit_ilk_sira = ilk_sira;
    return a;
}

// ------------------------------------------------------------------------------------------------ kayıt okuma

using IletiKopyasi = std::pair<std::int64_t, std::vector<std::uint8_t>>;

struct KayitOkundu {
    std::unique_ptr<kayit::Okuyucu> okuyucu;
    kayit::AcmaHatasi hata{};
    bool tamam() const { return okuyucu != nullptr; }
};

KayitOkundu kayit_ac(const fs::path& yol)
{
    KayitOkundu k;
    k.okuyucu = kayit::Okuyucu::ac(yol, k.hata);
    return k;
}

// Bir kanalın bütün iletileri (log_time, yük baytları).
std::vector<IletiKopyasi> kanal_iletileri(kayit::Okuyucu& o, std::string_view konu)
{
    std::vector<IletiKopyasi> r;
    const kayit::KanalTanimi* t = kayit::kanal_bul(konu);
    if (t == nullptr) {
        return r;
    }
    const std::array<const kayit::KanalTanimi*, 1> suz{t};
    o.suz(suz);
    kayit::Ileti i;
    while (o.sonraki(i)) {
        r.emplace_back(i.log_time, std::vector<std::uint8_t>(i.veri.begin(), i.veri.end()));
    }
    return r;
}

std::string ust_deger(const kayit::UstVeri& u, std::string_view ad)
{
    const auto it = u.find(ad);
    return it == u.end() ? std::string() : it->second;
}

// İlk ayrışan örnek (yoksa -1); uzunluk farkı da ayrışmadır.
long ilk_fark(const std::vector<IletiKopyasi>& a, const std::vector<IletiKopyasi>& b)
{
    const std::size_t n = std::min(a.size(), b.size());
    for (std::size_t i = 0; i < n; ++i) {
        if (a[i] != b[i]) {
            return static_cast<long>(i);
        }
    }
    return a.size() == b.size() ? -1L : static_cast<long>(n);
}

bool ayrinti_gereken_iceriyor(const Http& y, const std::string& ad)
{
    const json j = json::parse(y.govde, nullptr, false);
    if (!j.is_object() || !j.contains("hata") || !j["hata"].is_object() || !j["hata"].contains("ayrinti")) {
        return false;
    }
    const json gereken = j["hata"]["ayrinti"].value("gereken", json::array());
    return std::find(gereken.begin(), gereken.end(), json(ad)) != gereken.end();
}

bool ayrisma_olayi_var(Oturum& o)
{
    const auto uyarilar = o.olaylar("uyari");
    return std::any_of(uyarilar.begin(), uyarilar.end(), [](const json& e) {
        return e.contains("ayrinti") && e["ayrinti"].value("kod", std::string()) == "tekrar_fizik_ayrisma";
    });
}

// ------------------------------------------------------------------------------------------------ testler

int test_esitlik()
{
    GeciciKok k("esitlik");
    Oturum o(dosya_ayari(k, "z1.toml"));
    if (!o.baslat()) {
        dogrula(false, "sim başladı ve A3 dinliyor");
        return g_hata;
    }
    const std::string src = o.kaydet();
    dogrula(!src.empty(), "kaynak SIL koşusu bitti ve kaydedildi (" + src + ")");
    if (src.empty()) {
        return g_hata;
    }
    {
        const Http y = o.get("/kayitlar/" + src);
        const json j = json::parse(y.govde, nullptr, false);
        const std::string guvence = j.is_object() && j.contains("ozet") && j["ozet"].is_object()
                                        ? j["ozet"].value("tekrar_guvencesi", std::string("?"))
                                        : std::string("?");
        dogrula(y.durum == 200 && guvence == "fizik",
                "kaynak kaydın tekrar_guvencesi = fizik (HTTP " + std::to_string(y.durum) + " " + guvence + ")");
    }
    auto kaynak = kayit_ac(k.kayit_yolu(src));
    dogrula(kaynak.tamam() && kaynak.okuyucu->ozet().saglam(), "kaynak dosya sağlam kapandı");
    if (!kaynak.tamam()) {
        return g_hata;
    }
    const auto durum_k = kanal_iletileri(*kaynak.okuyucu, "fizik/durum");
    const auto adim_k = kanal_iletileri(*kaynak.okuyucu, "fizik/adim_sonucu");
    dogrula(!durum_k.empty() && !adim_k.empty(),
            "kaynakta fizik/durum (" + std::to_string(durum_k.size()) + ") ve fizik/adim_sonucu (" +
                std::to_string(adim_k.size()) + ") iletileri var");

    std::string onceki = src;
    for (int tur = 1; tur <= 2; ++tur) {
        const std::string t = "tekrar " + std::to_string(tur) + ": ";
        const Http y = o.tekrar(src);
        dogrula(y.durum == 202, t + "yeniden_kostur kabul edildi (HTTP " + std::to_string(y.durum) + " " + y.kod() + ")");
        const std::string rep = o.tekrar_bitir(onceki);
        dogrula(!rep.empty(), t + "koşu bitti, kip tekrar_fizik, yeni run_id");
        if (rep.empty()) {
            return g_hata;
        }
        onceki = rep;
        const json d = o.durum();
        dogrula(metin(d, "kip") == "tekrar_fizik" && metin(d, "durum") == "bitti" &&
                    d.value("gecerli", false),
                t + "durum bitti, kip tekrar_fizik, gecerli");
        auto tekrari = kayit_ac(k.kayit_yolu(rep));
        dogrula(tekrari.tamam() && tekrari.okuyucu->ozet().saglam(), t + "dosya sağlam kapandı");
        if (!tekrari.tamam()) {
            return g_hata;
        }
        const auto& ust = tekrari.okuyucu->ozet().ust_veri;
        dogrula(ust_deger(ust, "kip") == "tekrar_fizik" && ust_deger(ust, "kaynak_run_id") == src &&
                    ust_deger(ust, "guvencesiz_nedenler").empty(),
                t + "üst veri kip=tekrar_fizik, kaynak_run_id=kaynak, guvencesiz_nedenler yok");
        const auto durum_t = kanal_iletileri(*tekrari.okuyucu, "fizik/durum");
        const auto adim_t = kanal_iletileri(*tekrari.okuyucu, "fizik/adim_sonucu");
        dogrula(ilk_fark(durum_k, durum_t) == -1,
                t + "fizik/durum bayt bayt aynı (" + std::to_string(durum_t.size()) + " ileti; ilk fark " +
                    std::to_string(ilk_fark(durum_k, durum_t)) + ")");
        dogrula(ilk_fark(adim_k, adim_t) == -1,
                t + "fizik/adim_sonucu bayt bayt aynı (" + std::to_string(adim_t.size()) + " ileti)");
        dogrula(!ayrisma_olayi_var(o), t + "ayrışma yok: ayrışma uyarısı üretilmedi");
        const auto& kap = tekrari.okuyucu->ozet().kapanis;
        dogrula(kap.has_value() && ust_deger(*kap, "bitis_durumu") == "bitti" &&
                    ust_deger(*kap, "canli_mudahale_adimi").empty(),
                t + "kapanış bitti ve canlı müdahale adımı yok");
    }

    // Tekrardan sonra aynı süreçte yeni koşu: dünya durumu sızmaz (özgün koşuyla aynı fizik izi).
    dogrula(o.kontrol("sifirla").durum == 202 && o.durum_bekle("yuklendi"), "tekrardan sonra sıfırla");
    const std::string yeni = o.kaydet();
    dogrula(!yeni.empty() && yeni != src, "tekrardan sonra yeni SIL koşusu bitti (" + yeni + ")");
    if (!yeni.empty()) {
        auto y2 = kayit_ac(k.kayit_yolu(yeni));
        dogrula(y2.tamam() && ilk_fark(durum_k, kanal_iletileri(*y2.okuyucu, "fizik/durum")) == -1,
                "tekrardan sonraki yeni koşunun fizik/durum izi özgün koşuyla bayt bayt aynı");
    }
    o.kapat();
    return g_hata;
}

int test_ret()
{
    GeciciKok k("ret");

    // Önce `olaylar` kademeli kaynak (ayrı oturum: senaryo farklı).
    std::string src_olaylar;
    {
        Oturum o(dosya_ayari(k, "z1-olaylar.toml"));
        if (!o.baslat()) {
            dogrula(false, "olaylar kademeli oturum başladı");
            return g_hata;
        }
        src_olaylar = o.kaydet();
        dogrula(!src_olaylar.empty(), "kayıt kademesi olaylar olan kaynak koşu bitti");
        o.kapat();
    }

    Oturum o(dosya_ayari(k, "z1.toml", 1.0));   // gerçek zaman: kaynaklar `hiz 0` ile hızlandırılır
    if (!o.baslat()) {
        dogrula(false, "sim başladı ve A3 dinliyor");
        return g_hata;
    }
    // Elle arızalı kaynak: koşuya arıza eklenir, sonra en hızlıya alınır.
    std::string src_ariza;
    {
        dogrula(o.kontrol("baslat").durum == 202 && o.durum_bekle("kosuyor", 60000), "elle arızalı kaynak koşusu başladı");
        const std::string run = o.run_id();
        const Http ya = o.post("/arizalar",
                               "{\"beklenen_run_id\":\"" + run + "\",\"tanim\":{\"sinif\":\"aktuator\",\"tur\":\"itki_carpani\","
                               "\"hedef\":\"t5\",\"siddet\":{\"carpan\":0.3},\"sure_ns\":0,\"baslangic\":\"hemen\"}}");
        dogrula(ya.durum == 202, "koşu sırasında elle arıza kabul edildi (HTTP " + std::to_string(ya.durum) + " " + ya.kod() + ")");
        dogrula(o.hiz(0.0), "elle arızalı kaynak en hızlıya alındı");
        dogrula(o.durum_bekle("bitti"), "elle arızalı kaynak bitti");
        src_ariza = o.run_id();
    }
    // Temiz kaynak.
    dogrula(o.kontrol("sifirla").durum == 202 && o.durum_bekle("yuklendi"), "sıfırla");
    const std::string src = o.kaydet();
    dogrula(!src.empty() && src != src_ariza, "temiz kaynak koşu bitti");
    if (src.empty() || src_olaylar.empty() || src_ariza.empty()) {
        return g_hata;
    }

    // Şema: bozuk düzey ve bozuk run_id biçimi (A3-K23 şema denetimi, ön denetimden önce).
    {
        const Http y = o.tekrar(src, "hepsi");
        dogrula(y.durum == 400 && y.kod() == "gecersiz_istek",
                "bilinmeyen düzey 400 gecersiz_istek (HTTP " + std::to_string(y.durum) + " " + y.kod() + ")");
        const Http y2 = o.tekrar("../etc/passwd");
        dogrula(y2.durum == 400 && y2.kod() == "gecersiz_istek",
                "run_id biçimi bozuk 400 gecersiz_istek (HTTP " + std::to_string(y2.durum) + ")");
    }
    // `girdi` ve `yeniden_kurma` düzeyleri bu dilimde yazılmadı: kabul edilmez (202 değil).
    for (const char* dz : {"girdi", "yeniden_kurma"}) {
        const Http y = o.tekrar(src, dz);
        dogrula(y.durum >= 400,
                std::string("düzey ") + dz + " bu dilimde kabul edilmez (HTTP " + std::to_string(y.durum) + " " + y.kod() + ")");
    }
    // A3-K68: kayıt yok → 404 kayit_yok.
    {
        const Http y = o.tekrar("20200101-000000-abcdef");
        dogrula(y.durum == 404 && y.kod() == "kayit_yok",
                "olmayan kayıt 404 kayit_yok (HTTP " + std::to_string(y.durum) + " " + y.kod() + ")");
    }
    // A3-K68: okunamıyor → 422 kayit_okunamadi (çöp dosya; bir bayt bozulmuş gerçek kayıt; kuyruğu kesik kayıt).
    {
        const std::string cop = "20200101-000001-abcdef";
        dosya_yaz(k.kayit_yolu(cop), std::string(1200, 'x'));
        const Http y = o.tekrar(cop);
        dogrula(y.durum == 422 && y.kod() == "kayit_okunamadi",
                "çöp dosya 422 kayit_okunamadi (HTTP " + std::to_string(y.durum) + " " + y.kod() + ")");
        std::string veri = dosya_oku(k.kayit_yolu(src));
        const std::size_t orta = veri.size() / 2;
        veri[orta] = static_cast<char>(veri[orta] ^ 0x5a);
        const std::string bozuk = "20200101-000002-abcdef";
        dosya_yaz(k.kayit_yolu(bozuk), veri);
        const Http y2 = o.tekrar(bozuk);
        dogrula(y2.durum == 422 && y2.kod() == "kayit_okunamadi",
                "ortası bozulmuş kayıt 422 kayit_okunamadi (HTTP " + std::to_string(y2.durum) + " " + y2.kod() + ")");
        const std::string kesik = "20200101-000003-abcdef";
        dosya_yaz(k.kayit_yolu(kesik), dosya_oku(k.kayit_yolu(src)).substr(0, 20000));
        const Http y3 = o.tekrar(kesik);
        dogrula(y3.durum == 422, "kuyruğu kesik kayıt 422 (HTTP " + std::to_string(y3.durum) + " " + y3.kod() + ")");
    }
    // A3-K68: kademe/kanal gereği sağlanmıyor → 422 gecersiz_deger + ayrinti.gereken.
    {
        const Http y = o.tekrar(src_olaylar);
        dogrula(y.durum == 422 && y.kod() == "gecersiz_deger" && ayrinti_gereken_iceriyor(y, "telemetri"),
                "olaylar kademeli kayıt 422 gecersiz_deger, ayrinti.gereken telemetri içerir (HTTP " +
                    std::to_string(y.durum) + " " + y.govde.substr(0, 160) + ")");
    }
    // Elle arıza içeren kaynak: bu sürücü kayıttaki elle arızayı yeniden uygulamaz (YAZILMADI): sessizce yanlış
    // koşmak yerine 422 gecersiz_deger ile reddeder. Elle arızanın yeniden uygulanması yazılınca bu beklenti değişir.
    {
        const Http y = o.tekrar(src_ariza);
        dogrula(y.durum == 422 && y.kod() == "gecersiz_deger" && ayrinti_gereken_iceriyor(y, "senaryodan_uygulanan_ariza"),
                "elle arızalı kayıt 422 gecersiz_deger senaryodan_uygulanan_ariza (HTTP " + std::to_string(y.durum) + " " +
                    y.govde.substr(0, 160) + ")");
    }
    // Bayat beklenen_run_id: ön denetim (A3-K54, K124) → 409 beklenen_durum_uyusmuyor.
    {
        const json d = o.durum();
        const std::string g = "{\"beklenen_run_id\":\"20200101-000009-ffffff\",\"beklenen_durum_rev\":" +
                              std::to_string(d.value("durum_rev", std::uint64_t{0})) + ",\"run_id\":\"" + src +
                              "\",\"duzey\":\"fizik\"}";
        const Http y = o.post("/calistirma/yeniden_kostur", g);
        dogrula(y.durum == 409 && y.kod() == "beklenen_durum_uyusmuyor",
                "bayat beklenen_run_id 409 beklenen_durum_uyusmuyor (HTTP " + std::to_string(y.durum) + " " + y.kod() + ")");
    }
    // Ret edilen istekler durumu değiştirmedi: hâlâ `bitti` ve yeni kayıt dosyası açılmadı (üç gerçek kaynak).
    {
        std::size_t kayit_sayisi = 0;
        for (const auto& e : fs::directory_iterator(k.kayit_dizini())) {
            if (e.path().filename().string().rfind("2020", 0) != 0) {
                ++kayit_sayisi;
            }
        }
        dogrula(metin(o.durum(), "durum") == "bitti" && kayit_sayisi == 3u,
                "ret edilen istekler durumu ve kayıt dizinini değiştirmedi (gerçek kayıt dosyası: " + std::to_string(kayit_sayisi) + ")");
    }
    // Canlı koşuda yeniden_kostur: Tablo 4.7a → 409 gecersiz_durum (gerçek zamanlı koşu sürerken).
    {
        dogrula(o.kontrol("sifirla").durum == 202 && o.durum_bekle("yuklendi"), "sıfırla");
        dogrula(o.kontrol("baslat").durum == 202 && o.durum_bekle("kosuyor", 60000), "canlı koşu başladı (gerçek zaman)");
        const Http y = o.tekrar(src);
        dogrula(y.durum == 409 && y.kod() == "gecersiz_durum",
                "canlı koşuda yeniden_kostur 409 gecersiz_durum (HTTP " + std::to_string(y.durum) + " " + y.kod() + ")");
        dogrula(o.kontrol("durdur").durum == 202 && o.durum_bekle("durduruldu", 60000), "canlı koşu durduruldu");
        // Durdurulmuş durumdan tekrar serbest (Tablo 4.7a): kabul edilir ve biter.
        const std::string durdurulan = o.run_id();
        const Http y2 = o.tekrar(src);
        dogrula(y2.durum == 202, "durduruldu durumundan yeniden_kostur kabul edilir (HTTP " + std::to_string(y2.durum) + " " + y2.kod() + ")");
        dogrula(!o.tekrar_kosuyor(durdurulan).empty() && o.hiz(0.0), "tekrar koşuyor ve en hızlıya alındı");
        dogrula(!o.tekrar_bitir(durdurulan).empty(), "durdurulmuş durumdan başlayan tekrar bitti");
    }
    o.kapat();
    return g_hata;
}

int test_kaynaklar()
{
    GeciciKok k("kaynaklar");
    // (1) Yarıda durdurulmuş koşunun kaydı: gerçek zamanlı koşu, sim zamanı ilerleyince `durdur`.
    {
        Oturum o(dosya_ayari(k, "z1.toml", 1.0));
        if (!o.baslat()) {
            dogrula(false, "sim başladı ve A3 dinliyor");
            return g_hata;
        }
        dogrula(o.kontrol("baslat").durum == 202 && o.durum_bekle("kosuyor", 60000), "yarıda durdurulacak koşu başladı");
        dogrula(o.durum_bekle([](const json& d) { return d.value("sim_t_ns", std::int64_t{0}) > 500'000'000; }, 60000),
                "koşu 0,5 sim saniyesini geçti");
        dogrula(o.kontrol("durdur").durum == 202 && o.durum_bekle("durduruldu", 60000), "koşu durduruldu");
        const std::string src = o.run_id();
        dogrula(!src.empty() && o.kayit_kapandi_bekle(src), "durdurulan koşunun kaydı kapandı");
        auto kaynak = kayit_ac(k.kayit_yolu(src));
        dogrula(kaynak.tamam() && kaynak.okuyucu->ozet().saglam() && kaynak.okuyucu->ozet().kapanis &&
                    ust_deger(*kaynak.okuyucu->ozet().kapanis, "bitis_durumu") == "durduruldu",
                "kaynak dosya sağlam ve bitis_durumu durduruldu");
        if (!kaynak.tamam()) {
            return g_hata;
        }
        const auto durum_k = kanal_iletileri(*kaynak.okuyucu, "fizik/durum");
        const auto adim_k = kanal_iletileri(*kaynak.okuyucu, "fizik/adim_sonucu");
        dogrula(!durum_k.empty() && durum_k.size() < 18001u, "durdurulan kayıt kısadır (" + std::to_string(durum_k.size()) + " fizik/durum)");
        const Http y = o.tekrar(src);
        dogrula(y.durum == 202, "durdurulmuş kaynak: yeniden_kostur kabul edildi (HTTP " + std::to_string(y.durum) + " " + y.kod() + ")");
        const std::string rep = o.tekrar_bitir(src);
        dogrula(!rep.empty(), "durdurulmuş kaynağın tekrarı bitti");
        if (!rep.empty()) {
            auto tekrari = kayit_ac(k.kayit_yolu(rep));
            dogrula(tekrari.tamam() && tekrari.okuyucu->ozet().saglam(), "tekrar dosyası sağlam kapandı");
            if (tekrari.tamam()) {
                const auto durum_t = kanal_iletileri(*tekrari.okuyucu, "fizik/durum");
                const auto adim_t = kanal_iletileri(*tekrari.okuyucu, "fizik/adim_sonucu");
                dogrula(ilk_fark(durum_k, durum_t) == -1,
                        "durdurulmuş kaynağın tekrarı: fizik/durum bayt bayt aynı (" + std::to_string(durum_k.size()) + " / " +
                            std::to_string(durum_t.size()) + ")");
                dogrula(ilk_fark(adim_k, adim_t) == -1, "durdurulmuş kaynağın tekrarı: fizik/adim_sonucu bayt bayt aynı");
            }
        }
        o.kapat();
    }
    // (2) Erken kapanan dosya (A6-K12): A3 kapalı koşuda ilk fizik adımları yazılır, dosya `sinira_ulasti` ile kapanır
    // (önek güvencesi, `fizik` düzeyi yalnız yazılan adımlar için). Kapanış kaydının `son_adim_no`su bu durumda 0'dır
    // (ilk taslak): sürücü sınırı güvence önekinden alır (A6-K33).
    std::string src;
    {
        sunucu::Ayar a = dosya_ayari(k, "z1.toml", 0.0, 0xFFFFFFFFu - 400u);
        a.a3_acik = false;
        a.a3_bekle = false;
        a.a3_surekli = false;
        a.gunluk = 0;
        a.csv_uret = false;
        sunucu::kapanis_sifirla();
        const sunucu::Sonuc sonuc = sunucu::kos(a);
        src = sonuc.kayit.run_id;
        dogrula(sonuc.tamam && !src.empty() && sonuc.kayit.dosya_kapandi, "A3 kapalı, erken kapanan kayıtlı koşu bitti (" + sonuc.hata + ")");
    }
    if (src.empty()) {
        return g_hata;
    }
    auto kaynak = kayit_ac(k.kayit_yolu(src));
    if (!kaynak.tamam() || !kaynak.okuyucu->ozet().kapanis) {
        dogrula(false, "erken kapanan kayıt okunur");
        return g_hata;
    }
    const auto& kap = *kaynak.okuyucu->ozet().kapanis;
    dogrula(ust_deger(kap, "bitis_durumu") == "sinira_ulasti" && !ust_deger(kap, "guvence_on_eki_son_adim").empty(),
            "kaynak A6-K12 sınırıyla kapandı ve önek güvencesi taşır (" + ust_deger(kap, "bitis_durumu") + ", önek " +
                ust_deger(kap, "guvence_on_eki_son_adim") + ")");
    const auto durum_k = kanal_iletileri(*kaynak.okuyucu, "fizik/durum");
    dogrula(!durum_k.empty() && durum_k.size() < 18001u, "erken kapanan kayıt kısadır (" + std::to_string(durum_k.size()) + " fizik/durum)");
    Oturum o(dosya_ayari(k, "z1.toml"));
    if (!o.baslat()) {
        dogrula(false, "tekrar oturumu başladı");
        return g_hata;
    }
    const Http y = o.tekrar(src);
    dogrula(y.durum == 202, "erken kapanan kaynak: yeniden_kostur kabul edildi (HTTP " + std::to_string(y.durum) + " " + y.govde.substr(0, 200) + ")");
    const std::string rep = o.tekrar_bitir(src);
    dogrula(!rep.empty(), "erken kapanan kaynağın tekrarı bitti");
    if (!rep.empty()) {
        auto tekrari = kayit_ac(k.kayit_yolu(rep));
        dogrula(tekrari.tamam() && tekrari.okuyucu->ozet().saglam(), "tekrar dosyası sağlam kapandı");
        if (tekrari.tamam()) {
            const auto durum_t = kanal_iletileri(*tekrari.okuyucu, "fizik/durum");
            // Tekrar, kaynağın güvence önekinden (123. adım) uzun koşmaz; durum örnekleri kaynağın önekiyle aynıdır.
            const bool onek = !durum_t.empty() && durum_t.size() <= durum_k.size();
            dogrula(onek && ilk_fark(std::vector<IletiKopyasi>(durum_k.begin(), durum_k.begin() + static_cast<std::ptrdiff_t>(durum_t.size())),
                                     durum_t) == -1,
                    "erken kapanan kaynağın tekrarı: fizik/durum kaynağın önekiyle bayt bayt aynı (" + std::to_string(durum_t.size()) +
                        " / " + std::to_string(durum_k.size()) + ")");
            dogrula(tekrari.okuyucu->ozet().kapanis && ust_deger(*tekrari.okuyucu->ozet().kapanis, "son_adim_no") ==
                                                           ust_deger(kap, "guvence_on_eki_son_adim"),
                    "tekrar önek güvencesinin son adımında bitti (son_adim_no " +
                        (tekrari.okuyucu->ozet().kapanis ? ust_deger(*tekrari.okuyucu->ozet().kapanis, "son_adim_no") : std::string("?")) + ")");
        }
    }
    o.kapat();
    return g_hata;
}

int test_mudahale()
{
    GeciciKok k("mudahale");
    Oturum o(dosya_ayari(k, "z1.toml", 1.0));   // tekrar gerçek zamanda başlar (A3-K120 müdahalesi için zaman tanır)
    if (!o.baslat()) {
        dogrula(false, "sim başladı ve A3 dinliyor");
        return g_hata;
    }
    const std::string src = o.kaydet();
    dogrula(!src.empty(), "kaynak SIL koşusu bitti (" + src + ")");
    if (src.empty()) {
        return g_hata;
    }
    const Http y = o.tekrar(src);
    dogrula(y.durum == 202, "yeniden_kostur kabul edildi (HTTP " + std::to_string(y.durum) + " " + y.kod() + ")");
    const std::string rep = o.tekrar_kosuyor(src);
    dogrula(!rep.empty(), "tekrar koşuyor, kip tekrar_fizik");
    if (rep.empty()) {
        return g_hata;
    }
    dogrula(o.olaylar("tekrar_mudahalesi").empty(), "müdahale öncesi tekrar_mudahalesi olayı yok");

    // A3-K120, Tablo 4.15: yer istasyonu komutu tekrar_fizik'te 409 kipte_gecersiz (bu kipte kart yoktur).
    {
        const Http gy = o.post("/yer_istasyonu/komut",
                               "{\"beklenen_run_id\":\"" + rep + "\",\"komut\":\"manual\",\"parametreler\":{\"axes\":[0.1,0,0,0,0,0]}}");
        dogrula(gy.durum == 409 && gy.kod() == "kipte_gecersiz",
                "yer istasyonu komutu 409 kipte_gecersiz (HTTP " + std::to_string(gy.durum) + " " + gy.kod() + ")");
    }
    // Arıza ekleme kabul edilir; ilk müdahalede `tekrar_mudahalesi` olayı bir kez üretilir.
    const std::string ariza1 =
        "{\"beklenen_run_id\":\"" + rep + "\",\"tanim\":{\"sinif\":\"aktuator\",\"tur\":\"itki_carpani\",\"hedef\":\"t5\","
        "\"siddet\":{\"carpan\":0.3},\"sure_ns\":0,\"baslangic\":\"hemen\"}}";
    const std::string ariza2 =
        "{\"beklenen_run_id\":\"" + rep + "\",\"tanim\":{\"sinif\":\"aktuator\",\"tur\":\"itki_carpani\",\"hedef\":\"t6\","
        "\"siddet\":{\"carpan\":0.5},\"sure_ns\":0,\"baslangic\":\"hemen\"}}";
    const Http a1 = o.post("/arizalar", ariza1);
    dogrula(a1.durum == 202, "tekrar_fizik'te elle arıza kabul edildi (HTTP " + std::to_string(a1.durum) + " " + a1.kod() + ")");
    std::vector<json> mud;
    dogrula(o.durum_bekle([&](const json&) {
                mud = o.olaylar("tekrar_mudahalesi");
                return !mud.empty();
            }, 60000),
            "tekrar_mudahalesi olayı üretildi");
    std::uint64_t mud_adim = 0;
    if (!mud.empty()) {
        const json& ay = mud.front()["ayrinti"];
        mud_adim = ay.value("uygulama_adimi", std::uint64_t{0});
        dogrula(ay.value("tur", std::string()) == "ariza" && ay.value("komut_no", 0) > 0 && mud_adim > 0,
                "tekrar_mudahalesi: tur=ariza, komut_no, uygulama_adimi (" + std::to_string(mud_adim) + ")");
    }
    const Http a2 = o.post("/arizalar", ariza2);
    dogrula(a2.durum == 202, "ikinci elle arıza kabul edildi (HTTP " + std::to_string(a2.durum) + ")");
    dogrula(o.durum_bekle([&](const json&) {
                // İkinci arızanın uygulandığı `ariza_degisti` olayından görülür.
                std::size_t uygulanan = 0;
                for (const json& e : o.olaylar("ariza_degisti")) {
                    if (e.contains("ayrinti") && e["ayrinti"].value("kaynak", std::string()) == "elle" &&
                        e["ayrinti"].value("islem", std::string()) == "uygulandi") {
                        ++uygulanan;
                    }
                }
                return uygulanan >= 2u;
            }, 60000),
            "iki elle arıza da uygulandı");
    dogrula(o.olaylar("tekrar_mudahalesi").size() == 1u, "tekrar_mudahalesi olayı koşu başına bir kez");

    // Tamamla ve kapanış kaydını denetle.
    dogrula(o.hiz(0.0), "tekrar en hızlıya alındı");
    dogrula(o.tekrar_bitir(src) == rep, "tekrar bitti");
    auto tekrari = kayit_ac(k.kayit_yolu(rep));
    dogrula(tekrari.tamam() && tekrari.okuyucu->ozet().saglam(), "tekrar dosyası sağlam kapandı");
    if (tekrari.tamam() && tekrari.okuyucu->ozet().kapanis) {
        const auto& kap = *tekrari.okuyucu->ozet().kapanis;
        dogrula(ust_deger(kap, "tekrar_guvencesi") == "yok", "kapanış tekrar_guvencesi = yok (" + ust_deger(kap, "tekrar_guvencesi") + ")");
        dogrula(ust_deger(kap, "guvence_nedenleri").find("canli_mudahale") != std::string::npos,
                "kapanış guvence_nedenleri canli_mudahale içerir (" + ust_deger(kap, "guvence_nedenleri") + ")");
        dogrula(mud_adim > 0 && ust_deger(kap, "canli_mudahale_adimi") == std::to_string(mud_adim),
                "kapanış canli_mudahale_adimi = olaydaki uygulama adımı (" + ust_deger(kap, "canli_mudahale_adimi") + ")");
        auto kaynak = kayit_ac(k.kayit_yolu(src));
        if (kaynak.tamam()) {
            dogrula(ilk_fark(kanal_iletileri(*kaynak.okuyucu, "fizik/durum"), kanal_iletileri(*tekrari.okuyucu, "fizik/durum")) >= 0,
                    "arıza müdahalesi fizik izini özgün kayıttan ayırdı");
        }
    } else {
        dogrula(false, "tekrar dosyasında kapanış kaydı var");
    }
    {
        const Http l = o.get("/kayitlar");
        const json j = json::parse(l.govde, nullptr, false);
        std::string guvence;
        if (j.is_object() && j.contains("kayitlar")) {
            for (const json& e : j["kayitlar"]) {
                if (metin(e, "run_id") == rep) {
                    guvence = e.value("tekrar_guvencesi", std::string());
                }
            }
        }
        dogrula(guvence == "yok", "GET /kayitlar müdahaleli tekrarı tekrar_guvencesi = yok gösterir (" + guvence + ")");
    }
    // İlk ayrışma bildirimi (uyari olayı; kod bugünkü uygulamanın seçimidir: tekrar_fizik_ayrisma; sözleşmede tanımlı değil).
    dogrula(ayrisma_olayi_var(o), "ilk ayrışma uyari olayıyla bildirildi (tekrar_fizik_ayrisma)");
    o.kapat();
    return g_hata;
}

}  // namespace

int main(int argc, char** argv)
{
    const std::string ad = argc > 1 ? argv[1] : "";
    std::printf("== %s ==\n", ad.c_str());
    int h = 0;
    if (ad == "tekrar_fizik_esitlik") {
        h = test_esitlik();
    } else if (ad == "tekrar_fizik_ret") {
        h = test_ret();
    } else if (ad == "tekrar_fizik_kaynaklar") {
        h = test_kaynaklar();
    } else if (ad == "tekrar_fizik_mudahale") {
        h = test_mudahale();
    } else {
        std::printf("bilinmeyen test: %s\n", ad.c_str());
        return 2;
    }
    std::printf("%s %s: %d kalan\n", ad.c_str(), h == 0 ? "GECTI" : "KALDI", h);
    return h == 0 ? 0 : 1;
}
