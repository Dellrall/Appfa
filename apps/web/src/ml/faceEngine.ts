import * as faceapi from '@vladmandic/face-api';

export interface DetectedFace {
  box: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  detectionScore: number;
  descriptor: number[];
  croppedDataUrl: string;
  quality: number;
}

export type EngineLoadState = 'idle' | 'loading' | 'ready' | 'error';

let loadPromise: Promise<void> | null = null;
let currentState: EngineLoadState = 'idle';
let lastError: string | null = null;

export function getFaceEngineState(): { state: EngineLoadState; error: string | null } {
  return { state: currentState, error: lastError };
}

/**
 * Loads TinyFaceDetector, 68-point tiny landmark detector, and 128D ResNet face recognition
 * strictly from local /models static assets (zero external network calls).
 */
export async function ensureFaceModelsLoaded(): Promise<void> {
  if (currentState === 'ready') return;
  if (loadPromise) return loadPromise;

  currentState = 'loading';
  lastError = null;

  loadPromise = (async () => {
    try {
      const modelPath = '/models';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelPath),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(modelPath),
        faceapi.nets.faceRecognitionNet.loadFromUri(modelPath),
      ]);
      currentState = 'ready';
    } catch (err) {
      currentState = 'error';
      lastError = err instanceof Error ? err.message : 'Failed loading local face models';
      loadPromise = null;
      throw err;
    }
  })();

  return loadPromise;
}

function cropFaceToDataUrl(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number },
  outputSize = 224,
): string {
  const srcWidth =
    source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const srcHeight =
    source instanceof HTMLVideoElement ? source.videoHeight : source.height;

  const padX = box.width * 0.28;
  const padY = box.height * 0.32;
  const sx = Math.max(0, box.x - padX);
  const sy = Math.max(0, box.y - padY);
  const sw = Math.min(srcWidth - sx, box.width + padX * 2);
  const sh = Math.min(srcHeight - sy, box.height + padY * 2);

  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Center-crop to square
  const side = Math.min(sw, sh);
  const offsetX = sx + (sw - side) / 2;
  const offsetY = sy + (sh - side) / 2;

  ctx.drawImage(source, offsetX, offsetY, side, side, 0, 0, outputSize, outputSize);
  return canvas.toDataURL('image/jpeg', 0.82);
}

function estimateQuality(
  box: { width: number; height: number },
  frameWidth: number,
  frameHeight: number,
  detectionScore: number,
): number {
  const areaRatio = (box.width * box.height) / Math.max(1, frameWidth * frameHeight);
  const sizeScore = Math.min(1, areaRatio / 0.08);
  return Number((detectionScore * 0.65 + sizeScore * 0.35).toFixed(2));
}

export async function detectFacesWithEmbeddings(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  options?: { scoreThreshold?: number; inputSize?: number },
): Promise<DetectedFace[]> {
  await ensureFaceModelsLoaded();

  const detectorOptions = new faceapi.TinyFaceDetectorOptions({
    inputSize: options?.inputSize ?? 320,
    scoreThreshold: options?.scoreThreshold ?? 0.45,
  });

  const detections = await faceapi
    .detectAllFaces(input, detectorOptions)
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  const frameWidth =
    input instanceof HTMLVideoElement ? input.videoWidth : input.width;
  const frameHeight =
    input instanceof HTMLVideoElement ? input.videoHeight : input.height;

  return detections
    .map((item) => {
      const box = {
        x: item.detection.box.x,
        y: item.detection.box.y,
        width: item.detection.box.width,
        height: item.detection.box.height,
      };
      return {
        box,
        detectionScore: Number(item.detection.score.toFixed(3)),
        descriptor: Array.from(item.descriptor),
        croppedDataUrl: cropFaceToDataUrl(input, box),
        quality: estimateQuality(box, frameWidth, frameHeight, item.detection.score),
      };
    })
    .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode uploaded image'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

export function imageToThumbnailDataUrl(img: HTMLImageElement, maxDim = 320): string {
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}
