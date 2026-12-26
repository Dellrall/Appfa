export interface Point3D {
  x: number;
  y: number;
  z: number;
}

/**
 * 13 canonical anatomical 3D facial anchors extractable from:
 * - iOS ARKit ARFaceAnchor (TrueDepth 1,220-vertex mesh)
 * - Rear LiDAR / Time-of-Flight 3D facial keypoints
 * - Multi-view stereo / NIR structured light cameras
 */
export interface CanonicalFaceMesh3D {
  leftEyeOuter: Point3D;
  leftEyeInner: Point3D;
  rightEyeInner: Point3D;
  rightEyeOuter: Point3D;
  browCenter: Point3D;
  noseBridge: Point3D;
  noseTip: Point3D;
  leftCheek: Point3D;
  rightCheek: Point3D;
  upperLip: Point3D;
  chin: Point3D;
  leftJaw: Point3D;
  rightJaw: Point3D;
}

/**
 * Reference vertex indices on Apple's 1,220-vertex ARFaceGeometry mesh topology.
 * Used by the iOS AppfaTrueDepth native Swift module.
 */
export const ARKIT_CANONICAL_VERTEX_INDICES: Record<keyof CanonicalFaceMesh3D, number> = {
  noseTip: 9,
  noseBridge: 14,
  browCenter: 17,
  upperLip: 24,
  chin: 1049,
  leftEyeInner: 1109,
  leftEyeOuter: 1094,
  rightEyeInner: 1061,
  rightEyeOuter: 1076,
  leftCheek: 874,
  rightCheek: 444,
  leftJaw: 991,
  rightJaw: 562,
};

