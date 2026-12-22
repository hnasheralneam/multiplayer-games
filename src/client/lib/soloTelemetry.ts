import type { TelemetrySink } from '../../shared/engine/telemetry';
import type { SoloReport } from '../../shared/types';

function post(report: SoloReport): void {
  // Fire and forget: solo games must keep working when the server is unreachable.
  // keepalive lets a report finish while the page is navigating away.
  fetch('/api/solo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    keepalive: true
  }).catch(() => undefined);
}

/**
 * Reports solo rounds anonymously. The engine's events carry names, ids, room
 * codes, and scores; only the fields picked out here ever leave the browser.
 */
export function createSoloTelemetry(send: (report: SoloReport) => void = post): TelemetrySink {
  return {
    emit(event) {
      if (event.t === 'round_started') {
        send({ kind: 'started', game: event.game });
      } else if (event.t === 'round_ended') {
        send({
          kind: 'ended',
          game: event.game,
          result: event.result,
          durationMs: Math.max(0, Math.round(event.at - event.startedAt))
        });
      }
    },
    close() {}
  };
}
