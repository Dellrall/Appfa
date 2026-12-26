import type { Encounter, Person, RecallCard, VaultSnapshot } from './types.js';

export function createVaultSnapshot(
  people: readonly Person[],
  encounters: readonly Encounter[],
  recallCards: readonly RecallCard[],
  now: Date = new Date(),
): VaultSnapshot {
  return {
    version: 1,
    exportedAt: now.toISOString(),
    people: [...people],
    encounters: [...encounters],
    recallCards: [...recallCards],
  };
}

export function validateVaultSnapshot(raw: unknown): VaultSnapshot {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid vault backup: expected a JSON object');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new Error(`Unsupported vault backup version: ${String(obj.version)}`);
  }
  if (!Array.isArray(obj.people) || !Array.isArray(obj.encounters) || !Array.isArray(obj.recallCards)) {
    throw new Error('Invalid vault backup: missing people, encounters, or recallCards arrays');
  }
  return {
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    people: obj.people as Person[],
    encounters: obj.encounters as Encounter[],
    recallCards: obj.recallCards as RecallCard[],
  };
}
