// ABOUTME: Provides local-first IndexedDB persistence with localStorage fallback.
// ABOUTME: Stores customers, transactions, language preference, and demo seeding state.
import { DEFAULT_LANGUAGE } from "@/lib/languages";
import { createSampleData } from "@/lib/sampleData";
import type { Customer, LanguageCode, Transaction } from "@/types/ledger";

const DB_NAME = "udhaarvoice_db";
const DB_VERSION = 1;
const STORE_CUSTOMERS = "customers";
const STORE_TRANSACTIONS = "transactions";
const STORE_SETTINGS = "settings";

const FALLBACK_STORAGE_KEY = "udhaarvoice_fallback_v1";

export type StorageBackend = "indexeddb" | "localstorage";

export interface ModelInstallRecord {
  modelId: string;
  installedAt: string;
  verified: boolean;
  totalBytes: number;
  fileCount: number;
  persistentStorageGranted: boolean;
}

export interface LedgerState {
  customers: Customer[];
  transactions: Transaction[];
  preferredLanguage: LanguageCode;
  storageBackend: StorageBackend;
}

function isIndexedDBAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CUSTOMERS)) {
        const customerStore = db.createObjectStore(STORE_CUSTOMERS, {
          keyPath: "id",
        });
        customerStore.createIndex("normalizedName", "normalizedName", {
          unique: false,
        });
      }
      if (!db.objectStoreNames.contains(STORE_TRANSACTIONS)) {
        const txStore = db.createObjectStore(STORE_TRANSACTIONS, {
          keyPath: "id",
        });
        txStore.createIndex("customerId", "customerId", { unique: false });
        txStore.createIndex("createdAt", "createdAt", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

function getSetting<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, "readonly");
    const store = tx.objectStore(STORE_SETTINGS);
    const req = store.get(key);
    req.onsuccess = () =>
      resolve(req.result ? (req.result.value as T) : undefined);
    req.onerror = () => reject(req.error);
  });
}

function putInStore(
  db: IDBDatabase,
  storeName: string,
  value: unknown
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    store.put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function deleteFromStore(
  db: IDBDatabase,
  storeName: string,
  key: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    store.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function readFallbackState(): LedgerState {
  if (typeof window === "undefined") {
    return {
      customers: [],
      transactions: [],
      preferredLanguage: DEFAULT_LANGUAGE,
      storageBackend: "localstorage",
    };
  }
  const raw = window.localStorage.getItem(FALLBACK_STORAGE_KEY);
  if (!raw) {
    const sample = createSampleData();
    const initial: LedgerState = {
      customers: sample.customers,
      transactions: sample.transactions,
      preferredLanguage: DEFAULT_LANGUAGE,
      storageBackend: "localstorage",
    };
    window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(initial));
    return initial;
  }
  const parsed = JSON.parse(raw) as Partial<LedgerState>;
  return {
    customers: parsed.customers ?? [],
    transactions: parsed.transactions ?? [],
    preferredLanguage: parsed.preferredLanguage ?? DEFAULT_LANGUAGE,
    storageBackend: "localstorage",
  };
}

function writeFallbackState(state: Omit<LedgerState, "storageBackend">): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(state));
}

async function seedIndexedDB(db: IDBDatabase): Promise<void> {
  const { customers, transactions } = createSampleData();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORE_CUSTOMERS, STORE_TRANSACTIONS, STORE_SETTINGS],
      "readwrite"
    );
    const cStore = tx.objectStore(STORE_CUSTOMERS);
    const tStore = tx.objectStore(STORE_TRANSACTIONS);
    const sStore = tx.objectStore(STORE_SETTINGS);

    cStore.clear();
    tStore.clear();

    for (const c of customers) cStore.put(c);
    for (const t of transactions) tStore.put(t);
    sStore.put({ key: "seeded", value: true });

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLedgerState(): Promise<LedgerState> {
  if (!isIndexedDBAvailable()) {
    return readFallbackState();
  }

  try {
    const db = await openDatabase();
    const seeded = await getSetting<boolean>(db, "seeded");
    if (!seeded) {
      await seedIndexedDB(db);
    }

    const [customers, transactions, preferredLanguage] = await Promise.all([
      getAllFromStore<Customer>(db, STORE_CUSTOMERS),
      getAllFromStore<Transaction>(db, STORE_TRANSACTIONS),
      getSetting<LanguageCode>(db, "preferredLanguage"),
    ]);

    db.close();

    return {
      customers,
      transactions: transactions.sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      preferredLanguage: preferredLanguage ?? DEFAULT_LANGUAGE,
      storageBackend: "indexeddb",
    };
  } catch {
    return readFallbackState();
  }
}

