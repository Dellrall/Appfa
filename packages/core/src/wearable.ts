import type {
  Encounter,
  FaceModality,
  MatchCandidate,
  Person,
  WearableHudCue,
} from './types.js';

/** Custom BLE GATT UUIDs for Appfa Smart Glasses Companion Bridge */
export const APPFA_BLE_PROTOCOL = {
  serviceUuid: '7a9e4100-5b8d-4f6a-9c21-1f8e2a3b0001',
  hudCueCharacteristicUuid: '7a9e4101-5b8d-4f6a-9c21-1f8e2a3b0001',
  cameraTriggerCharacteristicUuid: '7a9e4102-5b8d-4f6a-9c21-1f8e2a3b0001',
  sensorTelemetryCharacteristicUuid: '7a9e4103-5b8d-4f6a-9c21-1f8e2a3b0001',
  maxHudLineLength: 32,
} as const;

export interface SensorCapabilityInfo {
  id: string;
  label: string;
  modality: FaceModality;
  effectiveRangeMeters: string;
  lowLightSupport: 'excellent' | 'moderate' | 'limited';
  platformStatus: string;
  notes: string;
}

export const SENSOR_CAPABILITIES_CATALOG: readonly SensorCapabilityInfo[] = [
  {
    id: 'rgb-camera-128d',
    label: 'RGB Camera (On-Device 128D ResNet)',
    modality: 'rgb-128d',
    effectiveRangeMeters: '0.5m – 4.0m',
    lowLightSupport: 'limited',
    platformStatus: 'Active now (Web, iOS, Android, Smart Glasses)',
    notes:
      'Runs 100% locally via WebGL/WASM/ONNX. Works at normal conversational distance without specialized depth sensors.',
  },
  {
    id: 'ios-truedepth-3d',
    label: 'iPhone TrueDepth IR / 3D Face Mesh',
    modality: 'depth-3d-mesh',
    effectiveRangeMeters: '0.25m – 0.6m (front camera)',
    lowLightSupport: 'excellent',
    platformStatus: 'Native iOS companion adapter (ARKit ARFaceAnchor / AVDepthData)',
    notes:
      'Apple blocks raw Face ID biometric templates, but exposes the 1,220-vertex 3D face mesh and infrared depth map on the front camera.',
  },
  {
    id: 'ios-lidar-rgb-fusion',
    label: 'Rear LiDAR + RGB Fusion (iPhone Pro / iPad Pro)',
    modality: 'depth-3d-mesh',
    effectiveRangeMeters: '0.5m – 5.0m (rear camera)',
    lowLightSupport: 'moderate',
    platformStatus: 'Native iOS companion adapter (ARKit SceneDepth + RGB)',
    notes:
      'Works at natural face-to-face meeting distances; provides distance/scale normalization and anti-spoofing depth cues.',
  },
  {
    id: 'glasses-nir-tof',
    label: 'Smart Glasses NIR / Time-of-Flight IR Sensor',
    modality: 'ir-nir-128d',
    effectiveRangeMeters: '0.5m – 3.5m',
    lowLightSupport: 'excellent',
    platformStatus: 'Wearable hardware bridge ready (BLE / Companion SDK)',
    notes:
      '850nm/940nm near-infrared + optional ToF depth lets smart glasses recognize faces reliably in dim bars, conferences, and night events.',
  },
];

function truncateHud(text: string, maxLen: number = APPFA_BLE_PROTOCOL.maxHudLineLength): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1)}…`;
}

/**
 * Formats a recognized person into a compact, glanceable AR Smart Glasses HUD cue
 * plus a short, natural audio-whisper script.
 */
export function buildWearableHudCue(
  person: Person,
  match: MatchCandidate,
  latestEncounter?: Encounter,
  now: Date = new Date(),
): WearableHudCue {
  const primaryName = person.phoneticHint
    ? `${person.name} (${person.phoneticHint})`
    : person.name;

  const contextParts: string[] = [];
  if (person.relationship) {
    contextParts.push(person.relationship);
  }
  if (latestEncounter) {
    const place = latestEncounter.location
      ? `${latestEncounter.title} @ ${latestEncounter.location}`
      : latestEncounter.title;
    contextParts.push(place);
  } else if (person.tags.length > 0) {
    contextParts.push(person.tags.slice(0, 2).join(' · '));
  }

  const secondaryRaw = contextParts.join(' · ') || person.notes || 'Saved in your memory vault';

  const whisperParts: string[] = [person.name];
  if (person.relationship) {
    whisperParts.push(person.relationship);
  }
  if (latestEncounter) {
    whisperParts.push(
      latestEncounter.location
        ? `Last seen at ${latestEncounter.title} in ${latestEncounter.location}`
        : `Last seen at ${latestEncounter.title}`,
    );
  } else if (person.visualMnemonic) {
    whisperParts.push(person.visualMnemonic);
  }

  return {
    personId: person.id,
    primaryLine: truncateHud(primaryName),
    secondaryLine: truncateHud(secondaryRaw, 44),
    mnemonicLine: person.visualMnemonic ? truncateHud(person.visualMnemonic, 44) : undefined,
    whisperText: `${whisperParts.join('. ')}.`,
    confidence: match.confidence,
    score: match.score,
    timestamp: now.toISOString(),
    displayDurationMs: match.confidence === 'high' ? 6500 : 4500,
  };
}

interface Utf8CodecGlobals {
  TextEncoder: new () => { encode(input: string): Uint8Array };
  TextDecoder: new () => { decode(input: Uint8Array): string };
}

/**
 * Encodes a HUD cue into a compact UTF-8 JSON frame suitable for BLE GATT transmission
 * to smart glasses firmware or companion bridge.
 */
export function encodeBleHudPacket(cue: WearableHudCue): Uint8Array {
  const compact = {
    v: 1,
    t: 'hud',
    p: cue.primaryLine,
    s: cue.secondaryLine,
    m: cue.mnemonicLine,
    c: cue.confidence,
    d: cue.displayDurationMs,
  };
  const { TextEncoder: Encoder } = globalThis as unknown as Utf8CodecGlobals;
  return new Encoder().encode(JSON.stringify(compact));
}

export function decodeBleHudPacket(bytes: Uint8Array): {
  primaryLine: string;
  secondaryLine: string;
  mnemonicLine?: string;
  confidence: string;
  displayDurationMs: number;
} {
  const { TextDecoder: Decoder } = globalThis as unknown as Utf8CodecGlobals;
  const parsed = JSON.parse(new Decoder().decode(bytes)) as {
    p: string;
    s: string;
    m?: string;
    c: string;
    d: number;
  };
  return {
    primaryLine: parsed.p,
    secondaryLine: parsed.s,
    mnemonicLine: parsed.m,
    confidence: parsed.c,
    displayDurationMs: parsed.d,
  };
}
