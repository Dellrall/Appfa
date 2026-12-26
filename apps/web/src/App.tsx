import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import {
  getDueCards,
  type Encounter,
  type Person,
  type RecallCard,
  type WearableHudCue,
} from '@appfa/core';
import {
  exportVaultJson,
  importVaultJson,
  loadVault,
  removeEncounter,
  removePerson,
  saveEncounter,
  savePerson,
  saveRecallCard,
  wipeVault,
} from './db/vault';
import { ensureFaceModelsLoaded, type EngineLoadState } from './ml/faceEngine';
import { Navigation, type AppTab } from './components/Navigation';
import { PeopleView } from './components/PeopleView';
import { PersonModal } from './components/PersonModal';
import { ScanView } from './components/ScanView';
import { EventsView } from './components/EventsView';
import { PracticeView } from './components/PracticeView';
import { WearableView } from './components/WearableView';
import { glassesBridge } from './wearable/glassesBridge';

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('scan');
  const [people, setPeople] = useState<Person[]>([]);
  const [encounters, setEncounters] = useState<Encounter[]>([]);
  const [recallCards, setRecallCards] = useState<RecallCard[]>([]);
  const [modelStatus, setModelStatus] = useState<EngineLoadState>('idle');
  const [loadingVault, setLoadingVault] = useState(true);
  const [lastHudCue, setLastHudCue] = useState<WearableHudCue | null>(null);

  const [personModalOpen, setPersonModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [prefilledSample, setPrefilledSample] = useState<{
    descriptor: number[];
    croppedDataUrl: string;
    quality: number;
  } | null>(null);

  const refreshVault = useCallback(async () => {
    const state = await loadVault();
    setPeople(state.people);
    setEncounters(state.encounters);
    setRecallCards(state.recallCards);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await refreshVault();
      } finally {
        setLoadingVault(false);
      }
    })();

    setModelStatus('loading');
    ensureFaceModelsLoaded()
      .then(() => setModelStatus('ready'))
      .catch(() => setModelStatus('error'));
  }, [refreshVault]);

  const dueCount = useMemo(() => {
    const cardsByPerson = new Map(recallCards.map((c) => [c.personId, c]));
    const fullCards: RecallCard[] = people.map(
      (p) =>
        cardsByPerson.get(p.id) ?? {
          personId: p.id,
          easeFactor: 2.5,
          intervalDays: 0,
          repetitions: 0,
          lapses: 0,
          nextReviewAt: p.createdAt,
        },
    );
    return getDueCards(fullCards).length;
  }, [people, recallCards]);

  async function handleSavePerson(person: Person) {
    await savePerson(person);
    await refreshVault();
  }

  async function handleDeletePerson(personId: string) {
    await removePerson(personId);
    await refreshVault();
  }

  async function handleSaveEncounter(encounter: Encounter) {
    await saveEncounter(encounter);
    await refreshVault();
  }

  async function handleDeleteEncounter(encounterId: string) {
    await removeEncounter(encounterId);
    await refreshVault();
  }

  async function handleReviewCard(card: RecallCard) {
    await saveRecallCard(card);
    await refreshVault();
  }

  async function handleQuickLogEncounter(person: Person) {
    const now = new Date().toISOString();
    await saveEncounter({
      id: crypto.randomUUID(),
      title: `Spotted ${person.name}`,
      date: now,
      notes: 'Quickly logged via Face Recall Scanner.',
      personIds: [person.id],
      tags: ['quick-scan'],
      createdAt: now,
    });
    await refreshVault();
  }

  async function handleExportVault() {
    const json = await exportVaultJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `appfa-vault-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportVault(jsonText: string) {
    await importVaultJson(jsonText);
    await refreshVault();
  }

  async function handleWipeVault() {
    await wipeVault();
    await refreshVault();
  }

  const glassesStatus = glassesBridge.getStatus();

  return (
    <div className="min-h-screen bg-[#090b10] pb-24 text-slate-100">
      {/* Top status bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090b10]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-white">
                Appfa
              </span>
              <span className="ml-2 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                Second Brain
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                modelStatus === 'ready'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : modelStatus === 'loading'
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {modelStatus === 'loading' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <ShieldCheck className="h-3 w-3" />
              )}
              {modelStatus === 'ready'
                ? 'Local AI Ready'
                : modelStatus === 'loading'
                  ? 'Loading Models…'
                  : 'Model Error'}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-5">
        {loadingVault ? (
          <div className="flex items-center justify-center py-20 text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Opening local vault…
          </div>
        ) : (
          <>
            {activeTab === 'scan' && (
              <ScanView
                people={people}
                encounters={encounters}
                modelStatus={modelStatus}
                onEnrollUnknown={(sample) => {
                  setEditingPerson(null);
                  setPrefilledSample(sample);
                  setPersonModalOpen(true);
                }}
                onQuickLogEncounter={handleQuickLogEncounter}
                onHudCueTriggered={setLastHudCue}
              />
            )}

            {activeTab === 'people' && (
              <PeopleView
                people={people}
                encounters={encounters}
                onAddPerson={() => {
                  setEditingPerson(null);
                  setPrefilledSample(null);
                  setPersonModalOpen(true);
                }}
                onEditPerson={(person) => {
                  setEditingPerson(person);
                  setPrefilledSample(null);
                  setPersonModalOpen(true);
                }}
                onDeletePerson={handleDeletePerson}
              />
            )}

            {activeTab === 'events' && (
              <EventsView
                people={people}
                encounters={encounters}
                onSaveEncounter={handleSaveEncounter}
                onDeleteEncounter={handleDeleteEncounter}
              />
            )}

            {activeTab === 'practice' && (
              <PracticeView
                people={people}
                encounters={encounters}
                recallCards={recallCards}
                onReviewCard={handleReviewCard}
              />
            )}

            {activeTab === 'wearable' && (
              <WearableView
                lastCue={lastHudCue}
                onExportVault={handleExportVault}
                onImportVault={handleImportVault}
                onWipeVault={handleWipeVault}
              />
            )}
          </>
        )}
      </main>

      <Navigation
        activeTab={activeTab}
        onChange={setActiveTab}
        dueCount={dueCount}
        glassesConnected={glassesStatus.mode !== 'disconnected'}
      />

      {personModalOpen && (
        <PersonModal
          initialPerson={editingPerson}
          prefilledSample={prefilledSample}
          onClose={() => {
            setPersonModalOpen(false);
            setEditingPerson(null);
            setPrefilledSample(null);
          }}
          onSave={handleSavePerson}
        />
      )}
    </div>
  );
}
