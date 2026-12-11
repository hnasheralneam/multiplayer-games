import { solveSolitaire, type SolveVerdict } from './solitaireSolver';
import type { SolitaireState } from '../../shared/solitaire';

interface SolveRequest {
  id: number;
  state: SolitaireState;
  budgetMs?: number;
}

interface SolveResponse {
  id: number;
  verdict: SolveVerdict;
}

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<SolveRequest>) => void) | null;
  postMessage(message: SolveResponse): void;
};

ctx.onmessage = (event) => {
  const { id, state, budgetMs } = event.data;

  let verdict: SolveVerdict;
  try {
    verdict = solveSolitaire(state, { budgetMs });
  } catch {
    verdict = 'unknown';
  }
  ctx.postMessage({ id, verdict });
};
