import type { Person, RecallCard, RecallRating } from './types.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_MINUTE = 60 * 1000;

export function createRecallCard(personId: string, now: Date = new Date()): RecallCard {
  return {
    personId,
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    nextReviewAt: now.toISOString(),
  };
}

/**
 * SM-2 inspired spaced-repetition scheduling tailored for remembering faces & names.
 * - again: re-queue in 10 minutes
 * - hard: short interval boost, slight ease penalty
 * - good: standard SM-2 progression (1d -> 4d -> interval * EF)
 * - easy: accelerated progression + ease bonus
 */
export function reviewRecallCard(
  card: RecallCard,
  rating: RecallRating,
  now: Date = new Date(),
): RecallCard {
  let { easeFactor, intervalDays, repetitions, lapses } = card;
  let nextTimestampMs = now.getTime();

  if (rating === 'again') {
    repetitions = 0;
    lapses += 1;
    intervalDays = 0;
    easeFactor = Math.max(1.3, easeFactor - 0.2);
    nextTimestampMs += 10 * MS_PER_MINUTE;
  } else if (rating === 'hard') {
    repetitions = Math.max(1, repetitions);
    intervalDays = intervalDays === 0 ? 0.5 : Math.max(1, Math.round(intervalDays * 1.2));
    easeFactor = Math.max(1.3, easeFactor - 0.15);
    nextTimestampMs += intervalDays * MS_PER_DAY;
  } else if (rating === 'good') {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 4;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
    nextTimestampMs += intervalDays * MS_PER_DAY;
  } else {
    // easy
    if (repetitions === 0) {
      intervalDays = 3;
    } else if (repetitions === 1) {
      intervalDays = 7;
    } else {
      intervalDays = Math.max(2, Math.round(intervalDays * easeFactor * 1.3));
    }
    repetitions += 1;
    easeFactor = Math.min(3.0, easeFactor + 0.15);
    nextTimestampMs += intervalDays * MS_PER_DAY;
  }

  return {
    personId: card.personId,
    easeFactor: Number(easeFactor.toFixed(2)),
    intervalDays,
    repetitions,
    lapses,
    lastReviewedAt: now.toISOString(),
    nextReviewAt: new Date(nextTimestampMs).toISOString(),
  };
}

export function getDueCards(cards: readonly RecallCard[], now: Date = new Date()): RecallCard[] {
  const nowMs = now.getTime();
  return cards
    .filter((card) => new Date(card.nextReviewAt).getTime() <= nowMs)
    .sort((a, b) => new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime());
}

export interface MemoryStats {
  totalPeople: number;
  enrolledBiometricCount: number;
  dueForReview: number;
  masteredCount: number;
  averageEase: number;
}

export function getMemoryStats(
  people: readonly Person[],
  cards: readonly RecallCard[],
  now: Date = new Date(),
): MemoryStats {
  const due = getDueCards(cards, now);
  const mastered = cards.filter((c) => c.intervalDays >= 14 && c.repetitions >= 3);
  const avgEase =
    cards.length === 0
      ? 2.5
      : Number(
          (cards.reduce((sum, c) => sum + c.easeFactor, 0) / cards.length).toFixed(2),
        );

  return {
    totalPeople: people.length,
    enrolledBiometricCount: people.filter((p) => p.faceSamples.length > 0).length,
    dueForReview: due.length,
    masteredCount: mastered.length,
    averageEase: avgEase,
  };
}
