import { describe, expect, it } from 'vitest';
import { parseCreateInput } from './protocol';
import { RoomRegistry, type CreateInput } from './registry';

function createWith(input: Parameters<RoomRegistry['create']>[1], ip = '10.0.0.1') {
  const registry = new RoomRegistry();
  const result = registry.create(ip, input);
  if (!result.ok) throw new Error(`create failed: ${result.reason}`);
  const room = registry.get(result.code);
  if (!room) throw new Error('room missing from registry');
  return room;
}

describe('POST /api/rooms input validation', () => {
  it('defaults a non-numeric maxPlayers instead of storing NaN', () => {
    const room = createWith({ maxPlayers: 'abc' as unknown as number });
    expect(Number.isFinite(room.settings.maxPlayers)).toBe(true);
    expect(room.settings.maxPlayers).toBe(8);

    const nan = createWith({ maxPlayers: Number.NaN });
    expect(nan.settings.maxPlayers).toBe(8);
  });

  it('clamps finite out-of-range maxPlayers', () => {
    expect(createWith({ maxPlayers: 99 }).settings.maxPlayers).toBe(8);
    expect(createWith({ maxPlayers: 0 }).settings.maxPlayers).toBe(2);
    expect(createWith({ maxPlayers: 3 }).settings.maxPlayers).toBe(3);
  });

  it('falls back to classic for prototype-chain presets', () => {
    for (const preset of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
      const room = createWith({ preset });
      expect(room.settings.preset).toBe('classic');
      // The zombie-round symptom: undefined board dimensions.
      expect(Number.isFinite(room.settings.width)).toBe(true);
      expect(Number.isFinite(room.settings.height)).toBe(true);
      expect(Number.isFinite(room.settings.mines)).toBe(true);
    }
  });

  it('keeps valid fields and drops malformed ones in parseCreateInput', () => {
    expect(
      parseCreateInput({
        game: 'sudoku',
        preset: 'cozy',
        lives: 3,
        maxPlayers: 4,
        lateJoin: false,
        klondikeDraw: 3,
        mahjongLayout: 'turtle'
      })
    ).toEqual({
      game: 'sudoku',
      preset: 'cozy',
      lives: 3,
      maxPlayers: 4,
      lateJoin: false,
      klondikeDraw: 3,
      mahjongLayout: 'turtle'
    });

    expect(parseCreateInput({ maxPlayers: 'abc', preset: 'constructor', game: 'sudoku' })).toEqual({
      game: 'sudoku'
    });
    expect(parseCreateInput({ lives: 2, maxPlayers: 1.5 })).toEqual({ lives: 2 });
    expect(parseCreateInput(null)).toEqual({});
    expect(parseCreateInput('nope')).toEqual({});
    expect(parseCreateInput([])).toEqual({});
  });

  it('creates a usable room from a garbage body', () => {
    const garbage = {
      game: 'not-a-game',
      preset: '__proto__',
      lives: 'many',
      maxPlayers: 'abc',
      lateJoin: 'yes',
      klondikeDraw: 7,
      mahjongLayout: 'spiral'
    } as unknown as CreateInput;
    const room = createWith(garbage);
    expect(room.settings.game).toBe('minesweeper');
    expect(room.settings.preset).toBe('classic');
    expect(room.settings.lives).toBe(2);
    expect(room.settings.maxPlayers).toBe(8);
    expect(room.settings.lateJoin).toBe(true);
    expect(room.settings.klondikeDraw).toBe(1);
    expect(room.settings.mahjongLayout).toBe('turtle');
  });
});