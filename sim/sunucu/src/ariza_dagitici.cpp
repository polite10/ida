// ariza_dagitici.cpp — A3 arıza kataloğu, A5 doğrulaması ve dünya dağıtıcısı (ariza_dagitici.hpp).
#include "ariza_dagitici.hpp"

#include "ida/senaryo/senaryo.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstring>
#include <limits>
#include <span>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace ida::sunucu {

namespace {

constexpr std::int64_t kH = 1'250'000;                          // 800 Hz fizik adımı (ns)
constexpr std::int64_t kAzamiSureNs = 9'007'199'254'740'991LL;  // 2^53 - 1
constexpr std::int64_t kAzamiZamanNs = kAzamiSureNs;  // A5 §3.10 zaman_ns

template <std::size_t N>
std::size_t sab_kopyala(std::array<char, N>& dst, std::string_view src) noexcept
{
    const std::size_t n = std::min(src.size(), N - 1u);
    if (n > 0u) {
        std::memcpy(dst.data(), src.data(), n);
    }
    dst[n] = '\0';
    return n;
}

template <std::size_t N>
std::size_t sab_temiz_kopyala(std::array<char, N>& dst, std::string_view src) noexcept
{
    std::size_t n = 0;
    for (const char c : src) {
        if (n + 1u >= N) {
            break;
        }
        if (static_cast<unsigned char>(c) >= 0x20u) {
            dst[n++] = c;
        }
    }
    dst[n] = '\0';
    return n;
}

std::string kucuk_ascii(std::string_view s)
{
    std::string r;
    r.reserve(s.size());
    for (const char c : s) {
        r.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(c))));
    }
    return r;
}

// Kenarlardaki ASCII boşluklarını (boşluk, \t, \n, \v, \f, \r) ayıklar; erken ret karşılaştırmaları içindir.
std::string_view ascii_kirp(std::string_view s) noexcept
{
    constexpr std::string_view bosluk = " \t\n\v\f\r";
    const std::size_t bas = s.find_first_not_of(bosluk);
    if (bas == std::string_view::npos) {
        return {};
    }
    const std::size_t son = s.find_last_not_of(bosluk);
    return s.substr(bas, son - bas + 1u);
}

bool json_tamsayi(const nlohmann::json& j, std::int64_t& out) noexcept
{
    if (j.is_boolean()) {
        return false;
    }
    if (j.is_number_unsigned()) {
        const auto v = j.get<std::uint64_t>();
        if (v > static_cast<std::uint64_t>(std::numeric_limits<std::int64_t>::max())) {
            return false;
        }
        out = static_cast<std::int64_t>(v);
        return true;
    }
    if (j.is_number_integer()) {
        out = j.get<std::int64_t>();
        return true;
    }
    return false;
}

bool json_sonlu_sayi(const nlohmann::json& j, double& out) noexcept
{
    if (!j.is_number() || j.is_boolean()) {
        return false;
    }
    const double v = j.get<double>();
    if (!std::isfinite(v)) {
        return false;
    }
    out = v;
    return true;
}

senaryo::Deger a5_degeri(const nlohmann::json& j)
{
    using senaryo::Deger;
    if (j.is_object()) {
        Deger d = Deger::yeni_tablo();
        for (auto it = j.begin(); it != j.end(); ++it) {
            d.tablo.emplace(it.key(), a5_degeri(it.value()));
        }
        return d;
    }
    if (j.is_array()) {
        Deger d = Deger::yeni_dizi();
        for (const auto& oge : j) {
            d.dizi.push_back(a5_degeri(oge));
        }
        return d;
    }
    if (j.is_string()) {
        return Deger::yeni_dizgi(j.get<std::string>());
    }
    if (j.is_boolean()) {
        return Deger::yeni_mantiksal(j.get<bool>());
    }
    std::int64_t tamsayi = 0;
    if (json_tamsayi(j, tamsayi)) {
        return Deger::yeni_tamsayi(tamsayi);
    }
    return j.is_number() ? Deger::yeni_sayi(j.get<double>()) : Deger{};
}

// A5-K98 (Ek E `[[kosullu]]`, `olaylar[].…` satırları): çözümlenmiş biçimde zorunlu olan ama kaynak dosyada
// yazılmayan olay alanlarının varsayılanları. Senaryo çözümleyicisi aynı kuralı dosyadaki olaylara uygular
// (`sim/senaryo/src/cozumleme.cpp`, adım 5a; veri `sim/senaryo/veri/ek_e.toml`); o işlev kütüphanenin içindedir
// ve tek bir olay için dışa açık değildir, bu yüzden aynı satırlar burada yinelenir (A5'te bu satırlar
// değişirse ikisi birlikte güncellenmelidir):
//   sure_ns                  sinif ∈ {sensor, aktuator, guc, protokol} ya da tur = kesinti   → 0
//   zaman_deseni             sinif = sensor                                                  → {}
//   zaman_deseni.tur         sinif = sensor                                                  → "surekli"
//   sira_boz                 sinif = sensor                                                  → false
//   kanal_maskesi            sinif = sensor                                                  → 4294967295
// Elle arıza tanımı bununla BİR KEZ tamamlanır (`hazirla`, sınıf/hedef/başlangıç ret denetimlerinden sonra); aynı
// tamamlanmış tanım hem A5 doğrulayıcısına (`cozumlenmis_yukle`, çözümlenmiş biçim ister) hem yerel doğrulama ve
// dünya verisine dönüşüme verilir. Böylece panelin gönderdiği yalın gövde dosyada yazılmış bir arıza ile aynı
// biçime gelir ve iki doğrulayıcı aynı tanımı görür. Yalnız eksik anahtarlar yazılır; verilen değer asla değişmez.
void a5_olay_varsayilanlari(nlohmann::json& olay)
{
    if (!olay.is_object()) {
        return;
    }
    const auto s = olay.find("sinif");
    if (s == olay.end() || !s->is_string()) {
        return;
    }
    const std::string sinif = s->get<std::string>();
    const auto t = olay.find("tur");
    const bool kesinti = t != olay.end() && t->is_string() && t->get_ref<const std::string&>() == "kesinti";
    if (!olay.contains("sure_ns") &&
        (sinif == "sensor" || sinif == "aktuator" || sinif == "guc" || sinif == "protokol" || kesinti)) {
        olay["sure_ns"] = std::int64_t{0};
    }
    if (sinif != "sensor") {
        return;
    }
    if (!olay.contains("zaman_deseni")) {
        olay["zaman_deseni"] = nlohmann::json::object();
    }
    nlohmann::json& zd = olay["zaman_deseni"];
    if (zd.is_object() && !zd.contains("tur")) {
        zd["tur"] = "surekli";
    }
    if (!olay.contains("sira_boz")) {
        olay["sira_boz"] = false;
    }
    if (!olay.contains("kanal_maskesi")) {
        olay["kanal_maskesi"] = std::int64_t{4294967295LL};
    }
}

bool sayisal_sensor_turu(sensor::SensorTuru t) noexcept
{
    switch (t) {
    case sensor::SensorTuru::imu:
    case sensor::SensorTuru::manyetometre:
    case sensor::SensorTuru::basinc:
    case sensor::SensorTuru::gnss:
    case sensor::SensorTuru::dvl:
    case sensor::SensorTuru::batarya_olcer: return true;
    default: return false;
    }
}

bool sayisal_ariza_turu(sensor::ArizaTuru t) noexcept
{
    switch (t) {
    case sensor::ArizaTuru::ofset:
    case sensor::ArizaTuru::olcek:
    case sensor::ArizaTuru::suruklenme_dogrusal:
    case sensor::ArizaTuru::suruklenme_ustel:
    case sensor::ArizaTuru::gurultu_artisi:
    case sensor::ArizaTuru::sicrama: return true;
    default: return false;
    }
}

bool sensor_ariza_turu_coz(std::string_view ad, sensor::ArizaTuru& out) noexcept
{
    if (ad == "ofset") {
        out = sensor::ArizaTuru::ofset;
        return true;
    }
    if (ad == "olcek") {
        out = sensor::ArizaTuru::olcek;
        return true;
    }
    if (ad == "suruklenme_dogrusal") {
        out = sensor::ArizaTuru::suruklenme_dogrusal;
        return true;
    }
    if (ad == "suruklenme_ustel") {
        out = sensor::ArizaTuru::suruklenme_ustel;
        return true;
    }
    if (ad == "gurultu_artisi") {
        out = sensor::ArizaTuru::gurultu_artisi;
        return true;
    }
    if (ad == "sicrama") {
        out = sensor::ArizaTuru::sicrama;
        return true;
    }
    if (ad == "donma") {
        out = sensor::ArizaTuru::donma;
        return true;
    }
    if (ad == "donma_zaman_damgasi") {
        out = sensor::ArizaTuru::donma_zaman_damgasi;
        return true;
    }
    if (ad == "yanlis_gecerlilik") {
        out = sensor::ArizaTuru::yanlis_gecerlilik;
        return true;
    }
    if (ad == "kendini_bildiren") {
        out = sensor::ArizaTuru::kendini_bildiren;
        return true;
    }
    if (ad == "kayip") {
        out = sensor::ArizaTuru::kayip;
        return true;
    }
    if (ad == "gec_teslim") {
        out = sensor::ArizaTuru::gec_teslim;
        return true;
    }
    return false;
}

bool durumlu_sensor_turu(std::string_view ad) noexcept
{
    return ad == "motor_takilmasi" || ad == "dvl_isin_kaybi" || ad == "guc_cevrimi";
}

const char* sinif_adi(std::uint8_t s) noexcept
{
    switch (s) {
    case 0u: return "sensor";
    case 1u: return "aktuator";
    case 2u: return "guc";
    default: return "sistem";
    }
}

const char* fizik_tur_adi(FizikArizaTuru t) noexcept
{
    switch (t) {
    case FizikArizaTuru::itki_carpani: return "itki_carpani";
    case FizikArizaTuru::esc_sinyal_kaybi: return "esc_sinyal_kaybi";
    case FizikArizaTuru::ic_direnc_artisi: return "ic_direnc_artisi";
    case FizikArizaTuru::bara_kopmasi: return "bara_kopmasi";
    }
    return "";
}

