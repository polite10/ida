/*
 * ekran.c — STM32U5A9J-DK MIPI DSI paneli (W5-kart-ekran; 01 §2.12).
 *
 * Panel başlatma komut dizisi, DSI PHY/PLL ve LTDC zamanlaması STMicroelectronics'in
 * STM32U5x9J-DK BSP dosyasından (build/referans/bsp/stm32u5x9j_discovery_lcd.c/.h) ve DSI
 * video örneğinden (build/referans/dsi-ornegi/main.c) aktarılmıştır.
 *
 *   Copyright (c) 2023 STMicroelectronics. All rights reserved.
 *   BSD 3-Clause lisansı: build/referans/bsp/LICENSE.md.
 *
 * Değişiklikler: ARGB8888/GFXMMU yerine doğrusal RGB565 çerçeve tamponu (SRAM3), HAL_Delay
 * yerine DWT tabanlı sınırlı beklemeler, DSI video paketleri ST BSP gibi RGB888, DSI saat
 * hattı ters çevirme yalnız doğrulanmamış derleme sabiti IDA_EKRAN_DSI_SAAT_TERS=1 ile
 * (varsayılan 0: ST'yi izler), kesme açılmaz.
 *
 * Bellek: SRAM3_BASE_NS (CMSIS aygıt başlığı); 480 × 480 × 2 B = 460 800 B.
 */
#include "ekran.h"

#include <string.h>

#include "bsp.h"
#include "stm32u5xx_hal.h"

/* Panel zamanlaması (ST BSP stm32u5x9j_discovery_lcd.h). */
#define PANEL_VSYNC 1u
#define PANEL_VBP 12u
#define PANEL_VFP 50u
#define PANEL_VACT 481u
#define PANEL_HSYNC 2u
#define PANEL_HBP 1u
#define PANEL_HFP 1u
#define PANEL_HACT 480u
#define PANEL_GENISLIK 480u
#define PANEL_YUKSEKLIK 480u

/* DSI saat hattının (CK_N/CK_P) yazılımla ters çevrilmesi. ST DK BSP'sinde ve ST DSI
   örneğinde bu çağrı yoktur; dayanak UM2967 s.27 notundaki tek cümledir ve kartta
   doğrulanmamıştır. Varsayılan kapalı (ST'yi izle); ekran karanlık kalırsa derleme sabiti
   `-DIDA_EKRAN_DSI_SAAT_TERS=1` ile denenir. */
#ifndef IDA_EKRAN_DSI_SAAT_TERS
#define IDA_EKRAN_DSI_SAAT_TERS 0
#endif

#define EKRAN_HATA_SYSTICK 1u
#define EKRAN_HATA_GPIO 2u
#define EKRAN_HATA_PLL3 3u
#define EKRAN_HATA_DSI 4u
#define EKRAN_HATA_DSI_VCID 5u
#define EKRAN_HATA_DSI_SWAP 6u
#define EKRAN_HATA_DSI_VIDEO 7u
#define EKRAN_HATA_DSI_PHY_KAYNAK 8u
#define EKRAN_HATA_DSI_PHY_ZAMAN 9u
#define EKRAN_HATA_DSI_ZAMAN_ASIMI 10u
#define EKRAN_HATA_DSI_AKIS 11u
#define EKRAN_HATA_LTDC 12u
#define EKRAN_HATA_LTDC_KATMAN 13u
#define EKRAN_HATA_DSI_BASLAT 14u
#define EKRAN_HATA_PANEL 15u

static DSI_HandleTypeDef dsi;
static LTDC_HandleTypeDef ltdc;

static uint16_t *const tampon = (uint16_t *)SRAM3_BASE_NS;

_Static_assert(SRAM3_SIZE >= IDA_EKRAN_TAMPON_BAYT,
               "SRAM3 çerçeve tamponunu taşımalı (CMSIS aygıt başlığı)");

static volatile bool hazir;

