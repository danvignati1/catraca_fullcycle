import { randomInt } from 'node:crypto';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
// Sem caracteres ambíguos (0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomString(alphabet: string, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}

export type IdPrefix = 'usr' | 'evt' | 'tkt';

/** `usr_`, `evt_`, `tkt_` + 10 caracteres [a-z0-9]. */
export function newId(prefix: IdPrefix): string {
  return `${prefix}_${randomString(ID_ALPHABET, 10)}`;
}

/** Código do ingresso: 8 caracteres [A-Z0-9] sem ambíguos. UNIQUE no banco: quem insere faz retry em colisão. */
export function newTicketCode(): string {
  return randomString(CODE_ALPHABET, 8);
}
