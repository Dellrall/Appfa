import { describe, expect, it } from 'vitest';
import {
  buildWearableHudCue,
  computeCentroid,
  createRecallCard,
  createSampleFaceMesh3D,
  createVaultSnapshot,
  decodeBleHudPacket,
  encodeBleHudPacket,
  euclideanDistance,
  extractDepth3DDescriptor,
  getDueCards,
  getGlassesDriver,
  getLatestEncounterForPerson,
  matchFaceProbes,
  matchSingleEmbedding,
  reviewRecallCard,
  searchPeople,
  validateVaultSnapshot,
  type CanonicalFaceMesh3D,
  type Encounter,
  type Person,
} from '../src/index.js';

function makeVector(seed: number, length = 128): number[] {
  const vec: number[] = [];
  for (let i = 0; i < length; i += 1) {
    vec.push(Math.sin(seed * 13.37 + i * 0.41) * 0.12);
  }
  return vec;
}

function jitterVector(base: readonly number[], delta: number): number[] {
  return base.map((v, i) => v + (i % 2 === 0 ? delta : -delta));
}

const aliceBase = makeVector(1);
const bobBase = makeVector(7);

const samplePeople: Person[] = [
  {
    id: 'p-alice',
    name: 'Alice Chen',
    phoneticHint: 'AL-iss',
    relationship: 'Hardware Engineer',
    visualMnemonic: 'Round titanium glasses, dimples',
    notes: 'Building low-power BLE smart glasses.',
    tags: ['hardware', 'conference'],
    faceSamples: [
      {
        id: 's1',
        modality: 'rgb-128d',
        vector: aliceBase,
        capturedAt: '2026-12-20T10:00:00.000Z',
        source: 'phone-camera',
      },
      {
        id: 's2',
        modality: 'rgb-128d',
        vector: jitterVector(aliceBase, 0.01),
        capturedAt: '2026-12-21T10:00:00.000Z',
        source: 'smart-glasses',
      },
      {
        id: 's3',
        modality: 'depth-3d-mesh',
        vector: makeVector(101, 64),
        capturedAt: '2026-12-21T10:05:00.000Z',
        source: 'ir-depth-scanner',
      },
    ],
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
    lastSeenAt: '2026-12-25T15:00:00.000Z',
  },
  {
    id: 'p-bob',
    name: 'Bob Martinez',
    relationship: 'Climbing partner',
    visualMnemonic: 'Curly hair, red beanie',
    notes: 'Prefers bouldering on Tuesdays.',
    tags: ['gym', 'climbing'],
    faceSamples: [
      {
        id: 's4',
        modality: 'rgb-128d',
        vector: bobBase,
        capturedAt: '2026-12-18T10:00:00.000Z',
        source: 'photo-upload',
      },
    ],
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
  },
];

const sampleEncounters: Encounter[] = [
  {
    id: 'e1',
    title: 'Wearable Tech Meetup',
    location: 'Downtown Makerspace',
    date: '2026-12-25T15:00:00.000Z',
    notes: 'Demoed NIR optics prototype.',
    personIds: ['p-alice'],
    tags: ['hardware'],
    createdAt: '2026-12-25T15:30:00.000Z',
  },
];

describe('@appfa/core matcher', () => {
  it('matches the closest enrolled person with high confidence', () => {
    const probe = jitterVector(aliceBase, 0.015);
    const matches = matchSingleEmbedding(probe, samplePeople);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]?.personId).toBe('p-alice');
    expect(matches[0]?.confidence).toBe('high');
    expect(matches[0]?.matchedSampleCount).toBe(2);
  });

  it('supports multi-modal RGB + 3D/IR depth fusion', () => {
    const matches = matchFaceProbes(
      [
        { modality: 'rgb-128d', vector: jitterVector(aliceBase, 0.02) },
        { modality: 'depth-3d-mesh', vector: jitterVector(makeVector(101, 64), 0.01) },
      ],
      samplePeople,
    );
    expect(matches[0]?.personId).toBe('p-alice');
    expect(matches[0]?.matchedModalities).toEqual(['rgb-128d', 'depth-3d-mesh']);
    expect(matches[0]?.confidence).toBe('high');
  });

  it('computes accurate centroids and distances', () => {
    const centroid = computeCentroid([
      [1, 3],
      [3, 5],
    ]);
    expect(centroid).toEqual([2, 4]);
    expect(euclideanDistance([0, 0], [3, 4])).toBe(5);
  });
});