/* DWT tabanlı, sınırlı bekleme (SysTick durduktan sonra da kullanılabilir). */
static void bekle_us(uint32_t us)
{
    const uint32_t gerek = us * (IDA_BSP_SYSCLK_HZ / 1000000u);
    const uint32_t bas = DWT->CYCCNT;
    while ((uint32_t)(DWT->CYCCNT - bas) < gerek) {
    }
}

uint16_t *ida_ekran_tampon(void)
{
    return tampon;
}

bool ida_ekran_hazir(void)
{
    return hazir;
}

static uint32_t gpio_kur(void)
{
    __HAL_RCC_GPIOD_CLK_ENABLE();
    __HAL_RCC_GPIOI_CLK_ENABLE();
    GPIO_InitTypeDef g;
    g.Mode = GPIO_MODE_OUTPUT_PP; /* PD5: panel reset */
    g.Pull = GPIO_PULLDOWN;
    g.Speed = GPIO_SPEED_FREQ_LOW;
    g.Pin = GPIO_PIN_5;
    HAL_GPIO_Init(GPIOD, &g);
    HAL_GPIO_WritePin(GPIOD, GPIO_PIN_5, GPIO_PIN_RESET);
    g.Mode = GPIO_MODE_INPUT; /* PI6: arka ışık algılama (ST BSP) */
    g.Pull = GPIO_PULLUP;
    g.Pin = GPIO_PIN_6;
    HAL_GPIO_Init(GPIOI, &g);
    return 0u;
}

/* PLL3: HSE 16 MHz / 4 = 4 MHz, ×125 = 500 MHz VCO; P ÷8 = 62,5 MHz DSI lane byte clock,
   R ÷24 = 20,83 MHz LTDC piksel saati (ST BSP). Yalnız PLL3 ve DSI/LTDC seçicileri değişir. */
static uint32_t pll3_kur(void)
{
    RCC_PeriphCLKInitTypeDef c;
    memset(&c, 0, sizeof c);
    c.PeriphClockSelection = RCC_PERIPHCLK_LTDC | RCC_PERIPHCLK_DSI;
    c.DsiClockSelection = RCC_DSICLKSOURCE_PLL3;
    c.LtdcClockSelection = RCC_LTDCCLKSOURCE_PLL3;
    c.PLL3.PLL3Source = RCC_PLLSOURCE_HSE;
    c.PLL3.PLL3M = 4u;
    c.PLL3.PLL3N = 125u;
    c.PLL3.PLL3P = 8u;
    c.PLL3.PLL3Q = 8u;
    c.PLL3.PLL3R = 24u;
    c.PLL3.PLL3RGE = RCC_PLLVCIRANGE_1;
    c.PLL3.PLL3FRACN = 0u;
    c.PLL3.PLL3ClockOut = RCC_PLL3_DIVR | RCC_PLL3_DIVP;
    if (HAL_RCCEx_PeriphCLKConfig(&c) != HAL_OK) {
        return EKRAN_HATA_PLL3;
    }
    return 0u;
}

