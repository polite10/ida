// A6 kayıt kitaplığının `ida_sim`'e bağlanması (kayit_baglanti.hpp).
#include "kayit_baglanti.hpp"
#include "kayit_derleme.hpp"

#include "a3_baglanti.hpp"
#include "ida/a3/kaynak.hpp"
#include "ida/a3/kodlayici.hpp"
#include "ida/a3/sunucu.hpp"
#include "ida/kayit/coz.hpp"
#include "ida/kayit/okuyucu.hpp"
#include "ida/kopru/kopru.hpp"
#include "ida_link/dialect.h"

#include <Eigen/Core>

#include <nlohmann/json.hpp>

#include <algorithm>
#include <bit>
#include <chrono>
#include <cstdio>
#include <ctime>
#include <fstream>
#include <iterator>
#include <system_error>

namespace ida::sunucu {

namespace {

// `GET /api/v1/surum`'un bildirdiği `a6_surumu` ile kayıt yazıcısının yazdığı dosya sürümü aynı
// olmalı (A3 §3.6, A6-K47); `sim/a3` kayıt kitaplığını görmediği için eşitlik burada denetlenir.
static_assert(a3::kBildirilenA6Surumu == kayit::kA6Surumu,
              "a3::kBildirilenA6Surumu, a6-kanallar.json `x_ida_sozlesme.surum` ile aynı olmalı");

constexpr std::size_t kVarsayilanHalkaBayt = std::size_t{16} << 20;   // tahmin (ölçülmedi)

std::optional<std::string> dosya_oku(const std::filesystem::path& yol)
{
    std::ifstream f(yol, std::ios::binary);
    if (!f) {
        return std::nullopt;
    }
    std::string s((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
    if (f.bad()) {
        return std::nullopt;
    }
    return s;
}

std::string utc_simdi()
{
    const std::time_t t = std::chrono::system_clock::to_time_t(std::chrono::system_clock::now());
    std::tm g{};
#ifdef _WIN32
    gmtime_s(&g, &t);
#else
    gmtime_r(&t, &g);
#endif
    char b[32];
    std::snprintf(b, sizeof b, "%04d-%02d-%02dT%02d:%02d:%02dZ", g.tm_year + 1900, g.tm_mon + 1, g.tm_mday, g.tm_hour,
                  g.tm_min, g.tm_sec);
    return b;
}

std::string platform_adi()
{
#if defined(_WIN32) && (defined(_M_X64) || defined(__x86_64__))
    return "windows-x64";
#elif defined(__APPLE__) && defined(__aarch64__)
    return "macos-arm64";
#else
    return "bilinmiyor";   // A6 §3.5 yalnız macos-arm64 ve windows-x64'ü sayar
#endif
}

std::string derleyici_adi()
{
#if defined(_MSC_VER) && !defined(__clang__)
    return "msvc " + std::to_string(_MSC_VER);
#elif defined(__clang__)
    return std::string("clang ") + __clang_version__;
#elif defined(__GNUC__)
    return std::string("gcc ") + __VERSION__;
#else
    return "bilinmiyor";
#endif
}

// A3 ortak ve A6'ya özgü kanalların bu bağlamada bağlı olanları (üretici çağrısı kodda var).
// `a3_acik`: A3 durum makinesine bağlı kanallar yalnız A3 açıkken üretilir.
bool kanal_bagli(kayit::Kanal k, bool a3_acik, bool sonar_acik, std::string_view kip)
{
    using K = kayit::Kanal;
    if (kip == "tekrar_fizik") {
        return k == K::fizik_durum || k == K::fizik_adim_sonucu || k == K::kayit_eksik ||
               (a3_acik && (k == K::olay || k == K::calistirma_durum || k == K::ariza_etkin ||
                           k == K::a3_komut || k == K::a3_gecersiz_istek || k == K::a3_komut_sonucu));
    }
    switch (k) {
    case K::fizik_durum:
    case K::sensor_basinc:
    case K::sensor_dvl:
    case K::sensor_batarya:
    case K::kart_durum:
    case K::kart_cekirdek_sayaclari:
    case K::sayac_gercek_zaman:
    case K::emniyet_girdiler:
    case K::atis_durum:
    case K::senaryo_oge_uygulama:
    case K::kayit_eksik:   // yazıcının kendisi üretir (A6-K30)
        return true;
    case K::sonar_ping360:
    case K::sonar_ping1d:
        return sonar_acik;
    case K::olay:
    case K::calistirma_durum:
    case K::ariza_etkin:
        return a3_acik;
    case K::fizik_adim_sonucu:
        return kip == "sil";
    case K::a3_komut:
    case K::a3_gecersiz_istek:
        return kip == "sil";
    case K::a3_komut_sonucu:
        return kip == "sil" || a3_acik;
    default:
        return false;
    }
}

std::string json_dizisi(const std::map<std::string, std::string>& m, bool onek)
{
    nlohmann::json j = nlohmann::json::object();
    for (const auto& [k, v] : m) {
        j[k] = onek ? "sha256:" + v : v;
    }
    return j.dump();   // anahtarlar sıralı, boşluksuz; yollar ASCII (RFC 8785 ile aynı dizilim)
}

std::string dalga_listesi_ozeti(std::span<const fizik::DalgaBileseni> bilesenler)
{
    std::string baytlar;
    baytlar.reserve(bilesenler.size() * 5u * sizeof(double));
    for (const auto& b : bilesenler) {
        // A2 §3.4: yalnız liste, bileşen başına beş küçük uçlu f64.
        for (const double alan : {b.a, b.omega, b.k, b.beta, b.phi}) {
            const auto bitler = std::bit_cast<std::uint64_t>(alan);
            for (unsigned kaydir = 0; kaydir < 64; kaydir += 8) {
                baytlar.push_back(static_cast<char>((bitler >> kaydir) & 0xffu));
            }
        }
    }
    return "sha256:" + senaryo::sha256_hex(baytlar);
}

}  // namespace

kayit::AcilisUstVerisi kayit_surumu()
{
    kayit::AcilisUstVerisi uv;
    uv.sim_surumu = kKayitSimSurumu;
    uv.platform = platform_adi();
    uv.derleyici = derleyici_adi();
    uv.derleme_bayraklari = kKayitDerlemeBayraklari;
    uv.rng_surumu = kKayitRngSurumu;
    uv.bagimliliklar = "eigen=" + std::to_string(EIGEN_WORLD_VERSION) + "." + std::to_string(EIGEN_MAJOR_VERSION) + "." +
                       std::to_string(EIGEN_MINOR_VERSION) + "," + kayit::bagimlilik_surumleri();
    return uv;
}

OnDenetimRaporu on_denetim_kur(const OnDenetimGirdisi& g)
{
    // Rapor yalnız gerçekten yapılan denetimleri `gecti` gösterir: senaryonun A5 doğrulaması (yalnız
    // dosyalı senaryoda; yerleşik senaryoda `atlandi`: W5-a3-senaryo sol #4, W5-K50) ve kayıt
    // isteniyorsa boş alan ölçümü. Yapılmayanlar şemanın `atlandi` durumuyla ve nedeniyle yazılır;
    // `gecti` uydurulmaz.
    OnDenetimRaporu r;
    r.kimlik = senaryo::sha256_hex(g.run_id).substr(0, 16);
    nlohmann::json maddeler = nlohmann::json::array();
    if (g.senaryo_dogrulandi) {
        maddeler.push_back({{"kod", "senaryo_gecerli"},
                            {"durum", "gecti"},
                            {"ileti", g.kayit_istendi
                                          ? "senaryo A5 doğrulamasından geçti; doğrulama raporu dosyada (dogrulama_raporu.json)"
                                          : "senaryo A5 doğrulamasından geçti; doğrulama raporu POST /senaryo/dogrula ile alınır"},
                            {"dayanak", "A5"}});
    } else {
        maddeler.push_back({{"kod", "senaryo_gecerli"},
                            {"durum", "atlandi"},
                            {"ileti", "yapılmadı: yerleşik senaryoda A5 dosya doğrulaması yapılmaz (W5-K50)"},
                            {"dayanak", "A5"}});
    }
    if (g.kayit_istendi) {
        std::error_code ec_alan;
        const std::filesystem::space_info alan = std::filesystem::space(g.kayit_dizini, ec_alan);
        const bool olculdu = !ec_alan;
        const std::uint64_t bos = olculdu ? static_cast<std::uint64_t>(alan.available) : 0u;
        if (olculdu && bos < g.disk_siniri_bayt) {
            r.kaldi = true;
            r.kaldi_ileti = "ön denetim kaldı: kayit_disk_alani: " + g.kayit_dizini.generic_string() + " dizininde boş alan " +
                            std::to_string(bos) + " bayt, en az " + std::to_string(g.disk_siniri_bayt) + " bayt gerekir (A3 §3.8)";
            maddeler.push_back({{"kod", "kayit_disk_alani"},
                                {"durum", "kaldi"},
                                {"olculen", bos},
                                {"sinir", g.disk_siniri_bayt},
                                {"birim", "bayt"},
                                {"ileti", "kayıt dizininde yeterli boş alan yok"},
                                {"dayanak", "A3 §3.8; 8. başlık md.6"}});
        } else if (olculdu) {
            maddeler.push_back({{"kod", "kayit_disk_alani"},
                                {"durum", "gecti"},
                                {"olculen", bos},
                                {"sinir", g.disk_siniri_bayt},
                                {"birim", "bayt"},
                                {"ileti", "kayıt dizininde yeterli boş alan"},
                                {"dayanak", "A3 §3.8; 8. başlık md.6"}});
        } else {
            maddeler.push_back({{"kod", "kayit_disk_alani"},
                                {"durum", "uyari"},
                                {"sinir", g.disk_siniri_bayt},
                                {"birim", "bayt"},
                                {"ileti", "boş alan ölçülemedi: " + ec_alan.message()},
                                {"dayanak", "A3 §3.8; 8. başlık md.6"}});
        }
    } else {
        maddeler.push_back({{"kod", "kayit_disk_alani"},
                            {"durum", "atlandi"},
                            {"ileti", "yapılmadı: kayıt kapalı (--kayit-dizini verilmedi); boş alan ölçülmedi"},
                            {"dayanak", "A3 §3.8"}});
    }
    if (g.a1_kaldi) {
        r.kaldi = true;
        r.kaldi_ileti = g.a1_hata.empty() ? "ön denetim kaldı: A1 oturumu kurulamadı" : g.a1_hata;
        maddeler.push_back({{"kod", "surum_uyumu"},
                            {"durum", "kaldi"},
                            {"ileti", r.kaldi_ileti},
                            {"dayanak", "A1; A3-K62"}});
    } else if (g.a1_gecti) {
        maddeler.push_back({{"kod", "surum_uyumu"},
                            {"durum", "gecti"},
                            {"ileti", "A1 el sıkışması, protokol/dialect ve parametre uyumu geçti"},
                            {"dayanak", "A1; A3-K62"}});
    } else {
        maddeler.push_back({{"kod", "surum_uyumu"},
                            {"durum", "atlandi"},
                            {"ileti", "yapılmadı: bu sim bu maddeyi ölçmüyor; rapor çalıştırma başlarken, A1 el sıkışmasından önce üretilir (A3-K62)"},
                            {"dayanak", "A3 §3.8"}});
    }
    for (const char* kod : {"kontrol_hizi", "a1_bant_payi", "a7_manifest", "ping360_zamanlama", "gorsellestirici",
                            "algilama_bileseni"}) {
        maddeler.push_back({{"kod", kod},
                            {"durum", "atlandi"},
                            {"ileti", "yapılmadı: bu sim bu maddeyi ölçmüyor; rapor çalıştırma başlarken, A1 el sıkışmasından önce üretilir (A3-K62)"},
                            {"dayanak", "A3 §3.8"}});
    }
    int n_gecti = 0, n_kaldi = 0, n_uyari = 0, n_atlandi = 0;
    nlohmann::json olay_maddeler = nlohmann::json::array();
    for (const nlohmann::json& m : maddeler) {
        const std::string& dr = m.at("durum").get_ref<const std::string&>();
        if (dr == "gecti") {
            ++n_gecti;
        } else if (dr == "kaldi") {
            ++n_kaldi;
        } else if (dr == "uyari") {
            ++n_uyari;
        } else {
            ++n_atlandi;
        }
        olay_maddeler.push_back({{"kod", m.at("kod")}, {"durum", dr}});
    }
    const bool kaldi = n_kaldi > 0;
    r.kaldi = kaldi;
    const nlohmann::json rapor = {{"rapor_surumu", "1.0"},
                                  {"rapor_kimligi", r.kimlik},
                                  {"sonuc", kaldi ? "kaldi" : "gecti"},
                                  {"kip", g.kip},
                                  {"olusturma_utc", utc_simdi()},
                                  {"maddeler", maddeler}};
    r.json = rapor.dump();
    // A3-K62 ($defs/olay_on_denetim_sonucu): rapor kimliği, sonuç, kip, durum sayıları ve madde özetleri.
    const nlohmann::json olay = {{"rapor_kimligi", r.kimlik},
                                 {"sonuc", kaldi ? "kaldi" : "gecti"},
                                 {"kip", g.kip},
                                 {"sayilar", {{"gecti", n_gecti}, {"kaldi", n_kaldi}, {"uyari", n_uyari}, {"atlandi", n_atlandi}}},
                                 {"maddeler", olay_maddeler}};
    r.olay_ozeti_json = olay.dump();
    return r;
}

bool kayit_girdisi_kur(const senaryo::DogrulanmisSenaryo& cozumlenmis, const senaryo::DogrulamaRaporu& rapor,
                       const senaryo::DosyaKaynagi& kaynak, KayitGirdisi& girdi, std::string& hata)
{
    girdi = KayitGirdisi{};
    const senaryo::Deger& c = cozumlenmis.agac();
    auto dizgi = [&](const char* yol, std::string& hedef) {
        const senaryo::Deger* d = c.yol_bul(yol);
        if (d == nullptr || !d->dizgi_mi()) {
            return false;
        }
        hedef = d->dizgi;
        return true;
    };
    std::string gorunum, kamera, sonar, kayit;
    if (!dizgi("kalite.kayit", kayit) || !dizgi("kalite.gorunum", gorunum) || !dizgi("kalite.kamera", kamera) ||
        !dizgi("kalite.sonar", sonar)) {
        hata = "kalite.* alanları okunamadı";
        return false;
    }
    girdi.kademe = kayit;
    girdi.kademeler = "gorunum=" + gorunum + ",kamera=" + kamera + ",sonar=" + sonar + ",kayit=" + kayit;
    if (!dizgi("meta.sema_surumu", girdi.a5_sema_surumu)) {
        hata = "meta.sema_surumu okunamadı";
        return false;
    }
    if (!dizgi("varliklar.kume", girdi.kume) || girdi.kume.empty()) {
        hata = "varliklar.kume okunamadı";
        return false;
    }
    const std::string yol = "assets/" + girdi.kume + "/manifest.json";
    const std::optional<std::string> bayt = kaynak.oku(yol);
    if (!bayt) {
        hata = "A7 manifesti okunamadı: " + yol;
        return false;
    }
    girdi.manifest = *bayt;
    girdi.manifest_ozeti = senaryo::sha256_hex(girdi.manifest);
    const auto ro = rapor.kaynak_ozetleri.find(yol);
    if (ro == rapor.kaynak_ozetleri.end() || ro->second != girdi.manifest_ozeti) {
        hata = "A7 manifesti doğrulama raporundaki özetle aynı değil (A5-K115): " + yol;
        return false;
    }
    const nlohmann::json m = nlohmann::json::parse(girdi.manifest, nullptr, false);
    if (!m.is_object() || !m.contains("kume_surumu") || !m["kume_surumu"].is_number_unsigned()) {
        hata = "A7 manifestinin kume_surumu okunamadı: " + yol;
        return false;
    }
    girdi.kume_surumu = std::to_string(m["kume_surumu"].get<std::uint64_t>());
    if (!rapor.davranis_ozeti || rapor.davranis_ozeti->size() != 64u) {
        hata = "davranış özeti yok";
        return false;
    }
    girdi.davranis_ozeti = *rapor.davranis_ozeti;
    girdi.kaynak_ozetleri = rapor.kaynak_ozetleri;
    girdi.kanonik = cozumlenmis.kanonik();
    girdi.dogrulama_raporu = rapor.json();
    return true;
}

std::unique_ptr<KayitBaglanti> KayitBaglanti::ac(const KayitBaglantiAyari& ayar, std::string& hata,
                                                 OnDenetimRaporu* basarisiz_rapor)
{
    kayit::Kademe kademe{};
    if (!kayit::kademe_coz(ayar.girdi.kademe, kademe)) {
        hata = "kalite.kayit geçersiz: " + ayar.girdi.kademe;
        return nullptr;
    }
    if (!kayit::run_id_gecerli(ayar.run_id)) {
        hata = "run_id geçersiz: " + ayar.run_id;
        return nullptr;
    }
    // ---- ekler (A6 §3.6; sim'in elinde olanlar, değiştirilmeden) ----
    const std::filesystem::path kok = ayar.depo_koku.empty() ? std::filesystem::path(".") : std::filesystem::path(ayar.depo_koku);
    const std::optional<std::string> komutlar = dosya_oku(kok / "protocol" / "komutlar.json");
    const std::optional<std::string> dialect = dosya_oku(kok / "protocol" / "ida.xml");
    if (!komutlar || !dialect) {
        hata = "A1 ekleri okunamadı (protocol/komutlar.json, protocol/ida.xml; --kok: " + kok.generic_string() + ")";
        return nullptr;
    }
    // Dizin ve boş alan (A3 §3.8 `kayit_disk_alani`): ölçülür, sınırın altındaysa çalıştırma başlamaz.
    std::error_code ec;
    std::filesystem::create_directories(ayar.dizin, ec);
    if (ec) {
        hata = "kayıt dizini oluşturulamadı: " + ayar.dizin.generic_string() + ": " + ec.message();
        return nullptr;
    }
    // Ön denetim raporu (A3 §3.8): tek üretici `on_denetim_kur`dur (W5-a3-senaryo, W5-K49): kayıt eki ile
    // `GET /on_denetim` aynı işlevden gelir. HIL'de A1 el sıkışmasından sonra üretilen nihai rapor verildiyse
    // yeniden üretilmez, aynen ek olarak yazılır (A3-K62).
    OnDenetimRaporu od;
    if (ayar.on_denetim_raporu.has_value()) {
        od = *ayar.on_denetim_raporu;
    } else {
        OnDenetimGirdisi odg;
        odg.run_id = ayar.run_id;
        odg.kip = ayar.kip;
        odg.kayit_istendi = true;
        odg.kayit_dizini = ayar.dizin;
        odg.disk_siniri_bayt = ayar.disk_siniri_bayt;
        od = on_denetim_kur(odg);
        if (od.kaldi) {
            hata = od.kaldi_ileti;
            if (basarisiz_rapor != nullptr) {
                *basarisiz_rapor = std::move(od);
            }
            return nullptr;
        }
    }
    const std::string on_denetim_json = od.json;
    const auto ek = [](const char* ad, const std::string& s) {
        return kayit::Ek{ad, std::span<const std::uint8_t>(reinterpret_cast<const std::uint8_t*>(s.data()), s.size())};
    };
    const std::vector<kayit::Ek> ekler = {
        ek("cozumlenmis_senaryo.json", ayar.girdi.kanonik), ek("dogrulama_raporu.json", ayar.girdi.dogrulama_raporu),
        ek("a1_komutlar.json", *komutlar),                  ek("a1_dialect.xml", *dialect),
        ek("a7_manifest.json", ayar.girdi.manifest),        ek("on_denetim_raporu.json", on_denetim_json)};

    // ---- açılış üst verisi (A6 §3.5): elde olanlar; olmayanlar "bilinmiyor" (zorunlu anahtar boş olamaz) ----
    auto uv = kayit_surumu();
    uv.dalga_listesi_ozeti = dalga_listesi_ozeti(ayar.dalga_bilesenleri);
    uv.a3_surumu = a3::kA3Surumu;
    // Köprünün SIM_HELLO'da bildirdiği (kopru.cpp: proto_major 1, proto_minor 0); köprüde adlandırılmış sabit yok.
    uv.a1_proto_surumu = "1.0";
    uv.a1_dialect_hash = std::to_string(static_cast<std::uint64_t>(IDA_LINK_DIALECT_HASH));
    uv.a5_sema_surumu = ayar.girdi.a5_sema_surumu;
    uv.a7_manifest_ozeti = "sha256:" + ayar.girdi.manifest_ozeti;
    uv.a7_kume = ayar.girdi.kume;
    uv.a7_kume_surumu = ayar.girdi.kume_surumu;
    uv.a2_port = ayar.a2_port;
    uv.run_id = ayar.run_id;
    uv.a1_run_id = ayar.a1_run_id;
    uv.sil_n_bg = ayar.kip == "sil" ? ayar.sil_n_bg : std::string();
    uv.kip = ayar.kip;
    uv.kaynak_run_id = ayar.kaynak_run_id;
    uv.guvencesiz_nedenler = ayar.guvencesiz_nedenler;
    uv.kademeler = ayar.girdi.kademeler;
    uv.tohum = ayar.tohum;
    uv.senaryo_ozeti = "sha256:" + ayar.girdi.davranis_ozeti;
    uv.senaryo_kaynak_ozetleri = json_dizisi(ayar.girdi.kaynak_ozetleri, true);
    uv.kontrol_hizi_hz = std::to_string(std::int64_t{1'000'000'000} / kopru::kP);
    uv.fizik_adimi_ns = std::to_string(kopru::kH);
    uv.l_act_ns = std::to_string(kopru::kLact);
    uv.baslangic_utc = utc_simdi();

    kayit::Ayar ya;
    ya.dizin = ayar.dizin;
    ya.kademe = kademe;
    ya.ureticiler.push_back({"dunya", ayar.halka_bayt != 0 ? ayar.halka_bayt : kVarsayilanHalkaBayt});
    if (ayar.kip == "sil") {
        // A3 kapalıysa veya istemci yoksa olay oluşmaz. Boş kanalların tanımı yine dosyada bulunur.
        ya.acilista_tanimlanan_kanallar = {kayit::Kanal::a3_komut, kayit::Kanal::a3_gecersiz_istek,
                                          kayit::Kanal::a3_komut_sonucu, kayit::Kanal::senaryo_oge_uygulama};
    }
    const bool a3_uretir = ayar.a3_acik && (ayar.kip == "sil" || ayar.kip == "tekrar_fizik");
    if (a3_uretir) {
        // 4 MiB gövde + A6 ve halka başlıkları bir kayıtta sığar.
        ya.ureticiler.push_back({"a3", std::size_t{8} << 20});
    }
    ya.is_parcacigi = true;
    ya.ilk_sira = ayar.ilk_sira;

    std::unique_ptr<kayit::Yazici> y = kayit::Yazici::ac(ya, uv, ekler, hata);
    if (!y) {
        return nullptr;
    }
    std::unique_ptr<KayitBaglanti> b(new KayitBaglanti());
    b->kip_ = ayar.kip;
    b->u_ = &y->uretici(0);
    if (a3_uretir) {
        b->a3_uretici_ = &y->uretici(1);
    }
    b->y_ = std::move(y);
    b->a3_acik_ = ayar.a3_acik;
    b->sonar_acik_ = ayar.sonar_acik;
    b->bilinmeyen_ = bilinmeyen_anahtarlar(uv);
    b->on_denetim_json_ = on_denetim_json;
    b->on_denetim_kimligi_ = od.kimlik;
    b->on_denetim_olay_ozeti_ = od.olay_ozeti_json;
    b->guvence_siniri_ = uv.guvencesiz_nedenler.empty() ? b->guvence_hesapla_() : kayit::Guvence::yok;
    // W5-K41: tavanlı ilk kapanış taslağı, ilk üretici çağrısından ÖNCE. Dosya erken kapanırsa (disk dolu,
    // yazma hatası, sınır, yıkıcı) kapanış kaydı bu taslağı kullanır; taslak yazılmadan kapanan dosya
    // tavansız (kademe ve kipin verdiği) güvence yazardı.
    kayit::KapanisAlanlari ilk;
    ilk.bitis_durumu = kayit::BitisDurumu::hata;
    b->taslak_guncelle(ilk);
    return b;
}

KayitBaglanti::~KayitBaglanti() = default;

kayit::UreticiSayaclari KayitBaglanti::uretici_sayaclari() const noexcept
{
    auto toplam = u_->sayaclar();
    if (a3_uretici_) {
        const auto a3 = a3_uretici_->sayaclar();
        toplam.uretilen += a3.uretilen;
        toplam.kuyruklanan += a3.kuyruklanan;
        toplam.dusen_halka += a3.dusen_halka;
        toplam.dusen_gecersiz += a3.dusen_gecersiz;
        toplam.suzulen += a3.suzulen;
        toplam.kapali_atilan += a3.kapali_atilan;
    }
    return toplam;
}

void KayitBaglanti::taslak_guncelle(kayit::KapanisAlanlari a)
{
    tavan_uygula(eksik_kanallar(true), bilinmeyen_, a);   // erken kapanışta da aynı tavan (W5-K41)
    y_->kapanis_taslagi(a);
}

kayit::KapanisSonucu KayitBaglanti::kapat(kayit::KapanisAlanlari alanlar)
{
    if (kapandi_) {
        return sonuc_;
    }
    kapandi_ = true;
    tavan_uygula(eksik_kanallar(true), bilinmeyen_, alanlar);
    sonuc_ = y_->kapat(alanlar);
    return sonuc_;
}

void KayitBaglanti::a3_kanal_isaretle(kayit::Kanal k) noexcept
{
    if (k == kayit::Kanal::a3_komut) {
        a3_komut_uretildi_.store(true, std::memory_order_release);
    } else if (k == kayit::Kanal::a3_gecersiz_istek) {
        a3_gecersiz_uretildi_.store(true, std::memory_order_release);
    }
}

std::vector<std::string> KayitBaglanti::uretilen_kanallar() const
{
    std::vector<std::string> r;
    const auto k = kayit::kanallar();
    for (std::size_t i = 0; i < k.size(); ++i) {
        // Üretici çağrısı alan ve kademe/kipe göre dosyaya yazılan (süzülenler dosyada yok).
        const bool a3_uretildi =
            (k[i].ad == "a3/komut" && a3_komut_uretildi_.load(std::memory_order_acquire)) ||
            (k[i].ad == "a3/gecersiz_istek" && a3_gecersiz_uretildi_.load(std::memory_order_acquire));
        if ((uretildi_[i] || a3_uretildi) && kayit::kanal_etkin(k[i], y_->kademe(), kip_)) {
            r.emplace_back(k[i].ad);
        }
    }
    return r;
}

std::vector<std::string> KayitBaglanti::eksik_kanallar(bool yalniz_tekrar_duzeyi) const
{
    std::vector<std::string> r;
    kayit::Kademe kademe = y_->kademe();
    for (const kayit::KanalTanimi& k : kayit::kanallar()) {
        if (!kayit::kanal_etkin(k, kademe, kip_)) {
            continue;
        }
        if (k.ad == "kamera/kare") {
            continue;   // W5-K37: bu dilimde kanal tablolarda yok; `kamera_kareleri` kapali
        }
        if ((kip_ == "sil" || kip_ == "tekrar_fizik") && k.ad == "hil/bariyer") {
            continue;   // HIL dışı koşulda bariyer kararı yoktur.
        }
        if (kanal_bagli(static_cast<kayit::Kanal>(k.indeks), a3_acik_, sonar_acik_, kip_)) {
            continue;
        }
        if (yalniz_tekrar_duzeyi && (k.tekrar_duzeyleri & (kayit::tekrar::fizik | kayit::tekrar::girdi)) == 0) {
            continue;
        }
        r.emplace_back(k.ad);
    }
    return r;
}

void KayitBaglanti::tavan_uygula(const std::vector<std::string>& eksik, const std::vector<std::string>& bilinmeyen,
                                 kayit::KapanisAlanlari& a)
{
    if (eksik.empty() && bilinmeyen.empty()) {
        return;
    }
    // A6-K33 ve W5-K41: yalnız `girdi` gereği eksikse `fizik` düzeyi korunabilir.
    const bool fizik_eksik = std::any_of(eksik.begin(), eksik.end(), [](const std::string& ad) {
        const auto* k = kayit::kanal_bul(ad);
        return k == nullptr || (k->tekrar_duzeyleri & kayit::tekrar::fizik) != 0;
    });
    const auto tavan = fizik_eksik || !bilinmeyen.empty() ? kayit::Guvence::izleme : kayit::Guvence::fizik;
    if (!a.guvence_tavani || tavan < *a.guvence_tavani) {
        a.guvence_tavani = tavan;
    }
    std::string n;
    if (!eksik.empty()) {
        n = "kanal_uretilmiyor:";
        for (std::size_t i = 0; i < eksik.size(); ++i) {
            n += (i == 0 ? "" : "+") + eksik[i];
        }
    }
    if (!bilinmeyen.empty()) {
        n += n.empty() ? "" : ",";
        n += "ust_veri_bilinmiyor:";
        for (std::size_t i = 0; i < bilinmeyen.size(); ++i) {
            n += (i == 0 ? "" : "+") + bilinmeyen[i];
        }
    }
    a.guvence_tavan_nedeni = n;
}

std::vector<std::string> KayitBaglanti::bilinmeyen_anahtarlar(const kayit::AcilisUstVerisi& uv)
{
    std::vector<std::string> r;
    for (const auto& [anahtar, deger] : kayit::ust_veri_ciftleri(uv)) {
        if (deger == "bilinmiyor") {
            r.emplace_back(anahtar);
        }
    }
    return r;
}

kayit::Guvence KayitBaglanti::guvence_hesapla_() const
{
    kayit::KapanisAlanlari a;
    tavan_uygula(eksik_kanallar(true), bilinmeyen_, a);
    const kayit::Guvence beklenen = kayit::beklenen_duzey(y_->kademe(), kip_);
    return a.guvence_tavani.has_value() && *a.guvence_tavani < beklenen ? *a.guvence_tavani : beklenen;
}

std::string kayit_sayac_listesi(const a3::yuk_sayac_gercek_zaman& y)
{
    const kayit::KanalTanimi* k = kayit::kanal_bul("sayac/gercek_zaman");
    if (k == nullptr || k->yuk == nullptr) {
        return {};
    }
    std::vector<std::uint8_t> bayt(a3::boyut(y));
    std::size_t yazilan = 0;
    if (!a3::kodla(y, bayt.data(), bayt.size(), yazilan)) {
        return {};
    }
    std::string s;
    (void)kayit::alanlari_gez(*k->yuk, std::span<const std::uint8_t>(bayt.data(), yazilan),
                              [&](const a3::AlanTanimi& alan, const kayit::AlanDegeri& d) {
                                  std::string v;
                                  switch (d.tur) {
                                  case kayit::AlanDegeri::Tur::isaretsiz: v = std::to_string(d.isaretsiz); break;
                                  case kayit::AlanDegeri::Tur::isaretli: v = std::to_string(d.isaretli); break;
                                  case kayit::AlanDegeri::Tur::kayan: {
                                      char b[48];
                                      std::snprintf(b, sizeof b, "%.9g", d.kayan);
                                      v = b;
                                      break;
                                  }
                                  case kayit::AlanDegeri::Tur::metin: v = std::string(d.metin); break;
                                  case kayit::AlanDegeri::Tur::baytlar: return;
                                  }
                                  if (!s.empty()) {
                                      s += ',';
                                  }
                                  s += std::string(alan.ad) + "=" + v;
                              });
    return s;
}

}  // namespace ida::sunucu
