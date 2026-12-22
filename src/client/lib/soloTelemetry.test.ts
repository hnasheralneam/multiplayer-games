import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from '../../shared/engine/crypto';
import { Room, defaultSettings } from '../../shared/engine/room';
import { GAME_KINDS, type SoloReport } from '../../shared/types';
import { parseSoloReport } from '../../server/protocol';
import { createSoloTelemetry } from './soloTelemetry';

function playAndLeave(game: (typeof GAME_KINDS)[number], sink = createSoloTelemetry()): void {
  const room = new Room('K7QP', { ...defaultSettings(), game }, null, () => undefined, {
    solo: true,
    telemetry: sink
  });
  const client = { id: newId(), send: () => undefined, close: () => undefined };
  room.handleJoin(client, { t: 'join', code: 'K7QP', name: 'Maya', avatar: '🦊' });
  room.handleMessage(client, { t: 'start' });
  room.destroy('');
}

describe('solo telemetry', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(GAME_KINDS)('reports a %s round with nothing that identifies the player', (game) => {
    const reports: SoloReport[] = [];
    playAndLeave(game, createSoloTelemetry((report) => reports.push(report)));
    // Exact equality: any extra field, such as a name or id, fails here.
    expect(reports).toEqual([
      { kind: 'started', game },
      { kind: 'ended', game, result: 'abandoned', durationMs: expect.any(Number) }
    ]);
    for (const report of reports) expect(parseSoloReport(report)).toEqual(report);
  });

  it('keeps the game running when the server is unreachable', async () => {
    const fetchMock = vi.fn(() => Promise.reject(new TypeError('offline')));
    vi.stubGlobal('fetch', fetchMock);
    expect(() => playAndLeave('sudoku')).not.toThrow();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('parseSoloReport', () => {
  it('rejects malformed reports and strips extra fields', () => {
    expect(parseSoloReport(null)).toBeNull();
    expect(parseSoloReport({ kind: 'started', game: 'chess' })).toBeNull();
    expect(parseSoloReport({ kind: 'ended', game: 'sudoku', result: 'won', durationMs: -1 })).toBeNull();
    expect(parseSoloReport({ kind: 'started', game: 'sudoku', name: 'Maya' })).toEqual({
      kind: 'started',
      game: 'sudoku'
    });
  });
});
