export const SAFE_DRAFT_SCHEMA_VERSION = 1;
export const SAFE_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
export const PHASE_ONE_DEMO_IDENTITY = "sla-crm-phase1-synthetic-user";
export const SAFE_MEAL_TYPES = ["breakfast", "lunch", "dinner", "tea", "other"] as const;

export type SafeMealType = (typeof SAFE_MEAL_TYPES)[number];

export interface SafeDraftSession {
  mealType: SafeMealType;
  date: string;
  startTime: string;
  endTime: string;
  expectedPlates: number;
  billablePlates: number;
}

export interface SafeDraftRecord {
  identityKey: string;
  schemaVersion: number;
  savedAt: number;
  expiresAt: number;
  sessions: SafeDraftSession[];
}

export interface DraftSessionSource {
  mealType?: unknown;
  date?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  expectedPlates?: unknown;
  billablePlates?: unknown;
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^\d{2}:\d{2}$/;
const safeSessionKeys = ["mealType", "date", "startTime", "endTime", "expectedPlates", "billablePlates"];

function isSafeSession(value: unknown): value is SafeDraftSession {
  if (!value || typeof value !== "object") return false;
  const session = value as Record<string, unknown>;
  return (
    Object.keys(session).length === safeSessionKeys.length && safeSessionKeys.every((key) => Object.hasOwn(session, key)) &&
    typeof session.mealType === "string" && SAFE_MEAL_TYPES.includes(session.mealType as SafeMealType) &&
    typeof session.date === "string" && datePattern.test(session.date) &&
    typeof session.startTime === "string" && timePattern.test(session.startTime) &&
    typeof session.endTime === "string" && timePattern.test(session.endTime) &&
    typeof session.expectedPlates === "number" && Number.isSafeInteger(session.expectedPlates) && session.expectedPlates >= 0 &&
    typeof session.billablePlates === "number" && Number.isSafeInteger(session.billablePlates) && session.billablePlates >= 0
  );
}

export function createSafeDraftRecord(
  identityKey: string,
  sources: readonly DraftSessionSource[],
  now = Date.now(),
): SafeDraftRecord {
  const sessions = sources.map((source) => ({
    mealType: source.mealType,
    date: source.date,
    startTime: source.startTime,
    endTime: source.endTime,
    expectedPlates: source.expectedPlates,
    billablePlates: source.billablePlates,
  }));

  if (!identityKey || !sessions.every(isSafeSession)) {
    throw new Error("Draft contains unsupported session fields or values.");
  }

  return {
    identityKey,
    schemaVersion: SAFE_DRAFT_SCHEMA_VERSION,
    savedAt: now,
    expiresAt: now + SAFE_DRAFT_TTL_MS,
    sessions: sessions as SafeDraftSession[],
  };
}

export function parseSafeDraftRecord(
  value: unknown,
  expectedIdentity: string,
  now = Date.now(),
): SafeDraftRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    record.identityKey !== expectedIdentity ||
    record.schemaVersion !== SAFE_DRAFT_SCHEMA_VERSION ||
    typeof record.savedAt !== "number" ||
    typeof record.expiresAt !== "number" ||
    record.expiresAt <= now ||
    !Array.isArray(record.sessions) ||
    !record.sessions.every(isSafeSession)
  ) {
    return null;
  }

  return {
    identityKey: expectedIdentity,
    schemaVersion: SAFE_DRAFT_SCHEMA_VERSION,
    savedAt: record.savedAt,
    expiresAt: record.expiresAt,
    sessions: record.sessions,
  };
}