describe('@appfa/core spaced repetition (SRS)', () => {
  it('schedules reviews progressively and resets on lapse', () => {
    const t0 = new Date('2026-12-27T00:00:00.000Z');
    const card = createRecallCard('p-alice', t0);
    expect(getDueCards([card], t0)).toHaveLength(1);

    const afterGood1 = reviewRecallCard(card, 'good', t0);
    expect(afterGood1.intervalDays).toBe(1);
    expect(afterGood1.repetitions).toBe(1);

    const afterGood2 = reviewRecallCard(afterGood1, 'good', t0);
    expect(afterGood2.intervalDays).toBe(4);
    expect(afterGood2.repetitions).toBe(2);

    const afterAgain = reviewRecallCard(afterGood2, 'again', t0);
    expect(afterAgain.repetitions).toBe(0);
    expect(afterAgain.lapses).toBe(1);
    expect(new Date(afterAgain.nextReviewAt).getTime() - t0.getTime()).toBe(10 * 60 * 1000);
  });
});

describe('@appfa/core wearable HUD & BLE protocol', () => {
  it('builds compact HUD cue and round-trips BLE packet encoding', () => {
    const matches = matchSingleEmbedding(jitterVector(aliceBase, 0.01), samplePeople);
    const latest = getLatestEncounterForPerson('p-alice', sampleEncounters);
    const cue = buildWearableHudCue(samplePeople[0]!, matches[0]!, latest);

    expect(cue.primaryLine).toContain('Alice Chen');
    expect(cue.whisperText).toContain('Wearable Tech Meetup');
    const bytes = encodeBleHudPacket(cue);
    const decoded = decodeBleHudPacket(bytes);
    expect(decoded.primaryLine).toBe(cue.primaryLine);
    expect(decoded.secondaryLine).toBe(cue.secondaryLine);
    expect(decoded.confidence).toBe('high');
  });
});

describe('@appfa/core search & vault snapshot', () => {
  it('searches across visual mnemonics and encounter locations', () => {
    const byLocation = searchPeople(samplePeople, sampleEncounters, 'makerspace');
    expect(byLocation.map((p) => p.id)).toEqual(['p-alice']);

    const byMnemonic = searchPeople(samplePeople, sampleEncounters, 'beanie');
    expect(byMnemonic.map((p) => p.id)).toEqual(['p-bob']);
  });

  it('validates exported vault snapshots', () => {
    const snapshot = createVaultSnapshot(samplePeople, sampleEncounters, [
      createRecallCard('p-alice'),
    ]);
    const validated = validateVaultSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(validated.people).toHaveLength(2);
    expect(validated.encounters).toHaveLength(1);
  });
});