std::uint8_t fizik_sinif_kodu(FizikArizaTuru t) noexcept
{
    return (t == FizikArizaTuru::itki_carpani || t == FizikArizaTuru::esc_sinyal_kaybi) ? 1u : 2u;
}

struct Bulgu {
    const char* kural = "A5-K64";
    std::string yol;
    std::string ileti;
};

void bulgu_ekle(std::vector<Bulgu>& b, const char* kural, std::string yol, std::string ileti)
{
    b.push_back(Bulgu{kural, std::move(yol), std::move(ileti)});
}

std::string rapor_json_yaz(const std::vector<Bulgu>& bulgular)
{
    nlohmann::json arr = nlohmann::json::array();
    for (const Bulgu& x : bulgular) {
        arr.push_back(nlohmann::json{{"kural", x.kural},
                                     {"onem", "hata"},
                                     {"asama", 2},
                                     {"dosya", "a3_istek"},
                                     {"yol", x.yol},
                                     {"satir", nullptr},
                                     {"ileti", x.ileti}});
    }
    nlohmann::json r{{"gecerli", false},
                     {"davranis_ozeti", nullptr},
                     {"kaynak_ozetleri", nlohmann::json::object()},
                     {"bulgular", std::move(arr)}};
    return r.dump();
}

bool anahtar_izinli(std::string_view k, std::initializer_list<std::string_view> liste) noexcept
{
    for (const std::string_view a : liste) {
        if (k == a) {
            return true;
        }
    }
    return senaryo::deneysel_mi(k);
}

nlohmann::json katalog_sensor_sema(const std::vector<std::string>& hedefler, const nlohmann::json& siddet_semasi,
                                   bool sira_boz_ekle)
{
    nlohmann::json props = nlohmann::json::object();
    props["hedef"] = nlohmann::json{{"type", "string"}, {"enum", hedefler}};
    props["sure_ns"] = nlohmann::json{{"type", "integer"}, {"minimum", 0}, {"default", 0}};
    if (!siddet_semasi.empty()) {
        props["siddet"] = siddet_semasi;
    }
    if (sira_boz_ekle) {
        props["sira_boz"] = nlohmann::json{{"type", "boolean"}, {"default", false}};
    }
    props["zaman_deseni"] = nlohmann::json{
        {"type", "object"},
        {"properties",
         {{"tur", {{"type", "string"}, {"enum", {"surekli", "bernoulli", "gilbert_elliott"}}, {"default", "surekli"}}},
          {"p", {{"type", "number"}, {"minimum", 0.0}, {"maximum", 1.0}}},
          {"t_iyi_ns", {{"type", "integer"}, {"minimum", 1}}},
          {"t_kotu_ns", {{"type", "integer"}, {"minimum", 1}}}}}};
    nlohmann::json req = nlohmann::json::array({"hedef"});
    if (!siddet_semasi.empty()) {
        req.push_back("siddet");
    }
    return nlohmann::json{{"type", "object"}, {"required", std::move(req)}, {"properties", std::move(props)}};
}

}  // namespace

bool ariza_hedef_adi_yasak(std::string_view hedef)
{
    const std::string h = kucuk_ascii(hedef);
    static constexpr std::string_view kYasakTam[] = {
        "acil_durdurma", "fis",          "f1",           "f2",           "pim",        "silahlandirma",
        "silahlandirma_fisi",            "emniyet_pimi", "emniyet",      "atis",       "atis_izni",
        "firlatici",     "firlatici0",   "firlatici1",   "firlatici_geri_okuma",       "emniyet_girdisi",
        "emniyet_girdileri"};
    for (const std::string_view y : kYasakTam) {
        if (h == y) {
            return true;
        }
    }
    static constexpr std::string_view kYasakParca[] = {"acil_durdurma", "firlatici",    "silahlandirma",
                                                       "atis_izni",     "emniyet_pimi", "emniyet_girdi"};
    for (const std::string_view p : kYasakParca) {
        if (h.find(p) != std::string::npos) {
            return true;
        }
    }
    return false;
}

ArizaDagitici::ArizaDagitici()
{
    gecici_sensor_.kimlik.reserve(64);
    gecici_sensor_.hedef.reserve(67);
    katalog_json_ = R"({"sonuc":"kabul","turler":[]})";
}

