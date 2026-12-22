import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveToken } from './storage';
import { useRoomSocket } from './useRoomSocket';

const sent: Array<Record<string, unknown>> = [];

class FakeSocket {
  static readonly OPEN = 1;
  readyState = 1;
  onopen: (() => void) | null = null;
  constructor() {
    queueMicrotask(() => this.onopen?.());
  }
  send(text: string) {
    sent.push(JSON.parse(text));
  }
  close() {}
}

describe('useRoomSocket tokens', () => {
  beforeEach(() => {
    sent.length = 0;
    localStorage.clear();
    vi.stubGlobal('WebSocket', FakeSocket);
    saveToken('K7QP', 'my-seat');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function join(spectate?: boolean) {
    const { result, unmount } = renderHook(() => useRoomSocket('K7QP'));
    await act(async () => result.current.connect({ name: 'Maya', avatar: '🦊', spectate }));
    unmount();
    return sent[0];
  }

  it('returns to a saved seat when playing', async () => {
    expect(await join()).toMatchObject({ t: 'join', token: 'my-seat' });
  });

  it('never claims the saved seat when watching, so a TV tab cannot kick its owner', async () => {
    const message = await join(true);
    expect(message).toMatchObject({ t: 'join', spectate: true });
    expect(message).not.toHaveProperty('token');
  });
});
