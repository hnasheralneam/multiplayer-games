// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { PublicPlayer } from '../../shared/types';
import { Board, cellRenderCounts } from './Board';

afterEach(() => {
  cleanup();
  cellRenderCounts.clear();
});

const players = new Map<string, PublicPlayer>();

function baseProps(
  overrides: Partial<ComponentProps<typeof Board>> = {}
): ComponentProps<typeof Board> {
  return {
    width: 3,
    height: 3,
    revealed: new Map<number, number>(),
    flags: new Map<number, string>(),
    players,
    meId: 'me',
    mode: 'reveal',
    disabled: false,
    onReveal: () => undefined,
    onFlag: () => undefined,
    onChord: () => undefined,
    onFlagChord: () => undefined,
    recent: new Map<number, string>(),
    stale: null,
    ...overrides
  };
}

function counts(): number[] {
  return Array.from({ length: 9 }, (_, i) => cellRenderCounts.get(i) ?? 0);
}

describe('Board memo chain', () => {
  it('renders every cell once on mount', () => {
    render(<Board {...baseProps()} />);
    expect(counts()).toEqual(Array(9).fill(1));
  });

  it('skips all cells when re-rendered with identical props', () => {
    const props = baseProps();
    const { rerender } = render(<Board {...props} />);
    // Board is memoized: identical prop identities skip it entirely, and even
    // if it re-rendered, every Cell prop would be === and each Cell memo hits.
    rerender(<Board {...props} />);
    expect(counts()).toEqual(Array(9).fill(1));
  });

  it('re-renders only the changed cell when one cell updates', () => {
    const props = baseProps();
    const { rerender } = render(<Board {...props} />);
    // A cells message replaces the revealed Map (new identity) but only one
    // cell's value changes: exactly that Cell may re-render.
    const revealed = new Map<number, number>(props.revealed);
    revealed.set(4, 2);
    rerender(<Board {...props} revealed={revealed} />);
    expect(counts()).toEqual([1, 1, 1, 1, 2, 1, 1, 1, 1]);
  });

  it('keeps a stable activate across renders and reads the latest state', () => {
    const onReveal = vi.fn();
    const onFlag = vi.fn();
    const onChord = vi.fn();
    const props = baseProps({ onReveal, onFlag, onChord });
    const { rerender, container } = render(<Board {...props} />);
    const cell = (i: number) =>
      container.querySelector<HTMLButtonElement>(`[data-index="${i}"]`)!;

    // Hidden cell in reveal mode -> reveal.
    fireEvent.click(cell(4));
    expect(onReveal).toHaveBeenCalledWith(4);

    // Revealed number -> chord. The ref-based activate must see the NEW state.
    const revealed = new Map<number, number>([[4, 1]]);
    rerender(<Board {...props} revealed={revealed} />);
    fireEvent.click(cell(4));
    expect(onChord).toHaveBeenCalledWith(4);

    // Flagged hidden cell -> flag (unflag).
    const flags = new Map<number, string>([[5, 'me']]);
    rerender(<Board {...props} flags={flags} />);
    fireEvent.click(cell(5));
    expect(onFlag).toHaveBeenCalledWith(5);

    // Flag mode -> hidden cell flags.
    rerender(<Board {...props} mode="flag" flags={new Map()} />);
    fireEvent.click(cell(6));
    expect(onFlag).toHaveBeenCalledWith(6);

    // A handler swap between renders must be picked up (refs are refreshed
    // during render, not captured once).
    const onReveal2 = vi.fn();
    rerender(<Board {...baseProps({ onReveal: onReveal2 })} />);
    fireEvent.click(cell(7));
    expect(onReveal2).toHaveBeenCalledWith(7);
    expect(onReveal).toHaveBeenCalledTimes(1);
  });
});

describe('Board keyboard navigation and long-press (behavior unchanged)', () => {
  it('moves focus with arrow keys and acts on the focused cell', () => {
    const onReveal = vi.fn();
    const onFlag = vi.fn();
    const { container } = render(<Board {...baseProps({ onReveal, onFlag })} />);
    const grid = container.querySelector<HTMLElement>('[role="grid"]')!;
    const cell = (i: number) =>
      container.querySelector<HTMLButtonElement>(`[data-index="${i}"]`)!;

    expect(cell(0).tabIndex).toBe(0);

    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    expect(cell(1).tabIndex).toBe(0);
    expect(cell(0).tabIndex).toBe(-1);

    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(cell(4).tabIndex).toBe(0);

    // 'f' flags the focused cell; space activates it.
    fireEvent.keyDown(grid, { key: 'f' });
    expect(onFlag).toHaveBeenCalledWith(4);
    fireEvent.keyDown(grid, { key: ' ' });
    expect(onReveal).toHaveBeenCalledWith(4);
  });

  it('long-press flags a hidden tile and suppresses the following click', () => {
    vi.useFakeTimers();
    try {
      const onFlag = vi.fn();
      const onReveal = vi.fn();
      const { container } = render(
        <Board {...baseProps({ onFlag, onReveal })} />
      );
      const cell4 = container.querySelector<HTMLButtonElement>(
        '[data-index="4"]'
      )!;

      fireEvent.pointerDown(cell4, { pointerType: 'touch' });
      act(() => {
        vi.advanceTimersByTime(340);
      });
      expect(onFlag).toHaveBeenCalledWith(4);

      // The click that follows a long-press must not also reveal.
      fireEvent.click(cell4);
      expect(onFlag).toHaveBeenCalledTimes(1);
      expect(onReveal).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});