static uint32_t dsi_kur(void)
{
    __HAL_RCC_DSI_CLK_ENABLE();
    dsi.Instance = DSI;
    dsi.Init.AutomaticClockLaneControl = DSI_AUTO_CLK_LANE_CTRL_DISABLE;
    dsi.Init.TXEscapeCkdiv = 4u;
    dsi.Init.NumberOfLanes = DSI_TWO_DATA_LANES;
    dsi.Init.PHYFrequencyRange = DSI_DPHY_FRANGE_450MHZ_510MHZ;
    dsi.Init.PHYLowPowerOffset = PHY_LP_OFFSSET_0_CLKP;

    DSI_PLLInitTypeDef pll;
    memset(&pll, 0, sizeof pll);
    pll.PLLNDIV = 125u;
    pll.PLLIDF = DSI_PLL_IN_DIV4;
    pll.PLLODF = DSI_PLL_OUT_DIV2;
    pll.PLLVCORange = DSI_DPHY_VCO_FRANGE_800MHZ_1GHZ;
    pll.PLLChargePump = DSI_PLL_CHARGE_PUMP_2000HZ_4400HZ;
    pll.PLLTuning = DSI_PLL_LOOP_FILTER_2000HZ_4400HZ;
    if (HAL_DSI_Init(&dsi, &pll) != HAL_OK) {
        return EKRAN_HATA_DSI;
    }
    if (HAL_DSI_SetGenericVCID(&dsi, 0u) != HAL_OK) {
        return EKRAN_HATA_DSI_VCID;
    }
#if IDA_EKRAN_DSI_SAAT_TERS
    /* UM2967 s.27 notu; ST BSP'de ve DSI örneğinde yok, kartta doğrulanmadı (bkz. başlık). */
    if (HAL_DSI_SetLanePinsConfiguration(&dsi, DSI_SWAP_LANE_PINS, DSI_CLK_LANE, ENABLE) !=
        HAL_OK) {
        return EKRAN_HATA_DSI_SWAP;
    }
#endif

    DSI_VidCfgTypeDef v;
    memset(&v, 0, sizeof v);
    v.VirtualChannelID = 0u;
    v.HSPolarity = DSI_HSYNC_ACTIVE_HIGH;
    v.VSPolarity = DSI_VSYNC_ACTIVE_HIGH;
    v.DEPolarity = DSI_DATA_ENABLE_ACTIVE_HIGH;
    /* DSI video paketleri ST DK BSP'sindeki gibi RGB888'dir; DSI hostu LTDC'nin 24 bit RGB
       çıkışını paketler. Çerçeve tamponu ve LTDC katmanı RGB565 kalır (katman biçimi bellek
       okumasını belirler, DSI paket biçimini değil). */
    v.ColorCoding = DSI_RGB888;
    v.Mode = DSI_VID_MODE_BURST;
    v.PacketSize = PANEL_GENISLIK;
    v.NullPacketSize = 0xFFFu;
    v.HorizontalSyncActive = PANEL_HSYNC * 3u;
    v.HorizontalBackPorch = PANEL_HBP * 3u;
    v.HorizontalLine = (PANEL_HACT + PANEL_HSYNC + PANEL_HBP + PANEL_HFP) * 3u;
    v.VerticalSyncActive = PANEL_VSYNC;
    v.VerticalBackPorch = PANEL_VBP;
    v.VerticalFrontPorch = PANEL_VFP;
    v.VerticalActive = PANEL_VACT;
    v.LPCommandEnable = DSI_LP_COMMAND_ENABLE;
    v.LPLargestPacketSize = 64u;
    v.LPHorizontalFrontPorchEnable = DSI_LP_HFP_ENABLE;
    v.LPHorizontalBackPorchEnable = DSI_LP_HBP_ENABLE;
    v.LPVerticalActiveEnable = DSI_LP_VACT_ENABLE;
    v.LPVerticalFrontPorchEnable = DSI_LP_VFP_ENABLE;
    v.LPVerticalBackPorchEnable = DSI_LP_VBP_ENABLE;
    v.LPVerticalSyncActiveEnable = DSI_LP_VSYNC_ENABLE;
    v.FrameBTAAcknowledgeEnable = DSI_FBTAA_ENABLE;
    v.LooselyPacked = DSI_LOOSELY_PACKED_DISABLE;
    if (HAL_DSI_ConfigVideoMode(&dsi, &v) != HAL_OK) {
        return EKRAN_HATA_DSI_VIDEO;
    }

    /* DSI saat kaynağı DSI PHY PLL'e geçer (ST BSP LCD_Set_Default_Clock). */
    RCC_PeriphCLKInitTypeDef c;
    memset(&c, 0, sizeof c);
    c.PeriphClockSelection = RCC_PERIPHCLK_DSI;
    c.DsiClockSelection = RCC_DSICLKSOURCE_DSIPHY;
    if (HAL_RCCEx_PeriphCLKConfig(&c) != HAL_OK) {
        return EKRAN_HATA_DSI_PHY_KAYNAK;
    }
    bekle_us(11000u); /* ST BSP: 11 ms */
    HAL_GPIO_WritePin(GPIOD, GPIO_PIN_5, GPIO_PIN_SET);
    bekle_us(150000u); /* ST BSP: 150 ms */

    /* PHY zamanlayıcıları, ana makine zaman aşımı ve BTA akış denetimi; DSI hostu, LTDC'den
       önce etkinleştirilir (ST BSP sırası). */
    DSI_PHY_TimerTypeDef phy;
    memset(&phy, 0, sizeof phy);
    phy.ClockLaneHS2LPTime = 11u;
    phy.ClockLaneLP2HSTime = 40u;
    phy.DataLaneHS2LPTime = 12u;
    phy.DataLaneLP2HSTime = 23u;
    phy.DataLaneMaxReadTime = 0u;
    phy.StopWaitTime = 7u;
    if (HAL_DSI_ConfigPhyTimer(&dsi, &phy) != HAL_OK) {
        return EKRAN_HATA_DSI_PHY_ZAMAN;
    }

    DSI_HOST_TimeoutTypeDef ht;
    memset(&ht, 0, sizeof ht);
    ht.TimeoutCkdiv = 1u;
    ht.HighSpeedWritePrespMode = DSI_HS_PM_DISABLE;
    if (HAL_DSI_ConfigHostTimeouts(&dsi, &ht) != HAL_OK) {
        return EKRAN_HATA_DSI_ZAMAN_ASIMI;
    }
    if (HAL_DSI_ConfigFlowControl(&dsi, DSI_FLOW_CONTROL_BTA) != HAL_OK) {
        return EKRAN_HATA_DSI_AKIS;
    }
    __HAL_DSI_ENABLE(&dsi);

    return 0u;
}

