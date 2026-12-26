import { BleManager, type Device } from 'react-native-ble-plx';
import * as Speech from 'expo-speech';
import {
  getGlassesDriver,
  type GlassesDriverId,
  type SmartGlassesDriver,
  type WearableHudCue,
} from '@appfa/core';

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triple >> 18) & 0x3f];
    out += BASE64_CHARS[(triple >> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 0x3f] : '=';
  }
  return out;
}

export interface MobileBleStatus {
  driverId: GlassesDriverId;
  driverName: string;
  mode: 'simulator' | 'ble-connected' | 'scanning';
  connectedDeviceName: string | null;
  whisperEnabled: boolean;
  lastFrameCount: number;
  lastByteCount: number;
}

class MobileGlassesBleManager {
  private bleManager: BleManager | null = null;
  private connectedDevice: Device | null = null;
  private driverId: GlassesDriverId = 'even-realities-g1';
  private mode: MobileBleStatus['mode'] = 'simulator';
  private whisperEnabled = true;
  private lastFrameCount = 0;
  private lastByteCount = 0;

  private ensureBleManager(): BleManager {
    if (!this.bleManager) {
      this.bleManager = new BleManager();
    }
    return this.bleManager;
  }

  getDriver(): SmartGlassesDriver {
    return getGlassesDriver(this.driverId);
  }

  setDriver(driverId: GlassesDriverId): MobileBleStatus {
    if (this.driverId !== driverId) {
      void this.disconnect();
      this.driverId = driverId;
    }
    return this.getStatus();
  }

  setWhisperEnabled(enabled: boolean): MobileBleStatus {
    this.whisperEnabled = enabled;
    if (!enabled) {
      void Speech.stop();
    }
    return this.getStatus();
  }

  getStatus(): MobileBleStatus {
    const driver = this.getDriver();
    return {
      driverId: this.driverId,
      driverName: driver.name,
      mode: this.mode,
      connectedDeviceName: this.connectedDevice?.name ?? null,
      whisperEnabled: this.whisperEnabled,
      lastFrameCount: this.lastFrameCount,
      lastByteCount: this.lastByteCount,
    };
  }

  async scanAndConnect(timeoutMs = 10000): Promise<MobileBleStatus> {
    const driver = this.getDriver();
    let manager: BleManager;
    try {
      manager = this.ensureBleManager();
    } catch {
      throw new Error(
        'Native BLE requires an Expo Dev Build (`npx expo run:ios` or `npx expo run:android`). Simulator mode remains active.',
      );
    }

    this.mode = 'scanning';

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        manager.stopDeviceScan();
        this.mode = 'simulator';
        reject(new Error(`No ${driver.name} glasses found nearby within ${timeoutMs / 1000}s.`));
      }, timeoutMs);

      manager.startDeviceScan([driver.ble.serviceUuid], null, async (error, device) => {
        if (error) {
          clearTimeout(timer);
          manager.stopDeviceScan();
          this.mode = 'simulator';
          reject(error);
          return;
        }
        if (!device) return;

        clearTimeout(timer);
        manager.stopDeviceScan();
        try {
          const connected = await device.connect();
          await connected.discoverAllServicesAndCharacteristics();
          this.connectedDevice = connected;
          this.mode = 'ble-connected';
          resolve(this.getStatus());
        } catch (connectErr) {
          this.mode = 'simulator';
          reject(connectErr);
        }
      });
    });
  }

  async disconnect(): Promise<MobileBleStatus> {
    if (this.connectedDevice) {
      try {
        await this.connectedDevice.cancelConnection();
      } catch {
        // ignore
      }
    }
    this.connectedDevice = null;
    this.mode = 'simulator';
    return this.getStatus();
  }

  async sendHudCue(cue: WearableHudCue): Promise<{ frames: number; bytes: number }> {
    const driver = this.getDriver();
    const packets = driver.encodeHudFrames(cue);
    const totalBytes = packets.reduce((sum, p) => sum + p.byteLength, 0);
    this.lastFrameCount = packets.length;
    this.lastByteCount = totalBytes;

    if (this.mode === 'ble-connected' && this.connectedDevice) {
      for (const packet of packets) {
        await this.connectedDevice.writeCharacteristicWithoutResponseForService(
          driver.ble.serviceUuid,
          driver.ble.txCharacteristicUuid,
          bytesToBase64(packet),
        );
      }
    }

    if (this.whisperEnabled) {
      Speech.stop();
      Speech.speak(cue.whisperText, { rate: 1.04, volume: 0.7 });
    }

    return { frames: packets.length, bytes: totalBytes };
  }

  async triggerGlassesCapture(useIr = true): Promise<boolean> {
    const driver = this.getDriver();
    const frame = driver.encodeCaptureTriggerFrame({ useIr });
    if (!frame) return false;

    if (this.mode === 'ble-connected' && this.connectedDevice) {
      await this.connectedDevice.writeCharacteristicWithoutResponseForService(
        driver.ble.serviceUuid,
        driver.ble.txCharacteristicUuid,
        bytesToBase64(frame),
      );
    }
    return true;
  }
}

export const mobileGlassesBle = new MobileGlassesBleManager();
