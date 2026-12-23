'use client';

import { useSyncExternalStore } from 'react';

const KEY = 'seasonal-effects';

type Listener = () => void;

// Module-level in-memory preference. Starts enabled; a readable localStorage
// value updates it lazily, and failed reads/writes fall back to this memory
// instead of always reporting enabled.
let enabled = true;
let initialized = false;
const listeners = new Set<Listener>();

function readStored(): boolean | null {
  try {
    const value = localStorage.getItem(KEY);
    if (value === null) return null;
    return value !== 'off';
  } catch {
    return null; // storage unavailable
  }
}

function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;
  const stored = readStored();
  if (stored !== null) enabled = stored;
}

function notify(): void {
  for (const listener of [...listeners]) listener();
}

function onStorage(): void {
  const stored = readStored();
  if (stored === null || stored === enabled) return;
  enabled = stored;
  notify();
}

function subscribe(callback: Listener): () => void {
  ensureInitialized();
  listeners.add(callback);
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    listeners.delete(callback);
  };
}

function getSnapshot(): boolean {
  ensureInitialized();
  return enabled;
}

function getServerSnapshot(): boolean {
  return true;
}

function setEnabled(next: boolean): void {
  ensureInitialized();
  enabled = next;
  try {
    localStorage.setItem(KEY, next ? 'on' : 'off');
  } catch {
    // storage unavailable; the in-memory value already reflects the choice
  }
  notify();
}

export const seasonalPreferenceStore = {
  subscribe,
  getSnapshot,
  getServerSnapshot,
  setEnabled,
};

export function useSeasonalEffects(): [boolean, (next: boolean) => void] {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return [current, setEnabled];
}
