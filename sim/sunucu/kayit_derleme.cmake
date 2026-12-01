# Her derlemede çalışma ağacını denetle; değişmemiş başlık yeniden derleme başlatmaz.
set(surum bilinmiyor)
if(GIT AND EXISTS "${GIT}")
  execute_process(COMMAND "${GIT}" rev-parse --verify HEAD WORKING_DIRECTORY "${DEPO}"
                  RESULT_VARIABLE bas_durum OUTPUT_VARIABLE bas OUTPUT_STRIP_TRAILING_WHITESPACE ERROR_QUIET)
  execute_process(COMMAND "${GIT}" --no-optional-locks status --porcelain --untracked-files=normal
                  WORKING_DIRECTORY "${DEPO}" RESULT_VARIABLE durum OUTPUT_VARIABLE agac ERROR_QUIET)
  if(bas_durum EQUAL 0 AND durum EQUAL 0)
    if(agac STREQUAL "")
      set(surum "${bas}+clean")
    else()
      # Kirli iki derleme aynı HEAD üzerinde farklı ürün kaynakları kullanabilir.
      set(kaynak_yollari CMakeLists.txt cmake core protocol sim docs/sozlesmeler)
      execute_process(COMMAND "${GIT}" diff --no-ext-diff --no-textconv --binary HEAD -- ${kaynak_yollari}
                      WORKING_DIRECTORY "${DEPO}" RESULT_VARIABLE fark_durum OUTPUT_VARIABLE fark ERROR_QUIET)
      execute_process(COMMAND "${GIT}" -c core.quotePath=false ls-files --others --exclude-standard -- ${kaynak_yollari}
                      WORKING_DIRECTORY "${DEPO}" RESULT_VARIABLE yeni_durum OUTPUT_VARIABLE yeni
                      OUTPUT_STRIP_TRAILING_WHITESPACE ERROR_QUIET)
      if(fark_durum EQUAL 0 AND yeni_durum EQUAL 0)
        string(REPLACE "\n" ";" yeni "${yeni}")
        foreach(yol IN LISTS yeni)
          file(SHA256 "${DEPO}/${yol}" ozet)
          string(APPEND fark "\n${yol} ${ozet}")
        endforeach()
        string(SHA256 ozet "${fark}")
        set(surum "${bas}+dirty.${ozet}")
      endif()
    endif()
  endif()
endif()

file(READ "${DIZIN}/bayraklar.txt" bayraklar)
string(STRIP "${bayraklar}" bayraklar)
string(REPLACE "\\" "\\\\" bayraklar "${bayraklar}")
string(REPLACE "\"" "\\\"" bayraklar "${bayraklar}")
string(REPLACE "\n" " | " bayraklar "${bayraklar}")
file(SHA256 "${DEPO}/sim/fizik/src/dalga.cpp" dalga_rng)
file(SHA256 "${DEPO}/sim/sensor/src/rastgele.cpp" sensor_rng)
string(SHA256 rng "${dalga_rng}:${sensor_rng}")
file(CONFIGURE OUTPUT "${DIZIN}/kayit_derleme.hpp" CONTENT [=[
#pragma once
inline constexpr char kKayitSimSurumu[] = "@surum@";
inline constexpr char kKayitDerlemeBayraklari[] = "@bayraklar@";
inline constexpr char kKayitRngSurumu[] = "IDA-A5-RNG-1+sha256:@rng@";
]=] @ONLY)
