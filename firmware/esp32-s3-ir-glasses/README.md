# Appfa ESP32-S3 Near-Infrared (940nm) Smart Glasses Prototype

Open-source wearable prototype firmware implementing `APPFA_BLE_PROTOCOL` from `@appfa/core`, compatible with both **Appfa Web (Web Bluetooth)** and **Appfa Mobile (React Native BLE)**.

## Low-Cost Prototype BOM (~$25–$35)

- **MCU + Camera**: Seeed Studio XIAO ESP32S3 Sense (replace OV2640 lens filter with an IR-pass / NoIR lens for 940nm night vision)
- **IR Illuminator**: 940nm near-infrared LED + logic-level N-MOSFET wired to `D0` (invisible to the human eye, lights up faces in dim bars/events)
- **Micro-OLED HUD**: 0.49" or 0.96" I2C SSD1306 OLED (`SDA`/`SCL`) + compact beam-splitter / prism clip
- **Battery**: 150–300 mAh LiPo cell

## Build & Flash (PlatformIO)

```bash
cd firmware/esp32-s3-ir-glasses
pio run -t upload
pio device monitor
```

Once flashed, open **Appfa Web** or **Appfa Mobile → Glasses**, select **Appfa ESP32-S3 IR Glasses**, and tap **Pair BLE** to stream real-time name & context HUD reminders directly to the micro-OLED.
