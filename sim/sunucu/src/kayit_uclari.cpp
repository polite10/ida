#include "kayit_uclari.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <charconv>
#include <chrono>
#include <iterator>
#include <optional>
#include <utility>
#include <vector>

#if defined(_WIN32)
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#else
#include <cerrno>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

namespace ida::sunucu {
namespace {

using Json = nlohmann::json;
using a3::KayitYaniti;

KayitYaniti ret(std::string_view kod, std::string_view ileti)
{
    KayitYaniti y;
    y.hata_kodu = kod;
    y.ileti = ileti;
    return y;
}

KayitYaniti kayit_yok()
{
    return ret("kayit_yok", "kayıt dosyası yok");
}

KayitYaniti kabul(const Json& j)
{
    KayitYaniti y;
    y.json = j.dump(-1, ' ', false, Json::error_handler_t::replace);
    return y;
}

std::string dosya_adi(std::string_view run_id)
{
    return std::string(run_id) + ".mcap";
}

// Her iki tüketici de adı bir kez açar. CRC taraması, izleme ve indirme açılan
// tanıtıcıyı kullanır. Son bileşende sembolik bağ/reparse noktası izlenmez.
class Dosya final : public kayit::OkumaKaynagi, public a3::KayitIndirme {
public:
    ~Dosya() override
    {
#if defined(_WIN32)
        if (h_ != INVALID_HANDLE_VALUE) {
            CloseHandle(h_);
        }
#else
        if (fd_ >= 0) {
            close(fd_);
        }
#endif
    }
    Dosya() = default;
    Dosya(const Dosya&) = delete;
    Dosya& operator=(const Dosya&) = delete;

