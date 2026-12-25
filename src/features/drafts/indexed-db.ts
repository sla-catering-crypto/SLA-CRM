import { parseSafeDraftRecord, type DraftSessionSource, type SafeDraftRecord } from "./safe-draft";
import { createSafeDraftRecord } from "./safe-draft";

const DATABASE_NAME = "sla-crm-safe-drafts";
const STORE_NAME = "booking-drafts";
const DATABASE_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("This browser does not provide IndexedDB."));
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    } catch (error) {
      reject(error instanceof Error ? error : new Error("IndexedDB could not be opened."));
      return;
    }

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "identityKey" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB could not be opened."));
    request.onblocked = () => reject(new Error("IndexedDB is blocked by another open tab."));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason: Error) => void) => void,
): Promise<T> {
  const database = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("Draft storage transaction failed."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("Draft storage transaction was cancelled."));
    };
    operation(transaction.objectStore(STORE_NAME), resolve, (reason) => {
      database.close();
      reject(reason);
    });
  });
}

export async function saveSafeDraft(
  identityKey: string,
  sessions: readonly DraftSessionSource[],
  now = Date.now(),
): Promise<void> {
  const record = createSafeDraftRecord(identityKey, sessions, now);
  await withStore<void>("readwrite", (store, resolve, reject) => {
    const request = store.put(record);
    request.onsuccess = () => resolve(undefined);
    request.onerror = () => reject(request.error ?? new Error("Draft could not be saved."));
  });
}

export async function readSafeDraft(identityKey: string, now = Date.now()): Promise<SafeDraftRecord | null> {
  const value = await withStore<unknown>("readonly", (store, resolve, reject) => {
    const request = store.get(identityKey);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Draft could not be read."));
  });
  const parsed = parseSafeDraftRecord(value, identityKey, now);
  if (value !== undefined && !parsed) await deleteSafeDraft(identityKey);
  return parsed;
}

export async function deleteSafeDraft(identityKey: string): Promise<void> {
  await withStore<void>("readwrite", (store, resolve, reject) => {
    const request = store.delete(identityKey);
    request.onsuccess = () => resolve(undefined);
    request.onerror = () => reject(request.error ?? new Error("Draft could not be discarded."));
  });
}
