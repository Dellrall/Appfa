import {
  createRecallCard,
  createVaultSnapshot,
  validateVaultSnapshot,
  type Encounter,
  type Person,
  type RecallCard,
  type VaultSnapshot,
} from '@appfa/core';

const DB_NAME = 'appfa-local-vault';
const DB_VERSION = 1;

const STORES = {
  people: 'people',
  encounters: 'encounters',
  recallCards: 'recallCards',
} as const;

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.people)) {
        db.createObjectStore(STORES.people, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.encounters)) {
        db.createObjectStore(STORES.encounters, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.recallCards)) {
        db.createObjectStore(STORES.recallCards, { keyPath: 'personId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local IndexedDB vault'));
  });
}

async function readAll<T>(storeName: string): Promise<T[]> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error ?? new Error(`Failed reading ${storeName}`));
  });
}

async function putOne<T>(storeName: string, value: T): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Failed writing ${storeName}`));
  });
}

async function deleteOne(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Failed deleting from ${storeName}`));
  });
}

export interface VaultState {
  people: Person[];
  encounters: Encounter[];
  recallCards: RecallCard[];
}

export async function loadVault(): Promise<VaultState> {
  const [people, encounters, recallCards] = await Promise.all([
    readAll<Person>(STORES.people),
    readAll<Encounter>(STORES.encounters),
    readAll<RecallCard>(STORES.recallCards),
  ]);
  return { people, encounters, recallCards };
}

export async function savePerson(person: Person): Promise<void> {
  await putOne(STORES.people, person);
  // Ensure every person has a spaced-repetition card automatically
  const existingCards = await readAll<RecallCard>(STORES.recallCards);
  if (!existingCards.some((c) => c.personId === person.id)) {
    await putOne(STORES.recallCards, createRecallCard(person.id));
  }
}

export async function removePerson(personId: string): Promise<void> {
  await Promise.all([
    deleteOne(STORES.people, personId),
    deleteOne(STORES.recallCards, personId),
  ]);
  // Detach from any encounters
  const encounters = await readAll<Encounter>(STORES.encounters);
  for (const enc of encounters) {
    if (enc.personIds.includes(personId)) {
      await putOne(STORES.encounters, {
        ...enc,
        personIds: enc.personIds.filter((id) => id !== personId),
      });
    }
  }
}

export async function saveEncounter(encounter: Encounter): Promise<void> {
  await putOne(STORES.encounters, encounter);
  // Update lastSeenAt on linked people
  const people = await readAll<Person>(STORES.people);
  for (const person of people) {
    if (encounter.personIds.includes(person.id)) {
      const prev = person.lastSeenAt ? new Date(person.lastSeenAt).getTime() : 0;
      const encTime = new Date(encounter.date).getTime();
      if (encTime >= prev) {
        await putOne(STORES.people, {
          ...person,
          lastSeenAt: encounter.date,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }
}

export async function removeEncounter(encounterId: string): Promise<void> {
  await deleteOne(STORES.encounters, encounterId);
}

export async function saveRecallCard(card: RecallCard): Promise<void> {
  await putOne(STORES.recallCards, card);
}

export async function exportVaultJson(): Promise<string> {
  const { people, encounters, recallCards } = await loadVault();
  const snapshot = createVaultSnapshot(people, encounters, recallCards);
  return JSON.stringify(snapshot, null, 2);
}

export async function importVaultJson(jsonText: string): Promise<VaultSnapshot> {
  const parsed = validateVaultSnapshot(JSON.parse(jsonText));
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORES.people, STORES.encounters, STORES.recallCards],
      'readwrite',
    );
    const peopleStore = tx.objectStore(STORES.people);
    const encStore = tx.objectStore(STORES.encounters);
    const cardStore = tx.objectStore(STORES.recallCards);

    peopleStore.clear();
    encStore.clear();
    cardStore.clear();

    for (const p of parsed.people) peopleStore.put(p);
    for (const e of parsed.encounters) encStore.put(e);
    for (const c of parsed.recallCards) cardStore.put(c);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed importing vault backup'));
  });
  return parsed;
}

export async function wipeVault(): Promise<void> {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORES.people, STORES.encounters, STORES.recallCards],
      'readwrite',
    );
    tx.objectStore(STORES.people).clear();
    tx.objectStore(STORES.encounters).clear();
    tx.objectStore(STORES.recallCards).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed wiping local vault'));
  });
}