    bool ac(const std::filesystem::path& dizin, const std::string& ad, bool sil = false)
    {
        if (dizin.empty()) {
            return false;
        }
#if defined(_WIN32)
        // Kök tanıtıcısı açıkken dizin yeniden adlandırılamaz. Yalnız tek,
        // denetlenmiş dosya adı, tanıtıcının çözümlenmiş yoluna eklenir.
        const HANDLE kok = CreateFileW(dizin.c_str(), FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE,
                                       nullptr, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, nullptr);
        if (kok == INVALID_HANDLE_VALUE) {
            return false;
        }
        struct KokKoruyucu {
            HANDLE h;
            ~KokKoruyucu()
            {
                if (h != INVALID_HANDLE_VALUE) {
                    CloseHandle(h);
                }
            }
        } koruyucu{kok};
        const DWORD n = GetFinalPathNameByHandleW(kok, nullptr, 0, FILE_NAME_NORMALIZED);
        std::wstring yol(n, L'\0');
        const DWORD yazilan = n == 0 ? 0 : GetFinalPathNameByHandleW(kok, yol.data(), n, FILE_NAME_NORMALIZED);
        if (yazilan == 0 || yazilan >= n) {
            return false;
        }
        yol.resize(yazilan);
        // Bir üst dizin taşındıysa aynı metin yoluna başka bir kök gelmiş
        // olabilir. Açık kökün kimliğini çözümlenmiş yolda tekrar doğrula.
        KokKoruyucu dogrulama{CreateFileW(yol.c_str(), FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE,
                                         nullptr, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, nullptr)};
        BY_HANDLE_FILE_INFORMATION onceki{}, simdiki{};
        if (dogrulama.h == INVALID_HANDLE_VALUE || !GetFileInformationByHandle(kok, &onceki) ||
            !GetFileInformationByHandle(dogrulama.h, &simdiki) ||
            onceki.dwVolumeSerialNumber != simdiki.dwVolumeSerialNumber ||
            onceki.nFileIndexHigh != simdiki.nFileIndexHigh || onceki.nFileIndexLow != simdiki.nFileIndexLow) {
            return false;
        }
        // Çözümlenmiş yol bir sürücü köküyse ("C:\") zaten ters eğik çizgiyle biter (W5 Neon-3 K-3).
        if (yol.empty() || yol.back() != L'\\') {
            yol += L'\\';
        }
        yol.append(ad.begin(), ad.end());
        const DWORD erisim = sil ? DELETE | FILE_READ_ATTRIBUTES : GENERIC_READ;
        h_ = CreateFileW(yol.c_str(), erisim, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                         nullptr, OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
        BY_HANDLE_FILE_INFORMATION bilgi{};
        if (h_ == INVALID_HANDLE_VALUE || GetFileType(h_) != FILE_TYPE_DISK ||
            !GetFileInformationByHandle(h_, &bilgi) ||
            (bilgi.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) != 0 ||
            bilgi.nNumberOfLinks != 1) {
            return false;
        }
        boyut_ = (std::uint64_t{bilgi.nFileSizeHigh} << 32u) | bilgi.nFileSizeLow;
        {
            // FILETIME: 1601'den beri 100 ns; Unix dönemine ve ns'ye çevrilir.
            const std::int64_t ft = (static_cast<std::int64_t>(bilgi.ftLastWriteTime.dwHighDateTime) << 32) |
                                    static_cast<std::int64_t>(bilgi.ftLastWriteTime.dwLowDateTime);
            degisim_ns_ = (ft - 116'444'736'000'000'000LL) * 100;
            kimlik_ = (std::uint64_t{bilgi.nFileIndexHigh} << 32u) ^ bilgi.nFileIndexLow ^
                      (std::uint64_t{bilgi.dwVolumeSerialNumber} << 48u);
        }
#else
        (void)sil;
        const int kok = open(dizin.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
        if (kok < 0) {
            return false;
        }
        fd_ = openat(kok, ad.c_str(), O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
        close(kok);
        struct stat bilgi {};
        if (fd_ < 0 || fstat(fd_, &bilgi) != 0 || !S_ISREG(bilgi.st_mode) || bilgi.st_nlink != 1 ||
            bilgi.st_size < 0) {
            return false;
        }
        boyut_ = static_cast<std::uint64_t>(bilgi.st_size);
#if defined(__APPLE__)
        degisim_ns_ = std::int64_t{bilgi.st_mtimespec.tv_sec} * 1'000'000'000LL + bilgi.st_mtimespec.tv_nsec;
#else
        degisim_ns_ = std::int64_t{bilgi.st_mtim.tv_sec} * 1'000'000'000LL + bilgi.st_mtim.tv_nsec;
#endif
        kimlik_ = static_cast<std::uint64_t>(bilgi.st_ino) ^ (static_cast<std::uint64_t>(bilgi.st_dev) << 48u);
#endif
        return true;
    }

    static KayitYaniti sil(const std::filesystem::path& dizin, const std::string& ad)
    {
#if defined(_WIN32)
        Dosya d;
        if (!d.ac(dizin, ad, true)) {
            return kayit_yok();
        }
        FILE_DISPOSITION_INFO silme{TRUE};
        if (!SetFileInformationByHandle(d.h_, FileDispositionInfo, &silme, static_cast<DWORD>(sizeof silme))) {
            return ret("sunucu_hatasi", "kayıt silinemedi");
        }
#else
        if (dizin.empty()) {
            return kayit_yok();
        }
        const int kok = open(dizin.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
        if (kok < 0) {
            return kayit_yok();
        }
        struct stat bilgi {};
        if (fstatat(kok, ad.c_str(), &bilgi, AT_SYMLINK_NOFOLLOW) != 0 ||
            !S_ISREG(bilgi.st_mode) || bilgi.st_nlink != 1) {
            close(kok);
            return kayit_yok();
        }
        const int sonuc = unlinkat(kok, ad.c_str(), 0);
        const int hata = errno;
        close(kok);
        if (sonuc != 0) {
            return hata == ENOENT ? kayit_yok() : ret("sunucu_hatasi", "kayıt silinemedi");
        }
#endif
        return kabul({{"sonuc", "kabul"}});
    }

    std::uint64_t boyut() const override { return boyut_; }
    // Liste önbelleği anahtarı (N3): son yazma zamanı (Unix, ns) ve dosya kimliği (i-düğüm / dosya dizini).
    std::int64_t degisim_ns() const noexcept { return degisim_ns_; }
    std::uint64_t kimlik() const noexcept { return kimlik_; }

    bool oku(std::uint64_t konum, std::span<char> hedef) override
    {
        return oku(konum, reinterpret_cast<std::uint8_t*>(hedef.data()), hedef.size());
    }

    bool oku(std::uint64_t konum, std::uint8_t* hedef, std::size_t n) override
    {
        if (konum > boyut_ || n > boyut_ - konum) {
            return false;
        }
        while (n > 0) {
            // Yerel G/Ç çağrısının sayı türlerine sığan bir parça.
            const std::size_t parca = std::min(n, std::size_t{1} << 20u);
#if defined(_WIN32)
            LARGE_INTEGER bas{};
            bas.QuadPart = static_cast<LONGLONG>(konum);
            DWORD okunan = 0;
            if (!SetFilePointerEx(h_, bas, nullptr, FILE_BEGIN) ||
                !ReadFile(h_, hedef, static_cast<DWORD>(parca), &okunan, nullptr) || okunan == 0) {
                return false;
            }
#else
            const auto okunan = pread(fd_, hedef, parca, static_cast<off_t>(konum));
            if (okunan < 0 && errno == EINTR) {
                continue;
            }
            if (okunan <= 0) {
                return false;
            }
#endif
            const auto bayt = static_cast<std::size_t>(okunan);
            konum += bayt;
            hedef += bayt;
            n -= bayt;
        }
        return true;
    }

private:
#if defined(_WIN32)
    HANDLE h_ = INVALID_HANDLE_VALUE;
#else
    int fd_ = -1;
#endif
    std::uint64_t boyut_ = 0;
    std::int64_t degisim_ns_ = 0;
    std::uint64_t kimlik_ = 0;
};

// Önbelleğe alma kararı: dosya bu süreden daha yakın zamanda değiştiyse hâlâ yazılıyor olabilir ve dosya
// sistemi zaman damgasının çözünürlüğü (bazı sistemlerde 1–2 s) aynı boyutlu bir değişikliği gizleyebilir.
constexpr std::int64_t kOnbellekDurulmaNs = 2'000'000'000;

bool onbellege_alinabilir(std::int64_t degisim_ns)
{
    const auto simdi = std::chrono::duration_cast<std::chrono::nanoseconds>(
                           std::chrono::system_clock::now().time_since_epoch())
                           .count();
    return degisim_ns > 0 && simdi - degisim_ns >= kOnbellekDurulmaNs;
}

std::string_view alan(const kayit::UstVeri& veri, std::string_view anahtar)
{
    const auto it = veri.find(anahtar);
    return it == veri.end() ? std::string_view{} : std::string_view(it->second);
}

Json ozet_json(std::string_view run_id, std::uint64_t boy, const kayit::DosyaOzeti* o)
{
    Json j = {{"run_id", run_id}, {"dosya", dosya_adi(run_id)}, {"boyut_bayt", boy},
              {"kapanmis", false}, {"tekrar_guvencesi", "yok"}};
    if (o == nullptr) {
        return j;
    }
    if (o->son_log_time || o->kapanis) {
        j["sure_ns"] = kayit_sonu(*o);
    }
    if (o->kademe_var) {
        j["kademe"] = kayit::kademe_adi(o->kademe);
    }
    const auto kip = alan(o->ust_veri, "kip");
    constexpr std::string_view kipler[] = {"yok", "sil", "hil_1x", "hil_bariyer", "tekrar_fizik",
                                          "tekrar_girdi_sil", "tekrar_yeniden_kurma"};
    if (std::find(std::begin(kipler), std::end(kipler), kip) != std::end(kipler)) {
        j["kip"] = kip;
    }
    for (std::string_view ad : {"baslangic_utc", "a6_surumu"}) {
        const auto deger = alan(o->ust_veri, ad);
        if (!deger.empty()) {
            j[ad] = deger;
        }
    }
    if (o->kapanis) {
        const auto gecerli = alan(*o->kapanis, "gecerli");
        if (gecerli == "true" || gecerli == "false") {
            j["gecerli"] = gecerli == "true";
        }
    }
    if (o->ust_veri_var) {
        j["kapanmis"] = o->kapanmis;
        j["tekrar_guvencesi"] = kayit::guvence_adi(o->bozuk ? kayit::Guvence::yok : o->guvence);
    }
    return j;
}

}  // namespace

std::int64_t kayit_sonu(const kayit::DosyaOzeti& o)
{
    const auto son = o.son_log_time.value_or(0);
    if (!o.saglam() || !o.kapanis) {
        return son;
    }
    const auto s = alan(*o.kapanis, "son_sim_t_ns");
    std::int64_t t = 0;
    if (!s.empty()) {
        const auto r = std::from_chars(s.data(), s.data() + s.size(), t);
        if (r.ec == std::errc{} && r.ptr == s.data() + s.size() && t >= 0) {
            // Kapanmış, sağlam kayıtta kaydın sonu kapanıştaki son sim zamanıdır. Son günlük zamanı
            // (`son_log_time`) ile birleştirilmez: durdurulan koşunun "uygulanmadı" senaryo öğeleri
            // (`senaryo/oge_uygulama`, izlemede yayınlanmaz) planlanan zamanla, yani koşunun ötesinde
            // damgalanır ve süreyi (ve izleme konumunu) senaryo süresine çıkarırdı (deneme: durdurulan
            // 1,6 s'lik koşunun kaydı 240 s görünüyordu).
            return t;
        }
    }
    return son;
}

KayitUclari::KayitUclari(std::filesystem::path dizin) : dizin_(std::move(dizin)) {}

KayitUclari::EtkinKayit::EtkinKayit(KayitUclari& hizmet, std::string_view run_id)
    : hizmet_(hizmet), run_id_(run_id), alindi_(hizmet.sahiplik_al(Sahip::etkin, run_id))
{
}

KayitUclari::EtkinKayit::~EtkinKayit()
{
    if (alindi_) {
        hizmet_.sahiplik_birak(Sahip::etkin, run_id_);
    }
}

KayitUclari::IzlenenKayit::IzlenenKayit(KayitUclari& hizmet, std::string_view run_id)
    : hizmet_(hizmet), run_id_(run_id), alindi_(hizmet.sahiplik_al(Sahip::izlenen, run_id))
{
}

KayitUclari::IzlenenKayit::~IzlenenKayit()
{
    if (alindi_) {
        hizmet_.sahiplik_birak(Sahip::izlenen, run_id_);
    }
}

// Sol akşam-1201 #7: tek sahiplik kararı, silmeyle aynı kilit altında ve BEKLEMEDEN. Kimliğin silinmesi sürüyorsa
// sahiplik verilmez: etkin kayıt açılışı (dünya iş parçacığı) silmenin disk G/Ç'sini beklemez, izleme de silinmekte
// olan dosyayı açmaz. Kimlik koşu başına rastgele üretildiğinden etkin kayıtta çakışma pratikte oluşmaz; oluşursa
// kayıt açılışı hata verir (çalıştırma başlamaz), sessizce beklenmez.
bool KayitUclari::sahiplik_al(Sahip sahip, std::string_view run_id)
{
    const std::lock_guard kilit(etkin_m_);
    if (std::any_of(siliniyor_.begin(), siliniyor_.end(),
                    [&](const std::string& s) { return std::string_view(s) == run_id; })) {
        return false;
    }
    (sahip == Sahip::etkin ? etkin_run_id_ : izlenen_run_id_) = run_id;
    return true;
}

// Yalnız kendi aldığı kimliği bırakır: daha yeni bir sahiplik (ör. ardışık izleme) eski korumanın yıkılmasıyla
// silinmez.
void KayitUclari::sahiplik_birak(Sahip sahip, std::string_view run_id) noexcept
{
    try {
        const std::lock_guard kilit(etkin_m_);
        std::string& hedef = sahip == Sahip::etkin ? etkin_run_id_ : izlenen_run_id_;
        if (hedef == run_id) {
            hedef.clear();
        }
    } catch (...) {   // std::mutex::lock yalnız sistem hatasında atar; yıkıcıdan dışarı çıkmaz
    }
}

void KayitUclari::silme_isaretini_kaldir(std::string_view run_id) noexcept
{
    try {
        const std::lock_guard kilit(etkin_m_);
        const auto it = std::find(siliniyor_.begin(), siliniyor_.end(), run_id);
        if (it != siliniyor_.end()) {
            siliniyor_.erase(it);
        }
    } catch (...) {
    }
}

std::unique_ptr<kayit::Okuyucu> KayitUclari::izle(std::string_view run_id, KayitYaniti& hata) const
{
    if (!kayit::run_id_gecerli(run_id)) {
        hata = ret("gecersiz_istek", "run_id biçimi geçersiz");
        return {};
    }
    auto d = std::make_unique<Dosya>();
    if (!d->ac(dizin_, dosya_adi(run_id))) {
        hata = kayit_yok();
        return {};
    }
    kayit::AcmaHatasi neden{};
    auto o = kayit::Okuyucu::ac_kaynak(std::move(d), neden);
    if (!o) {
        hata = ret("kayit_okunamadi", kayit::acma_hatasi_adi(neden));
    }
    return o;
}

KayitYaniti KayitUclari::isle(a3::KayitIslemi islem, std::string_view run_id)
{
    using I = a3::KayitIslemi;
    if (islem == I::liste) {
        Json liste = Json::array();
        if (!dizin_.empty()) {
            std::vector<std::string> kimlikler;
            std::error_code ec;
            for (std::filesystem::directory_iterator it(dizin_, ec), son; !ec && it != son; it.increment(ec)) {
                const auto ad = it->path().filename().u8string();
                const std::string dosya(reinterpret_cast<const char*>(ad.data()), ad.size());
                if (dosya.ends_with(".mcap")) {
                    auto kimlik = dosya.substr(0, dosya.size() - 5u);
                    if (kayit::run_id_gecerli(kimlik)) {
                        kimlikler.push_back(std::move(kimlik));
                    }
                }
            }
            if (ec && ec != std::errc::no_such_file_or_directory) {
                return ret("sunucu_hatasi", "kayıt dizini okunamadı");
            }
            std::sort(kimlikler.rbegin(), kimlikler.rend());
            // N3: boyutu, değişiklik zamanı ve dosya kimliği önbellektekiyle aynı olan dosyanın A6 taraması
            // (CRC dahil) yinelenmez. Önbellek kilidi yalnız bakma ve yazma anında tutulur; tarama kilit dışındadır.
            std::map<std::string, ListeGirdisi, std::less<>> yeni;
            for (const auto& kimlik : kimlikler) {
                auto dosya = std::make_unique<Dosya>();
                if (!dosya->ac(dizin_, dosya_adi(kimlik))) {
                    continue;
                }
                const auto boy = dosya->boyut();
                const auto degisim = dosya->degisim_ns();
                const auto dosya_kimligi = dosya->kimlik();
                std::optional<ListeGirdisi> bulunan;
                {
                    const std::lock_guard kilit(onbellek_m_);
                    const auto it = onbellek_.find(kimlik);
                    if (it != onbellek_.end() && it->second.boyut == boy && it->second.degisim_ns == degisim &&
                        it->second.kimlik == dosya_kimligi) {
                        bulunan = it->second;
                    }
                }
                if (bulunan) {
                    Json ozet = Json::parse(bulunan->ozet, nullptr, false);
                    if (!ozet.is_discarded()) {
                        liste.push_back(std::move(ozet));
                        yeni.emplace(kimlik, std::move(*bulunan));
                        continue;
                    }
                }
                kayit::AcmaHatasi neden{};
                const auto o = kayit::Okuyucu::ac_kaynak(std::move(dosya), neden);
                Json ozet = ozet_json(kimlik, boy, o ? &o->ozet() : nullptr);
                if (onbellege_alinabilir(degisim)) {
                    yeni.emplace(kimlik, ListeGirdisi{boy, degisim, dosya_kimligi,
                                                      ozet.dump(-1, ' ', false, Json::error_handler_t::replace)});
                }
                liste.push_back(std::move(ozet));
            }
            const std::lock_guard kilit(onbellek_m_);
            onbellek_ = std::move(yeni);   // dizinden kalkan dosyaların girdisi de düşer
        }
        return kabul({{"sonuc", "kabul"}, {"kayitlar", std::move(liste)}});
    }
    if (!kayit::run_id_gecerli(run_id)) {
        return ret("gecersiz_istek", "run_id biçimi geçersiz");
    }
    if (islem == I::dosya) {
        auto dosya = std::make_shared<Dosya>();
        if (!dosya->ac(dizin_, dosya_adi(run_id))) {
            return kayit_yok();
        }
        KayitYaniti y;
        y.boyut = dosya->boyut();
        y.indirme = std::move(dosya);
        return y;
    }
    if (islem == I::sil) {
        {
            const std::lock_guard kilit(etkin_m_);
            if (etkin_run_id_ == run_id) {
                return ret("gecersiz_durum", "etkin çalıştırmanın kaydı silinemez");
            }
            if (izlenen_run_id_ == run_id) {
                // Neon-3 Ö-6: POSIX'te dizin girdisi gider ve izlenen kayıt listeden kaybolur; Windows'ta açık
                // dosya silinmeyi bekleyen duruma geçer. İzleme bitince silinebilir.
                return ret("gecersiz_durum", "izlenen kaydın dosyası silinemez; önce izlemeyi bitirin");
            }
            if (std::find(siliniyor_.begin(), siliniyor_.end(), run_id) != siliniyor_.end()) {
                return ret("gecersiz_durum", "kaydın silinmesi sürüyor");
            }
            siliniyor_.emplace_back(run_id);
        }
        // Dosya sistemi işlemi kilit dışında: dünya iş parçacığı kayıt açarken/kapatırken bu disk G/Ç'sini
        // beklemez (Neon-3 Ö-6). `siliniyor_` işareti sürerken aynı kimlik için etkin kayıt ve izleme sahipliği
        // verilmez (`sahiplik_al`). İşaret her çıkışta (hata ve istisna dahil) kaldırılır (Sol akşam-1201 #7).
        struct IsaretBirak {
            KayitUclari& hizmet;
            std::string_view run_id;
            ~IsaretBirak() { hizmet.silme_isaretini_kaldir(run_id); }
        } birak{*this, run_id};
        return Dosya::sil(dizin_, dosya_adi(run_id));
    }

    KayitYaniti hata;
    const auto okuyucu = izle(run_id, hata);
    if (!okuyucu) {
        return hata;
    }
    const auto& o = okuyucu->ozet();
    Json ust_veri = Json::object();
    if (o.ust_veri_var) {
        ust_veri["ida_kayit"] = o.ust_veri;
    }
    if (o.kapanis) {
        ust_veri["ida_kayit_kapanis"] = *o.kapanis;
    }
    Json ekler = Json::array();
    for (const auto& ek : o.ekler) {
        ekler.push_back({{"ad", ek.ad}, {"media_type", ek.ortam_turu}, {"boyut_bayt", ek.boyut}});
    }
    return kabul({{"sonuc", "kabul"}, {"ozet", ozet_json(run_id, o.dosya_bayt, &o)},
                  {"ust_veri", std::move(ust_veri)}, {"ekler", std::move(ekler)}});
}

}  // namespace ida::sunucu
