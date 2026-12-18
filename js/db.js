export const DB_NAME = 'garage';
export const DB_VERSION = 1;

const STORES = ['vehicles', 'services', 'fuel'];

export class GarageDB {
  constructor(name = DB_NAME) {
    this.name = name;
    this.db = null;
  }

  open() {
    if (this.db) return Promise.resolve(this.db);
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('This browser has no IndexedDB, so Garage cannot store a log here.'));
    }
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.name, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        this.db = request.result;
        resolve(this.db);
      };
      request.onerror = () => reject(request.error || new Error('Could not open Garage storage.'));
      request.onblocked = () => reject(new Error('Garage storage is open in another tab. Close it and reload.'));
    });
  }

  getAll(storeName) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const request = tx.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error || new Error('Could not read Garage storage.'));
    });
  }

  put(storeName, value) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not save.'));
      tx.onabort = () => reject(tx.error || new Error('Save was aborted.'));
      tx.objectStore(storeName).put(value);
    });
  }

  remove(storeName, id) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not delete.'));
      tx.onabort = () => reject(tx.error || new Error('Delete was aborted.'));
      tx.objectStore(storeName).delete(id);
    });
  }

  deleteVehicle(id) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORES, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not delete that vehicle.'));
      tx.onabort = () => reject(tx.error || new Error('Delete was aborted.'));
      tx.objectStore('vehicles').delete(id);
      for (const name of ['services', 'fuel']) {
        const store = tx.objectStore(name);
        const request = store.getAll();
        request.onsuccess = () => {
          for (const row of request.result || []) {
            if (row.vehicleId === id) store.delete(row.id);
          }
        };
      }
    });
  }

  replaceAll(data) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORES, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not import the backup.'));
      tx.onabort = () => reject(tx.error || new Error('Import was aborted.'));
      for (const name of STORES) {
        const store = tx.objectStore(name);
        store.clear();
        for (const row of data[name] || []) store.put(row);
      }
    });
  }
}