static uint32_t ltdc_kur(void)
{
    __HAL_RCC_LTDC_CLK_ENABLE();
    ltdc.Instance = LTDC;
    ltdc.Init.HSPolarity = LTDC_HSPOLARITY_AL;
    ltdc.Init.VSPolarity = LTDC_VSPOLARITY_AL;
    ltdc.Init.DEPolarity = LTDC_DEPOLARITY_AL;
    ltdc.Init.PCPolarity = LTDC_PCPOLARITY_IPC;
    ltdc.Init.HorizontalSync = PANEL_HSYNC - 1u;
    ltdc.Init.VerticalSync = PANEL_VSYNC - 1u;
    ltdc.Init.AccumulatedHBP = PANEL_HSYNC + PANEL_HBP - 1u;
    ltdc.Init.AccumulatedVBP = PANEL_VSYNC + PANEL_VBP - 1u;
    ltdc.Init.AccumulatedActiveW = PANEL_HSYNC + PANEL_HBP + PANEL_HACT - 1u;
    ltdc.Init.AccumulatedActiveH = PANEL_VSYNC + PANEL_VBP + PANEL_VACT - 1u;
    ltdc.Init.TotalWidth = PANEL_HSYNC + PANEL_HBP + PANEL_HFP + PANEL_HACT - 1u;
    ltdc.Init.TotalHeigh = PANEL_VSYNC + PANEL_VBP + PANEL_VFP + PANEL_VACT - 1u;
    ltdc.Init.Backcolor.Red = 0u;
    ltdc.Init.Backcolor.Green = 0u;
    ltdc.Init.Backcolor.Blue = 0u;
    ltdc.Init.Backcolor.Reserved = 0xFFu;
    if (HAL_LTDC_Init(&ltdc) != HAL_OK) {
        return EKRAN_HATA_LTDC;
    }

    LTDC_LayerCfgTypeDef kat;
    memset(&kat, 0, sizeof kat);
    /* ST BSP: pencere 1..481, görüntü 480 satır (panel ilk satırı atlanır). */
    kat.WindowX0 = 0u;
    kat.WindowX1 = PANEL_GENISLIK;
    kat.WindowY0 = 1u;
    kat.WindowY1 = PANEL_YUKSEKLIK + 1u;
    kat.PixelFormat = LTDC_PIXEL_FORMAT_RGB565;
    kat.Alpha = 0xFFu;
    kat.Alpha0 = 0u;
    kat.BlendingFactor1 = LTDC_BLENDING_FACTOR1_PAxCA;
    kat.BlendingFactor2 = LTDC_BLENDING_FACTOR2_PAxCA;
    kat.FBStartAdress = (uint32_t)(uintptr_t)tampon;
    kat.ImageWidth = PANEL_GENISLIK;
    kat.ImageHeight = PANEL_YUKSEKLIK;
    kat.Backcolor.Red = 0u;
    kat.Backcolor.Green = 0u;
    kat.Backcolor.Blue = 0u;
    kat.Backcolor.Reserved = 0xFFu;
    if (HAL_LTDC_ConfigLayer(&ltdc, &kat, 0u) != HAL_OK) {
        return EKRAN_HATA_LTDC_KATMAN;
    }
    return 0u;
}

