import {MMKV} from 'react-native-mmkv';

export interface KeyValueStorage {
  getString(key: string): string | undefined;
  set(key: string, value: string | boolean | number): void;
}

class InMemoryStorage implements KeyValueStorage {
  private map = new Map<string, string>();
  getString(key: string): string | undefined {
    return this.map.get(key);
  }
  set(key: string, value: string | boolean | number): void {
    this.map.set(key, String(value));
  }
}

function createStorage(): KeyValueStorage {
  try {
    return new MMKV({id: 'lyrq-storage'});
  } catch {
    return new InMemoryStorage();
  }
}

export const appStorage: KeyValueStorage = createStorage();

export function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = appStorage.getString(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonStorage<T>(key: string, value: T): void {
  try {
    appStorage.set(key, JSON.stringify(value));
  } catch {
    // Ignore storage write errors on constrained devices
  }
}
