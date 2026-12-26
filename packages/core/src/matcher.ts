import type {
  ConfidenceLevel,
  FaceModality,
  FaceProbe,
  MatchCandidate,
  Person,
} from './types.js';

export interface MatchOptions {
  /** Maximum Euclidean distance considered a plausible candidate for 128D embeddings. */
  maxDistance?: number;
  /** Maximum number of candidates to return. */
  limit?: number;
  /** Per-modality fusion weights when multiple sensors (e.g. RGB + IR/3D) are supplied. */
  modalityWeights?: Partial<Record<FaceModality, number>>;
}

const DEFAULT_MODALITY_WEIGHTS: Record<FaceModality, number> = {
  'rgb-128d': 1.0,
  'ir-nir-128d': 1.15,
  'depth-3d-mesh': 1.25,
};

export function euclideanDistance(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    throw new Error(`Vector length mismatch: ${a.length} vs ${b.length}`);
  }
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    throw new Error(`Vector length mismatch: ${a.length} vs ${b.length}`);
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function computeCentroid(vectors: readonly (readonly number[])[]): number[] {
  if (vectors.length === 0) return [];
  const dim = vectors[0]?.length ?? 0;
  const centroid = new Array<number>(dim).fill(0);
  for (const vec of vectors) {
    if (vec.length !== dim) {
      throw new Error(`Cannot average vectors of differing dimensions (${vec.length} vs ${dim})`);
    }
    for (let i = 0; i < dim; i += 1) {
      centroid[i] = (centroid[i] ?? 0) + (vec[i] ?? 0);
    }
  }
  for (let i = 0; i < dim; i += 1) {
    centroid[i] = (centroid[i] ?? 0) / vectors.length;
  }
  return centroid;
}

/**
 * Converts a distance/similarity measurement into a calibrated [0, 1] confidence score.
 * For ResNet-34 128D face descriptors (@vladmandic/face-api), Euclidean distance:
 * - <= 0.35 -> ~0.95+
 * - 0.45    -> ~0.78 (high confidence threshold)
 * - 0.55    -> ~0.58 (medium confidence threshold)
 * - >= 0.72 -> ~0.0
 */
export function distanceToScore(distance: number, modality: FaceModality): number {
  const cutoff = modality === 'depth-3d-mesh' ? 0.65 : 0.72;
  const normalized = Math.max(0, Math.min(1, 1 - distance / cutoff));
  // Gentle S-curve emphasis so close matches stand out cleanly
  return Number(Math.pow(normalized, 0.85).toFixed(4));
}

export function classifyConfidence(distance: number, score: number): ConfidenceLevel {
  if (distance <= 0.46 || score >= 0.72) return 'high';
  if (distance <= 0.58 || score >= 0.45) return 'medium';
  return 'low';
}

/**
 * Matches one or more biometric probes (e.g. RGB embedding alone, or RGB + IR/3D depth fused)
 * against all enrolled people locally.
 */
export function matchFaceProbes(
  probes: readonly FaceProbe[],
  people: readonly Person[],
  options: MatchOptions = {},
): MatchCandidate[] {
  const maxDistance = options.maxDistance ?? 0.64;
  const limit = options.limit ?? 5;
  const weights: Record<FaceModality, number> = {
    ...DEFAULT_MODALITY_WEIGHTS,
    ...options.modalityWeights,
  };

  if (probes.length === 0 || people.length === 0) return [];

  const results: MatchCandidate[] = [];

  for (const person of people) {
    if (person.faceSamples.length === 0) continue;

    let weightedScoreSum = 0;
    let weightedDistanceSum = 0;
    let totalWeight = 0;
    const matchedModalities: FaceModality[] = [];
    let matchedSampleCount = 0;

    for (const probe of probes) {
      const compatible = person.faceSamples.filter(
        (sample) =>
          sample.modality === probe.modality && sample.vector.length === probe.vector.length,
      );
      if (compatible.length === 0) continue;

      const distances = compatible.map((sample) =>
        euclideanDistance(probe.vector, sample.vector),
      );
      const bestDistance = Math.min(...distances);

      // Combine best individual sample with centroid distance when multiple angles exist
      let effectiveDistance = bestDistance;
      if (compatible.length >= 2) {
        const centroid = computeCentroid(compatible.map((s) => s.vector));
        const centroidDistance = euclideanDistance(probe.vector, centroid);
        effectiveDistance = bestDistance * 0.65 + centroidDistance * 0.35;
      }

      const modalityScore = distanceToScore(effectiveDistance, probe.modality);
      const weight = weights[probe.modality] ?? 1.0;

      weightedScoreSum += modalityScore * weight;
      weightedDistanceSum += effectiveDistance * weight;
      totalWeight += weight;
      matchedModalities.push(probe.modality);
      matchedSampleCount += compatible.length;
    }

    if (totalWeight === 0) continue;

    const avgDistance = Number((weightedDistanceSum / totalWeight).toFixed(4));
    const avgScore = Number((weightedScoreSum / totalWeight).toFixed(4));

    if (avgDistance <= maxDistance) {
      results.push({
        personId: person.id,
        personName: person.name,
        score: avgScore,
        distance: avgDistance,
        confidence: classifyConfidence(avgDistance, avgScore),
        matchedModalities,
        matchedSampleCount,
      });
    }
  }

  return results
    .sort((a, b) => a.distance - b.distance || b.score - a.score)
    .slice(0, limit);
}

export function matchSingleEmbedding(
  vector: readonly number[],
  people: readonly Person[],
  modality: FaceModality = 'rgb-128d',
  options: MatchOptions = {},
): MatchCandidate[] {
  return matchFaceProbes([{ modality, vector: [...vector] }], people, options);
}