/* ST BSP panel başlatma dizisi (LCD_Init; kaynak ve lisans dosya başında). */
static uint32_t panel_kur(void)
{
    if (HAL_DSI_Start(&dsi) != HAL_OK) {
        return EKRAN_HATA_DSI_BASLAT;
    }

    uint8_t p1[3] = {0xFFu, 0x83u, 0x79u};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 3u, 0xB9u, p1) != HAL_OK) {
        return EKRAN_HATA_PANEL + 1u;
    }
    uint8_t p2[16] = {0x44u, 0x1Cu, 0x1Cu, 0x37u, 0x57u, 0x90u, 0xD0u, 0xE2u,
                      0x58u, 0x80u, 0x38u, 0x38u, 0xF8u, 0x33u, 0x34u, 0x42u};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 16u, 0xB1u, p2) != HAL_OK) {
        return EKRAN_HATA_PANEL + 2u;
    }
    uint8_t p3[9] = {0x80u, 0x14u, 0x0Cu, 0x30u, 0x20u, 0x50u, 0x11u, 0x42u, 0x1Du};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 9u, 0xB2u, p3) != HAL_OK) {
        return EKRAN_HATA_PANEL + 3u;
    }
    uint8_t p4[10] = {0x01u, 0xAAu, 0x01u, 0xAFu, 0x01u, 0xAFu,
                      0x10u, 0xEAu, 0x1Cu, 0xEAu};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 10u, 0xB4u, p4) != HAL_OK) {
        return EKRAN_HATA_PANEL + 4u;
    }
    uint8_t p5[4] = {0x00u, 0x00u, 0x00u, 0xC0u};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 4u, 0xC7u, p5) != HAL_OK) {
        return EKRAN_HATA_PANEL + 5u;
    }
    if (HAL_DSI_ShortWrite(&dsi, 0u, DSI_DCS_SHORT_PKT_WRITE_P1, 0xCCu, 0x02u) != HAL_OK) {
        return EKRAN_HATA_PANEL + 6u;
    }
    if (HAL_DSI_ShortWrite(&dsi, 0u, DSI_DCS_SHORT_PKT_WRITE_P1, 0xD2u, 0x77u) != HAL_OK) {
        return EKRAN_HATA_PANEL + 7u;
    }
    uint8_t p6[37] = {0x00u, 0x07u, 0x00u, 0x00u, 0x00u, 0x08u, 0x08u, 0x32u, 0x10u, 0x01u,
                      0x00u, 0x01u, 0x03u, 0x72u, 0x03u, 0x72u, 0x00u, 0x08u, 0x00u, 0x08u,
                      0x33u, 0x33u, 0x05u, 0x05u, 0x37u, 0x05u, 0x05u, 0x37u, 0x0Au, 0x00u,
                      0x00u, 0x00u, 0x0Au, 0x00u, 0x01u, 0x00u, 0x0Eu};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 37u, 0xD3u, p6) != HAL_OK) {
        return EKRAN_HATA_PANEL + 8u;
    }
    uint8_t p7[34] = {0x18u, 0x18u, 0x18u, 0x18u, 0x18u, 0x18u, 0x18u, 0x18u, 0x19u, 0x19u,
                      0x18u, 0x18u, 0x18u, 0x18u, 0x19u, 0x19u, 0x01u, 0x00u, 0x03u, 0x02u,
                      0x05u, 0x04u, 0x07u, 0x06u, 0x23u, 0x22u, 0x21u, 0x20u, 0x18u, 0x18u,
                      0x18u, 0x18u, 0x00u, 0x00u};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 34u, 0xD5u, p7) != HAL_OK) {
        return EKRAN_HATA_PANEL + 9u;
    }
    /* ST BSP bu dizide 35 bayt gönderir; ilk 32 bayt aşağıdadır, kalanı sıfırdır. */
    uint8_t p8[35] = {0x18u, 0x18u, 0x18u, 0x18u, 0x18u, 0x18u, 0x18u, 0x18u, 0x19u, 0x19u,
                      0x18u, 0x18u, 0x19u, 0x19u, 0x18u, 0x18u, 0x06u, 0x07u, 0x04u, 0x05u,
                      0x02u, 0x03u, 0x00u, 0x01u, 0x20u, 0x21u, 0x22u, 0x23u, 0x18u, 0x18u,
                      0x18u, 0x18u};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 35u, 0xD6u, p8) != HAL_OK) {
        return EKRAN_HATA_PANEL + 10u;
    }
    uint8_t p9[42] = {0x00u, 0x16u, 0x1Bu, 0x30u, 0x36u, 0x3Fu, 0x24u, 0x40u, 0x09u, 0x0Du,
                      0x0Fu, 0x18u, 0x0Eu, 0x11u, 0x12u, 0x11u, 0x14u, 0x07u, 0x12u, 0x13u,
                      0x18u, 0x00u, 0x17u, 0x1Cu, 0x30u, 0x36u, 0x3Fu, 0x24u, 0x40u, 0x09u,
                      0x0Cu, 0x0Fu, 0x18u, 0x0Eu, 0x11u, 0x14u, 0x11u, 0x12u, 0x07u, 0x12u,
                      0x14u, 0x18u};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 42u, 0xE0u, p9) != HAL_OK) {
        return EKRAN_HATA_PANEL + 11u;
    }
    uint8_t p10[3] = {0x2Cu, 0x2Cu, 0x00u};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 3u, 0xB6u, p10) != HAL_OK) {
        return EKRAN_HATA_PANEL + 12u;
    }
    if (HAL_DSI_ShortWrite(&dsi, 0u, DSI_DCS_SHORT_PKT_WRITE_P1, 0xBDu, 0x00u) != HAL_OK) {
        return EKRAN_HATA_PANEL + 13u;
    }
    uint8_t p11[42] = {0x01u, 0x00u, 0x07u, 0x0Fu, 0x16u, 0x1Fu, 0x27u, 0x30u, 0x38u, 0x40u,
                       0x47u, 0x4Eu, 0x56u, 0x5Du, 0x65u, 0x6Du, 0x74u, 0x7Du, 0x84u, 0x8Au,
                       0x90u, 0x99u, 0xA1u, 0xA9u, 0xB0u, 0xB6u, 0xBDu, 0xC4u, 0xCDu, 0xD4u,
                       0xDDu, 0xE5u, 0xECu, 0xF3u, 0x36u, 0x07u, 0x1Cu, 0xC0u, 0x1Bu, 0x01u,
                       0xF1u, 0x34u};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 42u, 0xC1u, p11) != HAL_OK) {
        return EKRAN_HATA_PANEL + 14u;
    }
    if (HAL_DSI_ShortWrite(&dsi, 0u, DSI_DCS_SHORT_PKT_WRITE_P1, 0xBDu, 0x01u) != HAL_OK) {
        return EKRAN_HATA_PANEL + 15u;
    }
    uint8_t p12[42] = {0x00u, 0x08u, 0x0Fu, 0x16u, 0x1Fu, 0x28u, 0x31u, 0x39u, 0x41u, 0x48u,
                       0x51u, 0x59u, 0x60u, 0x68u, 0x70u, 0x78u, 0x7Fu, 0x87u, 0x8Du, 0x94u,
                       0x9Cu, 0xA3u, 0xABu, 0xB3u, 0xB9u, 0xC1u, 0xC8u, 0xD0u, 0xD8u, 0xE0u,
                       0xE8u, 0xEEu, 0xF5u, 0x3Bu, 0x1Au, 0xB6u, 0xA0u, 0x07u, 0x45u, 0xC5u,
                       0x37u, 0x00u};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 42u, 0xC1u, p12) != HAL_OK) {
        return EKRAN_HATA_PANEL + 16u;
    }
    if (HAL_DSI_ShortWrite(&dsi, 0u, DSI_DCS_SHORT_PKT_WRITE_P1, 0xBDu, 0x02u) != HAL_OK) {
        return EKRAN_HATA_PANEL + 17u;
    }
    uint8_t p13[42] = {0x00u, 0x09u, 0x0Fu, 0x18u, 0x21u, 0x2Au, 0x34u, 0x3Cu, 0x45u, 0x4Cu,
                       0x56u, 0x5Eu, 0x66u, 0x6Eu, 0x76u, 0x7Eu, 0x87u, 0x8Eu, 0x95u, 0x9Du,
                       0xA6u, 0xAFu, 0xB7u, 0xBDu, 0xC5u, 0xCEu, 0xD5u, 0xDFu, 0xE7u, 0xEEu,
                       0xF4u, 0xFAu, 0xFFu, 0x0Cu, 0x31u, 0x83u, 0x3Cu, 0x5Bu, 0x56u, 0x1Eu,
                       0x5Au, 0xFFu};
    if (HAL_DSI_LongWrite(&dsi, 0u, DSI_DCS_LONG_PKT_WRITE, 42u, 0xC1u, p13) != HAL_OK) {
        return EKRAN_HATA_PANEL + 18u;
    }
    if (HAL_DSI_ShortWrite(&dsi, 0u, DSI_DCS_SHORT_PKT_WRITE_P1, 0xBDu, 0x00u) != HAL_OK) {
        return EKRAN_HATA_PANEL + 19u;
    }
    if (HAL_DSI_ShortWrite(&dsi, 0u, DSI_DCS_SHORT_PKT_WRITE_P0, 0x11u, 0x00u) != HAL_OK) {
        return EKRAN_HATA_PANEL + 20u;
    }
    bekle_us(120000u); /* uyku çıkışı: ST BSP 120 ms */
    if (HAL_DSI_ShortWrite(&dsi, 0u, DSI_DCS_SHORT_PKT_WRITE_P0, 0x29u, 0x00u) != HAL_OK) {
        return EKRAN_HATA_PANEL + 21u;
    }
    bekle_us(120000u); /* görüntü açık: ST BSP 120 ms */
    return 0u;
}

