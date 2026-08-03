/**
 * storage.js — persistence layer.
 *
 * IndexedDB is the primary backend; localStorage is the automatic fallback
 * (e.g. private browsing modes where IDB is unavailable). Both backends
 * expose the same promise-based API so the rest of the app never cares
 * which one is active.
 *
 * Object stores:
 *   templates — keyPath 'id'   (workout day templates)
 *   sessions  — keyPath 'id'   (logged workouts)
 *   settings  — keyPath 'key'  (app settings, single record key='app')
 *   drafts    — keyPath 'key'  (in-progress workout autosaves)
 */

const DB_NAME = 'lift-tracker';
const DB_VERSION = 1;
const STORES = { templates: 'id', sessions: 'id', settings: 'key', drafts: 'key' };
const LS_PREFIX = 'lift.';

/* ---------------- IndexedDB backend ---------------- */

class IDBBackend {
  constructor() { this.db = null; this.name = 'IndexedDB'; }

  init() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const [store, keyPath] of Object.entries(STORES)) {
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath });
        }
      };
      req.onsuccess = () => { this.db = req.result; resolve(); };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB blocked'));
    });
  }

  _tx(store, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(store, mode);
      const os = tx.objectStore(store);
      let result;
      const req = fn(os);
      if (req) req.onsuccess = () => { result = req.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  }

  getAll(store) { return this._tx(store, 'readonly', os => os.getAll()); }
  put(store, value) { return this._tx(store, 'readwrite', os => os.put(value)); }
  remove(store, key) { return this._tx(store, 'readwrite', os => os.delete(key)); }
  clear(store) { return this._tx(store, 'readwrite', os => os.clear()); }

  bulkPut(store, values) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      values.forEach(v => os.put(v));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

/* ---------------- localStorage fallback ---------------- */

class LocalBackend {
  constructor() { this.name = 'localStorage'; }

  async init() {
    // Probe that localStorage is actually writable.
    const probe = LS_PREFIX + '__probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
  }

  _read(store) {
    try { return JSON.parse(localStorage.getItem(LS_PREFIX + store)) || {}; }
    catch { return {}; }
  }

  _write(store, map) {
    localStorage.setItem(LS_PREFIX + store, JSON.stringify(map));
  }

  async getAll(store) { return Object.values(this._read(store)); }

  async put(store, value) {
    const map = this._read(store);
    map[value[STORES[store]]] = value;
    this._write(store, map);
  }

  async bulkPut(store, values) {
    const map = this._read(store);
    for (const v of values) map[v[STORES[store]]] = v;
    this._write(store, map);
  }

  async remove(store, key) {
    const map = this._read(store);
    delete map[key];
    this._write(store, map);
  }

  async clear(store) { localStorage.removeItem(LS_PREFIX + store); }
}

/* ---------------- Public API ---------------- */

let backend = null;

export const storage = {
  /** Name of the active backend, for display in Settings. */
  get backendName() { return backend ? backend.name : 'none'; },

  /** Initialise IndexedDB, falling back to localStorage. */
  async init() {
    try {
      backend = new IDBBackend();
      await backend.init();
    } catch (err) {
      console.warn('[storage] IndexedDB unavailable, falling back to localStorage:', err);
      backend = new LocalBackend();
      await backend.init();
    }
  },

  getAll: store => backend.getAll(store),
  put: (store, value) => backend.put(store, value),
  bulkPut: (store, values) => backend.bulkPut(store, values),
  remove: (store, key) => backend.remove(store, key),
  clear: store => backend.clear(store),

  /** Wipe every store (used by Settings → danger zone and import-replace). */
  async clearAll() {
    for (const store of Object.keys(STORES)) await backend.clear(store);
  },
};
