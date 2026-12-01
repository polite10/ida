#!/bin/bash
# İDA canlı gösterim başlatıcısı (macOS): tek komutla sim + web paneli + 3B pencere (W5-canli-baslatici).
#
#   tools/canli.sh [--sil] [--seri <aygıt>] [--senaryo <dosya>] [--3b-yok] [--tarayici-yok]
#                  [--kademe sade|tam] [--kayit-dizini <dizin>] [--sonar-yok]
#                  [--a3-port <n>] [--a2-port <n>] [--cozunurluk <G>x<Y>]
#   tools/canli.sh --seri-bul          (ST-LINK sanal seri portunu bulup yazar, çıkar; aygıtı açmaz)
#   tools/canli.sh --yardim
#
# Varsayılan: kartlı (HIL) çalışma, senaryo scenarios/gorev-acik-su-hil.toml; `--sil` ile kartsız (SIL),
# senaryo scenarios/gorev-acik-su-sil.toml. `--senaryo` yolu depo köküne göre görelidir; senaryonun
# `calistirma.kip` değeri seçilen kipe (kartlı/kartsız) uymalıdır (HIL eşi: *-hil.toml).
#
# Başlatılanlar (hepsi bu betiğin çocuğudur; Ctrl-C hepsini kapatır):
#   1. ida_sim  --senaryo ... --sonar --a3-port 47100 --a3-kok web/dist --a3-bekle --a3-surekli
#               [--seri <aygıt>] [--a2-port 47210] [--kayit-dizini <dizin>]
#   2. paneller: varsayılan tarayıcıda (macOS'ta Google Chrome kuruluysa o) sim'in yazdığı açılış adresi
#   3. Godot 3B penceresi (--3b-yok ile açılmaz): Godot --path viz/proje -- --a2-port 47210
# `--a3-bekle` gereği çalıştırma panelden `Başlat` ile başlar; 3B pencere de sim'in A2 yayını başlayınca
# (Başlat'tan sonra) bağlanır (3 s'de bir yeniden dener).
#
# 3B görünüm kademesi: görselleştiriciye komut satırından verilmez; Godot kademeyi sim'in A2 yayınından
# (senaryonun `kalite.gorunum` alanı) alır (viz/calistir.sh --sim de böyledir). `--kademe` bu yüzden
# senaryonun geçici bir kopyasında `kalite.gorunum` değerini yazar (kopya senaryonun yanında
# `.canli-gecici-<pid>.toml` adıyla yazılır, çıkışta silinir).
#
# Ortam değişkenleri:
#   GODOT            Godot 4.7.2 ikilisi. Verilmezse ${IDA_CACHE:-$HOME/.cache/ida}/godot/4.7.2/ altındaki
#                    resmî ikili denenir (viz/calistir.sh ile aynı).
#   IDA_SIM          ida_sim ikilisi. Verilmezse <depo>/build/host-release, sonra host-debug altındaki denenir.
#   IDA_VIZ_DERLEME  görselleştirici derleme dizini (yalnız hata iletisindeki komut için; varsayılan build/viz)
#   IDA_SERI_UC      kartın sanal seri portu (firmware/araclar/ortam.sh ile aynı); verilmezse ilk /dev/cu.usbmodem*
#   IDA_SIM_SECENEKLER  ida_sim'e ek seçenekler (boşlukla ayrılır; ör. "--csv kos.csv")
#
# Eksik bir ikili ya da derleme çıktısı varsa betik hepsini ve onları üreten komutu söyleyip çıkar; kendiliğinden
# derleme başlatmaz. Çıkış kodu: 0 (Ctrl-C ile durdurma dahil), 1 ön koşul/başlatma hatası ya da sim'in beklenmedik
# ölümü, 2 komut satırı hatası.
set -euo pipefail

BURADA=$(cd "$(dirname "$0")" && pwd)
KOK=$(cd "$BURADA/.." && pwd)
PROJE="$KOK/viz/proje"

