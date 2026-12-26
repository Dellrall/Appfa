import {
  getGlassesDriver,
  type GlassesDriverId,
  type SmartGlassesDriver,
  type WearableHudCue,
} from '@appfa/core';

export type GlassesConnectionMode = 'simulator' | 'ble-connected' | 'disconnected';

export interface GlassesBridgeStatus {
  driverId: GlassesDriverId;
  driverName: string;
  mode: GlassesConnectionMode;
  deviceName: string;
  bleSupported: boolean;
  audioWhisperEnabled: boolean;
  lastFrameCount: number;
  lastPacketBytes: number;
  lastPacketHexPreview: string;
  lastCueSentAt?: string;
}

interface BluetoothGattCharacteristicLike {
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue: (value: BufferSource) => Promise<void>;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connect: () => Promise<{
      getPrimaryService: (uuid: string) => Promise<{
        getCharacteristic: (uuid: string) => Promise<BluetoothGattCharacteristicLike>;
      }>;
    }>;
    disconnect: () => void;
  };
}

function toHexPreview(bytes: Uint8Array, limit = 24): string {
  const slice = Array.from(bytes.slice(0, limit));
  const hex = slice.map((b) => b.toString(16).padStart(2, '0')).join(' ');
  return bytes.length > limit ? `${hex} …` : hex;
}

class SmartGlassesBridge {
  private driverId: GlassesDriverId = 'appfa-esp32-ir';
  private mode: GlassesConnectionMode = 'simulator';
  private deviceName = 'Appfa AR Glasses Simulator';
  private audioWhisperEnabled = false;
  private lastFrameCount = 0;
  private lastPacketBytes = 0;
  private lastPacketHexPreview = '';
  private lastCueSentAt?: string;
  private lastWhisperByPerson = new Map<string, number>();
  private bleDevice: BluetoothDeviceLike | null = null;
  private txCharacteristic: BluetoothGattCharacteristicLike | null = null;

  getDriver(): SmartGlassesDriver {
    return getGlassesDriver(this.driverId);
  }

  setDriver(driverId: GlassesDriverId): GlassesBridgeStatus {
    if (this.driverId !== driverId) {
      if (this.mode === 'ble-connected') {
        this.disconnectBle();
      }
      this.driverId = driverId;
      if (this.mode !== 'ble-connected') {
        this.mode = 'simulator';
        this.deviceName = `${this.getDriver().name} (Simulator)`;
      }
    }
    return this.getStatus();
  }

  isBleSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  getStatus(): GlassesBridgeStatus {
    const driver = this.getDriver();
    return {
      driverId: this.driverId,
      driverName: driver.name,
      mode: this.mode,
      deviceName: this.deviceName,
      bleSupported: this.isBleSupported(),
      audioWhisperEnabled: this.audioWhisperEnabled,
      lastFrameCount: this.lastFrameCount,
      lastPacketBytes: this.lastPacketBytes,
      lastPacketHexPreview: this.lastPacketHexPreview,
      lastCueSentAt: this.lastCueSentAt,
    };
  }

  setAudioWhisper(enabled: boolean): void {
    this.audioWhisperEnabled = enabled;
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  enableSimulator(): GlassesBridgeStatus {
    this.disconnectBle();
    this.mode = 'simulator';
    this.deviceName = `${this.getDriver().name} (Simulator)`;
    return this.getStatus();
  }

  async connectBleGlasses(): Promise<GlassesBridgeStatus> {
    if (!this.isBleSupported()) {
      throw new Error(
        'Web Bluetooth is not supported in this browser. Use Chrome/Edge on Android/desktop or keep Simulator Mode active.',
      );
    }

    const driver = this.getDriver();
    const nav = navigator as Navigator & {
      bluetooth: {
        requestDevice: (opts: {
          filters: Array<{ services: string[] }>;
        }) => Promise<BluetoothDeviceLike>;
      };
    };

    const device = await nav.bluetooth.requestDevice({
      filters: [{ services: [driver.ble.serviceUuid] }],
    });

    if (!device.gatt) {
      throw new Error('Selected BLE device does not expose a GATT server.');
    }

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(driver.ble.serviceUuid);
    const char = await service.getCharacteristic(driver.ble.txCharacteristicUuid);

    this.bleDevice = device;
    this.txCharacteristic = char;
    this.mode = 'ble-connected';
    this.deviceName = device.name ?? driver.name;
    return this.getStatus();
  }

  disconnectBle(): void {
    if (this.bleDevice?.gatt) {
      try {
        this.bleDevice.gatt.disconnect();
      } catch {
        // ignore disconnect errors
      }
    }
    this.bleDevice = null;
    this.txCharacteristic = null;
    this.mode = 'disconnected';
    this.deviceName = 'Not connected';
  }

  async sendHudCue(
    cue: WearableHudCue,
  ): Promise<{ frameCount: number; packetBytes: number }> {
    const driver = this.getDriver();
    const frames = driver.encodeHudFrames(cue);
    const totalBytes = frames.reduce((sum, f) => sum + f.byteLength, 0);
    this.lastFrameCount = frames.length;
    this.lastPacketBytes = totalBytes;
    this.lastPacketHexPreview = frames[0] ? toHexPreview(frames[0]) : '';
    this.lastCueSentAt = cue.timestamp;

    if (this.mode === 'ble-connected' && this.txCharacteristic) {
      for (const frame of frames) {
        const payload = new Uint8Array(frame);
        if (this.txCharacteristic.writeValueWithoutResponse) {
          await this.txCharacteristic.writeValueWithoutResponse(payload);
        } else {
          await this.txCharacteristic.writeValue(payload);
        }
      }
    }

    if (this.audioWhisperEnabled) {
      this.speakWhisper(cue);
    }

    return { frameCount: frames.length, packetBytes: totalBytes };
  }

  async triggerRemoteCapture(useIr = true): Promise<boolean> {
    const driver = this.getDriver();
    const frame = driver.encodeCaptureTriggerFrame({ useIr });
    if (!frame) return false;

    this.lastFrameCount = 1;
    this.lastPacketBytes = frame.byteLength;
    this.lastPacketHexPreview = toHexPreview(frame);

    if (this.mode === 'ble-connected' && this.txCharacteristic) {
      const payload = new Uint8Array(frame);
      if (this.txCharacteristic.writeValueWithoutResponse) {
        await this.txCharacteristic.writeValueWithoutResponse(payload);
      } else {
        await this.txCharacteristic.writeValue(payload);
      }
    }
    return true;
  }

  speakWhisper(cue: WearableHudCue, force = false): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const now = Date.now();
    const prev = this.lastWhisperByPerson.get(cue.personId) ?? 0;
    if (!force && now - prev < 12000) return;

    this.lastWhisperByPerson.set(cue.personId, now);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cue.whisperText);
    utterance.rate = 1.05;
    utterance.volume = 0.65;
    window.speechSynthesis.speak(utterance);
  }
}

export const glassesBridge = new SmartGlassesBridge();
