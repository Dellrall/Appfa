<div align="center">

# 🧠 Appfa
### Your Local-First Facial Memory Second Brain

*Remember the face. Never blank on the name again.*

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React_PWA-19-61DAFB?style=for-the-badge&logo=react&logoColor=0b0e14)](apps/web)
[![Expo](https://img.shields.io/badge/React_Native-Expo_58-000020?style=for-the-badge&logo=expo&logoColor=white)](apps/mobile)
[![ARKit](https://img.shields.io/badge/iOS-TrueDepth_%26_LiDAR-10B981?style=for-the-badge&logo=apple&logoColor=white)](apps/mobile/modules/appfa-truedepth)
[![ESP32-S3](https://img.shields.io/badge/Firmware-ESP32--S3_940nm_IR-8B5CF6?style=for-the-badge&logo=espressif&logoColor=white)](firmware/esp32-s3-ir-glasses)
[![Privacy](https://img.shields.io/badge/Privacy-100%25_On--Device-059669?style=for-the-badge&logo=shield&logoColor=white)](#privacy--local-first-guarantee)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg?style=for-the-badge)](LICENSE)

<br />

```text
┌──────────────────────────────────────────────────────────┐
│  AR WAVEGUIDE HUD · ON-DEVICE                94% MATCH   │
│                                                          │
│  Maya Lin (MY-uh)                                        │
│  Hardware Meetup @ Makerspace · Product Designer         │
│  Hook: Round titanium glasses, dimples                   │
└──────────────────────────────────────────────────────────┘
```

</div>

---

## ✨ Why Appfa?

Plenty of people have **sharp visual memory for faces**—recognizing someone instantly—while drawing a complete blank on their name, how they met, or what they talked about last time.

**Appfa** is a private, **100% on-device second brain** built to close that gap across your phone, browser, and paired **smart glasses**:

- 🔍 **Instant On-Device Face Recall** — Point your camera or upload a photo to match locally against your private vault using 128D RGB ResNet embeddings and/or 54D 3D TrueDepth/LiDAR geometry.
- 👓 **Smart Glasses HUD & Discreet Whisper** — Beams compact name & meeting-context cues directly to micro-OLED waveguide glasses (**Even Realities G1**, **Brilliant Labs Frame**, or our open-source **ESP32-S3 940nm IR** prototype) with optional subtle audio whisper.
- 🧩 **Memory Hooks & People Vault** — Store phonetic pronunciation hints, visual mnemonics (*"round titanium glasses"*), relationship roles, tags, notes, and multi-angle biometric samples.
- 📍 **Events & Places Timeline** — Anchor every face to *where* and *when* you met so last-seen context surfaces automatically next time.
- 🃏 **Spaced-Repetition Trainer (SM-2)** — Drill faces → names with progressive hints (*Visual Hook → Where We Met → Answer*) and pre-event warmups so you actually remember them naturally over time.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
  subgraph Capture["1. Multi-Modal Capture"]
    RGB["Phone / Web RGB Camera\n(128D ResNet FaceAPI)"]
    TD["iOS ARKit TrueDepth & LiDAR\n(1,220-Vertex 3D Mesh -> 54D)"]
    IR["ESP32-S3 940nm NIR / Frame Cam\n(Low-Light Wearable Capture)"]
  end

  subgraph Core["2. @appfa/core (100% Local Second Brain)"]
    Match["Multi-Modal Vector Matcher\nRGB + 3D Depth + IR Fusion"]
    Vault["Local Vault\nIndexedDB (Web) / SQLite (Mobile)"]
    SRS["SM-2 Spaced Repetition\nFace -> Name Trainer"]
    Codec["BLE Protocol Codecs\nG1 (0x4E) · Frame (Lua) · ESP32 JSON"]
  end

  subgraph Recall["3. Private Recall & Wearable Output"]
    HUD["Smart Glasses Waveguide HUD\n(32-char compact lens cards)"]
    Audio["Discreet Audio Whisper\n(Web Speech / Expo Speech)"]
    UI["Mobile & PWA App\nVault · Events · Flashcards"]
  end

  RGB --> Match
  TD --> Match
  IR --> Match
  Vault <--> Match
  Vault <--> SRS
  Match --> Codec
  Codec --> HUD
  Match --> Audio
  SRS --> UI
  Vault --> UI
```

---

## 👓 Supported Smart Glasses & Sensor Hardware

| Hardware / Sensor | Modality | Transport / Protocol | Capabilities |
| :--- | :--- | :--- | :--- |
| **Web / Phone RGB Camera** | `rgb-128d` | On-device WebGL / Camera | Works today offline (`tinyFaceDetector` + `faceLandmark68TinyNet` + `faceRecognitionNet`, 6.5 MB local models) |
| **iPhone TrueDepth (Front)** | `depth-3d-mesh` | Native Swift `ARKit` (`ARFaceAnchor`) | Scale- & rotation-invariant 54D geometry vector from 1,220-vertex 3D mesh (0.25m–0.6m, works in low light) |
| **iPhone Pro LiDAR (Rear)** | `depth-3d-mesh` | Native Swift `ARKit` (`sceneDepth`) | Distance & depth normalization at conversational range (0.5m–5m) |
| **Even Realities G1** | HUD Output | BLE Nordic UART (`6e400001-...`) | `0x4E` text-display packet framing & MTU chunking for green micro-OLED lenses |
| **Brilliant Labs Frame** | HUD + Camera | BLE Lua REPL (`7a230001-...`) | Escaped `frame.display.text` HUD scripts + `frame.camera.capture` triggers |
| **Appfa ESP32-S3 IR Glasses** | `ir-nir-128d` + HUD | Custom BLE GATT (`7a9e4100-...`) | ~$25 DIY prototype: XIAO ESP32S3 Sense + 940nm NIR LED + SSD1306 micro-OLED |

> 📖 See [docs/hardware-ir-wearables.md](docs/hardware-ir-wearables.md) for a detailed breakdown of iOS Face ID vs. TrueDepth/LiDAR permissions and near-infrared smart glasses optics.

---

## 📂 Monorepo Structure

```text
Appfa/
├── packages/
│   └── core/                          # Zero-DOM TypeScript brain shared across all platforms
│       ├── src/
│       │   ├── matcher.ts             # Multi-modal biometric vector matcher & sensor fusion
│       │   ├── depth3d.ts             # 54D scale/rotation-invariant 3D face mesh encoder
│       │   ├── glassesDrivers.ts      # BLE protocol drivers (Even G1, Frame, ESP32-S3 IR)
│       │   ├── wearable.ts            # HUD cue formatter, whisper scripts & BLE GATT codec
│       │   ├── srs.ts                 # SM-2 spaced-repetition scheduler & memory stats
│       │   ├── search.ts              # Cross-entity search (people + visual hooks + events)
│       │   └── storage.ts             # Local vault backup schema & validator
│       └── test/core.test.ts          # Vitest suite (matcher, 3D invariance, SRS, BLE drivers)
├── apps/
│   ├── web/                           # Mobile-first PWA (React 19 + Vite + Tailwind CSS v4)
│   │   ├── scripts/copy-models.mjs    # Vendors local @vladmandic/face-api weights (zero cloud)
│   │   └── src/                       # IndexedDB vault, local ML engine, HUD simulator & 5 views
│   └── mobile/                        # React Native / Expo 58 companion app
│       ├── modules/appfa-truedepth/   # Native iOS Swift module (ARKit TrueDepth & Rear LiDAR)
│       └── src/                       # expo-sqlite local vault & react-native-ble-plx manager
├── firmware/
│   └── esp32-s3-ir-glasses/           # PlatformIO C++ firmware for ESP32-S3 + 940nm IR + OLED
└── docs/
    └── hardware-ir-wearables.md       # TrueDepth, LiDAR & NIR wearable hardware guide
```

---

## 🚀 Quick Start

### 1. Install Dependencies
```bash
git clone git@github.com:Dellrall/Appfa.git
cd Appfa
npm install
```

### 2. Run the Web / PWA App (Instant Local Face Recognition + Glasses Simulator)
```bash
npm run dev
```
Open `http://localhost:5173` on desktop or mobile:
1. Add someone in **People** (live camera or photo upload — 128D face descriptors are extracted locally).
2. Open **Scan** to test live face recognition, the **AR Glasses HUD overlay**, and **Audio Whisper**.
3. Open **Glasses** to switch between **Even Realities G1**, **Brilliant Labs Frame**, and **ESP32-S3 IR**, test encoded BLE packets, or pair over Web Bluetooth.

### 3. Run the React Native / Expo Mobile Companion App
```bash
# Start Metro bundler
npm run mobile:start

# Native iOS build (enables ARKit TrueDepth 3D mesh, Rear LiDAR & native BLE)
npm run mobile:ios

# Native Android build (enables SQLite vault & native BLE)
npm run mobile:android
```

### 4. Flash the Open-Source ESP32-S3 940nm IR Prototype (Optional)
```bash
cd firmware/esp32-s3-ir-glasses
pio run -t upload
pio device monitor
```
Wiring details and bill of materials are in [firmware/esp32-s3-ir-glasses/README.md](firmware/esp32-s3-ir-glasses/README.md).

### 5. Build, Typecheck & Test Everything
```bash
npm test         # Runs @appfa/core Vitest suite
npm run typecheck # Typechecks @appfa/core, @appfa/web, and @appfa/mobile
npm run build    # Builds @appfa/core + @appfa/web with vendored local ML models
```

---

## 🔒 Privacy & Local-First Guarantee

Biometric and personal memory data is deeply sensitive. Appfa is designed from day one with strict local boundaries:

- **Zero cloud servers** — No backend, no telemetry, no third-party face recognition APIs.
- **100% local storage** — Photos, face descriptors, notes, and encounters live solely in local **IndexedDB** (Web) or **SQLite** (Mobile).
- **Offline ML weights** — Face detection and 128D ResNet recognition models are served from local static assets (`apps/web/public/models`).
- **Full user ownership** — Export/restore your vault as local JSON or wipe all biometric data in one tap.

---

## 🗺️ Roadmap

- [x] Shared `@appfa/core` multi-modal matcher (`rgb-128d`, `depth-3d-mesh`, `ir-nir-128d`) & SM-2 SRS engine
- [x] Mobile-first offline PWA with live camera/photo recognition & AR HUD simulator
- [x] React Native / Expo companion app with `expo-sqlite` & `react-native-ble-plx`
- [x] Native iOS Swift Expo module for ARKit TrueDepth 3D face mesh & Rear LiDAR
- [x] BLE drivers for Even Realities G1, Brilliant Labs Frame & ESP32-S3 940nm IR firmware
- [ ] Encrypted local vault export (WebCrypto / AES-GCM passphrase lock)
- [ ] On-device CoreML / ONNX Runtime MobileFaceNet module for native iOS & Android RGB matching
- [ ] Real-time JPEG/NIR frame streaming from ESP32-S3 & Frame over BLE / Wi-Fi Direct

---

## 📄 License

Licensed under the [GNU General Public License v3.0](LICENSE).
