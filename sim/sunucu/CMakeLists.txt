# sim/sunucu — başsız sim sunucusu `ida_sim` (W4-kopru): fizik + sensör kümesi + A1 köprüsü +
# zaman yöneticisi.
#
#   ida_sunucu   kitaplık (sunucu.hpp); bütünleme testleri (tests/butunleme) bağlar
#   ida_sim      program
#   ida_sunucu_test  yardımcı sınamaları
#
# Fizik Eigen'e (vcpkg) bağlıdır; ida_fizik yoksa (VCPKG_ROOT yok) bu dizin atlanır.

if(NOT TARGET ida_fizik OR NOT TARGET ida_senaryo_sensor)
  message(STATUS "ida_fizik ya da ida_senaryo_sensor yok: sim/sunucu atlandı")
  return()
endif()

function(ida_sunucu_ayar hedef)
  ida_ayar_uygula(${hedef})
  if(NOT MSVC)
    target_compile_options(${hedef} PRIVATE -Wshadow)
  endif()
endfunction()

find_package(Eigen3 CONFIG REQUIRED)   # yalnız sürüm makroları: kayıt üst verisinin `bagimliliklar` anahtarı (W5-bagla-kayit)
find_package(nlohmann_json CONFIG REQUIRED)   # A3 yer istasyonu komutlarının parametreleri (W4-bagla-a3)

add_library(ida_sunucu STATIC src/sunucu.cpp src/senaryo_plani.cpp src/yardimci.cpp src/a3_baglanti.cpp src/a2_baglanti.cpp src/baglanti_emulatoru.cpp
  src/kayit_baglanti.cpp src/sinyal.cpp src/senaryo_hizmeti.cpp src/gorev_izleyici.cpp src/ariza_dagitici.cpp
  src/bilesik_komut.cpp)
