import * as SQLite from 'expo-sqlite';
import {
  createRecallCard,
  type Encounter,
  type Person,
  type RecallCard,
} from '@appfa/core';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('appfa-local-vault.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS people (
          id TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS encounters (
          id TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL,
          date TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS recall_cards (
          person_id TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

export interface MobileVaultState {
  people: Person[];
  encounters: Encounter[];
  recallCards: RecallCard[];
}

export async function loadMobileVault(): Promise<MobileVaultState> {
  const db = await getDb();
  const [peopleRows, encounterRows, cardRows] = await Promise.all([
    db.getAllAsync<{ payload: string }>('SELECT payload FROM people ORDER BY updated_at DESC'),
    db.getAllAsync<{ payload: string }>('SELECT payload FROM encounters ORDER BY date DESC'),
    db.getAllAsync<{ payload: string }>('SELECT payload FROM recall_cards'),
  ]);

  return {
    people: peopleRows.map((r) => JSON.parse(r.payload) as Person),
    encounters: encounterRows.map((r) => JSON.parse(r.payload) as Encounter),
    recallCards: cardRows.map((r) => JSON.parse(r.payload) as RecallCard),
  };
}

export async function saveMobilePerson(person: Person): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO people (id, payload, updated_at) VALUES (?, ?, ?)',
    person.id,
    JSON.stringify(person),
    person.updatedAt,
  );
  const existing = await db.getFirstAsync<{ person_id: string }>(
    'SELECT person_id FROM recall_cards WHERE person_id = ?',
    person.id,
  );
  if (!existing) {
    const card = createRecallCard(person.id);
    await db.runAsync(
      'INSERT OR REPLACE INTO recall_cards (person_id, payload) VALUES (?, ?)',
      card.personId,
      JSON.stringify(card),
    );
  }
}

export async function deleteMobilePerson(personId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM people WHERE id = ?', personId);
  await db.runAsync('DELETE FROM recall_cards WHERE person_id = ?', personId);
}

export async function saveMobileEncounter(encounter: Encounter): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO encounters (id, payload, date) VALUES (?, ?, ?)',
    encounter.id,
    JSON.stringify(encounter),
    encounter.date,
  );
}

export async function saveMobileRecallCard(card: RecallCard): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO recall_cards (person_id, payload) VALUES (?, ?)',
    card.personId,
    JSON.stringify(card),
  );
}
