// Where a visitor's own feed key is kept: the app's own IndexedDB database.
// Not localStorage, which every page of the site shares and the hub's backup
// copies. A browser that blocks or stalls storage keeps the key for the visit
// only.

const DB = "planepeeper-feed";
const STORE = "key";
const WAIT_MS = 1_000;

function run(
  mode: IDBTransactionMode,
  act: (store: IDBObjectStore) => { readonly result: unknown },
): Promise<unknown> {
  return new Promise((resolve) => {
    // Some phones never answer the first open; do not hold the map for it.
    const timer = setTimeout(() => resolve(null), WAIT_MS);
    const done = (value: unknown) => {
      clearTimeout(timer);
      resolve(value);
    };
    try {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => done(null);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const transaction = db.transaction(STORE, mode);
          const request = act(transaction.objectStore(STORE));
          transaction.oncomplete = () => {
            db.close();
            done(request.result);
          };
          transaction.onabort = () => {
            db.close();
            done(null);
          };
        } catch {
          db.close();
          done(null);
        }
      };
    } catch {
      done(null);
    }
  });
}

export async function loadKey(): Promise<string | null> {
  const value = await run("readonly", (store) => store.get("freeflightmap"));
  return typeof value === "string" ? value : null;
}

export function saveKey(key: string | null): void {
  if (typeof indexedDB === "undefined") return;
  void run("readwrite", (store) =>
    key === null
      ? store.delete("freeflightmap")
      : store.put(key, "freeflightmap"),
  );
}