export async function saveCustomer(customer: Customer): Promise<void> {
  if (!isIndexedDBAvailable()) {
    const state = readFallbackState();
    const idx = state.customers.findIndex((c) => c.id === customer.id);
    if (idx >= 0) state.customers[idx] = customer;
    else state.customers.push(customer);
    writeFallbackState(state);
    return;
  }

  try {
    const db = await openDatabase();
    await putInStore(db, STORE_CUSTOMERS, customer);
    db.close();
  } catch {
    const state = readFallbackState();
    const idx = state.customers.findIndex((c) => c.id === customer.id);
    if (idx >= 0) state.customers[idx] = customer;
    else state.customers.push(customer);
    writeFallbackState(state);
  }
}

export async function saveTransaction(tx: Transaction): Promise<void> {
  if (!isIndexedDBAvailable()) {
    const state = readFallbackState();
    const idx = state.transactions.findIndex((t) => t.id === tx.id);
    if (idx >= 0) state.transactions[idx] = tx;
    else state.transactions.unshift(tx);
    writeFallbackState(state);
    return;
  }

  try {
    const db = await openDatabase();
    await putInStore(db, STORE_TRANSACTIONS, tx);
    db.close();
  } catch {
    const state = readFallbackState();
    const idx = state.transactions.findIndex((t) => t.id === tx.id);
    if (idx >= 0) state.transactions[idx] = tx;
    else state.transactions.unshift(tx);
    writeFallbackState(state);
  }
}

export async function deleteTransactionById(id: string): Promise<void> {
  if (!isIndexedDBAvailable()) {
    const state = readFallbackState();
    state.transactions = state.transactions.filter((t) => t.id !== id);
    writeFallbackState(state);
    return;
  }

  try {
    const db = await openDatabase();
    await deleteFromStore(db, STORE_TRANSACTIONS, id);
    db.close();
  } catch {
    const state = readFallbackState();
    state.transactions = state.transactions.filter((t) => t.id !== id);
    writeFallbackState(state);
  }
}

export async function savePreferredLanguage(
  language: LanguageCode
): Promise<void> {
  if (!isIndexedDBAvailable()) {
    const state = readFallbackState();
    state.preferredLanguage = language;
    writeFallbackState(state);
    return;
  }

  try {
    const db = await openDatabase();
    await putInStore(db, STORE_SETTINGS, {
      key: "preferredLanguage",
      value: language,
    });
    db.close();
  } catch {
    const state = readFallbackState();
    state.preferredLanguage = language;
    writeFallbackState(state);
  }
}

export async function resetToDemoData(): Promise<LedgerState> {
  if (!isIndexedDBAvailable()) {
    const sample = createSampleData();
    const current = readFallbackState();
    const next: LedgerState = {
      customers: sample.customers,
      transactions: sample.transactions.sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      preferredLanguage: current.preferredLanguage,
      storageBackend: "localstorage",
    };
    writeFallbackState(next);
    return next;
  }

  const db = await openDatabase();
  await seedIndexedDB(db);
  db.close();
  return loadLedgerState();
}

const FALLBACK_MODEL_KEY = "udhaarvoice_model_install_v1";

export async function getModelInstallRecord(): Promise<ModelInstallRecord | null> {
  if (!isIndexedDBAvailable()) {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(FALLBACK_MODEL_KEY);
    return raw ? (JSON.parse(raw) as ModelInstallRecord) : null;
  }

  try {
    const db = await openDatabase();
    const record = await getSetting<ModelInstallRecord>(db, "offlineModel");
    db.close();
    return record ?? null;
  } catch {
    return null;
  }
}

export async function saveModelInstallRecord(
  record: ModelInstallRecord
): Promise<void> {
  if (!isIndexedDBAvailable()) {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(FALLBACK_MODEL_KEY, JSON.stringify(record));
    return;
  }

  try {
    const db = await openDatabase();
    await putInStore(db, STORE_SETTINGS, {
      key: "offlineModel",
      value: record,
    });
    db.close();
  } catch {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(FALLBACK_MODEL_KEY, JSON.stringify(record));
    }
  }
}

export async function clearModelInstallRecord(): Promise<void> {
  if (!isIndexedDBAvailable()) {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(FALLBACK_MODEL_KEY);
    }
    return;
  }

  try {
    const db = await openDatabase();
    await deleteFromStore(db, STORE_SETTINGS, "offlineModel");
    db.close();
  } catch {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(FALLBACK_MODEL_KEY);
    }
  }
}