mesaj() { echo "canli.sh: $*"; }
hata() { echo "canli.sh: $*" >&2; }
kullanim_hatasi() { hata "$*"; hata "kullanım için: tools/canli.sh --yardim"; exit 2; }
yardim() { sed -n '2,/^set -euo pipefail$/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; }

# ---------------------------------------------------------------------------------------- seçenekler
SENARYO=""
SIL=0
SERI=""
UC_B=1
TARAYICI=1
SONAR=1
KAYIT=""
KADEME=""
A3_PORT=47100
A2_PORT=47210
COZ=1920x1080
SERI_BUL=0

deger_gerek() { # $1: seçenek, $2: değer
  if [ $# -lt 2 ] || [ -z "$2" ]; then kullanim_hatasi "$1 bir değer ister"; fi
}
while [ $# -gt 0 ]; do
  case "$1" in
    --senaryo) deger_gerek "$@"; SENARYO=$2; shift 2 ;;
    --sil) SIL=1; shift ;;
    --seri) deger_gerek "$@"; SERI=$2; shift 2 ;;
    --seri-bul) SERI_BUL=1; shift ;;
    --3b-yok) UC_B=0; shift ;;
    --tarayici-yok) TARAYICI=0; shift ;;
    --sonar-yok) SONAR=0; shift ;;
    --kayit-dizini) deger_gerek "$@"; KAYIT=$2; shift 2 ;;
    --kademe) deger_gerek "$@"; KADEME=$2; shift 2 ;;
    --a3-port) deger_gerek "$@"; A3_PORT=$2; shift 2 ;;
    --a2-port) deger_gerek "$@"; A2_PORT=$2; shift 2 ;;
    --cozunurluk) deger_gerek "$@"; COZ=$2; shift 2 ;;
    -h|--yardim) yardim; exit 0 ;;
    *) kullanim_hatasi "bilinmeyen seçenek: $1" ;;
  esac
done

port_denetle() { # $1: seçenek adı, $2: değer
  case "$2" in ''|*[!0-9]*) kullanim_hatasi "$1 1024–65535 arasında bir sayı olmalı: $2" ;; esac
  if [ "$2" -lt 1024 ] || [ "$2" -gt 65535 ]; then kullanim_hatasi "$1 1024–65535 arasında olmalı: $2"; fi
}
port_denetle --a3-port "$A3_PORT"
port_denetle --a2-port "$A2_PORT"
if [ "$UC_B" = 1 ] && [ "$A3_PORT" = "$A2_PORT" ]; then kullanim_hatasi "--a3-port ile --a2-port aynı olamaz"; fi
if ! [[ $COZ =~ ^[0-9]+x[0-9]+$ ]]; then kullanim_hatasi "--cozunurluk <G>x<Y> biçiminde olmalı: $COZ"; fi
case "$KADEME" in ''|sade|tam) ;; *) kullanim_hatasi "--kademe sade ya da tam olmalı: $KADEME" ;; esac
if [ "$SIL" = 1 ] && [ -n "$SERI" ]; then kullanim_hatasi "--sil (kartsız) ile --seri birlikte verilmez"; fi
if [ -n "$KADEME" ] && [ "$UC_B" = 0 ]; then
  hata "uyarı: --3b-yok verildi; --kademe etkisizdir"
  KADEME=""
fi

# ------------------------------------------------------------------------------------ seri port bulma
# Aynı kural firmware/araclar/ortam.sh'te: IDA_SERI_UC, yoksa ilk /dev/cu.usbmodem*. Aygıt AÇILMAZ.
seri_adaylari() {
  local a
  for a in /dev/cu.usbmodem*; do
    if [ -e "$a" ]; then echo "$a"; fi
  done
}
if [ "$SERI_BUL" = 1 ]; then
  if [ -n "${IDA_SERI_UC:-}" ]; then echo "$IDA_SERI_UC"; exit 0; fi
  ADAY=$(seri_adaylari)
  if [ -z "$ADAY" ]; then
    hata "ST-LINK sanal seri portu (/dev/cu.usbmodem*) bulunamadı; kart bağlı ve açık mı?"
    exit 1
  fi
  echo "$ADAY"
  exit 0
