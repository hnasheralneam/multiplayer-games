import {
  normalizeCode,
  type GameKind,
  type KlondikeDraw,
  type PresetId,
  type PublicRoom
} from '../../shared/types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 0, code = 'network') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const REQUEST_TIMEOUT_MS = 10_000;

/** fetch with a ~10 s cap: a hanging request must not spin the UI forever. */
async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function networkError(error: unknown, message: string): ApiError {
  if (error instanceof Error && error.name === 'AbortError') {
    return new ApiError('The server took too long to answer. Try again.', 0, 'timeout');
  }
  return new ApiError(message, 0, 'network');
}

/** response.json() with a guard: malformed bodies surface as ApiError. */
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ApiError('The server sent something unreadable.', response.status, 'bad_response');
  }
}

async function readError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as { error?: string; message?: string };
    return new ApiError(
      body.message ?? 'Something broke on our end.',
      response.status,
      body.error ?? 'unknown'
    );
  } catch {
    return new ApiError('Something broke on our end.', response.status, 'unknown');
  }
}

export interface CreateRoomOptions {
  game?: GameKind;
  preset?: PresetId;
  lives?: number;
  maxPlayers?: number;
  lateJoin?: boolean;
  klondikeDraw?: KlondikeDraw;
}

export async function createRoom(
  options: CreateRoomOptions = {}
): Promise<{ code: string; token: string }> {
  let response: Response;
  try {
    response = await fetchWithTimeout('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options)
    });
  } catch (error) {
    throw networkError(error, 'Could not reach the room server. Check your connection.');
  }
  if (!response.ok) throw await readError(response);
  return (await readJson(response)) as { code: string; token: string };
}

export interface AppConfig {
  lanHost: string | null;
  publicOrigin: string | null;
}

export async function fetchConfig(): Promise<AppConfig> {
  try {
    const response = await fetchWithTimeout('/api/config', { cache: 'no-store' });
    if (!response.ok) return { lanHost: null, publicOrigin: null };
    return (await readJson(response)) as AppConfig;
  } catch {
    return { lanHost: null, publicOrigin: null };
  }
}

export interface Preview {
  room: PublicRoom;
  serverNow: number;
}

export async function fetchRoom(codeInput: string): Promise<Preview> {
  const code = normalizeCode(codeInput);
  if (!code) throw new ApiError('That code is not valid.', 400, 'invalid_code');
  let response: Response;
  try {
    response = await fetchWithTimeout(`/api/rooms/${code}`, { cache: 'no-store' });
  } catch (error) {
    throw networkError(error, 'Could not reach the room. Check you are on the same Wi-Fi.');
  }
  if (response.status === 404) {
    throw new ApiError('That room does not exist.', 404, 'not_found');
  }
  if (!response.ok) throw await readError(response);
  return (await readJson(response)) as Preview;
}