function sub(a: Point3D, b: Point3D): Point3D {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add(a: Point3D, b: Point3D): Point3D {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(a: Point3D, factor: number): Point3D {
  return { x: a.x * factor, y: a.y * factor, z: a.z * factor };
}

function dot(a: Point3D, b: Point3D): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Point3D, b: Point3D): Point3D {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function norm(a: Point3D): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

function normalize(a: Point3D): Point3D {
  const len = norm(a);
  if (len < 1e-8) return { x: 0, y: 0, z: 0 };
  return scale(a, 1 / len);
}

function dist3D(a: Point3D, b: Point3D): number {
  return norm(sub(a, b));
}

/**
 * Extracts a pose-invariant and scale-invariant 54-dimensional 3D biometric geometry
 * descriptor (`depth-3d-mesh` modality) from a canonical 3D facial mesh.
 *
 * 1. Centers coordinates on the midpoint between both eyes.
 * 2. Normalizes scale by inter-ocular distance (distance-invariant).
 * 3. Projects into an orthonormal face-local coordinate basis (rotation-invariant).
 * 4. Appends anatomical ratios & Z-depth prominence features (nose, brow, cheekbones, jaw).
 */
export function extractDepth3DDescriptor(mesh: CanonicalFaceMesh3D): number[] {
  const leftEyeCenter = scale(add(mesh.leftEyeOuter, mesh.leftEyeInner), 0.5);
  const rightEyeCenter = scale(add(mesh.rightEyeOuter, mesh.rightEyeInner), 0.5);
  const origin = scale(add(leftEyeCenter, rightEyeCenter), 0.5);

  const iod = dist3D(leftEyeCenter, rightEyeCenter);
  if (iod < 1e-5) {
    throw new Error('Invalid 3D face mesh: inter-ocular distance is too small');
  }

  // Face-local orthonormal basis:
  // xAxis: left eye -> right eye
  // yAxis: chin -> brow (orthogonalized against xAxis)
  // zAxis: outward face normal (xAxis x yAxis)
  const xAxis = normalize(sub(rightEyeCenter, leftEyeCenter));
  const rawUp = sub(mesh.browCenter, mesh.chin);
  const upProjected = sub(rawUp, scale(xAxis, dot(rawUp, xAxis)));
  const yAxis = normalize(upProjected);
  const zAxis = normalize(cross(xAxis, yAxis));

  const orderedPoints: Point3D[] = [
    mesh.leftEyeOuter,
    mesh.leftEyeInner,
    mesh.rightEyeInner,
    mesh.rightEyeOuter,
    mesh.browCenter,
    mesh.noseBridge,
    mesh.noseTip,
    mesh.leftCheek,
    mesh.rightCheek,
    mesh.upperLip,
    mesh.chin,
    mesh.leftJaw,
    mesh.rightJaw,
  ];

  const localCoords: Point3D[] = orderedPoints.map((pt) => {
    const rel = sub(pt, origin);
    return {
      x: dot(rel, xAxis) / iod,
      y: dot(rel, yAxis) / iod,
      z: dot(rel, zAxis) / iod,
    };
  });

  // 39 normalized 3D coordinates (scaled gently so Euclidean distances calibrate cleanly with matcher)
  const descriptor: number[] = [];
  for (const p of localCoords) {
    descriptor.push(
      Number((p.x * 0.25).toFixed(5)),
      Number((p.y * 0.25).toFixed(5)),
      Number((p.z * 0.35).toFixed(5)),
    );
  }

  // 15 anatomical geometric & depth ratios
  const ratios: number[] = [
    dist3D(mesh.leftEyeInner, mesh.rightEyeInner) / iod,
    dist3D(mesh.leftEyeOuter, mesh.rightEyeOuter) / iod,
    dist3D(mesh.browCenter, mesh.noseTip) / iod,
    dist3D(mesh.noseBridge, mesh.noseTip) / iod,
    dist3D(mesh.noseTip, mesh.upperLip) / iod,
    dist3D(mesh.noseTip, mesh.chin) / iod,
    dist3D(mesh.browCenter, mesh.chin) / iod,
    dist3D(mesh.leftCheek, mesh.rightCheek) / iod,
    dist3D(mesh.leftJaw, mesh.rightJaw) / iod,
    dist3D(mesh.leftCheek, mesh.noseTip) / iod,
    dist3D(mesh.rightCheek, mesh.noseTip) / iod,
    dist3D(mesh.leftJaw, mesh.chin) / iod,
    dist3D(mesh.rightJaw, mesh.chin) / iod,
    // Nose Z-prominence relative to cheek plane
    (localCoords[6]!.z - (localCoords[7]!.z + localCoords[8]!.z) / 2),
    // Brow-to-chin depth taper
    (localCoords[4]!.z - localCoords[10]!.z),
  ];

  for (const r of ratios) {
    descriptor.push(Number((r * 0.2).toFixed(5)));
  }

  return descriptor;
}

/**
 * Generates a realistic synthetic CanonicalFaceMesh3D for testing & simulator previews.
 */
export function createSampleFaceMesh3D(variation = 0): CanonicalFaceMesh3D {
  const v = variation;
  return {
    leftEyeOuter: { x: -0.048 - v * 0.002, y: 0.025, z: -0.014 },
    leftEyeInner: { x: -0.018, y: 0.024, z: -0.006 },
    rightEyeInner: { x: 0.018, y: 0.024, z: -0.006 },
    rightEyeOuter: { x: 0.048 + v * 0.002, y: 0.025, z: -0.014 },
    browCenter: { x: 0, y: 0.042 + v * 0.003, z: 0.003 },
    noseBridge: { x: 0, y: 0.02, z: 0.009 + v * 0.002 },
    noseTip: { x: 0, y: -0.008, z: 0.028 + v * 0.006 },
    leftCheek: { x: -0.056 - v * 0.004, y: -0.012, z: -0.009 },
    rightCheek: { x: 0.056 + v * 0.004, y: -0.012, z: -0.009 },
    upperLip: { x: 0, y: -0.032 - v * 0.002, z: 0.012 },
    chin: { x: 0, y: -0.082 - v * 0.005, z: 0.004 + v * 0.003 },
    leftJaw: { x: -0.052 - v * 0.004, y: -0.054, z: -0.028 },
    rightJaw: { x: 0.052 + v * 0.004, y: -0.054, z: -0.028 },
  };
}
