# Infrared (IR), 3D Depth & Smart Glasses Hardware Guide

You asked about using an **infrared scanner like iPhone Face ID** alongside **smart glasses**. Here is the practical breakdown of what current hardware allows and how Appfa’s `@appfa/core` architecture plugs into it.

---

## 1. iPhone Face ID / TrueDepth IR: What’s Allowed vs Blocked

| Capability | Available to 3rd-Party Apps? | Practical Notes |
| --- | --- | --- |
| Raw Face ID biometric templates / multi-user Face ID unlock | **No** (locked in Apple Secure Enclave) | iOS only returns pass/fail for the device owner via `LAContext`. |
| **TrueDepth 3D Face Mesh (`ARKit ARFaceAnchor`)** | **Yes** (front camera) | Exposes 1,220 real-time 3D vertices + blendshapes. Great geometry signature, but **front-facing only** and short range (~25–60 cm). |
| **TrueDepth IR Depth Map (`AVDepthData`)** | **Yes** (front camera) | Gives per-pixel depth map in low light, same ~25–60 cm front-camera constraint. |
| **Rear LiDAR + RGB (`ARKit SceneDepth`)** | **Yes** (iPhone Pro / iPad Pro) | Works at natural conversational distance (**0.5m – 5m**). Coarser than TrueDepth, ideal for distance normalization + RGB fusion. |

## 2. Smart Glasses + Infrared (NIR / ToF)

For smart glasses (where you look *outward* at someone 1–4 meters away in dim bars, conferences, or outdoors):

1. **RGB + On-Device Face Embeddings (`rgb-128d`)**: Works today on standard smart glasses cameras (e.g., Ray-Ban Meta / Android XR / Frame / custom camera glasses) paired with your phone running the local model.
2. **Near-Infrared (`ir-nir-128d`, 850nm/940nm)** + **Time-of-Flight (ToF) Depth (`depth-3d-mesh`)**:
   - Solves low-light failure (dim restaurants, evening meetups) without visible flash.
   - Adds geometric consistency across lighting and sunglasses/hat changes.
   - Hardware options for prototyping: **ESP32-S3 / Raspberry Pi Zero 2 W + NoIR / OV2640 + 940nm IR LED**, or **Android XR / Rokid / Even Realities G1** (HUD over BLE) paired with a phone companion app.

## 3. How Appfa Already Supports Multi-Modal Fusion

Look at `packages/core/src/matcher.ts`:

- Every `FaceSample` carries a `modality`: `'rgb-128d' | 'ir-nir-128d' | 'depth-3d-mesh'`.
- `matchFaceProbes(probes, people)` accepts **multiple simultaneous probes** (for example, an RGB 128D embedding + a TrueDepth/ToF 3D geometry vector) and computes a weighted fusion score.
- The BLE companion protocol in `packages/core/src/wearable.ts` defines compact UTF-8 HUD frames (`APPFA_BLE_PROTOCOL`) designed to fit inside a single low-energy GATT notification/write packet (~120 bytes) so smart glasses displays stay ultra-low-power.

## 4. Next Steps to Connect Native Hardware

1. **iOS / Android Native Wrapper**: Wrap `@appfa/core` in React Native (Expo) or Capacitor with:
   - Native CoreML / ONNX Runtime MobileFaceNet/ArcFace encoder (10x faster than WebGL on phone).
   - Optional Swift `ARKit` native module exporting normalized 3D landmark ratios as a `depth-3d-mesh` probe.
   - Background BLE GATT central service talking directly to your smart glasses (Even G1, Brilliant Labs Frame, or custom ESP32 glasses).
