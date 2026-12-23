'use client';

import { useSyncExternalStore } from 'react';
import { nextSeasonalBoundary, seasonalEffectFor, type SeasonalEffect } from '@/lib/seasonal';

type Listener = () => void;

let current: SeasonalEffect = null;
let timeoutId: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();

function notify(): void {
  for (const listener of [...listeners]) listener();
}

function schedule(): void {
  if (timeoutId !== null) {
    clearTimeout(timeoutId);
    timeoutId = null;
  }
  const delay = Math.max(0, nextSeasonalBoundary().getTime() - Date.now());
  timeoutId = setTimeout(() => {
    timeoutId = null;
    current = seasonalEffectFor();
    schedule();
    notify();
  }, delay);
}

function subscribe(callback: Listener): () => void {
  listeners.add(callback);
  if (listeners.size === 1) {
    current = seasonalEffectFor();
    schedule();
  }
  return () => {
    listeners.delete(callback);
    if (listeners.size === 0 && timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  };
}

function getSnapshot(): SeasonalEffect {
  return current;
}

function getServerSnapshot(): SeasonalEffect {
  return null;
}

export function useSeasonalEffect(): SeasonalEffect {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Exposed for the deterministic timer/cleanup unit test. */
export const seasonalEffectStore = {
  subscribe,
  getSnapshot,
  getServerSnapshot,
};