function transformMesh3D(
  mesh: CanonicalFaceMesh3D,
  scaleFactor: number,
  yawRad: number,
  offset: { x: number; y: number; z: number },
): CanonicalFaceMesh3D {
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const transformPoint = (p: { x: number; y: number; z: number }) => {
    const sx = p.x * scaleFactor;
    const sy = p.y * scaleFactor;
    const sz = p.z * scaleFactor;
    return {
      x: sx * cosY + sz * sinY + offset.x,
      y: sy + offset.y,
      z: -sx * sinY + sz * cosY + offset.z,
    };
  };
  return {
    leftEyeOuter: transformPoint(mesh.leftEyeOuter),
    leftEyeInner: transformPoint(mesh.leftEyeInner),
    rightEyeInner: transformPoint(mesh.rightEyeInner),
    rightEyeOuter: transformPoint(mesh.rightEyeOuter),
    browCenter: transformPoint(mesh.browCenter),
    noseBridge: transformPoint(mesh.noseBridge),
    noseTip: transformPoint(mesh.noseTip),
    leftCheek: transformPoint(mesh.leftCheek),
    rightCheek: transformPoint(mesh.rightCheek),
    upperLip: transformPoint(mesh.upperLip),
    chin: transformPoint(mesh.chin),
    leftJaw: transformPoint(mesh.leftJaw),
    rightJaw: transformPoint(mesh.rightJaw),
  };
}

describe('@appfa/core 3D TrueDepth/LiDAR geometry encoder', () => {
  it('produces scale-invariant and rotation-invariant 54D depth-3d-mesh descriptors', () => {
    const personA = createSampleFaceMesh3D(0);
    const personAMoved = transformMesh3D(personA, 1.45, 0.35, { x: 0.25, y: -0.1, z: -0.8 });
    const personB = createSampleFaceMesh3D(2.5);

    const descA = extractDepth3DDescriptor(personA);
    const descAMoved = extractDepth3DDescriptor(personAMoved);
    const descB = extractDepth3DDescriptor(personB);

    expect(descA).toHaveLength(54);
    expect(euclideanDistance(descA, descAMoved)).toBeLessThan(0.001);
    expect(euclideanDistance(descA, descB)).toBeGreaterThan(0.05);
  });
});

describe('@appfa/core smart glasses hardware drivers', () => {
  const cue = {
    personId: 'p-alice',
    primaryLine: 'Alice Chen (AL-iss)',
    secondaryLine: 'Hardware Meetup @ Makerspace',
    mnemonicLine: 'Titanium glasses',
    whisperText: 'Alice Chen. Hardware Meetup.',
    confidence: 'high' as const,
    score: 0.93,
    timestamp: '2026-12-27T01:00:00.000Z',
    displayDurationMs: 6500,
  };

  it('encodes Even Realities G1 0x4E text packets cleanly', () => {
    const g1 = getGlassesDriver('even-realities-g1');
    const frames = g1.encodeHudFrames(cue);
    expect(frames.length).toBeGreaterThan(0);
    expect(frames[0]?.[0]).toBe(0x4e);
    expect(frames[0]?.[4]).toBe(0x71);
    expect(g1.encodeCaptureTriggerFrame()).toBeNull();
  });

  it('encodes Brilliant Labs Frame Lua HUD & camera capture commands', () => {
    const frame = getGlassesDriver('brilliant-labs-frame');
    const hudFrames = frame.encodeHudFrames(cue);
    const joined = new TextDecoder().decode(
      new Uint8Array(hudFrames.flatMap((f) => Array.from(f))),
    );
    expect(joined).toContain('frame.display.text');
    expect(joined).toContain('Alice Chen');
    expect(joined).toContain('frame.display.show()');

    const cap = frame.encodeCaptureTriggerFrame();
    expect(cap).not.toBeNull();
    expect(new TextDecoder().decode(cap!)).toContain('frame.camera.capture');
  });

  it('encodes Appfa ESP32-S3 IR HUD and IR capture triggers', () => {
    const esp = getGlassesDriver('appfa-esp32-ir');
    const hud = esp.encodeHudFrames(cue);
    expect(hud).toHaveLength(1);
    expect(decodeBleHudPacket(hud[0]!).primaryLine).toBe(cue.primaryLine);

    const cap = esp.encodeCaptureTriggerFrame({ useIr: true });
    expect(JSON.parse(new TextDecoder().decode(cap!))).toEqual({
      v: 1,
      t: 'capture',
      ir: true,
    });
  });
});
