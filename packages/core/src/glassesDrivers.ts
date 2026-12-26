import type { WearableHudCue } from './types.js';
import { APPFA_BLE_PROTOCOL, encodeBleHudPacket } from './wearable.js';

export type GlassesDriverId =
  | 'appfa-esp32-ir'
  | 'even-realities-g1'
  | 'brilliant-labs-frame';

export interface GlassesCapabilities {
  hasHud: boolean;
  hasCamera: boolean;
  hasIrSensor: boolean;
  hasAudio: boolean;
  maxMtuBytes: number;
}

export interface GlassesBleProfile {
  serviceUuid: string;
  txCharacteristicUuid: string;
  rxCharacteristicUuid?: string;
  deviceNamePrefix?: string;
}

export interface SmartGlassesDriver {
  id: GlassesDriverId;
  name: string;
  vendor: string;
  description: string;
  capabilities: GlassesCapabilities;
  ble: GlassesBleProfile;
  encodeHudFrames(cue: WearableHudCue): Uint8Array[];
  encodeClearHudFrames(): Uint8Array[];
  encodeCaptureTriggerFrame(options?: { useIr?: boolean }): Uint8Array | null;
}

interface Utf8EncoderGlobal {
  TextEncoder: new () => { encode(input: string): Uint8Array };
}

function encodeUtf8(text: string): Uint8Array {
  const { TextEncoder: Encoder } = globalThis as unknown as Utf8EncoderGlobal;
  return new Encoder().encode(text);
}

function chunkBytes(data: Uint8Array, maxChunkSize: number): Uint8Array[] {
  if (data.length <= maxChunkSize) return [data];
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += maxChunkSize) {
    chunks.push(data.slice(i, i + maxChunkSize));
  }
  return chunks;
}

function escapeLuaString(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, ' ');
}

let g1SeqCounter = 0;

/**
 * 1. Appfa Open-Source ESP32-S3 + 940nm NIR Camera + Micro-OLED Prototype Driver
 */
export const AppfaEsp32IrDriver: SmartGlassesDriver = {
  id: 'appfa-esp32-ir',
  name: 'Appfa ESP32-S3 IR Glasses',
  vendor: 'Open-Source Prototype',
  description:
    'Custom ESP32-S3-CAM with 940nm near-infrared LED + SSD1306 micro-OLED HUD over BLE GATT.',
  capabilities: {
    hasHud: true,
    hasCamera: true,
    hasIrSensor: true,
    hasAudio: true,
    maxMtuBytes: 240,
  },
  ble: {
    serviceUuid: APPFA_BLE_PROTOCOL.serviceUuid,
    txCharacteristicUuid: APPFA_BLE_PROTOCOL.hudCueCharacteristicUuid,
    rxCharacteristicUuid: APPFA_BLE_PROTOCOL.sensorTelemetryCharacteristicUuid,
    deviceNamePrefix: 'Appfa-IR',
  },
  encodeHudFrames(cue: WearableHudCue): Uint8Array[] {
    return [encodeBleHudPacket(cue)];
  },
  encodeClearHudFrames(): Uint8Array[] {
    return [encodeUtf8(JSON.stringify({ v: 1, t: 'clear' }))];
  },
  encodeCaptureTriggerFrame(options?: { useIr?: boolean }): Uint8Array {
    return encodeUtf8(
      JSON.stringify({
        v: 1,
        t: 'capture',
        ir: options?.useIr ?? true,
      }),
    );
  },
};

/**
 * 2. Even Realities G1 Smart Glasses Driver (Nordic UART BLE + 0x4E Text Display Protocol)
 */
