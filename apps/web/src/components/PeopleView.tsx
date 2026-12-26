import { useMemo, useState } from 'react';
import {
  Edit3,
  MapPin,
  Plus,
  ScanFace,
  Search,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react';
import {
  getLatestEncounterForPerson,
  searchPeople,
  type Encounter,
  type Person,
} from '@appfa/core';

interface PeopleViewProps {
  people: Person[];
  encounters: Encounter[];
  onAddPerson: () => void;
  onEditPerson: (person: Person) => void;
  onDeletePerson: (personId: string) => Promise<void>;
}

export function PeopleView({
  people,
  encounters,
  onAddPerson,
  onEditPerson,
  onDeletePerson,
}: PeopleViewProps) {
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | undefined>(undefined);

  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const p of people) {
      for (const t of p.tags) tagSet.add(t);
    }
    return Array.from(tagSet).sort();
  }, [people]);

  const filtered = useMemo(
    () => searchPeople(people, encounters, query, selectedTag),
    [people, encounters, query, selectedTag],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">People Vault</h1>
          <p className="text-xs text-slate-400">
            {people.length} saved · {people.filter((p) => p.faceSamples.length > 0).length} face-enrolled locally
          </p>
        </div>
        <button
          type="button"
          onClick={onAddPerson}
          className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400"
        >
          <Plus className="h-4 w-4" />
          Add Person
        </button>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, glasses, meetup, neighborhood, notes..."
          className="w-full rounded-2xl border border-slate-800 bg-[#10141f] py-3 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-emerald-500/70 focus:outline-none"
        />
      </div>

      {/* Tag filters */}
      {allTags.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedTag(undefined)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
              !selectedTag
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            All
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(selectedTag === tag ? undefined : tag)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                selectedTag === tag
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* People list */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-800 bg-[#0f131d] px-6 py-12 text-center">
          <UserRound className="mx-auto mb-3 h-10 w-10 text-slate-600" />
          <p className="text-sm font-medium text-slate-200">
            {people.length === 0
              ? 'Your facial memory vault is empty'
              : 'No people match your search'}
          </p>
          <p className="mx-auto mt-1 max-w-xs text-xs text-slate-400">
            {people.length === 0
              ? 'Add someone you met with a photo or live camera scan so Appfa can recognize them next time.'
              : 'Try searching by a visual hook (like "glasses") or where you met them.'}
          </p>
          {people.length === 0 && (
            <button
              type="button"
              onClick={onAddPerson}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              Add First Person
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((person) => {
            const latest = getLatestEncounterForPerson(person.id, encounters);
            return (
              <div
                key={person.id}
                className="rounded-2xl border border-slate-800/90 bg-[#10141f] p-4 transition hover:border-slate-700"
              >
                <div className="flex gap-3.5">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-800">
                    {person.primaryPhotoDataUrl ? (
                      <img
                        src={person.primaryPhotoDataUrl}
                        alt={person.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-lg font-bold text-slate-400">
                        {person.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-semibold text-white">
                          {person.name}
                          {person.phoneticHint && (
                            <span className="ml-2 text-xs font-normal text-slate-400">
                              ({person.phoneticHint})
                            </span>
                          )}
                        </h3>
                        {person.relationship && (
                          <p className="truncate text-xs text-emerald-300/90">
                            {person.relationship}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditPerson(person)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                          title="Edit person"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Remove ${person.name} from your local vault?`)) {
                              void onDeletePerson(person.id);
                            }
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                          title="Delete person"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {person.visualMnemonic && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-200/90">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <span className="truncate">{person.visualMnemonic}</span>
                      </p>
                    )}

                    {person.notes && (
                      <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                        {person.notes}
                      </p>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          person.faceSamples.length > 0
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <ScanFace className="h-3 w-3" />
                        {person.faceSamples.length > 0
                          ? `${person.faceSamples.length} face ${person.faceSamples.length === 1 ? 'sample' : 'samples'}`
                          : 'No face enrolled'}
                      </span>

                      {latest && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-300">
                          <MapPin className="h-3 w-3" />
                          {latest.title}
                        </span>
                      )}

                      {person.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-300"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
