import { describe, expect, it, vi } from 'vitest';
import {
  ClientPreferences,
  memoryStorage,
  STT_MODEL_PREFERENCE,
  TTS_MODEL_PREFERENCE,
  type PreferenceDefinition,
} from './client-preferences.js';

const def = <T>(key: string, defaultValue: T, parse?: (raw: unknown) => T | undefined): PreferenceDefinition<T> => ({
  key,
  defaultValue,
  ...(parse ? { parse } : {}),
});

describe('ClientPreferences', () => {
  it('returns the default when nothing is stored', () => {
    const prefs = new ClientPreferences(memoryStorage());
    expect(prefs.get(def('a', 7))).toBe(7);
    expect(prefs.get(STT_MODEL_PREFERENCE)).toBeNull();
  });

  it('round-trips a value', () => {
    const prefs = new ClientPreferences(memoryStorage());
    prefs.set(def('a', 7), 42);
    expect(prefs.get(def('a', 7))).toBe(42);
    prefs.set(TTS_MODEL_PREFERENCE, 'voxtral-mini');
    expect(prefs.get(TTS_MODEL_PREFERENCE)).toBe('voxtral-mini');
  });

  it('falls back to the default for a malformed stored value', () => {
    const storage = memoryStorage();
    storage.setItem('nexus.pref.a', '{not json');
    const prefs = new ClientPreferences(storage);
    expect(prefs.get(def('a', 7))).toBe(7);
  });

  it('normalises through parse and rejects an invalid value', () => {
    const prefs = new ClientPreferences(memoryStorage());
    const trimmed = def<string | null>('m', null, (raw) =>
      typeof raw === 'string' && raw.trim() ? raw.trim() : undefined,
    );
    prefs.set(trimmed, '  model-x  ');
    expect(prefs.get(trimmed)).toBe('model-x');
    prefs.set(trimmed, '   ');
    expect(prefs.get(trimmed)).toBeNull();
  });

  it('notifies subscribers on set and remove', () => {
    const prefs = new ClientPreferences(memoryStorage());
    const listener = vi.fn();
    const off = prefs.subscribe(listener);
    prefs.set(def('a', 1), 2);
    prefs.remove(def('a', 1));
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    prefs.set(def('a', 1), 3);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('keeps working when storage throws', () => {
    const prefs = new ClientPreferences({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(prefs.get(def('a', 7))).toBe(7);
    expect(() => prefs.set(def('a', 7), 8)).not.toThrow();
  });
});
