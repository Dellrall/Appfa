import type { Encounter, Person } from './types.js';

export function searchPeople(
  people: readonly Person[],
  encounters: readonly Encounter[],
  query: string,
  activeTag?: string,
): Person[] {
  const normalizedQuery = query.trim().toLowerCase();
  const normalizedTag = activeTag?.trim().toLowerCase();

  // Pre-index encounter text per person so searching "coffee" or "DevFest" finds people met there
  const encounterTextByPerson = new Map<string, string>();
  for (const enc of encounters) {
    const text = [enc.title, enc.location ?? '', enc.notes, ...enc.tags]
      .join(' ')
      .toLowerCase();
    for (const pid of enc.personIds) {
      const prev = encounterTextByPerson.get(pid) ?? '';
      encounterTextByPerson.set(pid, `${prev} ${text}`);
    }
  }

  return people
    .filter((person) => {
      if (normalizedTag) {
        const hasTag = person.tags.some((t) => t.toLowerCase() === normalizedTag);
        if (!hasTag) return false;
      }
      if (!normalizedQuery) return true;

      const haystack = [
        person.name,
        person.phoneticHint ?? '',
        person.nickname ?? '',
        person.relationship ?? '',
        person.visualMnemonic ?? '',
        person.notes,
        ...person.tags,
        encounterTextByPerson.get(person.id) ?? '',
      ]
        .join(' ')
        .toLowerCase();

      return normalizedQuery
        .split(/\s+/)
        .filter(Boolean)
        .every((token) => haystack.includes(token));
    })
    .sort((a, b) => {
      const aTime = new Date(a.lastSeenAt ?? a.updatedAt).getTime();
      const bTime = new Date(b.lastSeenAt ?? b.updatedAt).getTime();
      return bTime - aTime;
    });
}

export function getLatestEncounterForPerson(
  personId: string,
  encounters: readonly Encounter[],
): Encounter | undefined {
  return encounters
    .filter((e) => e.personIds.includes(personId))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
}