void ArizaDagitici::dunya_kur(const sensor::SensorKumesiAyari& sa, const sonar::SonarKumesiAyari* sonar_ayar,
                              const fizik::AracParametreleri& arac, std::optional<senaryo::Deger> a5_agaci)
{
    std::vector<SensorBilgisi> yeni_sensorler;
    std::vector<std::string> sayisal_hedefler;
    std::vector<std::string> tum_hedefler;

    for (const sensor::SensorAyari& s : sa.sensorler) {
        if (s.tur == sensor::SensorTuru::ping1d || s.tur == sensor::SensorTuru::ping360 ||
            s.tur == sensor::SensorTuru::kamera) {
            continue;  // sonar aşağıda sonar_ayar'dan eklenir; kamera kapsam dışı
        }
        SensorBilgisi b;
        b.ad = s.ad;
        b.tur = s.tur;
        b.etkin = s.etkin;
        b.sonar_mi = false;
        b.yasak_emniyet = s.tur == sensor::SensorTuru::firlatici_geri_okuma || ariza_hedef_adi_yasak(b.ad);
        if (!b.yasak_emniyet && !sayisal_sensor_turu(s.tur) && s.tur != sensor::SensorTuru::sizinti) {
            continue;
        }
        yeni_sensorler.push_back(b);
        if (b.etkin && !b.yasak_emniyet && b.ad.size() <= 32u) {
            tum_hedefler.push_back(b.ad);
            if (sayisal_sensor_turu(b.tur)) {
                sayisal_hedefler.push_back(b.ad);
            }
        }
    }
    if (sonar_ayar != nullptr) {
        for (const sonar::SonarAyari& x : sonar_ayar->sonarlar) {
            if (x.tur != sensor::SensorTuru::ping1d && x.tur != sensor::SensorTuru::ping360) {
                continue;
            }
            SensorBilgisi b;
            b.ad = x.ad;
            b.tur = x.tur;
            b.etkin = x.etkin;
            b.sonar_mi = true;
            b.yasak_emniyet = ariza_hedef_adi_yasak(b.ad);
            yeni_sensorler.push_back(b);
            if (b.etkin && !b.yasak_emniyet && b.ad.size() <= 32u) {
                tum_hedefler.push_back(b.ad);
            }
        }
    }

    nlohmann::json turler = nlohmann::json::array();
    auto ekle_tur = [&](const char* sinif, const char* tur, const char* hedef_turu, nlohmann::json sema) {
        turler.push_back(nlohmann::json{{"sinif", sinif},
                                        {"tur", tur},
                                        {"hedef_turu", hedef_turu},
                                        {"parametre_semasi", std::move(sema)}});
    };

    if (!sayisal_hedefler.empty()) {
        ekle_tur("sensor", "ofset", "sensor",
                 katalog_sensor_sema(
                     sayisal_hedefler,
                     nlohmann::json{{"type", "object"},
                                    {"required", {"ofset"}},
                                    {"properties",
                                     {{"ofset",
                                       {{"type", "number"},
                                        {"default", 0.0},
                                        {"description",
                                         "Kanal birimi cinsinden; kaydın her kanalına eklenir (y ← y + ofset). Basınç sensöründe "
                                         "Pa (4900 Pa ≈ 0,5 m derinlik), manyetometrede T; öteki sensörlerde A5 Tablo 3.10-A'daki "
                                         "kanal birimi."}}}}}},
                     false));
        ekle_tur("sensor", "olcek", "sensor",
                 katalog_sensor_sema(
                     sayisal_hedefler,
                     nlohmann::json{{"type", "object"},
                                    {"required", {"olcek"}},
                                    {"properties",
                                     {{"olcek",
                                       {{"type", "number"},
                                        {"default", 1.0},
                                        {"description", "Boyutsuz çarpan (y ← olcek · y)."}}}}}},
                     false));
        ekle_tur("sensor", "suruklenme_dogrusal", "sensor",
                 katalog_sensor_sema(
                     sayisal_hedefler,
                     nlohmann::json{{"type", "object"},
                                    {"required", {"oran"}},
                                    {"properties",
                                     {{"oran",
                                       {{"type", "number"},
                                        {"default", 0.0},
                                        {"description", "Kanal birimi / s (y ← y + oran · (t − t_başlangıç))."}}}}}},
                     false));
        ekle_tur("sensor", "suruklenme_ustel", "sensor",
                 katalog_sensor_sema(
                     sayisal_hedefler,
                     nlohmann::json{{"type", "object"},
                                    {"required", {"son_deger", "tau_ns"}},
                                    {"properties",
                                     {{"son_deger",
                                       {{"type", "number"},
                                        {"default", 0.0},
                                        {"description", "Kanal birimi cinsinden; sürüklenmenin varacağı son değer."}}},
                                      {"tau_ns",
                                       {{"type", "integer"},
                                        {"minimum", 1},
                                        {"default", 1000000000LL},
                                        {"description", "Zaman sabiti, ns."}}}}}},
                     false));
        ekle_tur("sensor", "gurultu_artisi", "sensor",
                 katalog_sensor_sema(
                     sayisal_hedefler,
                     nlohmann::json{{"type", "object"},
                                    {"required", {"k"}},
                                    {"properties",
                                     {{"k",
                                       {{"type", "number"},
                                        {"minimum", 1.0},
                                        {"default", 2.0},
                                        {"description", "Boyutsuz; kanalın nominal gürültü sigması çarpanı (≥ 1)."}}}}}},
                     false));
        ekle_tur("sensor", "sicrama", "sensor",
                 katalog_sensor_sema(
                     sayisal_hedefler,
                     nlohmann::json{{"type", "object"},
                                    {"required", {"p", "genlik"}},
                                    {"properties",
                                     {{"p",
                                       {{"type", "number"},
                                        {"minimum", 0.0},
                                        {"maximum", 1.0},
                                        {"default", 0.1},
                                        {"description", "Her örnekte sıçrama olasılığı (boyutsuz, 0–1)."}}},
                                      {"genlik",
                                       {{"type", "number"},
                                        {"minimum", 0.0},
                                        {"default", 1.0},
                                        {"description", "Sıçrama genliği, kanal birimi cinsinden (örn. basınçta Pa)."}}}}}},
                     false));
    }
    if (!tum_hedefler.empty()) {
        const nlohmann::json bos_siddet = nlohmann::json::object();
        ekle_tur("sensor", "donma", "sensor", katalog_sensor_sema(tum_hedefler, bos_siddet, false));
        ekle_tur("sensor", "donma_zaman_damgasi", "sensor", katalog_sensor_sema(tum_hedefler, bos_siddet, false));
        ekle_tur("sensor", "yanlis_gecerlilik", "sensor", katalog_sensor_sema(tum_hedefler, bos_siddet, false));
        ekle_tur("sensor", "kendini_bildiren", "sensor", katalog_sensor_sema(tum_hedefler, bos_siddet, false));
        ekle_tur("sensor", "kayip", "sensor", katalog_sensor_sema(tum_hedefler, bos_siddet, false));
        ekle_tur("sensor", "gec_teslim", "sensor",
                 katalog_sensor_sema(
                     tum_hedefler,
                     nlohmann::json{{"type", "object"},
                                    {"required", {"gecikme_ns"}},
                                    {"properties",
                                     {{"gecikme_ns",
                                       {{"type", "integer"},
                                        {"minimum", 0},
                                        {"default", 100000000LL},
                                        {"description", "Teslim gecikmesi, ns."}}},
                                      {"titresim_ns",
                                       {{"type", "integer"},
                                        {"minimum", 0},
                                        {"default", 0},
                                        {"description", "Gecikmeye eklenen düzgün titreşimin yarı genişliği, ns (≤ gecikme_ns)."}}}}}},
                     true));
    }

    const nlohmann::json itici_enum = {"t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "tumu"};
    ekle_tur("aktuator", "itki_carpani", "itici",
             nlohmann::json{
                 {"type", "object"},
                 {"required", {"hedef", "siddet"}},
                 {"properties",
                  {{"hedef", {{"type", "string"}, {"enum", itici_enum}}},
                   {"sure_ns", {{"type", "integer"}, {"minimum", 0}, {"default", 0}}},
                   {"siddet",
                    {{"type", "object"},
                     {"required", {"carpan"}},
                     {"properties",
                      {{"carpan",
                        {{"type", "number"},
                         {"minimum", 0.0},
                         {"maximum", 1.0},
                         {"default", 0.5},
                         {"description", "Boyutsuz itki çarpanı (F ← carpan · F); 0 = itki yok, 1 = arızasız."}}}}}}}}}});
    ekle_tur("aktuator", "esc_sinyal_kaybi", "itici",
             nlohmann::json{{"type", "object"},
                            {"required", {"hedef"}},
                            {"properties",
                             {{"hedef", {{"type", "string"}, {"enum", itici_enum}}},
                              {"sure_ns", {{"type", "integer"}, {"minimum", 0}, {"default", 0}}}}}});

    ekle_tur("guc", "ic_direnc_artisi", "yok",
             nlohmann::json{
                 {"type", "object"},
                 {"required", {"siddet"}},
                 {"properties",
                  {{"sure_ns", {{"type", "integer"}, {"minimum", 0}, {"default", 0}}},
                   {"siddet",
                    {{"type", "object"},
                     {"required", {"carpan"}},
                     {"properties",
                      {{"carpan",
                        {{"type", "number"},
                         {"minimum", 1.0},
                         {"default", 2.0},
                         {"description", "Boyutsuz direnç çarpanı (R_top ← carpan · R_top, ≥ 1)."}}}}}}}}}});
    ekle_tur("guc", "bara_kopmasi", "yok",
             nlohmann::json{{"type", "object"},
                            {"properties", {{"sure_ns", {{"type", "integer"}, {"minimum", 0}, {"default", 0}}}}}});

    nlohmann::json kat{{"sonuc", "kabul"}, {"turler", std::move(turler)}};

    {
        std::lock_guard<std::mutex> kl(kurulum_m_);
        sensorler_ = std::move(yeni_sensorler);
        a5_agaci_ = a5_agaci ? std::make_shared<const senaryo::Deger>(std::move(*a5_agaci)) : nullptr;
        for (std::size_t i = 0; i < 8u; ++i) {
            itici_kanallari_[i] = arac.iticiler[i].kanal;
        }
        katalog_json_ = kat.dump();
        dunya_hazir_ = true;
    }
    etkin_n_ = 0;
    bekleyen_n_ = 0;
    degisti_ = true;
    anlik_yaz_();
}

void ArizaDagitici::dunya_temizle()
{
    etkin_n_ = 0;
    bekleyen_n_ = 0;
    degisti_ = true;
    anlik_yaz_();
}

std::string ArizaDagitici::katalog_json()
{
    std::lock_guard<std::mutex> kl(kurulum_m_);
    return katalog_json_;
}

void ArizaDagitici::anlik_yaz_() noexcept
{
    EtkinTabloPod& p = tampon_[arka_];
    p.adet = static_cast<std::uint16_t>(etkin_n_);
    for (std::size_t i = 0; i < etkin_n_; ++i) {
        const EtkinKayit& src = etkin_[i];
        EtkinAnlikOge& dst = p.ogeler[i];
        dst.fault_id = src.fault_id;
        dst.fault_id_n = src.fault_id_n;
        dst.hedef = src.hedef;
        dst.hedef_n = src.hedef_n;
        dst.tur = src.tur;
        dst.tur_n = src.tur_n;
        dst.sinif = src.sinif;
        dst.kaynak = src.kaynak;
        dst.kaldirilabilir = src.kaldirilabilir;
        dst.baslangic_adimi = src.baslangic_adimi;
        dst.bitis_adimi = src.bitis_adimi;
    }
    arka_ = orta_.exchange(arka_ | 4u, std::memory_order_acq_rel) & 3u;
}

void ArizaDagitici::anlik_oku_(EtkinTabloPod& cikti)
{
    std::lock_guard<std::mutex> kl(okuyucu_m_);
    if ((orta_.load(std::memory_order_acquire) & 4u) != 0u) {
        on_ = orta_.exchange(on_, std::memory_order_acq_rel) & 3u;
    }
    cikti = tampon_[on_];
}

std::string ArizaDagitici::etkin_json()
{
    EtkinTabloPod p;
    anlik_oku_(p);
    nlohmann::json arr = nlohmann::json::array();
    for (std::size_t i = 0; i < static_cast<std::size_t>(p.adet); ++i) {
        const EtkinAnlikOge& o = p.ogeler[i];
        nlohmann::json item{
            {"fault_id", std::string(o.fault_id.data(), o.fault_id_n)},
            {"sinif", sinif_adi(o.sinif)},
            {"hedef", std::string(o.hedef.data(), o.hedef_n)},
            {"tur", std::string(o.tur.data(), o.tur_n)},
            {"kaynak", o.kaynak == 0u ? "senaryo" : "elle"},
            {"baslangic_adimi", o.baslangic_adimi},
        };
        if (o.bitis_adimi == kBitisYok) {
            item["bitis_adimi"] = nullptr;
        } else {
            item["bitis_adimi"] = o.bitis_adimi;
        }
        arr.push_back(std::move(item));
    }
    nlohmann::json root{{"sonuc", "kabul"}, {"arizalar", std::move(arr)}};
    return root.dump();
}

a3::ArizaKaldirma ArizaDagitici::kaldirma_durumu(std::string_view fault_id)
{
    EtkinTabloPod p;
    anlik_oku_(p);
    for (std::size_t i = 0; i < static_cast<std::size_t>(p.adet); ++i) {
        const EtkinAnlikOge& o = p.ogeler[i];
        if (std::string_view(o.fault_id.data(), o.fault_id_n) == fault_id) {
            return o.kaldirilabilir ? a3::ArizaKaldirma::izinli : a3::ArizaKaldirma::yasak;
        }
    }
    return a3::ArizaKaldirma::bulunamadi;
}

void ArizaDagitici::red_olayi_bildir(std::string_view fault_id, std::string_view neden, std::uint32_t komut_no,
                                     std::uint32_t istemci_id, std::int64_t sim_t_ns, std::uint64_t adim_no,
                                     std::string_view run_id)
{
    std::lock_guard<std::mutex> kl(red_m_);
    const std::size_t s = red_son_.load(std::memory_order_relaxed);
    const std::size_t n = (s + 1u) % red_kuyruk_.size();
    if (n == red_bas_.load(std::memory_order_acquire)) {
        return;  // kayıt halkası dolu; dünya iş parçacığını engellemez
    }
    ArizaOlayi& o = red_kuyruk_[s];
    o = ArizaOlayi{};
    o.fault_id_n = static_cast<std::uint8_t>(sab_temiz_kopyala(o.fault_id, fault_id));
    if (o.fault_id_n == 0u) {
        o.fault_id_n = static_cast<std::uint8_t>(sab_kopyala(o.fault_id, "elle_red"));
    }
    o.islem = "reddedildi";
    o.kaynak = "elle";
    o.adim_var = false;
    o.neden_n = static_cast<std::uint16_t>(sab_temiz_kopyala(o.neden, neden));
    o.komut_no = komut_no;
    o.istemci_id = istemci_id;
    o.run_id_n = static_cast<std::uint8_t>(sab_kopyala(o.run_id, run_id));
    o.sim_t_ns = sim_t_ns;
    o.adim_no = adim_no;
    o.onem = 1u;
    o.olay_kaynak = 1u;
    red_son_.store(n, std::memory_order_release);
}

void ArizaDagitici::red_olaylarini_al(ArizaOlayAlicisi olay) noexcept
{
    std::size_t b = red_bas_.load(std::memory_order_relaxed);
    const std::size_t s = red_son_.load(std::memory_order_acquire);
    while (b != s) {
        olay.bildir(red_kuyruk_[b]);
        degisti_ = true;
        b = (b + 1u) % red_kuyruk_.size();
    }
    red_bas_.store(b, std::memory_order_release);
}

void ArizaDagitici::aday_birak(std::uint64_t aday_id)
{
    if (aday_id == 0u) {
        return;
    }
    for (AdayYuvasi& y : adaylar_) {
        std::uint64_t beklenen = aday_id;
        if (y.aday_id.compare_exchange_strong(beklenen, 0u, std::memory_order_acq_rel)) {
            return;
        }
    }
}

a3::ArizaHazirlik ArizaDagitici::hazirla(std::string_view tanim_json, std::int64_t sim_t_ns, std::string_view run_id)
{
    a3::ArizaHazirlik hz;
    hz.fault_id = "elle_red";
    hz.olay_yayinla = true;

    // `j` özgün istektir; sınıf, hedef, koşul ve başlangıç ret denetimleri onun üzerinde yapılır. Yalnız bu
    // denetimlerden sonra, A5 doğrulamasından önce bir kez tamamlanır (aşağıda, `a5_olay_varsayilanlari`).
    nlohmann::json j = nlohmann::json::parse(tanim_json, nullptr, false);
    if (j.is_discarded() || !j.is_object()) {
        hz.sonuc = a3::ArizaHazirlik::Sonuc::gecersiz_deger;
        hz.ileti = "arıza tanımı JSON nesnesi olmalıdır";
        return hz;
    }

    auto red_kimlik_sec = [&]() -> std::string {
        for (const char* k : {"kimlik", "tur", "sinif"}) {
            const auto it = j.find(k);
            if (it != j.end() && it->is_string()) {
                const auto& t = it->get_ref<const std::string&>();
                if (!t.empty()) {
                    return t;
                }
            }
        }
        return "elle_red";
    };
    hz.fault_id = red_kimlik_sec();

    std::vector<SensorBilgisi> sensorler;
    std::array<int, 8> itici_kanallari{0, 1, 2, 3, 4, 5, 6, 7};
    std::shared_ptr<const senaryo::Deger> a5_agaci;
    bool hazir = false;
    {
        std::lock_guard<std::mutex> kl(kurulum_m_);
        sensorler = sensorler_;
        a5_agaci = a5_agaci_;
        itici_kanallari = itici_kanallari_;
        hazir = dunya_hazir_;
    }
    if (!hazir) {
        hz.sonuc = a3::ArizaHazirlik::Sonuc::gecersiz_deger;
        hz.ileti = "dünya henüz kurulmadı";
        return hz;
    }

    auto gecersiz = [&](std::string ileti) -> a3::ArizaHazirlik {
        hz.sonuc = a3::ArizaHazirlik::Sonuc::gecersiz_deger;
        hz.ileti = std::move(ileti);
        hz.olay_yayinla = true;
        return hz;
    };

    // 1. Sınıf ve emniyet/fırlatıcı sınırı (bağlayıcı: 422 gecersiz_deger + ariza_degisti reddedildi).
    std::string sinif;
    if (const auto it = j.find("sinif"); it != j.end() && it->is_string()) {
        sinif = it->get<std::string>();
    }
    // Erken ret karşılaştırmasında kenar boşlukları ayıklanır (" baglanti" de erken retten geçer); kabul edilen
    // sınıfların doğrulaması aşağıda özgün `sinif` değeriyle sürer.
    const std::string sinif_kucuk = kucuk_ascii(ascii_kirp(sinif));
    if (sinif_kucuk == "emniyet_girdisi" || sinif_kucuk == "gcs_komutu") {
        return gecersiz("emniyet girdisi ve yer istasyonu komutları elle arıza enjeksiyonunda yasaktır");
    }
    if (sinif_kucuk == "baglanti" || sinif_kucuk == "protokol" || sinif_kucuk == "sistem") {
        return gecersiz("bu sınıf henüz uygulanmadı");
    }

    if (const auto hit = j.find("hedef"); hit != j.end() && hit->is_string()) {
        const auto& hedef = hit->get_ref<const std::string&>();
        // Yasak hedef karşılaştırması hem özgün hem kenar boşlukları ayıklanmış değerle yapılır (boşluklu
        // " fis" / " firlatici0" erken retten kaçmaz); özgün değerin eşleşmesi korunur, yalnız eşleşen kümesi büyür.
        const std::string_view hedef_kirpik = ascii_kirp(hedef);
        const std::string hedef_kucuk = kucuk_ascii(hedef);
        const std::string hedef_kirpik_kucuk = kucuk_ascii(hedef_kirpik);
        if (ariza_hedef_adi_yasak(hedef) || ariza_hedef_adi_yasak(hedef_kirpik) ||
            std::any_of(sensorler.begin(), sensorler.end(), [&hedef_kucuk, &hedef_kirpik_kucuk](const SensorBilgisi& sensor) {
                if (!sensor.yasak_emniyet) {
                    return false;
                }
                const std::string ad_kucuk = kucuk_ascii(sensor.ad);
                return ad_kucuk == hedef_kucuk || ad_kucuk == hedef_kirpik_kucuk;
            })) {
            return gecersiz("emniyet girdisi, silahlandırma, atış izni ya da fırlatıcı hedefi elle arıza enjeksiyonunda yasaktır");
        }
    }

    // 2. Başlangıç kuralı (A3-K83): yalnız `hemen` ya da gelecekteki `sim_zamani`; koşul 422 gecersiz_deger.
    if (j.contains("kosul")) {
        return gecersiz("koşullu başlangıç elle arıza enjeksiyonunda kabul edilmez (A3-K83)");
    }
    std::int64_t baslangic_ns = 0;
    const bool baslangic_var = j.contains("baslangic");
    const bool zaman_var = j.contains("zaman_ns");
    if (baslangic_var && zaman_var) {
        return gecersiz("baslangic ve zaman_ns birlikte verilemez (A3-K83)");
    }
    if (baslangic_var) {
        const nlohmann::json& b = j.at("baslangic");
        if (b.is_string()) {
            const std::string bs = b.get<std::string>();
            if (bs == "kosul") {
                return gecersiz("koşullu başlangıç elle arıza enjeksiyonunda kabul edilmez (A3-K83)");
            } else if (bs != "hemen") {
                return gecersiz("baslangic yalnız hemen ya da sim_zamani olabilir (A3-K83)");
            }
        } else if (b.is_object()) {
            const auto tit = b.find("tur");
            if (tit == b.end() || !tit->is_string()) {
                return gecersiz("baslangic.tur metin olmalıdır (A3-K83)");
            }
            const std::string bt = tit->get<std::string>();
            if (bt == "kosul") {
                return gecersiz("koşullu başlangıç elle arıza enjeksiyonunda kabul edilmez (A3-K83)");
            }
            if (bt == "hemen") {
                if (b.size() != 1u) {
                    return gecersiz("baslangic hemen ek alan alamaz (A3-K83)");
                }
            } else if (bt == "sim_zamani") {
                const auto zit = b.find("zaman_ns");
                if (b.size() != 2u || zit == b.end() || !json_tamsayi(*zit, baslangic_ns)) {
                    return gecersiz("baslangic.sim_zamani geçerli bir zaman_ns tamsayısı ister (A3-K83)");
                }
                if (baslangic_ns <= sim_t_ns || baslangic_ns > kAzamiZamanNs) {
                    return gecersiz("sim_zamani gelecekteki bir zaman olmalıdır (A3-K83)");
                }
            } else {
                return gecersiz("baslangic.tur yalnız hemen ya da sim_zamani olabilir (A3-K83)");
            }
        } else {
            return gecersiz("baslangic metin ya da nesne olmalıdır (A3-K83)");
        }
    } else if (zaman_var) {
        if (!json_tamsayi(j.at("zaman_ns"), baslangic_ns)) {
            return gecersiz("zaman_ns tamsayı olmalıdır (A3-K83)");
        }
        if (baslangic_ns <= sim_t_ns || baslangic_ns > kAzamiZamanNs) {
            return gecersiz("zaman_ns gelecekteki bir zaman olmalıdır (A3-K83)");
        }
    }

    // Durumlu sensör türleri bu sürümde desteklenmez (422 gecersiz_deger).
    if (sinif == "sensor") {
        if (const auto tit = j.find("tur"); tit != j.end() && tit->is_string() && durumlu_sensor_turu(tit->get<std::string>())) {
            return gecersiz("durumlu sensör arıza türü bu sürümde desteklenmiyor");
        }
    }

    // Sınıf/hedef/başlangıç ret denetimleri bitti: tanım burada BİR KEZ A5 varsayılanlarıyla tamamlanır (K81;
    // dosyadaki arıza ile aynı kural). Bundan sonra A5 doğrulaması da yerel doğrulama ve dünya verisine dönüşüm
    // de aynı tamamlanmış `j`'yi okur (`zaman_deseni: {}` gönderen geçerli bir sensör tanımı iki yerde de aynı
    // sonucu verir). Bu satırdan sonra ret denetimi eklenecekse özgün istek için yukarıya konmalıdır.
    a5_olay_varsayilanlari(j);

    // A5 olay doğrulayıcısı tek olay alan bir uç sunmuyor. Yüklü A5 dünyasının
    // araç bağlamını kullan, zaman çizelgesini yalnız denetlenecek olayla değiştir.
    if (a5_agaci) {
        senaryo::Deger olay = a5_degeri(j);
        olay.tablo.erase("baslangic");
        olay.tablo.insert_or_assign("zaman_ns", senaryo::Deger::yeni_tamsayi(baslangic_ns));
        olay.tablo.try_emplace("kimlik", senaryo::Deger::yeni_dizgi("A3ElleAriza"));
        senaryo::Deger olaylar = senaryo::Deger::yeni_dizi();
        olaylar.dizi.push_back(std::move(olay));
        senaryo::Deger baglam = *a5_agaci;
        baglam.tablo.insert_or_assign("olaylar", std::move(olaylar));
        const std::string baytlar = senaryo::kanonik_json(baglam);
        auto sonuc = senaryo::cozumlenmis_yukle(baytlar, senaryo::sha256_hex(baytlar));
        if (!sonuc.tamam) {
            senaryo::DogrulamaRaporu rapor;
            rapor.bulgular = std::move(sonuc.bulgular);
            hz.sonuc = a3::ArizaHazirlik::Sonuc::senaryo_gecersiz;
            hz.ileti = "arıza tanımı A5 kurallarına uymuyor (A3-K81)";
            hz.rapor_json = rapor.json();
            return hz;
        }
    }

    // 3. Yürütülebilir alt küme ve sabit boyutlu dünya verisine dönüşüm.
    std::vector<Bulgu> bulgular;
    ArizaTanimiPod pod{};
    pod.zaman_ns = baslangic_ns;

    if (sinif != "sensor" && sinif != "aktuator" && sinif != "guc") {
        bulgu_ekle(bulgular, "A5-K64", "tanim.sinif", "sinif sensor, aktuator ya da guc olmalıdır");
    }

    // Ortak süre alanı (`sure_ns`).
    std::int64_t sure_ns = 0;
    if (const auto sit = j.find("sure_ns"); sit != j.end()) {
        if (!json_tamsayi(*sit, sure_ns) || sure_ns < 0 || sure_ns > kAzamiSureNs) {
            bulgu_ekle(bulgular, "A5-K64", "tanim.sure_ns", "sure_ns 0 ile 2^53-1 arasında tamsayı olmalıdır");
        }
    }
    pod.sure_ns = sure_ns;

    std::string tur_ad;
    if (const auto tit = j.find("tur"); tit == j.end() || !tit->is_string() || tit->get<std::string>().empty()) {
        bulgu_ekle(bulgular, "A5-K64", "tanim.tur", "tur zorunlu metindir");
    } else {
        tur_ad = tit->get<std::string>();
    }

    if (sinif == "sensor") {
        pod.sinif = 0u;
        pod.alt_tur = 0u;
        for (auto it = j.begin(); it != j.end(); ++it) {
            if (!anahtar_izinli(it.key(), {"sinif", "tur", "hedef", "siddet", "sure_ns", "baslangic", "zaman_ns",
                                           "kanal_maskesi", "sira_boz", "zaman_deseni", "kimlik"})) {
                bulgu_ekle(bulgular, "A5-K65", "tanim." + it.key(), "sensör arızasında tanınmayan alan: " + it.key());
            }
        }
        // Hedef sensör
        const SensorBilgisi* bulunan = nullptr;
        if (const auto hit = j.find("hedef"); hit == j.end() || !hit->is_string() || hit->get<std::string>().empty()) {
            bulgu_ekle(bulgular, "A5-K65", "tanim.hedef", "sensör arızasında hedef zorunludur");
        } else {
            const std::string& h = hit->get<std::string>();
            for (const SensorBilgisi& s : sensorler) {
                if (s.ad == h) {
                    bulunan = &s;
                    break;
                }
            }
            if (bulunan == nullptr) {
                bulgu_ekle(bulgular, "A5-K65", "tanim.hedef", "hedef sensör yüklü senaryoda yok: " + h);
            } else if (!bulunan->etkin) {
                bulgu_ekle(bulgular, "A5-K65", "tanim.hedef", "hedef sensör etkin değil: " + h);
            } else if (bulunan->ad.size() > 32u) {
                return gecersiz("sensör kimliği A3 arıza kanalı sınırını aşıyor");
            } else {
                pod.hedef_n = static_cast<std::uint8_t>(sab_kopyala(pod.hedef, bulunan->ad));
                pod.sonar_mi = bulunan->sonar_mi;
            }
        }

        // Sensör arıza türü
        sensor::ArizaTuru st = sensor::ArizaTuru::ofset;
        const bool tur_tamam = !tur_ad.empty() && sensor_ariza_turu_coz(tur_ad, st);
        if (!tur_ad.empty() && !tur_tamam) {
            bulgu_ekle(bulgular, "A5-K65", "tanim.tur", "bilinmeyen sensör arıza türü: " + tur_ad);
        } else if (tur_tamam) {
            pod.sensor_tur = st;
            pod.tur_n = static_cast<std::uint8_t>(sab_kopyala(pod.tur, tur_ad));
            if (bulunan != nullptr && sayisal_ariza_turu(st) && !sayisal_sensor_turu(bulunan->tur)) {
                bulgu_ekle(bulgular, "A5-K65", "tanim.tur", "sayısal kanal arızası bu sensör türünde geçersiz");
            }
        }

        // kanal_maskesi (A5-K69)
        if (const auto kit = j.find("kanal_maskesi"); kit != j.end()) {
            std::int64_t km = 0;
            if (!json_tamsayi(*kit, km) || km != 4'294'967'295LL) {
                bulgu_ekle(bulgular, "A5-K69", "tanim.kanal_maskesi", "bu sürümde kanal_maskesi yalnız 4294967295 olabilir");
            }
        }
        pod.kanal_maskesi = 0xFFFFFFFFu;

        // sira_boz (A5-K67: `sensor` sınıfının her türünde bulunabilir; çözümlenmiş biçimde zorunludur, varsayılan
        // false). Yalnız `gec_teslim` etkisinde kullanılır (sensör kümesi); öteki türlerde etkisizdir, reddedilmez.
        if (const auto sbit = j.find("sira_boz"); sbit != j.end()) {
            if (!sbit->is_boolean()) {
                bulgu_ekle(bulgular, "A5-K65", "tanim.sira_boz", "sira_boz mantıksal olmalıdır");
            } else {
                pod.sira_boz = sbit->get<bool>();
            }
        }

        // zaman_deseni (A5-K68)
        if (const auto zdit = j.find("zaman_deseni"); zdit != j.end()) {
            if (!zdit->is_object()) {
                bulgu_ekle(bulgular, "A5-K68", "tanim.zaman_deseni", "zaman_deseni nesne olmalıdır");
            } else {
                const nlohmann::json& zd = *zdit;
                const auto zt = zd.find("tur");
                if (zt == zd.end() || !zt->is_string()) {
                    bulgu_ekle(bulgular, "A5-K68", "tanim.zaman_deseni.tur", "zaman_deseni.tur zorunlu metindir");
                } else {
                    const std::string ztur = zt->get<std::string>();
                    if (ztur == "surekli") {
                        pod.zaman_deseni.tur = sensor::ZamanDeseniTuru::surekli;
                        if (zd.size() != 1u) {
                            bulgu_ekle(bulgular, "A5-K68", "tanim.zaman_deseni", "surekli zaman deseni ek alan alamaz");
                        }
                    } else if (ztur == "bernoulli") {
                        pod.zaman_deseni.tur = sensor::ZamanDeseniTuru::bernoulli;
                        const auto pit = zd.find("p");
                        double pv = 0.0;
                        if (pit == zd.end() || !json_sonlu_sayi(*pit, pv) || pv < 0.0 || pv > 1.0) {
                            bulgu_ekle(bulgular, "A5-K68", "tanim.zaman_deseni.p", "bernoulli p [0, 1] aralığında olmalıdır");
                        } else {
                            pod.zaman_deseni.p = pv;
                        }
                        for (auto it = zd.begin(); it != zd.end(); ++it) {
                            if (!anahtar_izinli(it.key(), {"tur", "p"})) {
                                bulgu_ekle(bulgular, "A5-K68", "tanim.zaman_deseni." + it.key(), "tanınmayan alan: " + it.key());
                            }
                        }
                    } else if (ztur == "gilbert_elliott") {
                        pod.zaman_deseni.tur = sensor::ZamanDeseniTuru::gilbert_elliott;
                        std::int64_t ti = 0;
                        std::int64_t tk = 0;
                        const auto iit = zd.find("t_iyi_ns");
                        const auto kit2 = zd.find("t_kotu_ns");
                        if (iit == zd.end() || !json_tamsayi(*iit, ti) || ti <= 0) {
                            bulgu_ekle(bulgular, "A5-K68", "tanim.zaman_deseni.t_iyi_ns", "t_iyi_ns > 0 tamsayı olmalıdır");
                        } else {
                            pod.zaman_deseni.t_iyi_ns = ti;
                        }
                        if (kit2 == zd.end() || !json_tamsayi(*kit2, tk) || tk <= 0) {
                            bulgu_ekle(bulgular, "A5-K68", "tanim.zaman_deseni.t_kotu_ns", "t_kotu_ns > 0 tamsayı olmalıdır");
                        } else {
                            pod.zaman_deseni.t_kotu_ns = tk;
                        }
                        for (auto it = zd.begin(); it != zd.end(); ++it) {
                            if (!anahtar_izinli(it.key(), {"tur", "t_iyi_ns", "t_kotu_ns"})) {
                                bulgu_ekle(bulgular, "A5-K68", "tanim.zaman_deseni." + it.key(), "tanınmayan alan: " + it.key());
                            }
                        }
                    } else {
                        bulgu_ekle(bulgular, "A5-K68", "tanim.zaman_deseni.tur", "bilinmeyen zaman_deseni.tur: " + ztur);
                    }
                }
            }
        }

        // siddet (A5-K65, K67)
        if (tur_tamam) {
            const auto sid_it = j.find("siddet");
            const bool sid_var = sid_it != j.end() && !sid_it->is_null();
            if (sid_var && !sid_it->is_object()) {
                bulgu_ekle(bulgular, "A5-K67", "tanim.siddet", "siddet nesne olmalıdır");
            } else {
                const nlohmann::json bos = nlohmann::json::object();
                const nlohmann::json& sd = sid_var ? *sid_it : bos;
                auto yalniz = [&](std::initializer_list<std::string_view> izinli) {
                    for (auto it = sd.begin(); it != sd.end(); ++it) {
                        if (!anahtar_izinli(it.key(), izinli)) {
                            bulgu_ekle(bulgular, "A5-K67", "tanim.siddet." + it.key(),
                                       "bu arıza türünde geçersiz siddet alanı: " + it.key());
                        }
                    }
                };
                switch (st) {
                case sensor::ArizaTuru::ofset: {
                    yalniz({"ofset"});
                    const auto it = sd.find("ofset");
                    if (it == sd.end() || !json_sonlu_sayi(*it, pod.siddet.ofset)) {
                        bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.ofset", "ofset sonlu sayı olmalıdır");
                    }
                    break;
                }
                case sensor::ArizaTuru::olcek: {
                    yalniz({"olcek"});
                    const auto it = sd.find("olcek");
                    if (it == sd.end() || !json_sonlu_sayi(*it, pod.siddet.olcek)) {
                        bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.olcek", "olcek sonlu sayı olmalıdır");
                    }
                    break;
                }
                case sensor::ArizaTuru::suruklenme_dogrusal: {
                    yalniz({"oran"});
                    const auto it = sd.find("oran");
                    if (it == sd.end() || !json_sonlu_sayi(*it, pod.siddet.oran)) {
                        bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.oran", "oran sonlu sayı olmalıdır");
                    }
                    break;
                }
                case sensor::ArizaTuru::suruklenme_ustel: {
                    yalniz({"son_deger", "tau_ns"});
                    const auto it1 = sd.find("son_deger");
                    const auto it2 = sd.find("tau_ns");
                    if (it1 == sd.end() || !json_sonlu_sayi(*it1, pod.siddet.son_deger)) {
                        bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.son_deger", "son_deger sonlu sayı olmalıdır");
                    }
                    if (it2 == sd.end() || !json_tamsayi(*it2, pod.siddet.tau_ns) || pod.siddet.tau_ns <= 0 ||
                        pod.siddet.tau_ns > kAzamiSureNs) {
                        bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.tau_ns", "tau_ns > 0 tamsayı olmalıdır");
                    }
                    break;
                }
                case sensor::ArizaTuru::gurultu_artisi: {
                    yalniz({"k"});
                    const auto it = sd.find("k");
                    if (it == sd.end() || !json_sonlu_sayi(*it, pod.siddet.k) || pod.siddet.k < 1.0) {
                        bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.k", "k ≥ 1 sonlu sayı olmalıdır");
                    }
                    break;
                }
                case sensor::ArizaTuru::sicrama: {
                    yalniz({"p", "genlik"});
                    const auto it1 = sd.find("p");
                    const auto it2 = sd.find("genlik");
                    if (it1 == sd.end() || !json_sonlu_sayi(*it1, pod.siddet.p) || pod.siddet.p < 0.0 ||
                        pod.siddet.p > 1.0) {
                        bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.p", "p [0, 1] aralığında olmalıdır");
                    }
                    if (it2 == sd.end() || !json_sonlu_sayi(*it2, pod.siddet.genlik) || pod.siddet.genlik < 0.0) {
                        bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.genlik", "genlik ≥ 0 sonlu sayı olmalıdır");
                    }
                    break;
                }
                case sensor::ArizaTuru::donma:
                case sensor::ArizaTuru::donma_zaman_damgasi:
                case sensor::ArizaTuru::yanlis_gecerlilik:
                case sensor::ArizaTuru::kendini_bildiren:
                case sensor::ArizaTuru::kayip:
                    yalniz({});
                    break;
                case sensor::ArizaTuru::gec_teslim: {
                    yalniz({"gecikme_ns", "titresim_ns"});
                    const auto it1 = sd.find("gecikme_ns");
                    if (it1 == sd.end() || !json_tamsayi(*it1, pod.siddet.gecikme_ns) || pod.siddet.gecikme_ns < 0 ||
                        pod.siddet.gecikme_ns > kAzamiSureNs) {
                        bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.gecikme_ns", "gecikme_ns ≥ 0 tamsayı olmalıdır");
                    }
                    if (const auto it2 = sd.find("titresim_ns"); it2 != sd.end() && !it2->is_null()) {
                        if (!json_tamsayi(*it2, pod.siddet.titresim_ns) || pod.siddet.titresim_ns < 0 ||
                            pod.siddet.titresim_ns > pod.siddet.gecikme_ns) {
                            bulgu_ekle(bulgular, "A5-K67", "tanim.siddet.titresim_ns",
                                       "titresim_ns [0, gecikme_ns] aralığında tamsayı olmalıdır");
                        }
                    }
                    break;
                }
                case sensor::ArizaTuru::motor_takilmasi:
                case sensor::ArizaTuru::dvl_isin_kaybi:
                case sensor::ArizaTuru::guc_cevrimi: break;
                }
            }
        }
    } else if (sinif == "aktuator") {
        pod.sinif = 1u;
        for (auto it = j.begin(); it != j.end(); ++it) {
            if (!anahtar_izinli(it.key(), {"sinif", "tur", "hedef", "siddet", "sure_ns", "baslangic", "zaman_ns", "kimlik"})) {
                bulgu_ekle(bulgular, "A5-K66", "tanim." + it.key(), "aktüatör arızasında tanınmayan alan: " + it.key());
            }
        }
        std::uint8_t itici_maske = 0;
        if (const auto hit = j.find("hedef"); hit == j.end() || !hit->is_string() || hit->get<std::string>().empty()) {
            bulgu_ekle(bulgular, "A5-K66", "tanim.hedef", "aktüatör arızasında hedef (t1..t8 ya da tumu) zorunludur");
        } else {
            const std::string& h = hit->get<std::string>();
            if (h == "tumu") {
                itici_maske = 0xFFu;
            } else if (h.size() == 2u && h[0] == 't' && h[1] >= '1' && h[1] <= '8') {
                itici_maske = static_cast<std::uint8_t>(1u << static_cast<unsigned>(h[1] - '1'));
            } else {
                bulgu_ekle(bulgular, "A5-K66", "tanim.hedef", "aktüatör hedefi t1..t8 ya da tumu olmalıdır: " + h);
            }
            pod.hedef_n = static_cast<std::uint8_t>(sab_kopyala(pod.hedef, h));
        }
        // İtici adından PWM kanal maskesine dönüşüm (senaryo yoluyla aynı; sunucu.cpp:1870).
        std::uint8_t pwm_maske = 0;
        for (std::size_t idx = 0; idx < 8u; ++idx) {
            if ((itici_maske & (1u << idx)) != 0u) {
                const int ch = itici_kanallari[idx];
                if (ch >= 0 && ch < 8) {
                    pwm_maske = static_cast<std::uint8_t>(pwm_maske | (1u << static_cast<unsigned>(ch)));
                }
            }
        }
        pod.pwm_maske = pwm_maske;

        if (tur_ad == "itki_carpani") {
            pod.alt_tur = static_cast<std::uint8_t>(FizikArizaTuru::itki_carpani);
            pod.tur_n = static_cast<std::uint8_t>(sab_kopyala(pod.tur, tur_ad));
            const auto sid = j.find("siddet");
            if (sid == j.end() || !sid->is_object()) {
                bulgu_ekle(bulgular, "A5-K66", "tanim.siddet", "itki_carpani siddet.carpan ister");
            } else {
                for (auto it = sid->begin(); it != sid->end(); ++it) {
                    if (it.key() != "carpan") {
                        bulgu_ekle(bulgular, "A5-K66", "tanim.siddet." + it.key(), "itki_carpani yalnız carpan alır");
                    }
                }
                const auto cit = sid->find("carpan");
                if (cit == sid->end() || !json_sonlu_sayi(*cit, pod.carpan) || pod.carpan < 0.0 || pod.carpan > 1.0) {
                    bulgu_ekle(bulgular, "A5-K66", "tanim.siddet.carpan", "carpan [0, 1] aralığında olmalıdır");
                }
            }
        } else if (tur_ad == "esc_sinyal_kaybi") {
            pod.alt_tur = static_cast<std::uint8_t>(FizikArizaTuru::esc_sinyal_kaybi);
            pod.tur_n = static_cast<std::uint8_t>(sab_kopyala(pod.tur, tur_ad));
            if (const auto sid = j.find("siddet"); sid != j.end() && !sid->is_null()) {
                if (!sid->is_object() || !sid->empty()) {
                    bulgu_ekle(bulgular, "A5-K66", "tanim.siddet", "esc_sinyal_kaybi siddet alanı almaz");
                }
            }
        } else if (!tur_ad.empty()) {
            bulgu_ekle(bulgular, "A5-K66", "tanim.tur", "bilinmeyen aktüatör arıza türü: " + tur_ad);
        }
    } else if (sinif == "guc") {
        pod.sinif = 2u;
        for (auto it = j.begin(); it != j.end(); ++it) {
            if (!anahtar_izinli(it.key(), {"sinif", "tur", "hedef", "siddet", "sure_ns", "baslangic", "zaman_ns", "kimlik"})) {
                bulgu_ekle(bulgular, "A5-K66", "tanim." + it.key(), "güç arızasında tanınmayan alan: " + it.key());
            }
        }
        if (j.contains("hedef")) {
            bulgu_ekle(bulgular, "A5-K65", "tanim.hedef", "güç arızasında hedef verilmez (A5-K65)");
        }
        if (tur_ad == "ic_direnc_artisi") {
            pod.alt_tur = static_cast<std::uint8_t>(FizikArizaTuru::ic_direnc_artisi);
            pod.tur_n = static_cast<std::uint8_t>(sab_kopyala(pod.tur, tur_ad));
            pod.hedef_n = static_cast<std::uint8_t>(sab_kopyala(pod.hedef, "batarya"));
            const auto sid = j.find("siddet");
            if (sid == j.end() || !sid->is_object()) {
                bulgu_ekle(bulgular, "A5-K66", "tanim.siddet", "ic_direnc_artisi siddet.carpan ister");
            } else {
                for (auto it = sid->begin(); it != sid->end(); ++it) {
                    if (it.key() != "carpan") {
                        bulgu_ekle(bulgular, "A5-K66", "tanim.siddet." + it.key(), "ic_direnc_artisi yalnız carpan alır");
                    }
                }
                const auto cit = sid->find("carpan");
                if (cit == sid->end() || !json_sonlu_sayi(*cit, pod.carpan) || pod.carpan < 1.0) {
                    bulgu_ekle(bulgular, "A5-K66", "tanim.siddet.carpan", "carpan ≥ 1 olmalıdır");
                }
            }
        } else if (tur_ad == "bara_kopmasi") {
            pod.alt_tur = static_cast<std::uint8_t>(FizikArizaTuru::bara_kopmasi);
            pod.tur_n = static_cast<std::uint8_t>(sab_kopyala(pod.tur, tur_ad));
            pod.hedef_n = static_cast<std::uint8_t>(sab_kopyala(pod.hedef, "bara"));
            if (const auto sid = j.find("siddet"); sid != j.end() && !sid->is_null()) {
                if (!sid->is_object() || !sid->empty()) {
                    bulgu_ekle(bulgular, "A5-K66", "tanim.siddet", "bara_kopmasi siddet alanı almaz");
                }
            }
        } else if (!tur_ad.empty()) {
            bulgu_ekle(bulgular, "A5-K66", "tanim.tur", "bilinmeyen güç arıza türü: " + tur_ad);
        }
    }

    if (!bulgular.empty()) {
        hz.sonuc = a3::ArizaHazirlik::Sonuc::senaryo_gecersiz;
        hz.ileti = bulgular[0].ileti;
        hz.rapor_json = rapor_json_yaz(bulgular);
        hz.olay_yayinla = true;
        return hz;
    }

    // 4. Aday yuvası ve E<n> kimliği ata (A3-K84).
    if (aday_run_id_ != run_id) {
        aday_run_id_ = run_id;
        sonraki_elle_no_ = 1;
    }
    if (sonraki_elle_no_ > 999'999'999u) {
        hz.sonuc = a3::ArizaHazirlik::Sonuc::mesgul;
        hz.ileti = "elle arıza kimliği üst sınırına ulaşıldı";
        return hz;
    }
    AdayYuvasi* bos = nullptr;
    for (AdayYuvasi& y : adaylar_) {
        if (y.aday_id.load(std::memory_order_acquire) == 0u) {
            bos = &y;
            break;
        }
    }
    if (bos == nullptr) {
        hz.sonuc = a3::ArizaHazirlik::Sonuc::mesgul;
        hz.ileti = "bekleyen elle arıza aday havuzu dolu";
        hz.olay_yayinla = false;
        return hz;
    }

    const std::string fid = "E" + std::to_string(sonraki_elle_no_);
    pod.fault_id_n = static_cast<std::uint8_t>(sab_kopyala(pod.fault_id, fid));
    const std::uint64_t aid = sonraki_aday_id_++;
    bos->pod = pod;
    bos->aday_id.store(aid, std::memory_order_release);

    hz.sonuc = a3::ArizaHazirlik::Sonuc::hazir;
    hz.aday_id = aid;
    hz.fault_id = fid;
    hz.ileti.clear();
    hz.olay_yayinla = false;
    return hz;
}

void ArizaDagitici::senaryo_sensor_ekle(std::string_view fault_id, std::string_view hedef, std::string_view tur,
                                        sensor::ArizaTutamaci tutamac, bool sonar_mi, bool kaldirilabilir, std::uint64_t b,
                                        std::int64_t sure_ns, ArizaOlayAlicisi olay)
{
    if (etkin_n_ >= kAzamiEtkin) {
        return;
    }
    const std::int64_t t = static_cast<std::int64_t>(b) * kH;
    EtkinKayit& k = etkin_[etkin_n_++];
    k = EtkinKayit{};
    k.fault_id_n = static_cast<std::uint8_t>(sab_kopyala(k.fault_id, fault_id));
    k.hedef_n = static_cast<std::uint8_t>(sab_kopyala(k.hedef, hedef));
    k.tur_n = static_cast<std::uint8_t>(sab_kopyala(k.tur, tur));
    k.sinif = 0u;
    k.kaynak = 0u;
    k.alt_tur = 0u;
    k.sonar_mi = sonar_mi;
    k.kaldirilabilir = kaldirilabilir;
    k.tutamac = tutamac;
    k.baslangic_adimi = b;
    k.bitis_ns = sure_ns > 0 ? t + sure_ns : kSonsuzNs;
    k.bitis_adimi = sure_ns > 0 ? static_cast<std::uint64_t>((t + sure_ns + kH - 1) / kH) : kBitisYok;
    degisti_ = true;

    ArizaOlayi ev{};
    ev.fault_id = k.fault_id;
    ev.fault_id_n = k.fault_id_n;
    ev.islem = "uygulandi";
    ev.kaynak = "senaryo";
    ev.adim_var = true;
    ev.uygulama_adimi = b;
    ev.onem = 0u;
    ev.olay_kaynak = 3u;
    olay.bildir(ev);
}

void ArizaDagitici::senaryo_fizik_ekle(std::string_view fault_id, std::string_view hedef, FizikArizaTuru alt_tur,
                                       std::uint64_t b, std::int64_t sure_ns,
                                       ArizaOlayAlicisi olay)
{
    if (etkin_n_ >= kAzamiEtkin) {
        return;
    }
    const std::int64_t t = static_cast<std::int64_t>(b) * kH;
    EtkinKayit& k = etkin_[etkin_n_++];
    k = EtkinKayit{};
    k.fault_id_n = static_cast<std::uint8_t>(sab_kopyala(k.fault_id, fault_id));
    k.hedef_n = static_cast<std::uint8_t>(sab_kopyala(k.hedef, hedef));
    k.tur_n = static_cast<std::uint8_t>(sab_kopyala(k.tur, fizik_tur_adi(alt_tur)));
    k.sinif = fizik_sinif_kodu(alt_tur);
    k.kaynak = 0u;
    k.alt_tur = static_cast<std::uint8_t>(alt_tur);
    k.baslangic_adimi = b;
    k.bitis_ns = sure_ns > 0 ? t + sure_ns : kSonsuzNs;
    k.bitis_adimi = sure_ns > 0 ? static_cast<std::uint64_t>((t + sure_ns + kH - 1) / kH) : kBitisYok;
    degisti_ = true;

    ArizaOlayi ev{};
    ev.fault_id = k.fault_id;
    ev.fault_id_n = k.fault_id_n;
    ev.islem = "uygulandi";
    ev.kaynak = "senaryo";
    ev.adim_var = true;
    ev.uygulama_adimi = b;
    ev.onem = 0u;
    ev.olay_kaynak = 3u;
    olay.bildir(ev);
}

bool ArizaDagitici::etkin_baslat_(const ArizaTanimiPod& pod, std::uint64_t b, std::uint32_t komut_no,
                                  std::uint32_t istemci_id, sensor::SensorKumesi& kume, sonar::SonarKumesi* sonar,
                                  ArizaOlayAlicisi olay, const char*& hata_kodu, bool komut_tamamla)
{
    auto red_bildir = [&](std::string_view neden, const char* kod) -> bool {
        ArizaOlayi ev{};
        ev.fault_id = pod.fault_id;
        ev.fault_id_n = pod.fault_id_n;
        ev.islem = "reddedildi";
        ev.kaynak = "elle";
        ev.adim_var = true;
        ev.uygulama_adimi = b;
        ev.neden_n = static_cast<std::uint16_t>(sab_temiz_kopyala(ev.neden, neden));
        ev.komut_tamamla = komut_tamamla;
        ev.hata_kodu = kod;
        ev.komut_no = komut_no;
        ev.istemci_id = istemci_id;
        ev.onem = 1u;
        ev.olay_kaynak = 1u;
        degisti_ = true;
        olay.bildir(ev);
        hata_kodu = kod;
        return false;
    };

    if (etkin_n_ >= kAzamiEtkin) {
        return red_bildir("etkin arıza üst sınırı (256) dolu", "mesgul");
    }

    const std::int64_t t = static_cast<std::int64_t>(b) * kH;
    sensor::ArizaTutamaci tutamac = 0;

    if (pod.sinif == 0u) {
        gecici_sensor_.kimlik.assign(pod.fault_id.data(), pod.fault_id_n);
        gecici_sensor_.hedef.assign(pod.hedef.data(), pod.hedef_n);
        gecici_sensor_.tur = pod.sensor_tur;
        gecici_sensor_.zaman_ns = t;
        gecici_sensor_.sure_ns = pod.sure_ns;
        gecici_sensor_.siddet = pod.siddet;
        gecici_sensor_.kanal_maskesi = pod.kanal_maskesi;
        gecici_sensor_.sira_boz = pod.sira_boz;
        gecici_sensor_.zaman_deseni = pod.zaman_deseni;

        sensor::ArmSonucu r;
        if (pod.sonar_mi) {
            if (sonar == nullptr) {
                return red_bildir("sonar kümesi bu çalıştırmada etkin değil", "bulunamadi");
            }
            r = sonar->arm(gecici_sensor_);
        } else {
            r = kume.arm(gecici_sensor_);
        }
        if (!r.tamam) {
            return red_bildir(r.hata.empty() ? std::string_view("sensör arızası başlatılamadı") : std::string_view(r.hata),
                              "gecersiz_deger");
        }
        tutamac = r.tutamac;
    }

    EtkinKayit& k = etkin_[etkin_n_++];
    k = EtkinKayit{};
    k.fault_id = pod.fault_id;
    k.fault_id_n = pod.fault_id_n;
    k.hedef = pod.hedef;
    k.hedef_n = pod.hedef_n;
    k.tur = pod.tur;
    k.tur_n = pod.tur_n;
    k.sinif = pod.sinif;
    k.kaynak = 1u;
    k.alt_tur = pod.alt_tur;
    k.sonar_mi = pod.sonar_mi;
    k.tutamac = tutamac;
    k.baslangic_adimi = b;
    k.bitis_ns = pod.sure_ns > 0 ? t + pod.sure_ns : kSonsuzNs;
    k.bitis_adimi = pod.sure_ns > 0 ? static_cast<std::uint64_t>((t + pod.sure_ns + kH - 1) / kH) : kBitisYok;
    k.pwm_maske = pod.pwm_maske;
    k.carpan = pod.carpan;
    degisti_ = true;

    ArizaOlayi ev{};
    ev.fault_id = k.fault_id;
    ev.fault_id_n = k.fault_id_n;
    ev.islem = "uygulandi";
    ev.kaynak = "elle";
    ev.adim_var = true;
    ev.uygulama_adimi = b;
    ev.komut_tamamla = komut_tamamla;
    ev.komut_no = komut_no;
    ev.istemci_id = istemci_id;
    ev.onem = 0u;
    ev.olay_kaynak = 1u;
    olay.bildir(ev);
    hata_kodu = nullptr;
    return true;
}

bool ArizaDagitici::elle_ekle(std::uint64_t aday_id, std::uint64_t b, std::uint32_t komut_no, std::uint32_t istemci_id,
                              sensor::SensorKumesi& kume, sonar::SonarKumesi* sonar, ArizaOlayAlicisi olay,
                              const char*& hata_kodu, bool& bekliyor)
{
    ArizaTanimiPod pod{};
    bool bulundu = false;
    for (AdayYuvasi& y : adaylar_) {
        if (y.aday_id.load(std::memory_order_acquire) == aday_id && aday_id != 0u) {
            pod = y.pod;
            y.aday_id.store(0u, std::memory_order_release);
            bulundu = true;
            break;
        }
    }
    if (!bulundu) {
        hata_kodu = "sunucu_hatasi";
        return false;
    }

    const std::int64_t t = static_cast<std::int64_t>(b) * kH;
    const auto son_ornek = pod.sonar_mi && sonar != nullptr ? sonar->zaman_ns() : kume.zaman_ns();
    const auto uygulanabilir = pod.sinif == 0u && son_ornek >= t ? son_ornek + kH : t;
    pod.zaman_ns = std::max(pod.zaman_ns, uygulanabilir);
    if (pod.zaman_ns == t) {
        return etkin_baslat_(pod, b, komut_no, istemci_id, kume, sonar, olay, hata_kodu);
    }

    if (bekleyen_n_ >= kAzamiBekleyen) {
        ArizaOlayi ev{};
        ev.fault_id = pod.fault_id;
        ev.fault_id_n = pod.fault_id_n;
        ev.islem = "reddedildi";
        ev.kaynak = "elle";
        ev.adim_var = true;
        ev.uygulama_adimi = b;
        ev.neden_n = static_cast<std::uint16_t>(sab_kopyala(ev.neden, "zamanlanmış arıza kuyruğu dolu"));
        ev.komut_no = komut_no;
        ev.istemci_id = istemci_id;
        ev.onem = 1u;
        ev.olay_kaynak = 1u;
        olay.bildir(ev);
        hata_kodu = "mesgul";
        return false;
    }
    BekleyenKayit& bk = bekleyen_[bekleyen_n_++];
    bk.pod = pod;
    bk.komut_no = komut_no;
    bk.istemci_id = istemci_id;
    bekliyor = true;
    hata_kodu = nullptr;
    return true;
}

bool ArizaDagitici::kaldir(std::string_view fault_id, std::uint64_t b, std::uint32_t komut_no, std::uint32_t istemci_id,
                           sensor::SensorKumesi& kume, sonar::SonarKumesi* sonar, ArizaOlayAlicisi olay,
                           const char*& hata_kodu, bool& bekliyor)
{
    for (std::size_t i = 0; i < etkin_n_; ++i) {
        EtkinKayit& k = etkin_[i];
        if (std::string_view(k.fault_id.data(), k.fault_id_n) != fault_id) {
            continue;
        }
        if (k.kaldirma_no != 0u) {
            break;
        }
        if (!k.kaldirilabilir) {
            hata_kodu = "gecersiz_deger";
            return false;
        }
        if (k.sinif == 0u && k.tutamac != 0u) {
            const std::int64_t t = static_cast<std::int64_t>(b) * kH;
            const bool sonar_var = k.sonar_mi && sonar != nullptr;
            const std::int64_t son_ornek = sonar_var ? sonar->zaman_ns() : kume.zaman_ns();
            const bool tamam = sonar_var ? sonar->disarm(k.tutamac) : kume.disarm(k.tutamac);
            if (!tamam) {
                break;
            }
            if (son_ornek >= t) {
                k.bitis_ns = std::min(k.bitis_ns, son_ornek + kH);
                k.bitis_adimi = b + 1u;
                k.kaldirma_no = komut_no;
                k.kaldirma_istemci = istemci_id;
                degisti_ = true;
                bekliyor = true;
                return true;
            }
        }
        ArizaOlayi ev{};
        ev.fault_id = k.fault_id;
        ev.fault_id_n = k.fault_id_n;
        ev.islem = "kaldirildi";
        ev.kaynak = k.kaynak == 0u ? "senaryo" : "elle";
        ev.adim_var = true;
        ev.uygulama_adimi = b;
        ev.komut_no = komut_no;
        ev.istemci_id = istemci_id;
        ev.onem = 0u;
        ev.olay_kaynak = 1u;

        for (std::size_t j = i + 1u; j < etkin_n_; ++j) {
            etkin_[j - 1u] = etkin_[j];
        }
        --etkin_n_;
        degisti_ = true;
        olay.bildir(ev);
        hata_kodu = nullptr;
        return true;
    }
    hata_kodu = "bulunamadi";
    return false;
}

void ArizaDagitici::bitisleri_isle(std::uint64_t b, ArizaOlayAlicisi olay)
{
    const std::int64_t t = static_cast<std::int64_t>(b) * kH;

    // 1. Bitişler (A5-K62: önce bitişler, sonra başlangıçlar).
    std::size_t yaz = 0;
    for (std::size_t i = 0; i < etkin_n_; ++i) {
        const EtkinKayit& k = etkin_[i];
        if (k.bitis_ns != kSonsuzNs && t >= k.bitis_ns) {
            ArizaOlayi ev{};
            ev.fault_id = k.fault_id;
            ev.fault_id_n = k.fault_id_n;
            ev.islem = k.kaldirma_no == 0u ? "bitti" : "kaldirildi";
            ev.komut_tamamla = k.kaldirma_no != 0u;
            ev.kaldirma = ev.komut_tamamla;
            ev.komut_no = k.kaldirma_no;
            ev.istemci_id = k.kaldirma_istemci;
            ev.kaynak = k.kaynak == 0u ? "senaryo" : "elle";
            ev.adim_var = true;
            ev.uygulama_adimi = b;
            ev.onem = 0u;
            ev.olay_kaynak = ev.kaldirma ? 1u : (k.kaynak == 0u ? 3u : 0u);
            olay.bildir(ev);
            degisti_ = true;
            continue;
        }
        if (yaz != i) {
            etkin_[yaz] = etkin_[i];
        }
        ++yaz;
    }
    etkin_n_ = yaz;
}

void ArizaDagitici::bekleyenleri_baslat(std::uint64_t b, bool sonar_mi, sensor::SensorKumesi& kume,
                                        sonar::SonarKumesi* sonar, ArizaOlayAlicisi olay)
{
    const std::int64_t t = static_cast<std::int64_t>(b) * kH;
    std::size_t byaz = 0;
    for (std::size_t i = 0; i < bekleyen_n_; ++i) {
        const BekleyenKayit& bk = bekleyen_[i];
        if (bk.pod.sonar_mi == sonar_mi && t >= bk.pod.zaman_ns) {
            const char* kod = nullptr;
            (void)etkin_baslat_(bk.pod, b, bk.komut_no, bk.istemci_id, kume, sonar, olay, kod, true);
            continue;
        }
        if (byaz != i) {
            bekleyen_[byaz] = bekleyen_[i];
        }
        ++byaz;
    }
    bekleyen_n_ = byaz;
}

void ArizaDagitici::bekleyenleri_reddet(std::uint64_t b, ArizaOlayAlicisi olay)
{
    auto reddet = [&](const auto& kayit, bool kaldirma, std::uint32_t no, std::uint32_t istemci,
                      const char* kaynak) {
        ArizaOlayi ev{};
        ev.fault_id = kayit.fault_id;
        ev.fault_id_n = kayit.fault_id_n;
        ev.islem = "reddedildi";
        ev.kaynak = kaynak;
        ev.adim_var = true;
        ev.uygulama_adimi = b;
        ev.komut_tamamla = true;
        ev.kaldirma = kaldirma;
        ev.hata_kodu = "canli_calistirma_yok";
        ev.neden_n = static_cast<std::uint16_t>(sab_kopyala(ev.neden, "çalıştırma sona erdi"));
        ev.komut_no = no;
        ev.istemci_id = istemci;
        ev.onem = 1u;
        ev.olay_kaynak = 1u;
        olay.bildir(ev);
    };
    for (std::size_t i = 0; i < bekleyen_n_; ++i) {
        const auto& k = bekleyen_[i];
        reddet(k.pod, false, k.komut_no, k.istemci_id, "elle");
    }
    bekleyen_n_ = 0;
    for (std::size_t i = 0; i < etkin_n_; ++i) {
        const auto& k = etkin_[i];
        if (k.kaldirma_no != 0u) {
            reddet(k, true, k.kaldirma_no, k.kaldirma_istemci, k.kaynak == 0u ? "senaryo" : "elle");
        }
    }
}

void ArizaDagitici::fizik_girdileri(std::array<double, 8>& itki_carpani, std::array<bool, 8>& esc_kayip,
                                    double& direnc_carpani, bool& bara_bagli) const noexcept
{
    for (std::size_t i = 0; i < etkin_n_; ++i) {
        const EtkinKayit& k = etkin_[i];
        if (k.kaynak == 0u) {
            continue;
        }
        switch (static_cast<FizikArizaTuru>(k.alt_tur)) {
        case FizikArizaTuru::itki_carpani:
            for (std::size_t c = 0; c < 8u; ++c) {
                if ((k.pwm_maske & (1u << c)) != 0u) {
                    itki_carpani[c] *= k.carpan;
                }
            }
            break;
        case FizikArizaTuru::esc_sinyal_kaybi:
            for (std::size_t c = 0; c < 8u; ++c) {
                if ((k.pwm_maske & (1u << c)) != 0u) {
                    esc_kayip[c] = true;
                }
            }
            break;
        case FizikArizaTuru::ic_direnc_artisi:
            direnc_carpani *= k.carpan;
            break;
        case FizikArizaTuru::bara_kopmasi:
            bara_bagli = false;
            break;
        default: break;
        }
    }
}

bool ArizaDagitici::etkin_yayinla(bool zorunlu, a3::yuk_ariza_etkin& yuk) noexcept
{
    if (!degisti_ && !zorunlu) {
        return false;
    }
    if (degisti_) {
        anlik_yaz_();
    }
    degisti_ = false;
    for (std::size_t i = 0; i < etkin_n_; ++i) {
        const EtkinKayit& k = etkin_[i];
        a3::yuk_ariza_etkin_arizalar& x = yayin_tampon_[i];
        x.fault_id = std::string_view(k.fault_id.data(), k.fault_id_n);
        x.sinif = k.sinif;
        x.hedef = std::string_view(k.hedef.data(), k.hedef_n);
        x.tur = std::string_view(k.tur.data(), k.tur_n);
        x.kaynak = k.kaynak;
        x.baslangic_adimi = k.baslangic_adimi;
        x.bitis_adimi = k.bitis_adimi;
    }
    yuk.arizalar = std::span<const a3::yuk_ariza_etkin_arizalar>(yayin_tampon_.data(), etkin_n_);
    return true;
}

}  // namespace ida::sunucu
