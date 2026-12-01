#include "tekrar_surucu.hpp"

#include "ida/kayit/coz.hpp"
#include "ariza_dagitici.hpp"
#include "kayit_uclari.hpp"
#include "mavlink/ida/mavlink.h"
#include "senaryo_plani.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <charconv>
#include <limits>
#include <map>
#include <set>
#include <thread>

namespace ida::sunucu {

std::uint8_t fizik_kutle_kodu(const fizik::Dunya& dunya) noexcept
{
    const auto& yuklu = dunya.turetilmis().kutle.yuklu;
    return static_cast<std::uint8_t>(2 - static_cast<int>(yuklu[0]) - static_cast<int>(yuklu[1]));
}

FizikDurumYuku::FizikDurumYuku(const fizik::DurumAnlik& d, const fizik::AracParametreleri& arac, std::uint8_t kutle)
    : adim_(d.adim_no),
      gerilim_(static_cast<float>(d.guc_modeli_etkin ? d.bara_gerilimi_v : arac.batarya.v_sabit)),
      akim_(d.guc_modeli_etkin ? static_cast<float>(d.paket_akimi_a) : std::numeric_limits<float>::quiet_NaN()),
      soc_(d.guc_modeli_etkin ? static_cast<float>(d.batarya_soc) : std::numeric_limits<float>::quiet_NaN())
{
    govdeler_[0].govde_id = 1;
    govdeler_[0].tur = 0;
    govdeler_[0].kutle_durumu = kutle;
    govdeler_[0].p_n = {d.konum_n[0], d.konum_n[1], d.konum_n[2]};
    govdeler_[0].q_nb = {d.yonelim[0], d.yonelim[1], d.yonelim[2], d.yonelim[3]};
    govdeler_[0].nu = {d.dogrusal_hiz_b[0], d.dogrusal_hiz_b[1], d.dogrusal_hiz_b[2],
                   d.acisal_hiz_b[0], d.acisal_hiz_b[1], d.acisal_hiz_b[2]};
    {
        // a_n = R(q) (ν̇₁:₃ + ω × v): O_b'nin NED eylemsiz ivmesi (04).
        const auto& v = d.dogrusal_hiz_b;
        const auto& w = d.acisal_hiz_b;
        const double ax = d.dogrusal_ivme_b[0] + (w[1] * v[2] - w[2] * v[1]);
        const double ay = d.dogrusal_ivme_b[1] + (w[2] * v[0] - w[0] * v[2]);
        const double az = d.dogrusal_ivme_b[2] + (w[0] * v[1] - w[1] * v[0]);
        const double qw = d.yonelim[0], qx = d.yonelim[1], qy = d.yonelim[2], qz = d.yonelim[3];
        govdeler_[0].a_n = {(1.0 - 2.0 * (qy * qy + qz * qz)) * ax + 2.0 * (qx * qy - qw * qz) * ay + 2.0 * (qx * qz + qw * qy) * az,
                        2.0 * (qx * qy + qw * qz) * ax + (1.0 - 2.0 * (qx * qx + qz * qz)) * ay + 2.0 * (qy * qz - qw * qx) * az,
                        2.0 * (qx * qz - qw * qy) * ax + 2.0 * (qy * qz + qw * qx) * ay + (1.0 - 2.0 * (qx * qx + qy * qy)) * az};
    }
    const double notr = static_cast<double>(arac.esc.pwm_notr_us);
    for (std::size_t i = 0; i < iticiler.size(); ++i) {
        const double p = d.pwm_us[i];
        const double u = p >= notr ? (p - notr) / std::max(1.0, static_cast<double>(arac.esc.pwm_max_us) - notr)
                                   : (p - notr) / std::max(1.0, notr - static_cast<double>(arac.esc.pwm_min_us));
        iticiler[i].u = static_cast<float>(std::clamp(u, -1.0, 1.0));
        iticiler[i].itki_n = static_cast<float>(d.itki[i]);
        iticiler[i].akim_a = d.guc_modeli_etkin ? static_cast<float>(d.itici_akimi[i])
                                             : std::numeric_limits<float>::quiet_NaN();
    }
}

a3::yuk_fizik_durum FizikDurumYuku::yuk() const noexcept
{
    a3::yuk_fizik_durum f;
    f.adim_no = adim_;
    f.govdeler = govdeler_;
    f.iticiler = iticiler;
    f.bara_gerilimi_v = gerilim_;
    f.paket_akimi_a = akim_;
    f.soc = soc_;
    return f;
}

void FizikAdimKaydi::sinir(std::uint64_t adim, const kopru::SinirSonucu& sonuc, const kopru::Kopru& kopru) noexcept
{
    const auto& sayac = kopru.sayaclar();
    if (sayac.komut_suresi_doldu != sure_doldu_) {
        sure_doldu_ = sayac.komut_suresi_doldu;
        karar_ = 2;
    } else if (sonuc.yuva_kacirildi && karar_ == 0) {
        karar_ = 3;
    }

    if (sonuc.yuva_uygulandi) {
        const auto yanit = kopru.yanit(sonuc.yuva_seq);
        if (yanit && (yanit->act_flags & IDAW_ACT_FLAGS_THR_VALID) != 0) {
            parti_ = sonuc.yuva_seq;
            omur_ = static_cast<std::int64_t>(adim) * kopru::kH + kopru::KopruAyari{}.valid_for_ns;
            karar_ = 1;
        }
    }
}

std::optional<kayit::yuk_fizik_adim_sonucu> FizikAdimKaydi::adim_sonu(
    std::uint64_t adim, const fizik::Dunya& dunya, const kopru::Kopru& kopru, std::uint16_t notr) noexcept
{
    const auto& durum = dunya.durum();
    if (kopru.sayaclar().esz_guvenli_uygulanan != eszamansiz_) {
        eszamansiz_ = kopru.sayaclar().esz_guvenli_uygulanan;
        parti_ = kPartiYok;
        omur_ = static_cast<std::int64_t>(adim) * kopru::kH + kopru::KopruAyari{}.valid_for_ns;
        karar_ = 1;
    }
    if (!kopru.itki_yururlukte()) {
        parti_ = kPartiYok;
        omur_ = kOmurYok;
    }
    kayit::yuk_fizik_adim_sonucu y;
    y.adim_no = adim;
    y.komut_durumu = karar_;
    y.uygulanan_step_seq = parti_;
    y.omur_bitis_t_ns = omur_;
    y.gecerlilik_maskesi = omur_ != kOmurYok ? std::uint8_t{0xff} : std::uint8_t{0};
    y.kutle_durumu = fizik_kutle_kodu(dunya);
    for (std::size_t i = 0; i < y.pwm_us.size(); ++i) {
        y.pwm_us[i] = static_cast<std::uint16_t>(durum.pwm_us[i]);
    }
    karar_ = 0;
    if (ilk_) {
        son_pwm_.fill(notr);
        ilk_ = false;
    }
    if (y.komut_durumu == 0 && y.pwm_us == son_pwm_) {
        return std::nullopt;
    }
    if (y.komut_durumu == 0) {
        y.komut_durumu = 1;
    }
    son_pwm_ = y.pwm_us;
    return y;
}

void TekrarKomutKaydi::bagla(KayitBaglanti* kayit, std::string_view run_id)
{
    const std::lock_guard kilit(m_);
    kayit_ = kayit;
    uretici_ = kayit != nullptr ? kayit->a3_ureticisi() : nullptr;
    run_id_ = run_id;
    if (uretici_ != nullptr) {
        kayit_baslangici_ = std::chrono::steady_clock::now() - std::chrono::nanoseconds(uretici_->duvar_ns());
    }
}

void kayit_baslat_istegini_yaz(const a3::Komut& komut, KayitBaglanti& kayit)
{
    const auto& istek = komut.kayit_baslat_istegi;
    if (!istek) {
        return;
    }
    const auto gecikme = std::chrono::duration_cast<std::chrono::nanoseconds>(
        std::chrono::steady_clock::now() - istek->alim).count();
    kayit::yuk_a3_komut y;
    y.komut_no = komut.komut_no;
    y.istemci_id = komut.istemci_id;
    y.istek_kimligi = std::string_view(istek->istek_kimligi).substr(0, 64);
    y.yontem = "POST";
    y.yol = komut.tur == a3::KomutTuru::calistirma_yeniden_kostur
                ? "/api/v1/calistirma/yeniden_kostur" : "/api/v1/calistirma/baslat";
    y.govde = istek->govde;
    y.alim_duvar_ns = kayit.duvar_ns() - gecikme;
    y.senkron_sonuc = 0;
    y.http_durum = 202;
    kayit.yaz<kayit::Kanal::a3_komut>(0, 0, y);
}

void TekrarKomutKaydi::ayir() noexcept
{
    const std::lock_guard kilit(m_);
    uretici_ = nullptr;
    kayit_ = nullptr;
}

void TekrarKomutKaydi::yaz(const a3::KayitKomutu& komut, std::string_view run_id,
                          std::int64_t sim_t_ns, std::uint64_t adim)
{
    const std::unique_lock kilit(m_, std::try_to_lock);
    if (!kilit || !uretici_ || !kayit_ || run_id != run_id_) {
        return;
    }
    const auto alim_ns = std::chrono::duration_cast<std::chrono::nanoseconds>(komut.alim - kayit_baslangici_).count();
    const std::int64_t t = sim_t_ns < 0 ? 0 : sim_t_ns;
    kayit::yuk_a3_komut y;
    y.komut_no = komut.komut_no;
    y.istemci_id = komut.istemci_id;
    y.istek_kimligi = komut.istek_kimligi.substr(0, 64);
    y.yontem = komut.yontem.substr(0, 8);
    y.yol = komut.yol.substr(0, 256);
    y.govde = komut.govde;
    y.alim_duvar_ns = alim_ns;
    y.senkron_sonuc = static_cast<std::uint8_t>(komut.http_durum == 202 ? 0 : komut.http_durum < 400 ? 1 : 2);
    y.http_durum = komut.http_durum;
    y.hata_kodu = komut.hata_kodu.substr(0, 64);
    (void)uretici_->yaz<kayit::Kanal::a3_komut>(t, adim, y);
    kayit_->a3_kanal_isaretle(kayit::Kanal::a3_komut);
}

void TekrarKomutKaydi::yaz_gecersiz(const a3::KayitGecersizIstek& istek, std::string_view run_id,
                                    std::int64_t sim_t_ns, std::uint64_t adim)
{
    const std::unique_lock kilit(m_, std::try_to_lock);
    if (!kilit || !uretici_ || !kayit_ || run_id != run_id_) {
        return;
    }
    const auto alim_ns = std::chrono::duration_cast<std::chrono::nanoseconds>(istek.alim - kayit_baslangici_).count();
    const std::int64_t t = sim_t_ns < 0 ? 0 : sim_t_ns;
    constexpr std::size_t kAzamiOnEk = 4096u;
    kayit::yuk_a3_gecersiz_istek y;
    y.komut_no = istek.komut_no;
    y.istemci_id = istek.istemci_id;
    y.yontem = istek.yontem.substr(0, 8);
    y.yol = istek.yol.substr(0, 256);
    y.alim_duvar_ns = alim_ns;
    y.bildirilen_uzunluk = istek.bildirilen_uzunluk;
    y.okunan_uzunluk = istek.okunan_uzunluk;
    y.sinir_asildi = static_cast<std::uint8_t>(istek.sinir_asildi ? 1u : 0u);
    y.kesildi = static_cast<std::uint8_t>(
        (istek.okunan_uzunluk > kAzamiOnEk || istek.govde.size() > kAzamiOnEk) ? 1u : 0u);
    y.http_durum = istek.http_durum;
    y.hata_kodu = istek.hata_kodu.substr(0, 64);
    y.on_ek = istek.govde.first(std::min<std::size_t>(istek.govde.size(), kAzamiOnEk));
    (void)uretici_->yaz<kayit::Kanal::a3_gecersiz_istek>(t, adim, y);
    kayit_->a3_kanal_isaretle(kayit::Kanal::a3_gecersiz_istek);
}

namespace {

using Json = nlohmann::json;

std::string_view ust_deger(const kayit::UstVeri& ust, std::string_view ad)
{
    const auto it = ust.find(std::string(ad));
    return it == ust.end() ? std::string_view{} : std::string_view(it->second);
}

bool onluk(std::string_view s, std::uint64_t& deger)
{
    if (s.empty()) {
        return false;
    }
    const auto [son, hata] = std::from_chars(s.data(), s.data() + s.size(), deger);
    return hata == std::errc{} && son == s.data() + s.size();
}

std::string ek_metin(const kayit::Okuyucu& o, std::string_view ad)
{
    constexpr std::uint64_t kAzamiMetinBayt = std::uint64_t{16} << 20;
    const auto& ekler = o.ozet().ekler;
    const auto ek = std::find_if(ekler.begin(), ekler.end(), [ad](const kayit::EkOzeti& e) { return e.ad == ad; });
    if (ek == ekler.end() || ek->boyut == 0 || ek->boyut > kAzamiMetinBayt) {
        return {};
    }
    std::vector<std::uint8_t> veri;
    if (!o.ek_oku(ad, veri) || veri.empty()) {
        return {};
    }
    return {reinterpret_cast<const char*>(veri.data()), veri.size()};
}

a3::TekrarHazirligi ret(std::string kod, std::string ileti, std::string ayrinti = {})
{
    return {nullptr, std::move(kod), std::move(ileti), std::move(ayrinti)};
}

a3::TekrarHazirligi okunamadi(std::string ileti)
{
    return ret("kayit_okunamadi", std::move(ileti));
}

a3::TekrarHazirligi gereken(std::string ileti, const std::vector<std::string>& adlar)
{
    return ret("gecersiz_deger", std::move(ileti), Json{{"gereken", adlar}}.dump());
}

bool mekanik_ariza(PlanOlayTuru tur) noexcept
{
    return tur == PlanOlayTuru::itici || tur == PlanOlayTuru::esc_kayip ||
           tur == PlanOlayTuru::guc_direnc || tur == PlanOlayTuru::guc_bara;
}

bool pwm_kaydi_coz(const kayit::Ileti& i, kayit::yuk_fizik_adim_sonucu& y)
{
    std::string metin;
    const auto sonuc = kayit::json_dok(*i.kanal->yuk, i.veri, metin, {i.kanal_surumu, i.kanal->kanal_surumu});
    if (!sonuc.tamam || sonuc.eksik_alan != 0 || sonuc.fazla_bayt != 0) {
        return false;
    }
    const auto j = Json::parse(metin, nullptr, false);
    if (j.is_discarded() || !onluk(j.at("adim_no").get_ref<const std::string&>(), y.adim_no)) {
        return false;
    }
    y.komut_durumu = j.at("komut_durumu").get<std::uint8_t>();
    y.pwm_us = j.at("pwm_us").get<decltype(y.pwm_us)>();
    y.gecerlilik_maskesi = j.at("gecerlilik_maskesi").get<std::uint8_t>();
    y.kutle_durumu = j.at("kutle_durumu").get<std::uint8_t>();
    y.model_olaylari = j.at("model_olaylari").get<std::uint32_t>();
    if (!j.at("uygulanan_step_seq").is_null()) {
        y.uygulanan_step_seq = j.at("uygulanan_step_seq").get<std::uint32_t>();
    }
    if (!j.at("omur_bitis_t_ns").is_null()) {
        const auto& omur = j.at("omur_bitis_t_ns").get_ref<const std::string&>();
        const auto [son, hata] = std::from_chars(omur.data(), omur.data() + omur.size(), y.omur_bitis_t_ns);
        if (hata != std::errc{} || son != omur.data() + omur.size()) {
            return false;
        }
    }
    return j.at("olaylar").empty() && y.komut_durumu <= 3 && y.model_olaylari == 0;
}

}  // namespace

a3::TekrarHazirligi TekrarHazirlayici::hazirla(std::string_view kaynak_run_id, bool guvencesiz)
{
    a3::KayitYaniti hata;
    auto okuyucu = kayitlar_.izle(kaynak_run_id, hata);
    // `bitti` durumu kayıt dosyasının kapanışından önce görünür (A3-K108): koşunun hemen ardından gelen istek, henüz
    // kapanmamış ama sağlam okunan dosyayı görebilir. Kısa ve sınırlı beklenir (işçi iş parçacığı; dünya etkilenmez).
    for (int deneme = 0; okuyucu && !okuyucu->ozet().kapanmis && !okuyucu->ozet().bozuk && deneme < 100; ++deneme) {
        std::this_thread::sleep_for(std::chrono::milliseconds(20));
        okuyucu = kayitlar_.izle(kaynak_run_id, hata);
    }
    if (!okuyucu) {
        return ret(std::move(hata.hata_kodu), std::move(hata.ileti));
    }
    const auto& ozet = okuyucu->ozet();
    if (ozet.bozuk) {
        return okunamadi(ozet.bozulma);
    }
    const auto& ust = ozet.ust_veri;
    if (!ozet.ust_veri_gecerli || ust_deger(ust, "run_id") != kaynak_run_id) {
        return okunamadi("kayıt üst verisi veya run_id geçersiz");
    }
    const auto kip = ust_deger(ust, "kip");
    if (kip != "sil") {
        return gereken("bu sürücü SIL kaynak kaydını kullanır", {"sil"});
    }
    const auto kanal_gerekli = {"fizik/adim_sonucu", "fizik/durum", "a3/komut", "a3/komut_sonucu",
                               "senaryo/oge_uygulama", "emniyet/girdiler"};
    std::vector<std::string> eksik;
    if (ozet.kademe == kayit::Kademe::olaylar) {
        eksik.emplace_back("telemetri");
    }
    if (ust_deger(ust, "fizik_adimi_ns") != std::to_string(kopru::kH)) {
        eksik.emplace_back("fizik_adimi_ns");
    }
    std::vector<const kayit::KanalTanimi*> kanallar;
    for (const std::string_view ad : kanal_gerekli) {
        const auto it = std::find_if(ozet.kanallar.begin(), ozet.kanallar.end(),
                                     [ad](const kayit::KanalOzeti& k) { return k.konu == ad && k.okunur; });
        if (it == ozet.kanallar.end() ||
            ((ad == "fizik/durum" || ad == "fizik/adim_sonucu" || ad == "emniyet/girdiler") && it->ileti_sayisi == 0)) {
            eksik.emplace_back(ad);
        } else {
            kanallar.push_back(it->tanim);
        }
    }
    if (!ozet.kapanis || (ozet.ilk_eksik_fizik && *ozet.ilk_eksik_fizik == 0)) {
        eksik.emplace_back("saglam_fizik_oneki");
    }
    const std::string senaryo_baytlari = ek_metin(*okuyucu, "cozumlenmis_senaryo.json");
    if (senaryo_baytlari.empty()) {
        eksik.emplace_back("cozumlenmis_senaryo.json");
    }
    if (!eksik.empty()) {
        return gereken("fizik düzeyinin kademe, kanal veya ek gereği sağlanmadı (A6 Tablo 4.6)", eksik);
    }

    const auto yerel = kayit_surumu();
    std::vector<std::string> nedenler;
    const auto surumler = {std::pair{"sim_surumu", &yerel.sim_surumu},
                           std::pair{"platform", &yerel.platform},
                           std::pair{"derleyici", &yerel.derleyici},
                           std::pair{"derleme_bayraklari", &yerel.derleme_bayraklari},
                           std::pair{"bagimliliklar", &yerel.bagimliliklar},
                           std::pair{"rng_surumu", &yerel.rng_surumu}};
    for (const auto& [ad, deger] : surumler) {
        const auto kaynak = ust_deger(ust, ad);
        if (kaynak.empty() || kaynak == "bilinmiyor" || *deger == "bilinmiyor" || kaynak != *deger) {
            nedenler.emplace_back(ad);
        }
    }
    const auto gercek_ozet = senaryo::sha256_hex(senaryo_baytlari);
    if (ust_deger(ust, "senaryo_ozeti") != "sha256:" + gercek_ozet) {
        nedenler.emplace_back("senaryo_ozeti");
    }
    auto plan = std::make_shared<TekrarSurucu>();
    plan->kaynak_run_id = kaynak_run_id;
    if (!onluk(ust_deger(ust, "tohum"), plan->tohum)) {
        return gereken("kaynak tohum eksik veya geçersiz", {"tohum"});
    }
    if (!onluk(ust_deger(*ozet.kapanis, "son_adim_no"), plan->son_adim)) {
        return gereken("kaynakta tamamlanan fizik adımı yok", {"son_adim_no"});
    }
    if (ozet.ilk_eksik_fizik) {
        plan->son_adim = std::min(plan->son_adim, *ozet.ilk_eksik_fizik - 1u);
    }
    if (ozet.guvence_on_eki_son_adim) {
        // Erken kapanan dosyada (A6-K12, disk dolu) kapanış kaydının `son_adim_no`su ilk taslaktan gelir ve 0 olabilir:
        // güvence önekinin son adımı tek geçerli sınırdır (A6-K33).
        plan->son_adim = plan->son_adim == 0 ? *ozet.guvence_on_eki_son_adim
                                             : std::min(plan->son_adim, *ozet.guvence_on_eki_son_adim);
    }
    if (plan->son_adim == 0) {
        return gereken("kaynakta tamamlanan fizik adımı yok", {"son_adim_no"});
    }

    senaryo::BellekKaynagi ekler;
    const auto manifest_yolu = "assets/" + std::string(ust_deger(ust, "a7_kume")) + "/manifest.json";
    ekler.dosyalar.emplace(manifest_yolu, ek_metin(*okuyucu, "a7_manifest.json"));
    auto cozum = senaryo::cozumlenmis_yukle(senaryo_baytlari, gercek_ozet, &ekler);
    if (!cozum.tamam) {
        return gereken("kayıttaki çözümlenmiş A5 senaryosu yüklenemedi", {"gecerli_cozumlenmis_senaryo.json"});
    }
    plan->senaryo_agaci = cozum.cozumlenmis->agac();
    senaryo::DogrulamaRaporu rapor;
    rapor.davranis_ozeti = gercek_ozet;
    const auto ozetler = Json::parse(ust_deger(ust, "senaryo_kaynak_ozetleri"), nullptr, false);
    if (!ozetler.is_object()) {
        return okunamadi("senaryo kaynak özetleri okunamadı");
    }
    for (const auto& [yol, ozet_degeri] : ozetler.items()) {
        if (!ozet_degeri.is_string()) {
            return okunamadi("geçersiz senaryo kaynak özeti");
        }
        const auto& deger = ozet_degeri.get_ref<const std::string&>();
        if (!deger.starts_with("sha256:") || deger.size() != 71) {
            return okunamadi("geçersiz senaryo kaynak özeti");
        }
        rapor.kaynak_ozetleri.emplace(yol, deger.substr(7));
    }
    Plan senaryo_plani;
    std::string ileti;
    if (!plan_kur(*cozum.cozumlenmis, rapor, senaryo_plani, ileti) || !senaryo_plani.fizik ||
        !kayit_girdisi_kur(*cozum.cozumlenmis, rapor, ekler, plan->kayit_girdisi, ileti)) {
        return gereken("fizik kurulumu hazırlanamadı: " + ileti, {"gecerli_cozumlenmis_senaryo.json"});
    }
    if (senaryo_plani.tohum != plan->tohum) {
        nedenler.emplace_back("tohum");
    }
    if (!nedenler.empty() && !guvencesiz) {
        return ret("tekrar_kosulu_saglanmiyor", "sürüm, platform veya özet koşulu sağlanmadı (A6-K38)",
                   Json{{"nedenler", nedenler}}.dump());
    }
    for (const auto& neden : nedenler) {
        if (!plan->nedenler.empty()) {
            plan->nedenler += ',';
        }
        plan->nedenler += neden;
    }
    plan->kayit_girdisi.dogrulama_raporu = ek_metin(*okuyucu, "dogrulama_raporu.json");
    if (plan->kayit_girdisi.dogrulama_raporu.empty()) {
        return gereken("yeni kayıt için kaynak doğrulama raporu eksik", {"dogrulama_raporu.json"});
    }
    if (plan->son_adim > static_cast<std::uint64_t>(senaryo_plani.sure_ns / kopru::kH) + 1u) {
        return okunamadi("son fizik adımı senaryo süresini aşıyor");
    }
    if (std::any_of(senaryo_plani.olaylar.begin(), senaryo_plani.olaylar.end(),
                    [](const PlanOlayi& o) { return o.tur == PlanOlayTuru::emniyet; })) {
        return gereken("senaryoda tekrar sürücüsünün kapsamı dışında girdi değişikliği var",
                       {"yalniz_hareket_fizigi"});
    }
    const auto& fizik_ayari = *senaryo_plani.fizik;
    plan->arac = fizik_ayari.arac;
    plan->sensor_ayari = std::move(*senaryo_plani.sensor);
    fizik::SayisalAyarlar sayisal;
    sayisal.ana_tohum = plan->tohum;
    sayisal.guc_modeli_etkin = fizik_ayari.baslangic.batarya_soc < 1.0 ||
        std::any_of(senaryo_plani.olaylar.begin(), senaryo_plani.olaylar.end(), [](const PlanOlayi& o) {
            return o.tur == PlanOlayTuru::guc_direnc || o.tur == PlanOlayTuru::guc_bara;
        });
    const auto kurulum = plan->dunya.kur(plan->arac, fizik_ayari.ortam, fizik_ayari.baslangic, sayisal);
    if (!kurulum.tamam) {
        return gereken("fizik kurulumu başarısız: " + kurulum.hata, {"gecerli_fizik_kurulumu"});
    }
    const auto kutle = fizik_kutle_kodu(plan->dunya);
    const FizikDurumYuku ilk_durum(plan->dunya.durum(), plan->arac, kutle);
    const auto iz_boyutu = a3::boyut(ilk_durum.yuk());
    const auto beklenen_ornek = plan->son_adim / kopru::kPeriyotAdim + 1u;
    constexpr std::size_t kAzamiIzBayt = std::size_t{128} << 20;
    if (beklenen_ornek > kAzamiIzBayt / sizeof(TekrarSurucu::DurumOrnegi)) {
        return gereken("fizik izi bu sürücünün bellek sınırını aşıyor", {"kisa_fizik_izi"});
    }
    plan->iz_.reserve(static_cast<std::size_t>(beklenen_ornek));
    std::map<std::string_view, std::uint64_t, std::less<>> fizik_olaylari;
    std::map<std::string_view, const PlanOlayi*, std::less<>> tanimlar;
    for (const auto& o : senaryo_plani.olaylar) {
        if (mekanik_ariza(o.tur)) {
            tanimlar.emplace(o.kimlik, &o);
        }
    }
    std::set<std::uint32_t> ariza_komutlari;
    std::set<std::uint32_t> reddedilen_komutlar;
    std::optional<a3::yuk_emniyet_girdiler> ilk_girdiler;
    okuyucu->suz(kanallar);
    kayit::Ileti i;
    while (okuyucu->sonraki(i)) {
        const auto ad = i.kanal->ad;
        if (i.log_time / kopru::kH > static_cast<std::int64_t>(plan->son_adim)) {
            continue;
        }
        if (ad == "fizik/durum") {
            const auto b = kopru::kPeriyotAdim * plan->iz_.size();
            TekrarSurucu::DurumOrnegi d{b, i.veri.size(), {}};
            if (b >= kopru::kPeriyotAdim * beklenen_ornek || i.log_time != static_cast<std::int64_t>(b) * kopru::kH ||
                d.boyut != iz_boyutu || d.boyut > d.bayt.size()) {
                return okunamadi("fizik durum izinin sınır sırası veya yük boyu geçersiz");
            }
            std::copy(i.veri.begin(), i.veri.end(), d.bayt.begin());
            plan->iz_.push_back(d);
        } else if (ad == "fizik/adim_sonucu") {
            if (i.log_time / kopru::kH == static_cast<std::int64_t>(plan->son_adim)) {
                continue;  // son sınır karşılaştırılır, o sınırda başlayan adım yürütülmez
            }
            kayit::yuk_fizik_adim_sonucu y;
            if (!pwm_kaydi_coz(i, y) || y.adim_no >= plan->son_adim || y.kutle_durumu != kutle ||
                i.log_time != static_cast<std::int64_t>(y.adim_no) * kopru::kH ||
                (!plan->komutlar_.empty() && y.adim_no <= plan->komutlar_.back().adim_no) ||
                std::any_of(y.pwm_us.begin(), y.pwm_us.end(), [&](std::uint16_t p) {
                    return p < plan->arac.esc.pwm_min_us || p > plan->arac.esc.pwm_max_us;
                })) {
                return gereken("desteklenmeyen veya geçersiz fizik adımı kararı", {"yalniz_hareket_fizigi"});
            }
            if (plan->komutlar_.size() >= kAzamiIzBayt / sizeof(y)) {
                return gereken("adım sonucu izi bellek sınırını aşıyor", {"kisa_fizik_izi"});
            }
            plan->komutlar_.push_back(y);
        } else if (ad == "senaryo/oge_uygulama") {
            kayit::yuk_senaryo_oge_uygulama y;
            if (!kayit::coz(i.veri.data(), i.veri.size(), y)) {
                return okunamadi("senaryo öğesi sonucu çözülemedi");
            }
            if (y.sonuc == 0 && y.uygulama_adimi < plan->son_adim) {
                const auto tanim = tanimlar.find(y.olay_kimligi);
                if (tanim != tanimlar.end() && !fizik_olaylari.emplace(tanim->first, y.uygulama_adimi).second) {
                    return okunamadi("senaryo arızasının birden çok uygulama adımı var");
                }
            }
        } else if (ad == "emniyet/girdiler") {
            a3::yuk_emniyet_girdiler y;
            if (!a3::coz(i.veri.data(), i.veri.size(), y)) {
                return okunamadi("kaynak girdileri çözülemedi");
            }
            if (!ilk_girdiler) {
                ilk_girdiler = y;
            }
            if (y.acil_durdurma != ilk_girdiler->acil_durdurma ||
                y.silahlandirma_fisi != ilk_girdiler->silahlandirma_fisi ||
                y.emniyet_pimi != ilk_girdiler->emniyet_pimi) {
                return gereken("kaynakta tekrar kapsamı dışında girdi değişikliği var", {"yalniz_hareket_fizigi"});
            }
        } else if (ad == "a3/komut") {
            kayit::yuk_a3_komut y;
            if (!kayit::coz(i.veri.data(), i.veri.size(), y)) {
                return okunamadi("A3 komutu çözülemedi");
            }
            if (y.senkron_sonuc != 2 && y.yol.starts_with("/api/v1/arizalar")) {
                ariza_komutlari.insert(y.komut_no);
            }
        } else {
            kayit::yuk_a3_komut_sonucu y;
            if (!kayit::coz(i.veri.data(), i.veri.size(), y)) {
                return okunamadi("A3 komut sonucu çözülemedi");
            }
            if (y.sonuc == 1) {
                reddedilen_komutlar.insert(y.komut_no);
            }
        }
    }
    if (!okuyucu->okuma_hatasi().empty()) {
        return okunamadi(okuyucu->okuma_hatasi());
    }
    if (plan->iz_.size() != beklenen_ornek || plan->komutlar_.empty() || !ilk_girdiler) {
        return gereken("kaynakta gerekli fizik izi veya başlangıç durumu eksik",
                       {"fizik/durum", "fizik/adim_sonucu", "emniyet/girdiler"});
    }
    if (!std::includes(reddedilen_komutlar.begin(), reddedilen_komutlar.end(),
                       ariza_komutlari.begin(), ariza_komutlari.end())) {
        return gereken("kaynakta bu sürücünün uygulamadığı elle arıza değişikliği var", {"senaryodan_uygulanan_ariza"});
    }

    struct Aralik {
        std::uint64_t bas;
        std::uint64_t son;
        const PlanOlayi* olay;
    };
    std::vector<Aralik> araliklar;
    std::set<std::uint64_t> sinirlar;
    for (const auto& o : senaryo_plani.olaylar) {
        const auto it = fizik_olaylari.find(o.kimlik);
        if (it == fizik_olaylari.end()) {
            continue;
        }
        const auto bas = it->second;
        const auto son = o.sure_ns > 0 ? bas + static_cast<std::uint64_t>((o.sure_ns - 1) / kopru::kH) + 1u
                                       : plan->son_adim;
        araliklar.push_back({bas, son, &o});
        sinirlar.insert(bas);
        if (son < plan->son_adim) {
            sinirlar.insert(son);
        }
    }
    std::stable_sort(araliklar.begin(), araliklar.end(), [](const Aralik& a, const Aralik& b) { return a.bas < b.bas; });
    for (const auto b : sinirlar) {
        TekrarSurucu::ArizaGirdisi g;
        g.adim = b;
        for (const auto& a : araliklar) {
            if (b < a.bas || b >= a.son) {
                continue;
            }
            const auto& o = *a.olay;
            for (std::size_t j = 0; j < plan->arac.iticiler.size(); ++j) {
                const int ch = plan->arac.iticiler[j].kanal;
                if ((o.kanal_maskesi & (1u << j)) != 0 && ch >= 0 && ch < 8) {
                    const auto kanal = static_cast<std::size_t>(ch);
                    if (o.tur == PlanOlayTuru::itici) {
                        g.carpan[kanal] *= o.carpan;
                    } else if (o.tur == PlanOlayTuru::esc_kayip) {
                        g.esc_kayip[kanal] = true;
                    }
                }
            }
            if (o.tur == PlanOlayTuru::guc_direnc) {
                g.direnc *= o.carpan;
            } else if (o.tur == PlanOlayTuru::guc_bara) {
                g.bara = false;
            }
        }
        plan->arizalar_.push_back(g);
    }
    return {std::move(plan), {}, {}, {}};
}

bool TekrarSurucu::kos(fizik::Dunya& hedef, KayitBaglanti* kayit, const ArizaDagitici* ariza, const SinirKancasi& sinir)
{
    using Saat = std::chrono::steady_clock;
    using Ns = std::chrono::nanoseconds;
    auto duvar_baslangici = Saat::now();
    std::int64_t sim_baslangici = hedef.zaman_ns();
    std::uint64_t yayinlanan = std::numeric_limits<std::uint64_t>::max();
    double hiz = 0.0;
    bool duruyordu = false;
    for (;;) {
        const auto b = hedef.adim_no();
        const auto karar = sinir(b, b != yayinlanan);
        yayinlanan = b;
        if (!karar.devam || b >= son_adim) {
            return true;
        }
        if (karar.duraklatildi) {
            duruyordu = true;
            std::this_thread::sleep_for(std::chrono::milliseconds(2));
            continue;
        }
        if (duruyordu || hiz != karar.hiz) {
            duruyordu = false;
            hiz = karar.hiz;
            duvar_baslangici = Saat::now();
            sim_baslangici = hedef.zaman_ns();
        }
        if (hiz > 0.0) {
            const auto gercek = std::chrono::duration_cast<Ns>(Saat::now() - duvar_baslangici).count();
            const auto gereken = static_cast<double>(hedef.zaman_ns() - sim_baslangici) / hiz;
            const auto kalan = gereken - static_cast<double>(gercek);
            if (kalan > 0.0) {
                constexpr auto kYoklamaNs = 2 * kopru::kMs;
                std::this_thread::sleep_for(Ns(static_cast<std::int64_t>(std::min(kalan, static_cast<double>(kYoklamaNs)))));
                continue;
            }
        }
        if (!ilerlet(hedef, kayit, ariza)) {
            return false;
        }
    }
}

bool TekrarSurucu::ilerlet(fizik::Dunya& hedef, KayitBaglanti* kayit, const ArizaDagitici* ariza) noexcept
{
    const auto b = hedef.adim_no();
    const kayit::yuk_fizik_adim_sonucu* yazilacak = nullptr;
    if (ariza_konum_ < arizalar_.size() && arizalar_[ariza_konum_].adim == b) {
        kaynak_ariza_ = arizalar_[ariza_konum_++];
    }
    ArizaGirdisi g = kaynak_ariza_;
    if (ariza != nullptr) {
        ariza->fizik_girdileri(g.carpan, g.esc_kayip, g.direnc, g.bara);
    }
    if ((g.carpan != uygulanan_ariza_.carpan && !hedef.itki_carpani_ver(b, g.carpan)) ||
        (g.esc_kayip != uygulanan_ariza_.esc_kayip && !hedef.esc_sinyal_kaybi_ver(b, g.esc_kayip)) ||
        (g.direnc != uygulanan_ariza_.direnc && !hedef.ic_direnc_carpani_ver(b, g.direnc)) ||
        (g.bara != uygulanan_ariza_.bara && !hedef.bara_bagli_ver(b, g.bara))) {
        return false;
    }
    uygulanan_ariza_ = g;
    if (komut_konum_ < komutlar_.size() && komutlar_[komut_konum_].adim_no == b) {
        const auto& komut = komutlar_[komut_konum_++];
        std::array<double, 8> pwm{};
        std::copy(komut.pwm_us.begin(), komut.pwm_us.end(), pwm.begin());
        if (!hedef.itici_komutu_ver(b, pwm)) {
            return false;
        }
        yazilacak = &komut;
    }
    if (hedef.adim() != fizik::AdimDurumu::tamam) {
        return false;
    }
    if (kayit != nullptr && yazilacak != nullptr) {
        kayit->yaz<kayit::Kanal::fizik_adim_sonucu>(static_cast<std::int64_t>(b) * kopru::kH, b, *yazilacak);
    }
    return true;
}

bool TekrarSurucu::karsilastir(const a3::yuk_fizik_durum& durum) noexcept
{
    if (iz_konum_ >= iz_.size() || iz_[iz_konum_].adim != durum.adim_no) {
        return false;
    }
    const auto& beklenen = iz_[iz_konum_++];
    if (!ilk_fark_) {
        std::array<std::uint8_t, 256> gercek{};
        std::size_t yazilan = 0;
        if (!a3::kodla(durum, gercek.data(), gercek.size(), yazilan) || yazilan != beklenen.boyut ||
            !std::equal(gercek.begin(), gercek.begin() + static_cast<std::ptrdiff_t>(yazilan), beklenen.bayt.begin())) {
            ilk_fark_ = durum.adim_no;
            return true;
        }
    }
    return false;
}

bool TekrarSurucu::mudahale(std::uint64_t adim) noexcept
{
    if (mudahale_adimi_) {
        return false;
    }
    mudahale_adimi_ = adim;
    return true;
}

}  // namespace ida::sunucu
