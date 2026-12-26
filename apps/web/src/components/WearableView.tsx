import { useState } from 'react';
import {
  Bluetooth,
  Camera,
  Cpu,
  Download,
  Glasses,
  Radio,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  GLASSES_DRIVER_LIST,
  SENSOR_CAPABILITIES_CATALOG,
  type GlassesDriverId,
  type WearableHudCue,
} from '@appfa/core';
import { glassesBridge, type GlassesBridgeStatus } from '../wearable/glassesBridge';

interface WearableViewProps {
  lastCue: WearableHudCue | null;
  onExportVault: () => Promise<void>;
  onImportVault: (jsonText: string) => Promise<void>;
  onWipeVault: () => Promise<void>;
}

export function WearableView({
  lastCue,
  onExportVault,
  onImportVault,
  onWipeVault,
}: WearableViewProps) {
  const [status, setStatus] = useState<GlassesBridgeStatus>(() =>
    glassesBridge.getStatus(),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [previewCue, setPreviewCue] = useState<WearableHudCue | null>(lastCue);

  const activeDriver = glassesBridge.getDriver();

  function handleSelectDriver(id: GlassesDriverId) {
    const updated = glassesBridge.setDriver(id);
    setStatus(updated);
    setMessage(`Switched wearable protocol driver to ${updated.driverName}.`);
  }

  async function handleConnectBle() {
    setMessage(null);
    try {
      const updated = await glassesBridge.connectBleGlasses();
      setStatus(updated);
      setMessage(`Connected to ${updated.deviceName} over BLE GATT.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'BLE connection cancelled.');
    }
  }

  function handleSimulatorMode() {
    const updated = glassesBridge.enableSimulator();
    setStatus(updated);
    setMessage(`Simulator active for ${updated.driverName}.`);
  }

  async function handleSendTestCue() {
    const sample: WearableHudCue = {
      personId: 'test-preview',
      primaryLine: 'Maya Lin (MY-uh)',
      secondaryLine: 'Hardware Meetup @ Makerspace',
      mnemonicLine: 'Round titanium glasses, dimples',
      whisperText: 'Maya Lin. Hardware Meetup at Makerspace.',
      confidence: 'high',
      score: 0.94,
      timestamp: new Date().toISOString(),
      displayDurationMs: 6500,
    };
    const { frameCount, packetBytes } = await glassesBridge.sendHudCue(sample);
    setPreviewCue(sample);
    setStatus(glassesBridge.getStatus());
    glassesBridge.speakWhisper(sample, true);
    setMessage(
      `Encoded ${frameCount} ${activeDriver.name} BLE frame(s) (${packetBytes} bytes total).`,
    );
  }

  async function handleTriggerCapture() {
    const sent = await glassesBridge.triggerRemoteCapture(
      activeDriver.capabilities.hasIrSensor,
    );
    setStatus(glassesBridge.getStatus());
    setMessage(
      sent
        ? `Sent ${activeDriver.capabilities.hasIrSensor ? '940nm IR' : 'RGB'} remote capture command to ${activeDriver.name}.`
        : `${activeDriver.name} has no onboard camera; use the phone or TrueDepth scanner.`,
    );
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await onImportVault(text);
      setMessage('Vault backup restored locally.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      e.target.value = '';
    }
  }

  const activeHud = previewCue ?? lastCue;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-white">Smart Glasses & Sensors</h1>
        <p className="text-xs text-slate-400">
          Hardware BLE drivers (Even G1, Frame, ESP32-S3 IR), TrueDepth/LiDAR & local privacy
        </p>
      </div>

      {/* Hardware Driver Selector */}
      <div className="space-y-2 rounded-3xl border border-slate-800 bg-[#10141f] p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">
            Smart Glasses Hardware Target
          </h2>
          <span className="font-mono text-[10px] text-emerald-300">
            MTU {activeDriver.capabilities.maxMtuBytes}B
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {GLASSES_DRIVER_LIST.map((drv) => {
            const selected = status.driverId === drv.id;
            return (
              <button
                key={drv.id}
                type="button"
                onClick={() => handleSelectDriver(drv.id)}
                className={`rounded-2xl border p-3 text-left transition ${
                  selected
                    ? 'border-emerald-500/70 bg-emerald-500/10'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <p className="text-xs font-bold text-white">{drv.name}</p>
                <p className="mt-1 text-[11px] text-slate-400">{drv.description}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {drv.capabilities.hasHud && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                      HUD
                    </span>
                  )}
                  {drv.capabilities.hasCamera && (
                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300">
                      CAM
                    </span>
                  )}
                  {drv.capabilities.hasIrSensor && (
                    <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-violet-300">
                      940nm IR
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live AR Glasses Waveguide Preview */}
      <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-b from-[#0a1412] to-[#0b0f17] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Glasses className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-semibold text-emerald-200">
              {status.deviceName}
            </span>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] uppercase text-emerald-300">
            {status.mode}
          </span>
        </div>

        {/* Simulated monochrome micro-OLED glasses lens */}
        <div className="rounded-2xl border border-emerald-500/25 bg-black/90 p-4 font-mono">
          <div className="flex items-center justify-between text-[10px] text-emerald-500/70">
            <span>{activeDriver.name.toUpperCase()}</span>
            <span>
              {status.lastPacketBytes > 0
                ? `${status.lastFrameCount}F · ${status.lastPacketBytes}B BLE`
                : 'IDLE'}
            </span>
          </div>
          {activeHud ? (
            <div className="mt-2.5 space-y-1">
              <p className="hud-glow text-base font-bold text-emerald-300">
                {activeHud.primaryLine}
              </p>
              <p className="text-xs text-emerald-200/90">{activeHud.secondaryLine}</p>
              {activeHud.mnemonicLine && (
                <p className="text-[11px] text-emerald-400/75">
                  Hook: {activeHud.mnemonicLine}
                </p>
              )}
            </div>
          ) : (
            <p className="mt-3 text-xs text-emerald-500/60">
              No cue yet. Scan a face or tap “Send Test HUD + Whisper” to inspect the encoded BLE packet.
            </p>
          )}
        </div>

        {status.lastPacketHexPreview && (
          <p className="mt-2 truncate font-mono text-[10px] text-emerald-400/70">
            Frame[0] hex: {status.lastPacketHexPreview}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleSendTestCue()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Send Test HUD + Whisper
          </button>
          <button
            type="button"
            onClick={() => void handleConnectBle()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <Bluetooth className="h-3.5 w-3.5 text-sky-400" />
            Pair {activeDriver.name}
          </button>
          {activeDriver.capabilities.hasCamera && (
            <button
              type="button"
              onClick={() => void handleTriggerCapture()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
            >
              <Camera className="h-3.5 w-3.5" />
              Trigger {activeDriver.capabilities.hasIrSensor ? 'IR' : 'Camera'} Capture
            </button>
          )}
          {status.mode !== 'simulator' && (
            <button
              type="button"
              onClick={handleSimulatorMode}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              <Radio className="h-3.5 w-3.5" />
              Use Simulator
            </button>
          )}
        </div>

        <p className="mt-2.5 font-mono text-[10px] text-slate-500">
          BLE Service: {activeDriver.ble.serviceUuid} · TX: {activeDriver.ble.txCharacteristicUuid}
        </p>

        {message && (
          <p className="mt-2 text-xs text-emerald-300">{message}</p>
        )}
      </div>

      {/* IR / TrueDepth / 3D Sensor Fusion Architecture */}
      <div className="space-y-2.5 rounded-3xl border border-slate-800 bg-[#10141f] p-4">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-white">
            Multi-Modal Sensor Pipeline (RGB + IR / 3D Depth)
          </h2>
        </div>
        <p className="text-xs text-slate-400">
          Appfa’s core matcher fuses RGB 128D embeddings with 54D iOS ARKit TrueDepth / LiDAR 3D geometry and Smart Glasses NIR sensors.
        </p>

        <div className="space-y-2 pt-1">
          {SENSOR_CAPABILITIES_CATALOG.map((sensor) => (
            <div
              key={sensor.id}
              className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-100">{sensor.label}</p>
                <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                  {sensor.modality}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-sky-300/90">
                Range: {sensor.effectiveRangeMeters} · Low-light: {sensor.lowLightSupport}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">{sensor.notes}</p>
              <p className="mt-1 text-[10px] font-medium text-slate-500">
                Status: {sensor.platformStatus}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Local-Only Privacy & Backup */}
      <div className="space-y-3 rounded-3xl border border-slate-800 bg-[#10141f] p-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-white">
            100% On-Device Local Vault
          </h2>
        </div>
        <p className="text-xs text-slate-400">
          Every photo, face vector, note, and event lives strictly inside your device’s local IndexedDB / SQLite vault. Zero cloud uploads.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void onExportVault()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON Backup
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800">
            <Upload className="h-3.5 w-3.5" />
            Restore Backup
            <input
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  'Permanently delete ALL people, face descriptors, and encounters from this device?',
                )
              ) {
                void onWipeVault();
                setMessage('Local vault wiped clean.');
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Wipe Device Data
          </button>
        </div>
      </div>
    </div>
  );
}
