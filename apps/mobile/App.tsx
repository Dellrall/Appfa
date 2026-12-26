import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import {
  buildWearableHudCue,
  createRecallCard,
  getDueCards,
  getLatestEncounterForPerson,
  GLASSES_DRIVER_LIST,
  matchSingleEmbedding,
  reviewRecallCard,
  searchPeople,
  type Encounter,
  type GlassesDriverId,
  type Person,
  type RecallCard,
  type RecallRating,
  type WearableHudCue,
} from '@appfa/core';
import {
  captureRearLidarDepth,
  captureTrueDepthDescriptor,
  getTrueDepthCapabilities,
} from './modules/appfa-truedepth/src';
import {
  deleteMobilePerson,
  loadMobileVault,
  saveMobilePerson,
  saveMobileRecallCard,
} from './src/db/sqliteVault';
import { mobileGlassesBle, type MobileBleStatus } from './src/wearable/bleManager';

type TabId = 'scan' | 'people' | 'practice' | 'glasses';

export default function App() {
  const [tab, setTab] = useState<TabId>('scan');
  const [people, setPeople] = useState<Person[]>([]);
  const [encounters, setEncounters] = useState<Encounter[]>([]);
  const [recallCards, setRecallCards] = useState<RecallCard[]>([]);
  const [permission, requestPermission] = useCameraPermissions();

  // Scan / TrueDepth state
  const [activeCue, setActiveCue] = useState<WearableHudCue | null>(null);
  const [scanLog, setScanLog] = useState<string>(
    'Ready for on-device RGB + ARKit TrueDepth 3D scan.',
  );
  const [lidarDistance, setLidarDistance] = useState<string | null>(null);

  // People form state
  const [searchQuery, setSearchQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newHook, setNewHook] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [pending3DVector, setPending3DVector] = useState<number[] | null>(null);

  // Practice state
  const [revealed, setRevealed] = useState(false);

  // Glasses state
  const [bleStatus, setBleStatus] = useState<MobileBleStatus>(() =>
    mobileGlassesBle.getStatus(),
  );
  const sensorCaps = useMemo(() => getTrueDepthCapabilities(), []);

  const refreshVault = useCallback(async () => {
    const state = await loadMobileVault();
    setPeople(state.people);
    setEncounters(state.encounters);
    setRecallCards(state.recallCards);
  }, []);

  useEffect(() => {
    void refreshVault();
  }, [refreshVault]);

  const filteredPeople = useMemo(
    () => searchPeople(people, encounters, searchQuery),
    [people, encounters, searchQuery],
  );

  const dueCards = useMemo(() => {
    const byId = new Map(recallCards.map((c) => [c.personId, c]));
    const all = people.map((p) => byId.get(p.id) ?? createRecallCard(p.id));
    return getDueCards(all);
  }, [people, recallCards]);

  async function handleTrueDepthScan() {
    try {
      const capture = await captureTrueDepthDescriptor({
        allowSimulatedFallback: true,
        simulationVariation: 0,
      });
      const matches = matchSingleEmbedding(
        capture.descriptor,
        people,
        'depth-3d-mesh',
        { maxDistance: 0.45, limit: 3 },
      );

      if (matches[0]) {
        const person = people.find((p) => p.id === matches[0]!.personId);
        if (person) {
          const latest = getLatestEncounterForPerson(person.id, encounters);
          const cue = buildWearableHudCue(person, matches[0]!, latest);
          setActiveCue(cue);
          const sent = await mobileGlassesBle.sendHudCue(cue);
          setBleStatus(mobileGlassesBle.getStatus());
          setScanLog(
            `Matched ${person.name} (${Math.round(matches[0]!.score * 100)}%) via ${capture.sensor} (${capture.distanceMeters.toFixed(2)}m) → sent ${sent.bytes}B to ${bleStatus.driverName}.`,
          );
          return;
        }
      }

      setPending3DVector(capture.descriptor);
      setScanLog(
        `Captured 54D TrueDepth 3D signature (${capture.vertexCount} vertices, ${capture.distanceMeters.toFixed(2)}m). No match in vault — switch to People tab to enroll!`,
      );
    } catch (err) {
      setScanLog(err instanceof Error ? err.message : 'TrueDepth scan failed.');
    }
  }

  async function handleLidarRangeCheck() {
    try {
      const depth = await captureRearLidarDepth({ allowSimulatedFallback: true });
      setLidarDistance(
        `${depth.centerDistanceMeters.toFixed(2)}m (${depth.width}×${depth.height} ${depth.sensor})`,
      );
    } catch (err) {
      setLidarDistance(err instanceof Error ? err.message : 'LiDAR unavailable');
    }
  }

  async function handleAddPerson() {
    if (!newName.trim()) return;
    const now = new Date().toISOString();
    const person: Person = {
      id: `p-${Date.now()}`,
      name: newName.trim(),
      relationship: newRole.trim() || undefined,
      visualMnemonic: newHook.trim() || undefined,
      notes: newNotes.trim(),
      tags: pending3DVector ? ['truedepth-3d'] : [],
      faceSamples: pending3DVector
        ? [
            {
              id: `s-${Date.now()}`,
              modality: 'depth-3d-mesh',
              vector: pending3DVector,
              capturedAt: now,
              source: 'ir-depth-scanner',
              angleLabel: 'ARKit TrueDepth 3D',
            },
          ]
        : [],
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
    };
    await saveMobilePerson(person);
    setNewName('');
    setNewRole('');
    setNewHook('');
    setNewNotes('');
    setPending3DVector(null);
    await refreshVault();
  }

  async function handleEnrollSample3D() {
    const capture = await captureTrueDepthDescriptor({
      allowSimulatedFallback: true,
      simulationVariation: people.length * 0.4,
    });
    setPending3DVector(capture.descriptor);
  }

  async function handleRateCard(card: RecallCard, rating: RecallRating) {
    const updated = reviewRecallCard(card, rating);
    await saveMobileRecallCard(updated);
    setRevealed(false);
    await refreshVault();
  }

  async function handleTestHudCue() {
    const sampleCue: WearableHudCue = {
      personId: 'test-cue',
      primaryLine: 'Alice Chen (AL-iss)',
      secondaryLine: 'Hardware Meetup @ Makerspace',
      mnemonicLine: 'Titanium glasses, dimples',
      whisperText: 'Alice Chen. Hardware Meetup at Makerspace.',
      confidence: 'high',
      score: 0.95,
      timestamp: new Date().toISOString(),
      displayDurationMs: 6500,
    };
    const sent = await mobileGlassesBle.sendHudCue(sampleCue);
    setActiveCue(sampleCue);
    setBleStatus(mobileGlassesBle.getStatus());
    Alert.alert(
      'HUD Cue Dispatched',
      `Encoded ${sent.frames} BLE frame(s) (${sent.bytes} bytes) for ${bleStatus.driverName}.`,
    );
  }

  async function handleBleConnect() {
    try {
      const next = await mobileGlassesBle.scanAndConnect();
      setBleStatus(next);
    } catch (err) {
      setBleStatus(mobileGlassesBle.getStatus());
      Alert.alert(
        'BLE Pairing',
        err instanceof Error ? err.message : 'Unable to connect to glasses.',
      );
    }
  }

  const currentCard = dueCards[0];
  const currentPerson = currentCard
    ? people.find((p) => p.id === currentCard.personId)
    : undefined;

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.brand}>Appfa Companion</Text>
        <Text style={styles.badge}>
          {bleStatus.mode === 'ble-connected'
            ? `BLE: ${bleStatus.connectedDeviceName}`
            : `SIM: ${bleStatus.driverName}`}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'scan' && (
          <View style={styles.section}>
            <Text style={styles.title}>Face & TrueDepth 3D Scanner</Text>
            <Text style={styles.subtitle}>
              On-device SQLite vault · iOS ARKit TrueDepth + Rear LiDAR + Glasses HUD
            </Text>

            <View style={styles.cameraFrame}>
              {permission?.granted ? (
                <CameraView style={styles.camera} facing="front" />
              ) : (
                <View style={styles.cameraPlaceholder}>
                  <Text style={styles.muted}>Camera permission needed for live RGB feed</Text>
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => void requestPermission()}
                  >
                    <Text style={styles.primaryBtnText}>Enable Camera</Text>
                  </TouchableOpacity>
                </View>
              )}

              {activeCue && (
                <View style={styles.hudOverlay}>
                  <Text style={styles.hudTag}>AR WAVEGUIDE HUD · {Math.round(activeCue.score * 100)}%</Text>
                  <Text style={styles.hudPrimary}>{activeCue.primaryLine}</Text>
                  <Text style={styles.hudSecondary}>{activeCue.secondaryLine}</Text>
                </View>
              )}
            </View>

            <View style={styles.row}>
              <TouchableOpacity
                style={[styles.primaryBtn, styles.flex1]}
                onPress={() => void handleTrueDepthScan()}
              >
                <Text style={styles.primaryBtnText}>Scan 3D TrueDepth</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryBtn, styles.flex1]}
                onPress={() => void handleLidarRangeCheck()}
              >
                <Text style={styles.secondaryBtnText}>Check Rear LiDAR</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Scanner Telemetry</Text>
              <Text style={styles.cardBody}>{scanLog}</Text>
              {lidarDistance && (
                <Text style={styles.accentText}>Rear LiDAR center depth: {lidarDistance}</Text>
              )}
            </View>
          </View>
        )}

        {tab === 'people' && (
          <View style={styles.section}>
            <Text style={styles.title}>Local SQLite People Vault ({people.length})</Text>
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search names, visual hooks, notes..."
              placeholderTextColor="#64748b"
              style={styles.input}
            />

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Quick Enroll Person</Text>
              <TextInput
                value={newName}
                onChangeText={setNewName}
                placeholder="Full Name *"
                placeholderTextColor="#64748b"
                style={styles.input}
              />
              <TextInput
                value={newRole}
                onChangeText={setNewRole}
                placeholder="How you know them / Role"
                placeholderTextColor="#64748b"
                style={styles.input}
              />
              <TextInput
                value={newHook}
                onChangeText={setNewHook}
                placeholder="Visual hook (e.g. titanium glasses)"
                placeholderTextColor="#64748b"
                style={styles.input}
              />
              <TextInput
                value={newNotes}
                onChangeText={setNewNotes}
                placeholder="Notes"
                placeholderTextColor="#64748b"
                style={styles.input}
              />
              <View style={styles.row}>
                <TouchableOpacity
                  style={[styles.secondaryBtn, styles.flex1]}
                  onPress={() => void handleEnrollSample3D()}
                >
                  <Text style={styles.secondaryBtnText}>
                    {pending3DVector ? '54D 3D Mesh Ready ✓' : 'Capture 3D Mesh'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primaryBtn, styles.flex1]}
                  onPress={() => void handleAddPerson()}
                >
                  <Text style={styles.primaryBtnText}>Save Locally</Text>
                </TouchableOpacity>
              </View>
            </View>

            {filteredPeople.map((person) => (
              <View key={person.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.personName}>{person.name}</Text>
                  <TouchableOpacity onPress={() => void deleteMobilePerson(person.id).then(refreshVault)}>
                    <Text style={styles.dangerText}>Remove</Text>
                  </TouchableOpacity>
                </View>
                {person.relationship && (
                  <Text style={styles.accentText}>{person.relationship}</Text>
                )}
                {person.visualMnemonic && (
                  <Text style={styles.hookText}>Hook: {person.visualMnemonic}</Text>
                )}
                <Text style={styles.muted}>
                  Biometrics: {person.faceSamples.map((s) => s.modality).join(', ') || 'None'}
                </Text>
              </View>
            ))}
          </View>
        )}

        {tab === 'practice' && (
          <View style={styles.section}>
            <Text style={styles.title}>Spaced-Repetition Drill ({dueCards.length} due)</Text>
            {!currentPerson || !currentCard ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>All caught up!</Text>
                <Text style={styles.cardBody}>
                  Add more people in the People tab or come back when your next review is due.
                </Text>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Who is this person?</Text>
                <Text style={styles.hookText}>
                  Hook: {currentPerson.visualMnemonic ?? 'No visual hook saved'}
                </Text>
                {currentPerson.relationship && (
                  <Text style={styles.cardBody}>Context: {currentPerson.relationship}</Text>
                )}

                {!revealed ? (
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => setRevealed(true)}
                  >
                    <Text style={styles.primaryBtnText}>Reveal Name</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={{ gap: 10 }}>
                    <Text style={styles.revealName}>{currentPerson.name}</Text>
                    <View style={styles.row}>
                      {(['again', 'hard', 'good', 'easy'] as RecallRating[]).map((r) => (
                        <TouchableOpacity
                          key={r}
                          style={[styles.secondaryBtn, styles.flex1]}
                          onPress={() => void handleRateCard(currentCard, r)}
                        >
                          <Text style={styles.secondaryBtnText}>{r.toUpperCase()}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>
        )}

        {tab === 'glasses' && (
          <View style={styles.section}>
            <Text style={styles.title}>Smart Glasses & Native IR Sensors</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Hardware Target Driver</Text>
              {GLASSES_DRIVER_LIST.map((drv) => {
                const selected = bleStatus.driverId === drv.id;
                return (
                  <TouchableOpacity
                    key={drv.id}
                    style={[styles.driverOption, selected && styles.driverOptionActive]}
                    onPress={() => setBleStatus(mobileGlassesBle.setDriver(drv.id as GlassesDriverId))}
                  >
                    <Text style={styles.personName}>{drv.name}</Text>
                    <Text style={styles.cardBody}>{drv.description}</Text>
                    <Text style={styles.mono}>Service: {drv.ble.serviceUuid}</Text>
                  </TouchableOpacity>
                );
              })}

              <View style={styles.row}>
                <TouchableOpacity
                  style={[styles.primaryBtn, styles.flex1]}
                  onPress={() => void handleBleConnect()}
                >
                  <Text style={styles.primaryBtnText}>Scan & Pair BLE</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.secondaryBtn, styles.flex1]}
                  onPress={() => void handleTestHudCue()}
                >
                  <Text style={styles.secondaryBtnText}>Send Test HUD</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>iOS ARKit TrueDepth & LiDAR Status</Text>
              <Text style={styles.cardBody}>Platform: {sensorCaps.platform}</Text>
              <Text style={styles.cardBody}>
                TrueDepth 3D Face Mesh: {sensorCaps.supportsTrueDepth ? 'Available (1,220 vertices)' : 'Fallback simulator'}
              </Text>
              <Text style={styles.cardBody}>
                Rear LiDAR SceneDepth: {sensorCaps.supportsLidar ? 'Available (0.5m–5m)' : 'Fallback simulator'}
              </Text>
              <Text style={styles.muted}>{sensorCaps.notes}</Text>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.navBar}>
        {(
          [
            ['scan', 'Scan'],
            ['people', 'People'],
            ['practice', `Practice (${dueCards.length})`],
            ['glasses', 'Glasses'],
          ] as Array<[TabId, string]>
        ).map(([id, label]) => (
          <TouchableOpacity
            key={id}
            style={[styles.navBtn, tab === id && styles.navBtnActive]}
            onPress={() => setTab(id)}
          >
            <Text style={[styles.navText, tab === id && styles.navTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090b10' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  brand: { color: '#f8fafc', fontSize: 16, fontWeight: '700' },
  badge: {
    color: '#34d399',
    fontSize: 11,
    fontWeight: '600',
    backgroundColor: 'rgba(16,185,129,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  content: { padding: 16, paddingBottom: 96, gap: 14 },
  section: { gap: 12 },
  title: { color: '#ffffff', fontSize: 20, fontWeight: '700' },
  subtitle: { color: '#94a3b8', fontSize: 12 },
  cameraFrame: {
    height: 260,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1e293b',
    backgroundColor: '#0f131d',
  },
  camera: { flex: 1 },
  cameraPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20 },
  hudOverlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.55)',
    borderRadius: 14,
    padding: 10,
  },
  hudTag: { color: '#34d399', fontSize: 10, fontWeight: '700' },
  hudPrimary: { color: '#6ee7b7', fontSize: 16, fontWeight: '700', marginTop: 2 },
  hudSecondary: { color: '#a7f3d0', fontSize: 12 },
  card: {
    backgroundColor: '#10141f',
    borderWidth: 1,
    borderColor: '#1e293b',
    borderRadius: 18,
    padding: 14,
    gap: 8,
  },
  cardTitle: { color: '#f8fafc', fontSize: 14, fontWeight: '700' },
  cardBody: { color: '#cbd5e1', fontSize: 12 },
  personName: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  revealName: { color: '#34d399', fontSize: 24, fontWeight: '800', textAlign: 'center', marginVertical: 6 },
  accentText: { color: '#34d399', fontSize: 12 },
  hookText: { color: '#fcd34d', fontSize: 12 },
  dangerText: { color: '#fb7185', fontSize: 12, fontWeight: '600' },
  muted: { color: '#64748b', fontSize: 11 },
  mono: { color: '#64748b', fontSize: 10, fontFamily: 'monospace' },
  input: {
    backgroundColor: '#0b0f18',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 13,
  },
  row: { flexDirection: 'row', gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  flex1: { flex: 1 },
  primaryBtn: {
    backgroundColor: '#10b981',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#022c22', fontWeight: '700', fontSize: 13 },
  secondaryBtn: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#e2e8f0', fontWeight: '600', fontSize: 12 },
  driverOption: {
    borderWidth: 1,
    borderColor: '#1e293b',
    borderRadius: 12,
    padding: 10,
    gap: 3,
  },
  driverOptionActive: {
    borderColor: '#10b981',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  navBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#1e293b',
    backgroundColor: '#0d1018',
    padding: 8,
    gap: 6,
  },
  navBtn: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10 },
  navBtnActive: { backgroundColor: 'rgba(16,185,129,0.16)' },
  navText: { color: '#94a3b8', fontSize: 11, fontWeight: '600' },
  navTextActive: { color: '#6ee7b7' },
});
