import type { BlindBoxDraw as PrismaBlindBoxDrawRow } from '@prisma/client';
import type { BlindBoxDraw, BlindBoxSession } from './types';

export function emptyBlindBoxSession(): BlindBoxSession {
  return { options: [], chosenSlot: null, confirmed: false };
}

function toWords(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.length > 0);
}

function normalizeOption(raw: unknown): BlindBoxDraw | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<BlindBoxDraw>;
  const words = toWords(candidate.words);
  if ((candidate.slot !== 1 && candidate.slot !== 2) || words.length === 0) return null;
  return {
    slot: candidate.slot,
    words,
    drawnAt:
      typeof candidate.drawnAt === 'string' ? candidate.drawnAt : new Date().toISOString(),
  };
}

/** API JSON → 前端会话（与 blindBoxRowToSession 空态一致） */
export function normalizeBlindBoxSession(data: unknown): BlindBoxSession {
  if (!data || typeof data !== 'object') return emptyBlindBoxSession();
  const raw = data as Partial<BlindBoxSession>;
  const options = (Array.isArray(raw.options) ? raw.options : [])
    .map(normalizeOption)
    .filter((item): item is BlindBoxDraw => item !== null);
  const chosenSlot = raw.chosenSlot === 1 || raw.chosenSlot === 2 ? raw.chosenSlot : null;
  return {
    options,
    chosenSlot,
    confirmed: Boolean(raw.confirmed),
  };
}

export function blindBoxRowToSession(row: PrismaBlindBoxDrawRow | null): BlindBoxSession {
  if (!row) {
    return emptyBlindBoxSession();
  }

  const options: BlindBoxDraw[] = [];
  const option1Words = toWords(row.option1Words);
  if (option1Words.length > 0) {
    options.push({
      slot: 1,
      words: option1Words,
      drawnAt: row.drawnAt1.toISOString(),
    });
  }

  const option2Words = toWords(row.option2Words);
  if (option2Words.length > 0 && row.drawnAt2) {
    options.push({
      slot: 2,
      words: option2Words,
      drawnAt: row.drawnAt2.toISOString(),
    });
  }

  const chosenSlot = row.chosenSlot === 1 || row.chosenSlot === 2 ? row.chosenSlot : null;
  return {
    options,
    chosenSlot,
    confirmed: chosenSlot !== null,
  };
}