fi

# ----------------------------------------------------------------------------------------- senaryo
if [ -z "$SENARYO" ]; then
  if [ "$SIL" = 1 ]; then SENARYO=scenarios/gorev-acik-su-sil.toml; else SENARYO=scenarios/gorev-acik-su-hil.toml; fi
fi
SENARYO=${SENARYO#"$KOK"/}     # depo içindeki mutlak yol göreli yazılır (ida_sim yolu depo köküne göre okur)
if [ ! -f "$KOK/$SENARYO" ]; then
  hata "senaryo dosyası bulunamadı: $SENARYO (yol depo köküne göre göreli verilir)"
  exit 1
fi
# calistirma.kip: yalnız [calistirma] tablosundan okunur (olaylardaki `kip = "AUTO"` karışmasın).
KIP=$(awk '/^\[/ { t = ($0 ~ /^\[calistirma\]/) } t && /^[[:space:]]*kip[[:space:]]*=/ { s = $0; sub(/^[^"]*"/, "", s); sub(/".*$/, "", s); print s; exit }' "$KOK/$SENARYO")
case "$KIP" in
  sil)
    if [ "$SIL" = 0 ]; then
      hata "$SENARYO kartsız (calistirma.kip = \"sil\") bir senaryo; kartlı çalışma için HIL eşini verin (*-hil.toml) ya da --sil kullanın"
      exit 1
    fi ;;
  hil_1x|hil_bariyer)
    if [ "$SIL" = 1 ]; then
      hata "$SENARYO kartlı (calistirma.kip = \"$KIP\") bir senaryo; --sil için SIL eşini verin"
      exit 1
    fi ;;
  *) hata "uyarı: $SENARYO için calistirma.kip okunamadı (\"$KIP\"); sim doğrulayacak" ;;
esac

