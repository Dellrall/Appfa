import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Glasses,
  Loader2,
  MapPin,
  RefreshCw,
  ScanFace,
  Sparkles,
  Upload,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  buildWearableHudCue,
  getLatestEncounterForPerson,
  matchSingleEmbedding,
  type Encounter,
  type MatchCandidate,
  type Person,
  type WearableHudCue,
} from '@appfa/core';
import {
  detectFacesWithEmbeddings,
  loadImageFromFile,
  type DetectedFace,
} from '../ml/faceEngine';
import { glassesBridge } from '../wearable/glassesBridge';

interface ScannedFaceResult {
  face: DetectedFace;
  bestMatch?: MatchCandidate;
  person?: Person;
  latestEncounter?: Encounter;
}

interface ScanViewProps {
  people: Person[];
  encounters: Encounter[];
  modelStatus: 'idle' | 'loading' | 'ready' | 'error';
  onEnrollUnknown: (sample: {
    descriptor: number[];
    croppedDataUrl: string;
    quality: number;
  }) => void;
  onQuickLogEncounter: (person: Person) => Promise<void>;
  onHudCueTriggered: (cue: WearableHudCue) => void;
}

export function ScanView({
  people,
  encounters,
  modelStatus,
  onEnrollUnknown,
  onQuickLogEncounter,
  onHudCueTriggered,
}: ScanViewProps) {
  const [mode, setMode] = useState<'camera' | 'photo'>('camera');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [hudOverlay, setHudOverlay] = useState(true);
  const [audioWhisper, setAudioWhisper] = useState(
    glassesBridge.getStatus().audioWhisperEnabled,
  );
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ScannedFaceResult[]>([]);
  const [activeCue, setActiveCue] = useState<WearableHudCue | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [loggedPersonId, setLoggedPersonId] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopTimerRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (loopTimerRef.current !== null) {
      window.clearInterval(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
    busyRef.current = false;
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const evaluateDetections = useCallback(
    async (
      detections: DetectedFace[],
      sourceWidth: number,
      sourceHeight: number,
      drawToCanvas: boolean,
    ) => {
      const mapped: ScannedFaceResult[] = detections.map((face) => {
        const candidates = matchSingleEmbedding(face.descriptor, people, 'rgb-128d', {
          maxDistance: 0.6,
          limit: 3,
        });
        const bestMatch = candidates[0];
        const person = bestMatch
          ? people.find((p) => p.id === bestMatch.personId)
          : undefined;
        const latestEncounter = person
          ? getLatestEncounterForPerson(person.id, encounters)
          : undefined;
        return { face, bestMatch, person, latestEncounter };
      });

      setResults(mapped);

      // Emit AR Glasses HUD cue for the strongest recognized person
      const topRecognized = mapped.find((m) => m.person && m.bestMatch);
      if (topRecognized?.person && topRecognized.bestMatch) {
        const cue = buildWearableHudCue(
          topRecognized.person,
          topRecognized.bestMatch,
          topRecognized.latestEncounter,
        );
        setActiveCue(cue);
        onHudCueTriggered(cue);
        void glassesBridge.sendHudCue(cue);
      } else if (detections.length === 0) {
        setActiveCue(null);
      }

      if (drawToCanvas && canvasRef.current) {
        const canvas = canvasRef.current;
        canvas.width = sourceWidth;
        canvas.height = sourceHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          for (const item of mapped) {
            const { x, y, width, height } = item.face.box;
            const matched = Boolean(item.person && item.bestMatch);
            const color = matched ? '#34d399' : '#fbbf24';

            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(2, Math.round(sourceWidth / 220));
            ctx.strokeRect(x, y, width, height);

            const label = matched
              ? `${item.person!.name} · ${Math.round(item.bestMatch!.score * 100)}%`
              : 'Unknown face';

            const fontSize = Math.max(14, Math.round(sourceWidth / 34));
            ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
            const textWidth = ctx.measureText(label).width;
            const labelHeight = fontSize + 12;
            const labelY = Math.max(0, y - labelHeight - 4);

            ctx.fillStyle = 'rgba(9, 11, 16, 0.85)';
            ctx.fillRect(x, labelY, textWidth + 16, labelHeight);
            ctx.fillStyle = color;
            ctx.fillText(label, x + 8, labelY + fontSize + 2);
          }
        }
      }
    },
    [encounters, onHudCueTriggered, people],
  );

  const scanCurrentVideoFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || busyRef.current) return;
    busyRef.current = true;
    try {
      const detections = await detectFacesWithEmbeddings(video);
      await evaluateDetections(detections, video.videoWidth, video.videoHeight, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Face scan failed');
    } finally {
      busyRef.current = false;
    }
  }, [evaluateDetections]);

  async function startCamera(preferredFacing: 'environment' | 'user' = facingMode) {
    stopCamera();
    setError(null);
    setResults([]);
    setActiveCue(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: preferredFacing,
          width: { ideal: 960 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
      loopTimerRef.current = window.setInterval(() => {
        void scanCurrentVideoFrame();
      }, 850);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. You can also switch to Photo Lookup to test face matching with any image.`
          : 'Camera unavailable. Try Photo Lookup instead.',
      );
    }
  }

  async function handlePhotoLookup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setScanning(true);
    setResults([]);
    setActiveCue(null);
    try {
      const img = await loadImageFromFile(file);
      setPhotoPreviewUrl(img.src);
      const detections = await detectFacesWithEmbeddings(img, { inputSize: 416 });
      await evaluateDetections(detections, img.width, img.height, false);
      if (detections.length === 0) {
        setError('No faces detected in that photo. Try a clearer front-facing shot.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not scan uploaded photo.');
    } finally {
      setScanning(false);
      e.target.value = '';
    }
  }

  function toggleAudioWhisper() {
    const next = !audioWhisper;
    setAudioWhisper(next);
    glassesBridge.setAudioWhisper(next);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-white">Face Recall Scanner</h1>
          <p className="text-xs text-slate-400">
            On-device 128D recognition · Smart Glasses HUD ready
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHudOverlay((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
              hudOverlay
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-slate-800 text-slate-400'
            }`}
            title="Toggle Smart Glasses AR HUD overlay"
          >
            <Glasses className="h-3.5 w-3.5" />
            HUD
          </button>
          <button
            type="button"
            onClick={toggleAudioWhisper}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
              audioWhisper
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                : 'bg-slate-800 text-slate-400'
            }`}
            title="Toggle subtle audio whisper cue"
          >
            {audioWhisper ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            Whisper
          </button>
        </div>
      </div>

      {/* Mode switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-[#10141f] p-1">
        <button
          type="button"
          onClick={() => {
            setMode('camera');
            setError(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition ${
            mode === 'camera'
              ? 'bg-emerald-500 text-slate-950'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Camera className="h-4 w-4" />
          Live Camera
        </button>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            setMode('photo');
            setError(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition ${
            mode === 'photo'
              ? 'bg-emerald-500 text-slate-950'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Upload className="h-4 w-4" />
          Photo Lookup
        </button>
      </div>

      {/* Viewport */}
      {mode === 'camera' ? (
        <div className="relative overflow-hidden rounded-3xl border border-slate-800 bg-black">
          <div className="relative aspect-[4/3] w-full bg-[#0b0e16]">
            {cameraActive ? (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <canvas
                  ref={canvasRef}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                />
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <div className="mb-3 rounded-2xl bg-emerald-500/10 p-4 text-emerald-400 ring-1 ring-emerald-500/20">
                  <ScanFace className="h-8 w-8" />
                </div>
                <p className="text-sm font-medium text-slate-200">
                  Point at someone or test with your selfie camera
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-400">
                  Frames are processed strictly in local memory and never leave your device.
                </p>
                <button
                  type="button"
                  disabled={modelStatus === 'loading'}
                  onClick={() => void startCamera()}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/25 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {modelStatus === 'loading' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                  Start Local Scanner
                </button>
              </div>
            )}

            {/* Simulated Smart Glasses Waveguide HUD Overlay */}
            {hudOverlay && activeCue && (
              <div className="pointer-events-none absolute inset-x-3 top-3 rounded-2xl border border-emerald-400/50 bg-black/75 px-4 py-3 backdrop-blur-md">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-emerald-400/80">
                  <span>AR GLASSES HUD · ON-DEVICE</span>
                  <span>{Math.round(activeCue.score * 100)}% MATCH</span>
                </div>
                <p className="hud-glow mt-1 font-mono text-base font-bold text-emerald-300">
                  {activeCue.primaryLine}
                </p>
                <p className="font-mono text-xs text-emerald-200/90">
                  {activeCue.secondaryLine}
                </p>
                {activeCue.mnemonicLine && (
                  <p className="mt-0.5 font-mono text-[11px] text-emerald-300/75">
                    Hook: {activeCue.mnemonicLine}
                  </p>
                )}
              </div>
            )}
          </div>

          {cameraActive && (
            <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-[#0d111a] px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  void startCamera(next);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Flip Camera
              </button>
              <button
                type="button"
                onClick={() => void scanCurrentVideoFrame()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25"
              >
                <ScanFace className="h-3.5 w-3.5" />
                Scan Now
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
              >
                <CameraOff className="h-3.5 w-3.5" />
                Stop
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-3xl border border-slate-800 bg-[#10141f] p-5 text-center">
          {photoPreviewUrl && (
            <img
              src={photoPreviewUrl}
              alt="Scanned photo"
              className="mx-auto mb-4 max-h-64 rounded-2xl border border-slate-700 object-contain"
            />
          )}
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
            {scanning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {scanning ? 'Analyzing Locally…' : 'Choose Photo to Identify'}
            <input
              type="file"
              accept="image/*"
              onChange={handlePhotoLookup}
              className="hidden"
            />
          </label>
          <p className="mt-2 text-xs text-slate-400">
            Works offline with group photos or portraits.
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {error}
        </div>
      )}

      {/* Results cards */}
      {results.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Detected Faces ({results.length})
          </h2>
          {results.map((item, idx) => (
            <div
              key={idx}
              className="flex items-center gap-3.5 rounded-2xl border border-slate-800 bg-[#10141f] p-3.5"
            >
              <img
                src={item.face.croppedDataUrl}
                alt="Detected face"
                className="h-14 w-14 shrink-0 rounded-xl border border-slate-700 object-cover"
              />
              {item.person && item.bestMatch ? (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold text-white">
                      {item.person.name}
                    </p>
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      {Math.round(item.bestMatch.score * 100)}%
                    </span>
                  </div>
                  {item.person.relationship && (
                    <p className="truncate text-xs text-slate-300">
                      {item.person.relationship}
                    </p>
                  )}
                  {item.latestEncounter && (
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-sky-300">
                      <MapPin className="h-3 w-3 shrink-0" />
                      Last seen: {item.latestEncounter.title}
                      {item.latestEncounter.location
                        ? ` @ ${item.latestEncounter.location}`
                        : ''}
                    </p>
                  )}
                  {item.person.visualMnemonic && (
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-amber-300">
                      <Sparkles className="h-3 w-3 shrink-0" />
                      {item.person.visualMnemonic}
                    </p>
                  )}
                </div>
              ) : (
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-amber-200">
                    Unrecognized Face
                  </p>
                  <p className="text-xs text-slate-400">
                    Quality {Math.round(item.face.quality * 100)}% · Save now so you remember them next time.
                  </p>
                </div>
              )}

              {item.person ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onQuickLogEncounter(item.person!);
                    setLoggedPersonId(item.person!.id);
                    window.setTimeout(() => setLoggedPersonId(null), 2500);
                  }}
                  className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                >
                  {loggedPersonId === item.person.id ? (
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Logged
                    </span>
                  ) : (
                    'Saw Today'
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onEnrollUnknown({
                      descriptor: item.face.descriptor,
                      croppedDataUrl: item.face.croppedDataUrl,
                      quality: item.face.quality,
                    })
                  }
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Enroll
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
