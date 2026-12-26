export type FaceModality = 'rgb-128d' | 'ir-nir-128d' | 'depth-3d-mesh';

export type CaptureSource =
  | 'phone-camera'
  | 'photo-upload'
  | 'smart-glasses'
  | 'ir-depth-scanner';

export interface FaceSample {
  id: string;
  modality: FaceModality;
  vector: number[];
  capturedAt: string;
  source: CaptureSource;
  angleLabel?: string;
  quality?: number;
  thumbnailDataUrl?: string;
}

export interface Person {
  id: string;
  name: string;
  phoneticHint?: string;
  nickname?: string;
  relationship?: string;
  visualMnemonic?: string;
  notes: string;
  tags: string[];
  primaryPhotoDataUrl?: string;
  faceSamples: FaceSample[];
  createdAt: string;
  updatedAt: string;
  lastSeenAt?: string;
}

export interface Encounter {
  id: string;
  title: string;
  location?: string;
  date: string;
  notes: string;
  personIds: string[];
  tags: string[];
  createdAt: string;
}

export type RecallRating = 'again' | 'hard' | 'good' | 'easy';

export interface RecallCard {
  personId: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  nextReviewAt: string;
  lastReviewedAt?: string;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface FaceProbe {
  modality: FaceModality;
  vector: number[];
}

export interface MatchCandidate {
  personId: string;
  personName: string;
  score: number;
  distance: number;
  confidence: ConfidenceLevel;
  matchedModalities: FaceModality[];
  matchedSampleCount: number;
}

export interface WearableHudCue {
  personId: string;
  primaryLine: string;
  secondaryLine: string;
  mnemonicLine?: string;
  whisperText: string;
  confidence: ConfidenceLevel;
  score: number;
  timestamp: string;
  displayDurationMs: number;
}

export interface VaultSnapshot {
  version: 1;
  exportedAt: string;
  people: Person[];
  encounters: Encounter[];
  recallCards: RecallCard[];
}
