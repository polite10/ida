/*
 * ekran.h — STM32U5A9J-DK MIPI DSI paneli ve çerçeve tamponu (W5-kart-ekran; 01 §2.12).
 *
 * Yalnız gösterim: bu modül karta, çekirdeğe ya da simülatöre çıktı vermez; `ida_link`
 * gönderim işlevi çağırmaz. Dokunmatik sürülmez.
 *
 * Çerçeve tamponu doğrusal 480 × 480 RGB565'tir (460 800 B) ve SRAM3'ün başındadır; adres ve
 * boy SRAM3_BASE_NS/SRAM3_SIZE (CMSIS aygıt başlığı) ile denetlenir. GFXMMU kullanılmaz.
 *
 * `ida_ekran_baslat` ana döngüden ÖNCE, saat ve DWT hazırken çağrılır; bütün beklemeleri DWT
 * tabanlıdır ve toplamı 800 ms'yi geçmez. Başarısızlıkta kart ekransız, bugünkü davranışıyla
 * çalışmayı sürdürür; hata kodu ölçüm değişkeninde tutulur.
 */
#ifndef IDA_FW_EKRAN_H
#define IDA_FW_EKRAN_H

#include <stdbool.h>
#include <stdint.h>

#define IDA_EKRAN_PANEL_GENISLIK  480u
#define IDA_EKRAN_PANEL_YUKSEKLIK 480u
#define IDA_EKRAN_TAMPON_BAYT \
    (IDA_EKRAN_PANEL_GENISLIK * IDA_EKRAN_PANEL_YUKSEKLIK * 2u)

/* Çerçeve tamponu (SRAM3 başı); panel başlatılmadıysa da yazılabilir. */
uint16_t *ida_ekran_tampon(void);

/* 0: başarılı; değilse başarısız adım kodu (ölçüm değişkenine yazılır). */
uint32_t ida_ekran_baslat(void);

/* Panel başlatıldı ve video akışı sürüyor. */
bool ida_ekran_hazir(void);

#endif /* IDA_FW_EKRAN_H */
