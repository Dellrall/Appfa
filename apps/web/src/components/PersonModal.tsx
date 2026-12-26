import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { FaceSample, Person } from '@appfa/core';
import {
  detectFacesWithEmbeddings,
  imageToThumbnailDataUrl,
  loadImageFromFile,
} from '../ml/faceEngine';

interface PersonModalProps {
  initialPerson?: Person | null;
  prefilledSample?: {
    descriptor: number[];
    croppedDataUrl: string;
    quality: number;
  } | null;
  onClose: () => void;
  onSave: (person: Person) => Promise<void>;
}

export function PersonModal({
  initialPerson,
  prefilledSample,
  onClose,
  onSave,
}: PersonModalProps) {
  const [name, setName] = useState(initialPerson?.name ?? '');
  const [phoneticHint, setPhoneticHint] = useState(initialPerson?.phoneticHint ?? '');
  const [relationship, setRelationship] = useState(initialPerson?.relationship ?? '');
  const [visualMnemonic, setVisualMnemonic] = useState(initialPerson?.visualMnemonic ?? '');
  const [notes, setNotes] = useState(initialPerson?.notes ?? '');
  const [tagsInput, setTagsInput] = useState(initialPerson?.tags.join(', ') ?? '');
  const [primaryPhoto, setPrimaryPhoto] = useState<string | undefined>(
    initialPerson?.primaryPhotoDataUrl ?? prefilledSample?.croppedDataUrl,
  );
  const [faceSamples, setFaceSamples] = useState<FaceSample[]>(() => {
    if (initialPerson) return initialPerson.faceSamples;
    if (prefilledSample) {
      return [
        {
          id: crypto.randomUUID(),
          modality: 'rgb-128d',
          vector: prefilledSample.descriptor,
          capturedAt: new Date().toISOString(),
          source: 'phone-camera',
          angleLabel: 'Scan capture',
          quality: prefilledSample.quality,
          thumbnailDataUrl: prefilledSample.croppedDataUrl,
        },
      ];
    }
    return [];
  });

  const [extracting, setExtracting] = useState(false);
  const [extractMessage, setExtractMessage] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function startCamera() {
    setExtractMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch (err) {
      setExtractMessage(
        err instanceof Error ? err.message : 'Unable to access camera. Try uploading a photo instead.',
      );
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }

  async function captureFromCamera() {
    if (!videoRef.current) return;
    setExtracting(true);
    setExtractMessage('Analyzing face locally on device…');
    try {
      const faces = await detectFacesWithEmbeddings(videoRef.current);
      if (faces.length === 0) {
        setExtractMessage('No face detected. Ensure good lighting and look toward the camera.');
      } else {
        const best = faces[0]!;
        const sample: FaceSample = {
          id: crypto.randomUUID(),
          modality: 'rgb-128d',
          vector: best.descriptor,
          capturedAt: new Date().toISOString(),
          source: 'phone-camera',
          angleLabel: `Angle #${faceSamples.length + 1}`,
          quality: best.quality,
          thumbnailDataUrl: best.croppedDataUrl,
        };
        setFaceSamples((prev) => [...prev, sample]);
        if (!primaryPhoto) setPrimaryPhoto(best.croppedDataUrl);
        setExtractMessage(
          `Captured 128D face signature (quality ${Math.round(best.quality * 100)}%). Add another angle for better accuracy!`,
        );
      }
    } catch (err) {
      setExtractMessage(err instanceof Error ? err.message : 'Face analysis failed.');
    } finally {
      setExtracting(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtracting(true);
    setExtractMessage('Extracting local 128D face descriptor…');
    try {
      const img = await loadImageFromFile(file);
      const faces = await detectFacesWithEmbeddings(img);
      if (faces.length === 0) {
        const thumb = imageToThumbnailDataUrl(img);
        if (!primaryPhoto) setPrimaryPhoto(thumb);
        setExtractMessage(
          'Photo saved as portrait, but no face was clearly detected for automatic matching.',
        );
      } else {
        const best = faces[0]!;
        const sample: FaceSample = {
          id: crypto.randomUUID(),
          modality: 'rgb-128d',
          vector: best.descriptor,
          capturedAt: new Date().toISOString(),
          source: 'photo-upload',
          angleLabel: `Photo #${faceSamples.length + 1}`,
          quality: best.quality,
          thumbnailDataUrl: best.croppedDataUrl,
        };
        setFaceSamples((prev) => [...prev, sample]);
        if (!primaryPhoto) setPrimaryPhoto(best.croppedDataUrl);
        setExtractMessage(
          `Enrolled 128D face signature (quality ${Math.round(best.quality * 100)}%).`,
        );
      }
    } catch (err) {
      setExtractMessage(err instanceof Error ? err.message : 'Could not analyze image.');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      stopCamera();
      const now = new Date().toISOString();
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const person: Person = {
        id: initialPerson?.id ?? crypto.randomUUID(),
        name: name.trim(),
        phoneticHint: phoneticHint.trim() || undefined,
        relationship: relationship.trim() || undefined,
        visualMnemonic: visualMnemonic.trim() || undefined,
        notes: notes.trim(),
        tags,
        primaryPhotoDataUrl: primaryPhoto ?? faceSamples[0]?.thumbnailDataUrl,
        faceSamples,
        createdAt: initialPerson?.createdAt ?? now,
        updatedAt: now,
        lastSeenAt: initialPerson?.lastSeenAt ?? now,
      };
      await onSave(person);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-800 bg-[#10141f] shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
          <h2 className="text-base font-semibold text-white">
            {initialPerson ? 'Edit Person' : 'Add Person to Memory Vault'}
          </h2>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Face enrollment section */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-100">Face & Biometric Samples</p>
                <p className="text-xs text-slate-400">
                  100% local on-device. Add 2–3 angles for best glasses & camera recall.
                </p>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
                {faceSamples.length} {faceSamples.length === 1 ? 'sample' : 'samples'}
              </span>
            </div>

            {cameraOpen ? (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-black">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="aspect-[4/3] w-full object-cover"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={captureFromCamera}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {extracting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="h-4 w-4" />
                    )}
                    Capture Angle
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="rounded-xl border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={startCamera}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-sm font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  <Camera className="h-4 w-4" />
                  Live Camera
                </button>
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800">
                  {extracting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            {extractMessage && (
              <p className="mt-2.5 flex items-center gap-1.5 text-xs text-emerald-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                {extractMessage}
              </p>
            )}

            {faceSamples.length > 0 && (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {faceSamples.map((sample) => (
                  <div
                    key={sample.id}
                    className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-800"
                  >
                    {sample.thumbnailDataUrl ? (
                      <img
                        src={sample.thumbnailDataUrl}
                        alt={sample.angleLabel ?? 'Face sample'}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
                        128D
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setFaceSamples((prev) => prev.filter((s) => s.id !== sample.id))
                      }
                      className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-1 text-rose-300 opacity-90 hover:bg-rose-600 hover:text-white"
                      title="Remove sample"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Full Name *
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Maya Lin"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Phonetic / Pronunciation
              </label>
              <input
                value={phoneticHint}
                onChange={(e) => setPhoneticHint(e.target.value)}
                placeholder="e.g. MY-uh"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              How you know them / Role
            </label>
            <input
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              placeholder="e.g. Product designer from AI Meetup"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Visual Memory Hook (Mnemonic)
            </label>
            <input
              value={visualMnemonic}
              onChange={(e) => setVisualMnemonic(e.target.value)}
              placeholder="e.g. Round green glasses, always carries a thermos"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Tags (comma separated)
            </label>
            <input
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="work, gym, conference, neighbor"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Context & Conversation Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Topics you talked about, mutual friends, coffee order..."
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : initialPerson ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {initialPerson ? 'Save Changes' : 'Save Person'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
