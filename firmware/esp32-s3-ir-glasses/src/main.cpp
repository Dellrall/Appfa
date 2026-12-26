/**
 * Appfa Open-Source ESP32-S3 Near-Infrared (940nm) Smart Glasses Firmware
 *
 * Implements APPFA_BLE_PROTOCOL from @appfa/core:
 * - Service UUID:   7a9e4100-5b8d-4f6a-9c21-1f8e2a3b0001
 * - HUD RX UUID:    7a9e4101-5b8d-4f6a-9c21-1f8e2a3b0001 (receives HUD cue & capture commands)
 * - Telemetry UUID: 7a9e4103-5b8d-4f6a-9c21-1f8e2a3b0001 (notifies battery, IR status, capture ack)
 *
 * Hardware target: Seeed XIAO ESP32S3 Sense (with NoIR OV2640 camera) + 940nm IR LED + I2C micro-OLED
 */

#include <Arduino.h>
#include <Wire.h>
#include <NimBLEDevice.h>
#include <ArduinoJson.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

static constexpr char SERVICE_UUID[]      = "7a9e4100-5b8d-4f6a-9c21-1f8e2a3b0001";
static constexpr char HUD_CHAR_UUID[]     = "7a9e4101-5b8d-4f6a-9c21-1f8e2a3b0001";
static constexpr char TELEMETRY_UUID[]    = "7a9e4103-5b8d-4f6a-9c21-1f8e2a3b0001";

static constexpr int IR_LED_PIN = D0;         // Drives 940nm IR illuminator MOSFET
static constexpr int SCREEN_WIDTH = 128;
static constexpr int SCREEN_HEIGHT = 64;
static constexpr uint8_t OLED_ADDR = 0x3C;

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);
NimBLECharacteristic* telemetryChar = nullptr;

unsigned long hudClearAtMs = 0;
bool hudVisible = false;

void clearHudDisplay() {
  display.clearDisplay();
  display.display();
  hudVisible = false;
}

void renderHudCue(const char* primaryLine, const char* secondaryLine, const char* mnemonicLine, uint32_t durationMs) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextWrap(true);

  display.setTextSize(1);
  display.setCursor(0, 0);
  display.println(F("APPFA HUD"));

  display.setCursor(0, 14);
  display.setTextSize(1);
  display.println(primaryLine);

  display.setCursor(0, 30);
  display.println(secondaryLine);

  if (mnemonicLine && strlen(mnemonicLine) > 0) {
    display.setCursor(0, 48);
    display.print(F("Hook: "));
    display.println(mnemonicLine);
  }

  display.display();
  hudVisible = true;
  hudClearAtMs = millis() + (durationMs > 0 ? durationMs : 5500);
}

void triggerIrCapture(bool useIrIlluminator) {
  if (useIrIlluminator) {
    digitalWrite(IR_LED_PIN, HIGH);
    delay(45); // Brief 940nm NIR flash synchronized with NoIR sensor exposure
  }

  // Note: Hook esp_camera_fb_get() here when streaming JPEG/NIR frames over BLE/Wi-Fi Direct
  Serial.printf("[appfa-ir] Captured frame (940nm IR LED: %s)\n", useIrIlluminator ? "ON" : "OFF");

  if (useIrIlluminator) {
    digitalWrite(IR_LED_PIN, LOW);
  }

  if (telemetryChar) {
    JsonDocument resp;
    resp["v"] = 1;
    resp["t"] = "capture_ack";
    resp["ir"] = useIrIlluminator;
    resp["ts"] = millis();
    String encoded;
    serializeJson(resp, encoded);
    telemetryChar->setValue(encoded.c_str());
    telemetryChar->notify();
  }
}

class AppfaHudCallback : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* pCharacteristic) override {
    std::string raw = pCharacteristic->getValue();
    if (raw.empty()) return;

    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, raw);
    if (err) {
      Serial.printf("[appfa-ir] Invalid JSON payload: %s\n", err.c_str());
      return;
    }

    const char* type = doc["t"] | "";
    if (strcmp(type, "hud") == 0) {
      const char* primary = doc["p"] | "Unknown";
      const char* secondary = doc["s"] | "";
      const char* mnemonic = doc["m"] | "";
      uint32_t duration = doc["d"] | 6000;
      renderHudCue(primary, secondary, mnemonic, duration);
      Serial.printf("[appfa-ir] HUD -> %s | %s\n", primary, secondary);
    } else if (strcmp(type, "clear") == 0) {
      clearHudDisplay();
    } else if (strcmp(type, "capture") == 0) {
      bool useIr = doc["ir"] | true;
      triggerIrCapture(useIr);
    }
  }
};

void setup() {
  Serial.begin(115200);
  pinMode(IR_LED_PIN, OUTPUT);
  digitalWrite(IR_LED_PIN, LOW);

  Wire.begin();
  if (display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 20);
    display.println(F("Appfa IR Glasses"));
    display.println(F("Waiting for BLE..."));
    display.display();
  }

  NimBLEDevice::init("Appfa-IR-Glasses");
  NimBLEDevice::setMTU(247);

  NimBLEServer* server = NimBLEDevice::createServer();
  NimBLEService* service = server->createService(SERVICE_UUID);

  NimBLECharacteristic* hudChar = service->createCharacteristic(
    HUD_CHAR_UUID,
    NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR
  );
  hudChar->setCallbacks(new AppfaHudCallback());

  telemetryChar = service->createCharacteristic(
    TELEMETRY_UUID,
    NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY
  );

  service->start();

  NimBLEAdvertising* advertising = NimBLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  advertising->start();

  Serial.println("[appfa-ir] BLE advertising started as Appfa-IR-Glasses");
}

void loop() {
  if (hudVisible && millis() >= hudClearAtMs) {
    clearHudDisplay();
  }
  delay(50);
}