# --------------------------------------------------------------------------------------- ön koşullar
EKSIK=""
eksik_ekle() { EKSIK="$EKSIK
  - $1
      $2"; }

SIM=${IDA_SIM:-}
if [ -z "$SIM" ]; then
  for d in host-release host-debug; do
    if [ -x "$KOK/build/$d/sim/sunucu/ida_sim" ]; then SIM="$KOK/build/$d/sim/sunucu/ida_sim"; break; fi
  done
fi
if [ -z "$SIM" ] || [ ! -x "$SIM" ]; then
  eksik_ekle "ida_sim ikilisi yok (build/host-release ya da build/host-debug; IDA_SIM ile yol verilebilir)" \
    "cmake --preset host-release && cmake --build --preset host-release --target ida_sim   (VCPKG_ROOT gerekir; README \"Derleme\")"
fi
if [ ! -f "$KOK/web/dist/index.html" ]; then
  eksik_ekle "web panelleri derlenmemiş (web/dist yok)" "(cd web && npm ci && npm run derle)"
fi
GODOT=${GODOT:-${IDA_CACHE:-$HOME/.cache/ida}/godot/4.7.2/app/Godot.app/Contents/MacOS/Godot}
if [ "$UC_B" = 1 ]; then
  if [ ! -x "$GODOT" ]; then
    eksik_ekle "Godot 4.7.2 ikilisi yok: $GODOT" \
      "GODOT ortam değişkeniyle yolu verin (kurulum yeri: viz/BENIOKU.md); 3B olmadan açmak için --3b-yok"
  fi
  if [ ! -f "$PROJE/bin/libida_viz.dylib" ]; then
    DERLEME_B=${IDA_VIZ_DERLEME:-build/viz}
    eksik_ekle "3B eklentisi derlenmemiş (viz/proje/bin/libida_viz.dylib yok)" \
      "cmake -S . -B $DERLEME_B -G Ninja -DIDA_HEDEF=host -DCMAKE_BUILD_TYPE=Release -DIDA_VIZ=ON && cmake --build $DERLEME_B --target ida_viz_eklenti"
  fi
fi
if [ "$SIL" = 0 ]; then
  if [ -z "$SERI" ]; then
    SERI=${IDA_SERI_UC:-}
    if [ -z "$SERI" ]; then
      ADAY=$(seri_adaylari)
      SERI=$(echo "$ADAY" | head -n 1)
      if [ -n "$ADAY" ] && [ "$(echo "$ADAY" | wc -l | tr -d ' ')" -gt 1 ]; then
        mesaj "birden çok /dev/cu.usbmodem* aygıtı var, ilki seçildi ($SERI); başkasını --seri ile verin:"
        echo "$ADAY" | sed 's/^/    /'
      fi
    fi
  fi
  if [ -z "$SERI" ]; then
    eksik_ekle "ST-LINK sanal seri portu bulunamadı (/dev/cu.usbmodem*)" \
      "kartı USB ile bağlayıp açın ve yeniden deneyin; ya da kartsız çalıştırın: tools/canli.sh --sil"
  elif [ ! -e "$SERI" ]; then
    eksik_ekle "seri aygıt yok: $SERI" "kartı bağlayın ya da --seri ile doğru aygıtı verin; kartsız: tools/canli.sh --sil"
  fi
fi
if [ -n "$EKSIK" ]; then
  hata "başlatılamadı; eksikler (komutlar depo kökünden çalıştırılır):$EKSIK"
  exit 1
fi

# Godot projesi hiç içe aktarılmamışsa bir kez başsız içe aktarılır (viz/calistir.sh ile aynı; kısa iş).
if [ "$UC_B" = 1 ] && [ ! -f "$PROJE/.godot/extension_list.cfg" ]; then
  mesaj "Godot projesi ilk kez içe aktarılıyor"
  if "$GODOT" --headless --path "$PROJE" --import < /dev/null; then
    if [ ! -f "$PROJE/.godot/extension_list.cfg" ]; then
      hata "uyarı: Godot içe aktarımı eklenti listesini oluşturmadı"
    fi
  else
    hata "uyarı: Godot projesi içe aktarılamadı (çıkış kodu $?)"
  fi
fi

# ---------------------------------------------------------------------------------- geçici dosyalar
SIM_PID=""
GODOT_PID=""
GECICI=""
DURDUR=0
GUNLUK=$(mktemp "${TMPDIR:-/tmp}/ida_canli_sim.XXXXXX")
CIKTI=$(mktemp "${TMPDIR:-/tmp}/ida_canli_cikti.XXXXXX")     # sim'in standart çıktısı (açılış adresi jeton taşır; çıkışta silinir)
GODOT_GUNLUK=""
if [ "$UC_B" = 1 ]; then GODOT_GUNLUK=$(mktemp "${TMPDIR:-/tmp}/ida_canli_godot.XXXXXX"); fi

sureci_kapat() { # $1: ad, $2: pid, $3: SIGINT sonrası bekleme (0,1 s birimleri)
  local pid=$2 j=0
  if [ -z "$pid" ]; then return 0; fi
  if kill -0 "$pid" 2>/dev/null; then
    while kill -0 "$pid" 2>/dev/null && [ "$j" -lt "$3" ]; do sleep 0.1 || true; j=$((j + 1)); done
    if kill -0 "$pid" 2>/dev/null; then
      hata "$1 beklenen sürede kapanmadı; SIGTERM gönderiliyor"
      kill -TERM "$pid" 2>/dev/null || true
      j=0
      while kill -0 "$pid" 2>/dev/null && [ "$j" -lt 30 ]; do sleep 0.1 || true; j=$((j + 1)); done
      if kill -0 "$pid" 2>/dev/null; then kill -KILL "$pid" 2>/dev/null || true; fi
    fi
  fi
  wait "$pid" 2>/dev/null || true
}

temizle() {
  trap '' INT TERM HUP     # temizlik sırasındaki ikinci Ctrl-C kapanışı bölmesin (çocukları öksüz bırakırdı)
  local bekliyor=0
  if { [ -n "$SIM_PID" ] && kill -0 "$SIM_PID" 2>/dev/null; } || { [ -n "$GODOT_PID" ] && kill -0 "$GODOT_PID" 2>/dev/null; }; then
    bekliyor=1
  fi
  if [ "$bekliyor" = 1 ]; then mesaj "kapatılıyor (en çok ~15 s bekler)..."; fi
  # Önce sim'e tek SIGINT (düzgün kapanış; ikinci sinyal onu hemen sonlandırır, bu yüzden yinelenmez), sonra Godot'ya.
  if [ -n "$SIM_PID" ] && kill -0 "$SIM_PID" 2>/dev/null; then kill -INT "$SIM_PID" 2>/dev/null || true; fi
  if [ -n "$GODOT_PID" ] && kill -0 "$GODOT_PID" 2>/dev/null; then kill -INT "$GODOT_PID" 2>/dev/null || true; fi
  sureci_kapat "ida_sim" "$SIM_PID" 150
  sureci_kapat "Godot" "$GODOT_PID" 30
  SIM_PID=""
  GODOT_PID=""
  if [ -n "$GECICI" ]; then rm -f "$GECICI"; fi
  rm -f "$CIKTI"
  if [ -s "$GUNLUK" ]; then
    echo "--- ida_sim günlüğünün son satırları ($GUNLUK) ---"
    tail -n 40 "$GUNLUK" || true
  fi
  if [ -n "$GODOT_GUNLUK" ]; then
    if [ -s "$GODOT_GUNLUK" ]; then mesaj "Godot günlüğü: $GODOT_GUNLUK"; else rm -f "$GODOT_GUNLUK"; fi
  fi
}
istek_al() { DURDUR=1; }
trap temizle EXIT
trap istek_al INT TERM HUP

# Önceki çalıştırmalardan kalan (süreci ölmüş) geçici senaryo kopyaları.
for f in "$KOK"/scenarios/.canli-gecici-*.toml; do
  if [ -e "$f" ]; then
    p=${f##*-}
    p=${p%.toml}
    case "$p" in ''|*[!0-9]*) continue ;; esac
    if ! kill -0 "$p" 2>/dev/null; then rm -f "$f"; fi
  fi
done

# --kademe: görünüm kademesi senaryodan gelir (yukarıdaki başlık açıklaması).
SENARYO_SIM=$SENARYO
if [ -n "$KADEME" ]; then
  GECICI_AD=".canli-gecici-$$.toml"
  GECICI="$(dirname "$KOK/$SENARYO")/$GECICI_AD"
  SENARYO_SIM="$(dirname "$SENARYO")/$GECICI_AD"
  if ! awk -v kademe="$KADEME" -v tek="'" -v bom=$'\xef\xbb\xbf' '
    BEGIN {
      deger = "\"" kademe "\""
      satir = "gorunum = " deger
      desen = "^([ \t]*gorunum[ \t]*=[ \t]*)(\"[a-z]+\"|" tek "[a-z]+" tek ")"
    }
    {
      baslik = $0
      if (NR == 1 && index(baslik, bom) == 1) baslik = substr(baslik, length(bom) + 1)
      sub(/\r$/, "", baslik)
      if (baslik !~ /^[ \t]*#/ && (index(baslik, "\"\"\"") || index(baslik, tek tek tek))) {
        desteklenmiyor = 1
        exit 1
      }
      if (!tablo_var && !derinlik && baslik ~ /^[ \t]*kalite[ \t]*[.=]/) {
        desteklenmiyor = 1
        exit 1
      }
      if (!derinlik && baslik ~ /^[ \t]*\[/) {
        if (kalite && !gorunum_var) print satir
        tablo_var = 1
        kalite = baslik ~ /^[ \t]*\[[ \t]*kalite[ \t]*\][ \t]*(#.*)?$/
        if (kalite) kalite_var = 1
      } else if (!derinlik && kalite && baslik ~ /^[ \t]*gorunum[ \t]*=/) {
        if (!match($0, desen)) { desteklenmiyor = 1; exit 1 }
        son = substr($0, RLENGTH + 1)
        if (son !~ /^[ \t]*(#.*)?\r?$/) { desteklenmiyor = 1; exit 1 }
        on = substr($0, 1, RLENGTH)
        sub(/["\047].*$/, "", on)
        $0 = on deger son
        gorunum_var = 1
      }
      # Bir dizi içindeki köşeli parantezler tablo başlığı sayılmaz.
      gsub(/"([^"\\]|\\.)*"|\047[^\047]*\047|#.*/, "", baslik)
      derinlik += gsub(/[[{]/, "", baslik)
      derinlik -= gsub(/[]}]/, "", baslik)
      print
    }
    END {
      if (!desteklenmiyor) {
        if (!kalite_var) print "\n[kalite]\n" satir
        else if (kalite && !gorunum_var) print satir
      }
    }
  ' "$KOK/$SENARYO" > "$GECICI"; then
    hata "$SENARYO için 3B kademesi yazılamadı; kalite.gorunum değerini senaryoda belirtip --kademe olmadan çalıştırın"
    exit 1
  fi
fi

# --------------------------------------------------------------------------------------------- sim
SIM_ARGS=(--senaryo "$SENARYO_SIM" --kok "$KOK" --a3-port "$A3_PORT" --a3-kok "$KOK/web/dist" --a3-bekle --a3-surekli --gunluk 1)
if [ "$SIL" = 0 ]; then SIM_ARGS+=(--seri "$SERI"); fi
if [ "$SONAR" = 1 ]; then SIM_ARGS+=(--sonar); fi
if [ "$UC_B" = 1 ]; then SIM_ARGS+=(--a2-port "$A2_PORT"); fi
if [ -n "$KAYIT" ]; then SIM_ARGS+=(--kayit-dizini "$KAYIT"); fi
EK=()
read -r -a EK <<< "${IDA_SIM_SECENEKLER:-}" || true

if [ "$SIL" = 1 ]; then KIPYAZI="kartsız (SIL)"; else KIPYAZI="kartlı (HIL), seri aygıt $SERI"; fi
mesaj "başlatılıyor: $KIPYAZI; senaryo $SENARYO${KADEME:+; 3B kademesi $KADEME}"

# Çocuklar kendi süreç gruplarında başlar (iş denetimi yalnız başlatma anında açık): terminaldeki Ctrl-C yalnız bu
# betiğe ulaşır ve sim'e tek bir SIGINT'i betik kendisi yollar (sim'de ikinci sinyal hemen sonlandırma demektir).
set -m
"$SIM" "${SIM_ARGS[@]}" ${EK[@]+"${EK[@]}"} > "$CIKTI" 2> "$GUNLUK" < /dev/null &
SIM_PID=$!
set +m

# Hazır olma: sim'in standart çıktısındaki açılış adresi (A3-K05). Sim ölürse ya da süre dolarsa günlük gösterilir.
ADRES=""
I=0
while [ "$DURDUR" = 0 ]; do
  ADRES=$(grep -m 1 '^http://127\.0\.0\.1:[0-9]*/#erisim=' "$CIKTI" 2>/dev/null || true)
  if [ -n "$ADRES" ]; then break; fi
  if ! kill -0 "$SIM_PID" 2>/dev/null; then
    SIMKOD=0
    wait "$SIM_PID" || SIMKOD=$?
    SIM_PID=""
    hata "ida_sim açılışta sonlandı (çıkış kodu $SIMKOD); günlük aşağıda."
    exit 1
  fi
  if [ "$I" -ge 600 ]; then
    hata "ida_sim 60 s içinde panel adresini vermedi; günlük aşağıda."
    exit 1
  fi
  sleep 0.1 || true
  I=$((I + 1))
done
if [ "$DURDUR" = 1 ]; then exit 0; fi

# 3B: A2 dinleyicisi (sim A2'yi A3'ten önce açar; günlükte görülür). Açılamadıysa panelle sürülür.
UC_B_ACIK=0
if [ "$UC_B" = 1 ]; then
  I=0
  while [ "$DURDUR" = 0 ] && [ "$I" -lt 50 ]; do
    if grep -q "A2 127.0.0.1:$A2_PORT adresinde dinliyor" "$GUNLUK" 2>/dev/null; then UC_B_ACIK=1; break; fi
    if grep -Eq "A2'siz çalışılıyor|dinleyici açılmadı" "$GUNLUK" 2>/dev/null; then break; fi
    sleep 0.1 || true
    I=$((I + 1))
  done
  if [ "$DURDUR" = 1 ]; then exit 0; fi
  if [ "$UC_B_ACIK" = 0 ]; then
    hata "uyarı: sim A2 dinleyicisini açamadı; 3B pencere açılmayacak (panel çalışır). Başka bir ida_sim A2'yi tutuyor olabilir"
    hata "(A2 sahipliği kullanıcı başına tektir); neden günlükte: $GUNLUK"
  else
    set -m
    "$GODOT" --path "$PROJE" --resolution "$COZ" -- --a2-port "$A2_PORT" > "$GODOT_GUNLUK" 2>&1 < /dev/null &
    GODOT_PID=$!
    set +m
  fi
fi

if [ "$TARAYICI" = 1 ]; then
  CHROME=""
  for c in "/Applications/Google Chrome.app" "$HOME/Applications/Google Chrome.app"; do
    if [ -d "$c" ]; then CHROME=$c; break; fi
  done
  if [ -n "$CHROME" ]; then
    open -a "$CHROME" "$ADRES" || open "$ADRES" || hata "uyarı: tarayıcı açılamadı; adresi elle açın"
  else
    open "$ADRES" || hata "uyarı: tarayıcı açılamadı; adresi elle açın"
  fi
  TARAYICI_NOT=""
else
  TARAYICI_NOT="  (tarayıcı açılmadı)"
fi

echo ""
echo "  Panel : $ADRES$TARAYICI_NOT"
if [ "$UC_B_ACIK" = 1 ]; then
  echo "  3B    : pencere açıldı; panelden Başlat verince bağlanır"
elif [ "$UC_B" = 1 ]; then
  echo "  3B    : açılamadı (yukarıdaki uyarıya bakın)"
else
  echo "  3B    : kapalı (--3b-yok); panelden Başlat verince koşu başlar"
fi
echo "  Durdur: Ctrl-C"
echo ""

# --------------------------------------------------------------------------------------- izleme döngüsü
GODOT_BILDIRILDI=0
while [ "$DURDUR" = 0 ] && kill -0 "$SIM_PID" 2>/dev/null; do
  if [ -n "$GODOT_PID" ] && [ "$GODOT_BILDIRILDI" = 0 ] && ! kill -0 "$GODOT_PID" 2>/dev/null; then
    GODOT_KOD=0
    wait "$GODOT_PID" || GODOT_KOD=$?
    GODOT_PID=""
    GODOT_BILDIRILDI=1
    mesaj "3B penceresi kapandı (çıkış kodu $GODOT_KOD); sim ve panel çalışıyor, Ctrl-C ile durdurun"
  fi
  sleep 0.3 || true
done

if [ "$DURDUR" = 1 ]; then
  exit 0
fi
# Sim kendiliğinden bitti: --a3-surekli ile yalnız çökme ya da sinyal dışında beklenmez.
SIMKOD=0
wait "$SIM_PID" || SIMKOD=$?
SIM_PID=""
hata "ida_sim beklenmedik biçimde sonlandı (çıkış kodu $SIMKOD)"
exit 1
