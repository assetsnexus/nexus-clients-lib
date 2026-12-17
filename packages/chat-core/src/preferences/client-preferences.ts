/**
 * Client preferences — a small, typed key-value layer for the settings a client
 * keeps per device (and optionally per user).
 *
 * The desktop app keeps its own settings; this is the shared layer so every host
 * can link its settings UI to one store instead of inventing another. It is
 * deliberately storage-agnostic: the host injects `localStorage` in a browser, a
 * `Map` in tests, or an encrypted store on a device. Values are JSON.
 *
 * A preference is declared once (key + default + optional parse) and read/written
 * through that declaration, so a stored value that no longer parses falls back to
 * the default instead of crashing a screen.
 */

export type PreferenceStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type PreferenceDefinition<T> = {
  /** Stable key, namespaced by the store's prefix. */
  key: string;
  /** Returned when nothing is stored, or when the stored value does not parse. */
  defaultValue: T;
  /** Validate/normalise a stored value; return undefined to fall back to the default. */
  parse?: (raw: unknown) => T | undefined;
};

export type PreferenceListener = () => void;

const DEFAULT_PREFIX = 'nexus.pref.';

export class ClientPreferences {
  private readonly listeners = new Set<PreferenceListener>();

  constructor(
    private readonly storage: PreferenceStorage,
    private readonly prefix: string = DEFAULT_PREFIX,
  ) {}

  private storageKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  get<T>(def: PreferenceDefinition<T>): T {
    let raw: string | null;
    try {
      raw = this.storage.getItem(this.storageKey(def.key));
    } catch {
      return def.defaultValue;
    }
    if (raw === null) return def.defaultValue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return def.defaultValue;
    }
    if (def.parse) {
      const normalised = def.parse(parsed);
      return normalised === undefined ? def.defaultValue : normalised;
    }
    return parsed as T;
  }

  set<T>(def: PreferenceDefinition<T>, value: T): void {
    try {
      this.storage.setItem(this.storageKey(def.key), JSON.stringify(value));
    } catch {
      // A full/blocked store must not break the screen; the value simply is not
      // persisted and the next read returns the default.
    }
    this.emit();
  }

  remove<T>(def: PreferenceDefinition<T>): void {
    try {
      this.storage.removeItem(this.storageKey(def.key));
    } catch {
      // ignored
    }
    this.emit();
  }

  /** Subscribe to any change; returns an unsubscribe function. */
  subscribe(listener: PreferenceListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // A listener must not break the others.
      }
    }
  }
}

/** A `localStorage`-backed store, or an in-memory one when `localStorage` is absent. */
export function browserPreferences(prefix?: string): ClientPreferences {
  const storage: PreferenceStorage =
    typeof localStorage !== 'undefined'
      ? {
          getItem: (k) => localStorage.getItem(k),
          setItem: (k, v) => localStorage.setItem(k, v),
          removeItem: (k) => localStorage.removeItem(k),
        }
      : memoryStorage();
  return new ClientPreferences(storage, prefix);
}

/** In-memory storage for tests and non-browser hosts. */
export function memoryStorage(): PreferenceStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

/**
 * The shared preference keys. A host may add its own; these are the ones the SDK
 * itself reads (the default voice models the composer offers).
 */
export const CLIENT_PREFERENCE_KEYS = {
  /** Default STT model id for dictation (the Home orb). */
  sttModelId: 'voice.sttModelId',
  /** Default TTS model id for spoken replies. */
  ttsModelId: 'voice.ttsModelId',
  /** Default TTS voice preset. */
  ttsVoice: 'voice.ttsVoice',
} as const;

export const STT_MODEL_PREFERENCE: PreferenceDefinition<string | null> = {
  key: CLIENT_PREFERENCE_KEYS.sttModelId,
  defaultValue: null,
  parse: (raw) => (typeof raw === 'string' && raw.trim() ? raw.trim() : undefined),
};

export const TTS_MODEL_PREFERENCE: PreferenceDefinition<string | null> = {
  key: CLIENT_PREFERENCE_KEYS.ttsModelId,
  defaultValue: null,
  parse: (raw) => (typeof raw === 'string' && raw.trim() ? raw.trim() : undefined),
};

export const TTS_VOICE_PREFERENCE: PreferenceDefinition<string | null> = {
  key: CLIENT_PREFERENCE_KEYS.ttsVoice,
  defaultValue: null,
  parse: (raw) => (typeof raw === 'string' && raw.trim() ? raw.trim() : undefined),
};