target_sources(ida_sunucu PRIVATE src/kayit_uclari.cpp src/izleme_surucu.cpp src/tekrar_surucu.cpp)
target_include_directories(ida_sunucu
  PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/include"
  PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/src")
# A5 senaryo dosyası (W4-sim-senaryo): çözümleyici ida_senaryo, yükleyiciler ida_senaryo_sensor.
target_link_libraries(ida_sunucu PUBLIC ida_kopru ida_kopru_karsi ida_fizik ida_sensor ida_senaryo ida_senaryo_sensor)
# Sonar (W4-bagla-sonar): sonar kümesi ida_sonar, senaryodan kurulum ida_senaryo_sonar (sim/sonar
# sonradan tanımlanır; hedef adları üretimde çözülür).
target_link_libraries(ida_sunucu PUBLIC ida_sonar ida_senaryo_sonar)
# A3 sunucusu (W4-bagla-a3): --a3-port verilince başlar; ida_a3 sim/a3'te tanımlanır (hedef adı üretimde çözülür).
target_link_libraries(ida_sunucu PUBLIC ida_a3 PRIVATE nlohmann_json::nlohmann_json Eigen3::Eigen)
# A2 sunucusu (W5-bagla-a2): --a2-port verilince başlar; ida_a2 sim/a2'de tanımlanır (hedef adı üretimde
# çözülür). PUBLIC: sunucu.hpp A2 sayaç türlerini (ida/a2/sunucu.hpp) taşır.
target_link_libraries(ida_sunucu PUBLIC ida_a2)
# A6 kayıt kitaplığı (W5-bagla-kayit): --kayit-dizini verilince açılır; ida_kayit sim/kayit'te tanımlanır
# (hedef adı üretimde çözülür; sim/kayit vcpkg ister, sim/sunucu'nun Eigen'i de vcpkg'den gelir).
# PUBLIC: sunucu.hpp'nin kayıt özeti kitaplık türü taşımaz, ama testler ida_kayit'i okuyucu için kullanır.
target_link_libraries(ida_sunucu PUBLIC ida_kayit)
ida_sunucu_ayar(ida_sunucu)

# A6 §3.5 ve K38: kayıt ve tekrar ön denetimi aynı derleme kimliğini kullanır.
#
# bayraklar.txt'nin içeriği derleme dilinden bağımsız olmalı: file(GENERATE) içeriği `$<COMPILE_LANGUAGE:...>`
# taşırsa C ve CXX için ayrı değerlendirir ve aynı dosyaya farklı içerik yazılacağından üretimi reddeder.
# Hedef özellikleri böyle ifadeler taşır (MSVC'de `$<$<COMPILE_LANGUAGE:CXX>:/permissive->`, GCC çözümleyicisinde
# `$<$<COMPILE_LANGUAGE:C>:-fanalyzer>`; cmake/IdaAyarlar.cmake). `string(GENEX_STRIP)` bunları ve `$<CONFIG:...>`
# koşullarını da düşürür, yani derleme kimliğinden gerçekten kullanılan bir bayrağı sessizce çıkarır. Bu yüzden
# yalnız dile bağlı ifadeler dil başına 1/0'a çözülür ve özellik her dil için ayrı satıra yazılır; öteki ifadeler
# (`$<CONFIG>` dahil) olduğu gibi kalıp file(GENERATE)'te yapılandırma başına değerlendirilir. Dile bağlı ifadesi
# olmayan özelliklerin satırı eskisiyle aynıdır.
function(ida_kayit_dil_coz cikti deger dil)
  string(REGEX MATCHALL "\\$<COMPILE_LANGUAGE:[^>]*>" ifadeler "${deger}")
  list(REMOVE_DUPLICATES ifadeler)
  foreach(ifade IN LISTS ifadeler)
    string(REGEX REPLACE "^\\$<COMPILE_LANGUAGE:(.*)>$" "\\1" diller "${ifade}")
    string(REPLACE "," ";" diller "${diller}")
    if(dil IN_LIST diller)
      set(sonuc 1)
    else()
      set(sonuc 0)
    endif()
    string(REPLACE "${ifade}" "${sonuc}" deger "${deger}")
  endforeach()
  # `$<COMPILE_LANG_AND_ID:...>` gibi çözülmeyen dile bağlı ifade kalırsa üretim yine aynı hatayla düşer; burada açıkça söyle.
  if(deger MATCHES "COMPILE_LANG")
    message(FATAL_ERROR "sim/sunucu: derleme kimliği bayrakları dile bağlı çözülemeyen ifade taşıyor: ${deger}")
  endif()
  set(${cikti} "${deger}" PARENT_SCOPE)
endfunction()

find_package(Git QUIET)
set(kayit_ayar_dizini "${CMAKE_CURRENT_BINARY_DIR}/kayit/$<CONFIG>")
set(kayit_bayraklar "C=${CMAKE_C_FLAGS}\nCXX=${CMAKE_CXX_FLAGS}\n")
foreach(kip IN ITEMS Debug Release RelWithDebInfo MinSizeRel)
  string(TOUPPER "${kip}" kip_buyuk)
  string(APPEND kayit_bayraklar "$<$<CONFIG:${kip}>:C=${CMAKE_C_FLAGS_${kip_buyuk}}\nCXX=${CMAKE_CXX_FLAGS_${kip_buyuk}}\n>")
endforeach()
foreach(hedef IN ITEMS ida_fizik ida_kopru ida_kopru_karsi ida_sensor ida_core ida_sunucu)
  foreach(ozellik IN ITEMS COMPILE_OPTIONS COMPILE_DEFINITIONS)
    get_target_property(deger ${hedef} ${ozellik})
    if(deger MATCHES "COMPILE_LANG")
      foreach(dil IN ITEMS C CXX)
        ida_kayit_dil_coz(dil_degeri "${deger}" ${dil})
        string(APPEND kayit_bayraklar "${hedef}.${ozellik}[${dil}]=${dil_degeri}\n")
      endforeach()
    elseif(deger)
      string(APPEND kayit_bayraklar "${hedef}.${ozellik}=${deger}\n")
    endif()
  endforeach()
endforeach()
string(APPEND kayit_bayraklar "config=$<CONFIG>\narch=${CMAKE_OSX_ARCHITECTURES}\nsdk=${CMAKE_OSX_SYSROOT}\nmacos_min=${CMAKE_OSX_DEPLOYMENT_TARGET}\n")
file(GENERATE OUTPUT "${kayit_ayar_dizini}/bayraklar.txt" CONTENT "${kayit_bayraklar}")
add_custom_target(ida_kayit_derleme
  BYPRODUCTS "${kayit_ayar_dizini}/kayit_derleme.hpp"
  COMMAND "${CMAKE_COMMAND}" "-DDEPO=${PROJECT_SOURCE_DIR}" "-DDIZIN=${kayit_ayar_dizini}"
          "-DGIT=${GIT_EXECUTABLE}" -P "${CMAKE_CURRENT_SOURCE_DIR}/kayit_derleme.cmake"
  VERBATIM)
add_dependencies(ida_sunucu ida_kayit_derleme)
target_include_directories(ida_sunucu PRIVATE "${kayit_ayar_dizini}")

add_executable(ida_sim src/main.cpp)
target_link_libraries(ida_sim PRIVATE ida_sunucu)
ida_sunucu_ayar(ida_sim)

# Yardımcı sınamaları (sim.sunucu.*): Windows argüman kaçışı (sol #14).
add_executable(ida_sunucu_test test/test_yardimci.cpp test/test_a3_alici.cpp test/test_a2_baglanti.cpp test/test_kayit_baglanti.cpp test/test_senaryo_hizmeti.cpp)
target_include_directories(ida_sunucu_test PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/src")
target_compile_definitions(ida_sunucu_test PRIVATE "IDA_DEPO_KOKU=\"${PROJECT_SOURCE_DIR}\"")
target_link_libraries(ida_sunucu_test PRIVATE ida_sunucu)
ida_sunucu_ayar(ida_sunucu_test)
add_test(NAME sim.sunucu.arguman_kacisi COMMAND ida_sunucu_test arguman_kacisi)
add_test(NAME sim.sunucu.arguman_surec COMMAND ida_sunucu_test arguman_surec)
# W4-K27 (2) (EMNİYET): A3 alıcısının tutarlı kesimi, belirlenimci iş parçacığı sırasıyla.
add_test(NAME sim.sunucu.a3_kesim COMMAND ida_sunucu_test a3_kesim)
add_test(NAME sim.sunucu.a3_duraklatma_tablo COMMAND ida_sunucu_test a3_duraklatma_tablo)
# W5-K64 (EMNİYET): çalıştırma denetimi yolları kısıtlayan yuvalardan önce okunan uçlara kadar alınır.
add_test(NAME sim.sunucu.a3_cekis_sirasi COMMAND ida_sunucu_test a3_cekis_sirasi)
# W4-sunucu-kucuk kapsam 1: kapanış isteği bayrağı (her platform) ve sinyal işleyicileri (POSIX; fork).
add_test(NAME sim.sunucu.kapanis_bayragi COMMAND ida_sunucu_test kapanis_bayragi)
# W5-bagla-a2: A2 bağlama katmanı. Hız dönüşümü v_n = R(q_nb) · v_b (kabul 3 (a)), fizik çekirdeğiyle
# tutarlılık (kabul 3 (b)), çalıştırma tanımı (kapsam 2), gövde kimliği (W5-K32).
foreach(_ad a2_hiz_donusumu a2_fizik_tutarlilik a2_tanim a2_kimlik)
  add_test(NAME sim.sunucu.${_ad} COMMAND ida_sunucu_test ${_ad})
endforeach()
# W5-bagla-kayit: güvence tavanı (W5-K41) ve `bilinmiyor` üst veri anahtarları.
add_test(NAME sim.sunucu.kayit_tavan COMMAND ida_sunucu_test kayit_tavan)
# W5-a3-senaryo: senaryo hizmetinin ad ve dizin denetimi (A3-K78).
add_test(NAME sim.sunucu.senaryo_hizmeti_ad COMMAND ida_sunucu_test senaryo_hizmeti_ad)
if(NOT WIN32)
  add_test(NAME sim.sunucu.sinyal_ilk COMMAND ida_sunucu_test sinyal_ilk)
  add_test(NAME sim.sunucu.sinyal_ikinci COMMAND ida_sunucu_test sinyal_ikinci)
endif()
