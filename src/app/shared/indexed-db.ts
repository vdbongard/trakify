export function openIndexedDb(
  indexedDbFactory: IDBFactory,
  dbName: string,
  version: number,
  storeName: string,
  onInvalidated: () => void,
): Promise<IDBDatabase | null> {
  return new Promise<IDBDatabase | null>((resolve) => {
    let settled = false;
    let request: IDBOpenDBRequest;
    try {
      request = indexedDbFactory.open(dbName, version);
    } catch {
      onInvalidated();
      resolve(null);
      return;
    }

    request.onupgradeneeded = (): void => {
      const db = request.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName);
      }
    };

    request.onsuccess = (): void => {
      const db = request.result;
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      db.onversionchange = (): void => {
        db.close();
        onInvalidated();
      };
      db.onclose = (): void => {
        onInvalidated();
      };
      resolve(db);
    };

    request.onerror = (): void => {
      if (settled) return;
      settled = true;
      onInvalidated();
      resolve(null);
    };

    request.onblocked = (): void => {
      if (settled) return;
      settled = true;
      onInvalidated();
      resolve(null);
    };
  });
}

export function readIndexedDbValue<T>(
  db: IDBDatabase,
  storeName: string,
  key: IDBValidKey,
): Promise<T | undefined> {
  return new Promise<T | undefined>((resolve) => {
    try {
      const transaction = db.transaction(storeName, 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.get(key);
      let value: T | undefined;

      request.onsuccess = (): void => {
        value = request.result as T | undefined;
      };
      request.onerror = (): void => resolve(undefined);
      transaction.oncomplete = (): void => resolve(value);
      transaction.onerror = (): void => resolve(undefined);
      transaction.onabort = (): void => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export function writeIndexedDbRequest(
  db: IDBDatabase,
  storeName: string,
  action: (store: IDBObjectStore) => IDBRequest,
): Promise<void> {
  return new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = action(store);

      request.onerror = (): void => resolve();
      transaction.oncomplete = (): void => resolve();
      transaction.onerror = (): void => resolve();
      transaction.onabort = (): void => resolve();
    } catch {
      resolve();
    }
  });
}
