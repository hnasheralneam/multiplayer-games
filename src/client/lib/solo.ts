import { randInt } from '../../shared/engine/crypto';
import { CODE_ALPHABET, CODE_LENGTH } from '../../shared/types';

export function makeSoloCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[randInt(0, CODE_ALPHABET.length)];
  }
  return code;
}
