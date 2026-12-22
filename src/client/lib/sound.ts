import { useSyncExternalStore } from 'react';
import type { PublicRoom, ServerMessage } from '../../shared/types';
import { loadSound, saveSound } from './storage';

export type Cue =
  | 'join'
  | 'count'
  | 'go'
  | 'tap'
  | 'match'
  | 'wrong'
  | 'boom'
  | 'pop'
  | 'win'
  | 'lose';

/** [frequency in Hz, start in seconds, length in seconds] */
type Note = [number, number, number];

const CUES: Record<Cue, { wave: OscillatorType; volume: number; notes: Note[] }> = {
  join: { wave: 'sine', volume: 0.12, notes: [[523, 0, 0.12], [784, 0.09, 0.18]] },
  count: { wave: 'sine', volume: 0.16, notes: [[440, 0, 0.14]] },
  go: { wave: 'sine', volume: 0.18, notes: [[880, 0, 0.35]] },
  tap: { wave: 'triangle', volume: 0.07, notes: [[620, 0, 0.05]] },
  match: { wave: 'sine', volume: 0.13, notes: [[659, 0, 0.1], [988, 0.07, 0.18]] },
  wrong: { wave: 'triangle', volume: 0.12, notes: [[196, 0, 0.12], [165, 0.1, 0.18]] },
  boom: { wave: 'sawtooth', volume: 0.16, notes: [[110, 0, 0.3], [55, 0.04, 0.5]] },
  pop: { wave: 'sine', volume: 0.09, notes: [[740, 0, 0.07]] },
  win: {
    wave: 'triangle',
    volume: 0.16,
    notes: [[523, 0, 0.16], [659, 0.13, 0.16], [784, 0.26, 0.16], [1047, 0.39, 0.45]]
  },
  lose: { wave: 'triangle', volume: 0.14, notes: [[392, 0, 0.2], [330, 0.18, 0.2], [262, 0.36, 0.45]] }
};

let enabled = loadSound();
let context: AudioContext | null = null;
const listeners = new Set<() => void>();

function wake(): void {
  if (!enabled || typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume().catch(() => undefined);
}

// Browsers only allow audio after a tap, so a saved "on" setting waits for one.
if (typeof window !== 'undefined') window.addEventListener('pointerdown', wake);

export function playCue(cue: Cue): void {
  // Notes queued on a suspended context would all sound at once later, so skip them.
  if (!enabled || !context || context.state !== 'running') return;
  const { wave, volume, notes } = CUES[cue];
  for (const [frequency, start, length] of notes) {
    const at = context.currentTime + start;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + length);
  }
}

export function toggleSound(): void {
  enabled = !enabled;
  saveSound(enabled);
  wake();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSound(): boolean {
  return useSyncExternalStore(subscribe, () => enabled);
}

/** Turns the message stream into sound cues. Keep one per connection. */
export function createSoundTrack(
  schedule: (fn: () => void, ms: number) => void,
  play: (cue: Cue) => void = playCue
): (message: ServerMessage) => void {
  let room: PublicRoom | null = null;
  let pairs = 0;

  const onRoom = (next: PublicRoom): void => {
    const previous = room;
    room = next;
    pairs = next.memory?.matchedPairs ?? 0;
    if (!previous) return;
    if (next.players.length > previous.players.length) play('join');
    if (next.status === previous.status) return;
    if (next.status === 'countdown') {
      for (const second of [0, 1, 2]) {
        schedule(() => {
          if (room?.status === 'countdown') play('count');
        }, second * 1000);
      }
    } else if (next.status === 'playing') {
      play('go');
    } else if (next.status === 'results') {
      play(next.lastResult?.result === 'lost' ? 'lose' : 'win');
    }
  };

  return (message) => {
    switch (message.t) {
      case 'welcome':
        // A reconnect is not news, so it only resets the baseline.
        room = null;
        onRoom(message.room);
        break;
      case 'room':
        onRoom(message.room);
        break;
      case 'cells':
      case 'flag':
      case 'flags':
      case 'solitaireMove':
        play('tap');
        break;
      case 'life':
        play('boom');
        break;
      case 'sudokuCell':
        if (message.digit !== 0) play(message.wrong ? 'wrong' : 'tap');
        break;
      case 'mahjongMatch':
      case 'wordsearchClaim':
        play('match');
        break;
      case 'memoryState':
        play(message.memory.matchedPairs > pairs ? 'match' : 'tap');
        pairs = message.memory.matchedPairs;
        break;
      case 'reaction':
        play('pop');
        break;
      default:
        break;
    }
  };
}
