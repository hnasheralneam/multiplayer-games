import { describe, expect, it } from 'vitest';
import { parseClientMessage } from '../../server/protocol';
import type { PublicRoom, RoomStatus, ServerMessage } from '../../shared/types';
import { createSoundTrack, type Cue } from './sound';

function roomMessage(status: RoomStatus, players = 2, extra: Partial<PublicRoom> = {}): ServerMessage {
  const room = { status, players: Array(players).fill({}), ...extra } as unknown as PublicRoom;
  return { t: 'room', room, serverNow: 0 };
}

function track() {
  const cues: Cue[] = [];
  const queued: Array<() => void> = [];
  const onMessage = createSoundTrack((fn) => queued.push(fn), (cue) => cues.push(cue));
  return { cues, queued, onMessage };
}

describe('createSoundTrack', () => {
  it('scores a round from countdown to result', () => {
    const { cues, queued, onMessage } = track();
    onMessage(roomMessage('lobby', 1));
    onMessage(roomMessage('lobby', 2));
    onMessage(roomMessage('countdown'));
    queued.forEach((fn) => fn());
    onMessage(roomMessage('playing'));
    const lost = { lastResult: { result: 'lost' } } as unknown as Partial<PublicRoom>;
    onMessage(roomMessage('results', 2, lost));
    onMessage(roomMessage('results', 2));
    expect(cues).toEqual(['join', 'count', 'count', 'count', 'go', 'lose']);
  });

  it('stops counting when the countdown is cancelled', () => {
    const { cues, queued, onMessage } = track();
    onMessage(roomMessage('lobby'));
    onMessage(roomMessage('countdown'));
    onMessage(roomMessage('lobby'));
    queued.forEach((fn) => fn());
    expect(cues).toEqual([]);
  });

  it('is silent on the first message after connecting', () => {
    const { cues, onMessage } = track();
    onMessage(roomMessage('playing'));
    expect(cues).toEqual([]);
  });
});

describe('react messages', () => {
  it('only accepts emoji from the list', () => {
    expect(parseClientMessage('{"t":"react","emoji":"🔥"}')).toEqual({ t: 'react', emoji: '🔥' });
    expect(parseClientMessage('{"t":"react","emoji":"<b>hi</b>"}')).toBeNull();
  });
});
