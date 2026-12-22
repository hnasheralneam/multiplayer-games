import { useSyncExternalStore } from 'react';
import type { Reaction } from '../../shared/types';

export interface FloatingReaction {
  seq: number;
  by: string;
  emoji: Reaction;
  /** Horizontal position, as a percentage of the screen. */
  x: number;
}

const LIFETIME_MS = 2600;
const MAX_VISIBLE = 24;

let seq = 0;
let visible: FloatingReaction[] = [];
const timers = new Set<ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function set(next: FloatingReaction[]): void {
  visible = next;
  for (const listener of listeners) listener();
}

export function pushReaction(by: string, emoji: Reaction): void {
  seq += 1;
  const reaction = { seq, by, emoji, x: 12 + Math.random() * 76 };
  set([...visible, reaction].slice(-MAX_VISIBLE));
  const timer = setTimeout(() => {
    timers.delete(timer);
    set(visible.filter((item) => item.seq !== reaction.seq));
  }, LIFETIME_MS);
  timers.add(timer);
}

export function clearReactions(): void {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
  if (visible.length > 0) set([]);
}

export function getReactions(): FloatingReaction[] {
  return visible;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useReactions(): FloatingReaction[] {
  return useSyncExternalStore(subscribe, getReactions);
}
