const webcrypto: Crypto = globalThis.crypto;

const ID_ALPHABET = '23456789BCDFGHJKMNPQRSTVWXYZ';

export function newId(): string {
  const bytes = new Uint8Array(8);
  webcrypto.getRandomValues(bytes);
  let id = '';
  for (let i = 0; i < bytes.length; i += 1) {

    let byte = bytes[i];
    while (byte >= 252) {
      webcrypto.getRandomValues(bytes.subarray(i, i + 1));
      byte = bytes[i];
    }
    id += ID_ALPHABET[byte % ID_ALPHABET.length];
  }
  return id;
}

export function randInt(min: number, max: number): number {
  const span = max - min;
  if (span <= 1) return min;
  const limit = Math.floor(0xffffffff / span) * span;
  const buffer = new Uint32Array(1);
  let value: number;
  do {
    webcrypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);
  return min + (value % span);
}

export function newToken(): string {
  const bytes = new Uint8Array(16);
  webcrypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

let tokenHash: (token: string) => string = (token) => token;

export function setTokenHash(hash: (token: string) => string): void {
  tokenHash = hash;
}

export function hashToken(token: string): string {
  return tokenHash(token);
}
