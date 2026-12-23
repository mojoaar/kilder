'use client';

import { useSyncExternalStore } from 'react';

const KEY = 'seasonal-effects';
const EVENT = 'kilder:seasonal-change';

function subscribe(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(EVENT, callback);
  };
}

function getSnapshot(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

function getServerSnapshot(): boolean {
  return true;
}

export function useSeasonalEffects(): [boolean, (next: boolean) => void] {
  const enabled = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const update = (next: boolean) => {
    try {
      localStorage.setItem(KEY, next ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event(EVENT));
  };

  return [enabled, update];
}