/* Başarısız başlatmada ekran donanımını kapatır: kart ekransız, bugünkü davranışıyla
   çalışır; LTDC/DSI AHB yükü ve saatleri kalmaz. */
static uint32_t ekran_hata(uint32_t kod)
{
    if (ltdc.Instance != NULL) {
        __HAL_LTDC_DISABLE(&ltdc);
    }
    if (dsi.Instance != NULL) {
        __HAL_DSI_WRAPPER_DISABLE(&dsi);
    }
    __HAL_RCC_LTDC_CLK_DISABLE();
    __HAL_RCC_DSI_CLK_DISABLE();
    __HAL_RCC_SRAM3_CLK_DISABLE();
    hazir = false;
    return kod;
}

uint32_t ida_ekran_baslat(void)
{
    hazir = false;
    if ((SysTick->CTRL & SysTick_CTRL_ENABLE_Msk) == 0u) {
        /* HAL'in zaman aşımı kaynağı yok: panel komutları süresiz bekleyebilir. */
        return EKRAN_HATA_SYSTICK;
    }
    /* SRAM3 çevre saati ve bellek erişimi. */
    __HAL_RCC_SRAM3_CLK_ENABLE();

    uint32_t s = gpio_kur();
    if (s != 0u) {
        return ekran_hata(s);
    }
    s = pll3_kur();
    if (s != 0u) {
        return ekran_hata(s);
    }
    s = dsi_kur();
    if (s != 0u) {
        return ekran_hata(s);
    }
    s = ltdc_kur();
    if (s != 0u) {
        return ekran_hata(s);
    }
    s = panel_kur();
    if (s != 0u) {
        return ekran_hata(s);
    }
    hazir = true;
    return 0u;
}
