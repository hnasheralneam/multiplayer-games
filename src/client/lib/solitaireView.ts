import type { SolitaireState } from '../../shared/solitaire';
import type { PublicSolitaire } from '../../shared/types';

export function solitaireView(solitaire: PublicSolitaire): SolitaireState {
  return {
    variant: solitaire.variant,
    draw: solitaire.draw,
    stock: solitaire.stock,
    waste: solitaire.waste,
    foundations: solitaire.foundations,
    tableau: solitaire.tableau,
    faceDown: solitaire.faceDown,
    freeCells: solitaire.freeCells,
    passes: solitaire.passes
  };
}
