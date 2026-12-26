import { useMemo, useState } from 'react';
import { Calendar, MapPin, Plus, Trash2, Users } from 'lucide-react';
import type { Encounter, Person } from '@appfa/core';

interface EventsViewProps {
  people: Person[];
  encounters: Encounter[];
  onSaveEncounter: (encounter: Encounter) => Promise<void>;
  onDeleteEncounter: (encounterId: string) => Promise<void>;
}

export function EventsView({
  people,
  encounters,
  onSaveEncounter,
  onDeleteEncounter,
}: EventsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [selectedPersonIds, setSelectedPersonIds] = useState<string[]>([]);

  const peopleById = useMemo(
    () => new Map(people.map((p) => [p.id, p])),
    [people],
  );

  const sortedEncounters = useMemo(
    () =>
      [...encounters].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      ),
    [encounters],
  );

  function togglePerson(id: string) {
    setSelectedPersonIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const encounter: Encounter = {
      id: crypto.randomUUID(),
      title: title.trim(),
      location: location.trim() || undefined,
      date: new Date(`${date}T12:00:00`).toISOString(),
      notes: notes.trim(),
      personIds: selectedPersonIds,
      tags: [],
      createdAt: new Date().toISOString(),
    };
    await onSaveEncounter(encounter);
    setTitle('');
    setLocation('');
    setNotes('');
    setSelectedPersonIds([]);
    setShowForm(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Events & Places</h1>
          <p className="text-xs text-slate-400">
            Anchor faces to where & when you met them
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          <Plus className="h-4 w-4" />
          Log Event
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-3xl border border-slate-800 bg-[#10141f] p-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Event / Occasion *
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Hardware Meetup, Alex's Dinner"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Location / Venue
              </label>
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Blue Bottle SoMa"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              People you met there ({selectedPersonIds.length} selected)
            </label>
            {people.length === 0 ? (
              <p className="text-xs text-slate-500">
                Add people in the People tab first to link them to events.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {people.map((person) => {
                  const selected = selectedPersonIds.includes(person.id);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => togglePerson(person.id)}
                      className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                        selected
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {person.primaryPhotoDataUrl && (
                        <img
                          src={person.primaryPhotoDataUrl}
                          alt={person.name}
                          className="h-4 w-4 rounded-full object-cover"
                        />
                      )}
                      {person.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What happened, topics discussed, follow-ups..."
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Save Event
            </button>
          </div>
        </form>
      )}

      {sortedEncounters.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-800 bg-[#0f131d] px-6 py-12 text-center">
          <MapPin className="mx-auto mb-3 h-10 w-10 text-slate-600" />
          <p className="text-sm font-medium text-slate-200">No encounters logged yet</p>
          <p className="mx-auto mt-1 max-w-xs text-xs text-slate-400">
            Logging where you met someone feeds directly into your Smart Glasses HUD cue and memory flashcards.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sortedEncounters.map((enc) => (
            <div
              key={enc.id}
              className="rounded-2xl border border-slate-800 bg-[#10141f] p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">{enc.title}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-500" />
                      {new Date(enc.date).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                    {enc.location && (
                      <span className="inline-flex items-center gap-1 text-sky-300">
                        <MapPin className="h-3.5 w-3.5" />
                        {enc.location}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteEncounter(enc.id)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                  title="Delete event"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {enc.notes && (
                <p className="mt-2 text-xs text-slate-300">{enc.notes}</p>
              )}

              {enc.personIds.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Users className="mr-1 h-3.5 w-3.5 text-slate-500" />
                  {enc.personIds.map((pid) => {
                    const p = peopleById.get(pid);
                    if (!p) return null;
                    return (
                      <span
                        key={pid}
                        className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-200"
                      >
                        {p.primaryPhotoDataUrl && (
                          <img
                            src={p.primaryPhotoDataUrl}
                            alt={p.name}
                            className="h-4 w-4 rounded-full object-cover"
                          />
                        )}
                        {p.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
