import { useMemo, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Eye,
  Lightbulb,
  MapPin,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  createRecallCard,
  getDueCards,
  getLatestEncounterForPerson,
  getMemoryStats,
  reviewRecallCard,
  type Encounter,
  type Person,
  type RecallCard,
  type RecallRating,
} from '@appfa/core';

interface PracticeViewProps {
  people: Person[];
  encounters: Encounter[];
  recallCards: RecallCard[];
  onReviewCard: (updated: RecallCard) => Promise<void>;
}

export function PracticeView({
  people,
  encounters,
  recallCards,
  onReviewCard,
}: PracticeViewProps) {
  const [practiceAhead, setPracticeAhead] = useState(false);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [revealed, setRevealed] = useState(false);
  const [sessionReviewed, setSessionReviewed] = useState(0);

  const normalizedCards = useMemo(() => {
    const byPerson = new Map(recallCards.map((c) => [c.personId, c]));
    return people.map((p) => byPerson.get(p.id) ?? createRecallCard(p.id));
  }, [people, recallCards]);

  const stats = useMemo(
    () => getMemoryStats(people, normalizedCards),
    [people, normalizedCards],
  );

  const queue = useMemo(() => {
    const due = getDueCards(normalizedCards);
    if (due.length > 0 || !practiceAhead) return due;
    return [...normalizedCards].sort(
      (a, b) => new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime(),
    );
  }, [normalizedCards, practiceAhead]);

  const currentCard = queue[0];
  const currentPerson = currentCard
    ? people.find((p) => p.id === currentCard.personId)
    : undefined;
  const latestEncounter = currentPerson
    ? getLatestEncounterForPerson(currentPerson.id, encounters)
    : undefined;

  async function handleRate(rating: RecallRating) {
    if (!currentCard) return;
    const updated = reviewRecallCard(currentCard, rating);
    await onReviewCard(updated);
    setRevealed(false);
    setHintLevel(0);
    setSessionReviewed((c) => c + 1);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Memory Trainer</h1>
          <p className="text-xs text-slate-400">
            Spaced-repetition flashcards · Face → Name recall
          </p>
        </div>
        <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300">
          {sessionReviewed} reviewed today
        </span>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-slate-800 bg-[#10141f] p-3 text-center">
          <p className="text-lg font-bold text-amber-400">{stats.dueForReview}</p>
          <p className="text-[11px] text-slate-400">Due Now</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-[#10141f] p-3 text-center">
          <p className="text-lg font-bold text-emerald-400">{stats.masteredCount}</p>
          <p className="text-[11px] text-slate-400">Mastered (14d+)</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-[#10141f] p-3 text-center">
          <p className="text-lg font-bold text-sky-400">{stats.totalPeople}</p>
          <p className="text-[11px] text-slate-400">In Vault</p>
        </div>
      </div>

      {people.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-800 bg-[#0f131d] px-6 py-12 text-center">
          <Brain className="mx-auto mb-3 h-10 w-10 text-slate-600" />
          <p className="text-sm font-medium text-slate-200">
            Add people to start training your memory
          </p>
          <p className="mx-auto mt-1 max-w-xs text-xs text-slate-400">
            Appfa schedules face-to-name drills right before you’re likely to forget them.
          </p>
        </div>
      ) : !currentPerson || !currentCard ? (
        <div className="rounded-3xl border border-emerald-500/30 bg-emerald-500/5 px-6 py-10 text-center">
          <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-400" />
          <p className="text-base font-semibold text-white">All caught up!</p>
          <p className="mx-auto mt-1 max-w-xs text-xs text-slate-400">
            Every face in your vault is freshly reinforced. Heading to an event? You can still warm up early.
          </p>
          <button
            type="button"
            onClick={() => setPracticeAhead(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Practice Ahead Anyway
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-slate-800 bg-[#10141f] shadow-xl">
          {/* Face prompt */}
          <div className="flex flex-col items-center p-6 text-center">
            <div className="h-44 w-44 overflow-hidden rounded-3xl border-2 border-slate-700 bg-slate-900 shadow-lg">
              {currentPerson.primaryPhotoDataUrl ? (
                <img
                  src={currentPerson.primaryPhotoDataUrl}
                  alt="Who is this?"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center p-4 text-slate-400">
                  <Brain className="mb-2 h-8 w-8 text-slate-600" />
                  <span className="text-xs">No photo saved</span>
                </div>
              )}
            </div>

            {!revealed ? (
              <div className="mt-5 w-full space-y-3">
                <p className="text-sm font-medium text-slate-300">
                  Do you remember their name?
                </p>

                {hintLevel >= 1 && (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Sparkles className="h-3.5 w-3.5" />
                      {currentPerson.visualMnemonic ||
                        currentPerson.relationship ||
                        'No visual hook saved yet'}
                    </span>
                  </div>
                )}

                {hintLevel >= 2 && (
                  <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <MapPin className="h-3.5 w-3.5" />
                      {latestEncounter
                        ? `Last met at ${latestEncounter.title}${latestEncounter.location ? ` (${latestEncounter.location})` : ''}`
                        : currentPerson.tags.length > 0
                          ? `Tags: ${currentPerson.tags.join(', ')}`
                          : 'No event logged yet'}
                    </span>
                  </div>
                )}

                <div className="flex justify-center gap-2 pt-2">
                  {hintLevel < 2 && (
                    <button
                      type="button"
                      onClick={() => setHintLevel((h) => (h === 0 ? 1 : 2))}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <Lightbulb className="h-4 w-4 text-amber-400" />
                      {hintLevel === 0 ? 'Show Hint' : 'Where We Met'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRevealed(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    <Eye className="h-4 w-4" />
                    Reveal Answer
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 w-full space-y-4">
                <div>
                  <h2 className="text-2xl font-bold text-white">{currentPerson.name}</h2>
                  {currentPerson.phoneticHint && (
                    <p className="text-xs text-emerald-300">
                      Pronounced: {currentPerson.phoneticHint}
                    </p>
                  )}
                  {currentPerson.relationship && (
                    <p className="mt-1 text-sm text-slate-300">
                      {currentPerson.relationship}
                    </p>
                  )}
                  {currentPerson.notes && (
                    <p className="mx-auto mt-2 max-w-sm text-xs text-slate-400">
                      {currentPerson.notes}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleRate('again')}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/15 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    Again
                    <span className="block text-[10px] font-normal text-rose-300/80">
                      10m
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRate('hard')}
                    className="rounded-xl border border-amber-500/40 bg-amber-500/15 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    Hard
                    <span className="block text-[10px] font-normal text-amber-300/80">
                      Soon
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRate('good')}
                    className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    Good
                    <span className="block text-[10px] font-normal text-emerald-300/80">
                      {currentCard.repetitions === 0
                        ? '1d'
                        : currentCard.repetitions === 1
                          ? '4d'
                          : `${Math.round(currentCard.intervalDays * currentCard.easeFactor)}d`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRate('easy')}
                    className="rounded-xl border border-sky-500/40 bg-sky-500/15 py-2.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                  >
                    Easy
                    <span className="block text-[10px] font-normal text-sky-300/80">
                      Boost
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