export const EvenRealitiesG1Driver: SmartGlassesDriver = {
  id: 'even-realities-g1',
  name: 'Even Realities G1',
  vendor: 'Even Realities',
  description:
    'Dual green micro-OLED waveguide HUD over Nordic UART Service (0x4E text packet framing).',
  capabilities: {
    hasHud: true,
    hasCamera: false,
    hasIrSensor: false,
    hasAudio: false,
    maxMtuBytes: 191,
  },
  ble: {
    serviceUuid: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    txCharacteristicUuid: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
    rxCharacteristicUuid: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
    deviceNamePrefix: 'Even G1',
  },
  encodeHudFrames(cue: WearableHudCue): Uint8Array[] {
    const lines = [
      cue.primaryLine,
      cue.secondaryLine,
      cue.mnemonicLine ? `Hook: ${cue.mnemonicLine}` : '',
    ].filter(Boolean);
    const payloadBytes = encodeUtf8(lines.join('\n'));
    const maxPayloadPerPacket = 180;
    const chunks = chunkBytes(payloadBytes, maxPayloadPerPacket);
    const seq = g1SeqCounter++ & 0xff;
    const total = chunks.length;

    // 0x4E Even G1 text command header (9 bytes):
    // [cmd=0x4E, seq, totalPkts, pktIdx, screenStatus=0x71 (new text & show),
    //  newCharPosHi=0, newCharPosLo=0, currentPage=1, maxPage=1, ...textBytes]
    return chunks.map((chunk, idx) => {
      const frame = new Uint8Array(9 + chunk.length);
      frame[0] = 0x4e;
      frame[1] = seq;
      frame[2] = total;
      frame[3] = idx;
      frame[4] = 0x71;
      frame[5] = 0x00;
      frame[6] = 0x00;
      frame[7] = 0x01;
      frame[8] = 0x01;
      frame.set(chunk, 9);
      return frame;
    });
  },
  encodeClearHudFrames(): Uint8Array[] {
    // 0x18 exits active text dashboard on Even G1
    return [new Uint8Array([0x18])];
  },
  encodeCaptureTriggerFrame(): null {
    // G1 has no onboard camera; capture runs from paired phone or TrueDepth/LiDAR sensor
    return null;
  },
};

/**
 * 3. Brilliant Labs Frame Driver (BLE Lua REPL + Onboard Camera + Micro-OLED Display)
 */
export const BrilliantLabsFrameDriver: SmartGlassesDriver = {
  id: 'brilliant-labs-frame',
  name: 'Brilliant Labs Frame',
  vendor: 'Brilliant Labs',
  description:
    'Open-source AI glasses with onboard RGB camera and color micro-OLED driven by BLE Lua scripts.',
  capabilities: {
    hasHud: true,
    hasCamera: true,
    hasIrSensor: false,
    hasAudio: false,
    maxMtuBytes: 180,
  },
  ble: {
    serviceUuid: '7a230001-5475-a6a4-654c-8431f6ad49c4',
    txCharacteristicUuid: '7a230002-5475-a6a4-654c-8431f6ad49c4',
    rxCharacteristicUuid: '7a230003-5475-a6a4-654c-8431f6ad49c4',
    deviceNamePrefix: 'Frame',
  },
  encodeHudFrames(cue: WearableHudCue): Uint8Array[] {
    const p = escapeLuaString(cue.primaryLine);
    const s = escapeLuaString(cue.secondaryLine);
    const m = cue.mnemonicLine ? escapeLuaString(cue.mnemonicLine) : '';

    const luaParts = [
      `frame.display.text('${p}', 20, 40, {color='GREEN'})`,
      `frame.display.text('${s}', 20, 100, {color='WHITE'})`,
    ];
    if (m) {
      luaParts.push(`frame.display.text('${m}', 20, 160, {color='YELLOW'})`);
    }
    luaParts.push('frame.display.show()');

    return chunkBytes(encodeUtf8(luaParts.join(';')), 170);
  },
  encodeClearHudFrames(): Uint8Array[] {
    return [encodeUtf8("frame.display.text('',1,1);frame.display.show()")];
  },
  encodeCaptureTriggerFrame(): Uint8Array {
    return encodeUtf8('frame.camera.capture({resolution=512,quality_factor=50})');
  },
};

export const GLASSES_DRIVERS: Record<GlassesDriverId, SmartGlassesDriver> = {
  'appfa-esp32-ir': AppfaEsp32IrDriver,
  'even-realities-g1': EvenRealitiesG1Driver,
  'brilliant-labs-frame': BrilliantLabsFrameDriver,
};

export const GLASSES_DRIVER_LIST: readonly SmartGlassesDriver[] = [
  AppfaEsp32IrDriver,
  EvenRealitiesG1Driver,
  BrilliantLabsFrameDriver,
];

export function getGlassesDriver(id: GlassesDriverId): SmartGlassesDriver {
  return GLASSES_DRIVERS[id];
}
