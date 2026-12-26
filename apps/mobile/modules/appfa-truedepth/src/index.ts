import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  createSampleFaceMesh3D,
  extractDepth3DDescriptor,
  type CanonicalFaceMesh3D,
} from '@appfa/core';

export interface TrueDepthCapabilities {
  platform: string;
  supportsTrueDepth: boolean;
  supportsLidar: boolean;
  trueDepthVertexCount: number;
  notes: string;
}

export interface TrueDepthMeshCaptureResult {
  sensor: 'ios-truedepth-arkit' | 'simulated-truedepth';
  vertexCount: number;
  distanceMeters: number;
  mesh: CanonicalFaceMesh3D;
  descriptor: number[];
}

export interface RearLidarDepthResult {
  sensor: 'ios-lidar-scenedepth' | 'simulated-lidar';
  width: number;
  height: number;
  centerDistanceMeters: number;
}

interface NativeAppfaTrueDepthModule {
  getSensorCapabilities(): TrueDepthCapabilities;
  captureTrueDepthFaceMesh(timeoutMs: number): Promise<{
    sensor: 'ios-truedepth-arkit';
    vertexCount: number;
    distanceMeters: number;
    mesh: CanonicalFaceMesh3D;
  }>;
  captureRearLidarDepth(timeoutMs: number): Promise<{
    sensor: 'ios-lidar-scenedepth';
    width: number;
    height: number;
    centerDistanceMeters: number;
  }>;
}

const nativeModule =
  requireOptionalNativeModule<NativeAppfaTrueDepthModule>('AppfaTrueDepth');

export function getTrueDepthCapabilities(): TrueDepthCapabilities {
  if (nativeModule) {
    return nativeModule.getSensorCapabilities();
  }
  return {
    platform: 'expo-js-fallback',
    supportsTrueDepth: false,
    supportsLidar: false,
    trueDepthVertexCount: 0,
    notes:
      'Native ARKit TrueDepth module requires an iOS dev build (`npx expo run:ios`). Simulator fallback is available for testing 54D 3D matching.',
  };
}

export async function captureTrueDepthDescriptor(options?: {
  timeoutMs?: number;
  allowSimulatedFallback?: boolean;
  simulationVariation?: number;
}): Promise<TrueDepthMeshCaptureResult> {
  const timeoutMs = options?.timeoutMs ?? 4000;
  if (nativeModule) {
    const caps = nativeModule.getSensorCapabilities();
    if (caps.supportsTrueDepth) {
      const raw = await nativeModule.captureTrueDepthFaceMesh(timeoutMs);
      return {
        ...raw,
        descriptor: extractDepth3DDescriptor(raw.mesh),
      };
    }
  }

  if (options?.allowSimulatedFallback) {
    const mesh = createSampleFaceMesh3D(options.simulationVariation ?? 0);
    return {
      sensor: 'simulated-truedepth',
      vertexCount: 1220,
      distanceMeters: 0.42,
      mesh,
      descriptor: extractDepth3DDescriptor(mesh),
    };
  }

  throw new Error(
    'iOS ARKit TrueDepth is not available on this runtime. Build with `npx expo run:ios` on a Face ID iPhone, or enable simulated 3D testing.',
  );
}

export async function captureRearLidarDepth(options?: {
  timeoutMs?: number;
  allowSimulatedFallback?: boolean;
}): Promise<RearLidarDepthResult> {
  const timeoutMs = options?.timeoutMs ?? 3000;
  if (nativeModule) {
    const caps = nativeModule.getSensorCapabilities();
    if (caps.supportsLidar) {
      return nativeModule.captureRearLidarDepth(timeoutMs);
    }
  }

  if (options?.allowSimulatedFallback) {
    return {
      sensor: 'simulated-lidar',
      width: 256,
      height: 192,
      centerDistanceMeters: 1.65,
    };
  }

  throw new Error('Rear LiDAR is only available on iPhone Pro / iPad Pro native builds.');
}
