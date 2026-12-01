// Validação do formulário de evento (R01). Usada na criação e na edição.
import { parseLocalDateTime, parsePriceToCents } from '../lib/format';

export const EVENT_MESSAGES = {
  nameRequired: 'Nome é obrigatório',
  nameTooLong: 'Nome deve ter no máximo 200 caracteres',
  venueRequired: 'Local é obrigatório',
  venueTooLong: 'Local deve ter no máximo 200 caracteres',
  startsAtRequired: 'Data de início é obrigatória',
  startsAtInvalid: 'Data de início inválida',
  startsAtPast: 'A data de início precisa estar no futuro',
  capacity: 'Lotação deve ser um inteiro maior ou igual a 1',
  price: 'Preço deve ser maior que zero',
} as const;

const MAX_TEXT = 200;
const MAX_INT = 2_147_483_647; // limite de `integer` no Postgres

/** Valores crus do formulário (sempre strings), usados para re-renderizar após erro. */
export type EventFormValues = { name: string; startsAt: string; venue: string; capacity: string; price: string };

export type EventInput = { name: string; venue: string; startsAt: Date; capacity: number; priceCents: number };

export type EventValidation =
  | { ok: true; value: EventInput; values: EventFormValues }
  | { ok: false; errors: string[]; values: EventFormValues };

function str(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

/** Extrai os 5 campos do body como strings (campos repetidos/objetos viram ''). */
export function formValues(body: unknown): EventFormValues {
  const b = (body ?? {}) as Record<string, unknown>;
  return {
    name: str(b.name),
    startsAt: str(b.startsAt),
    venue: str(b.venue),
    capacity: str(b.capacity),
    price: str(b.price),
  };
}

/** Valida o formulário. `now` injetável para testes. Data precisa ser > now (criação e edição). */
export function validateEventInput(body: unknown, now: Date = new Date()): EventValidation {
  const values = formValues(body);
  const errors: string[] = [];

  const name = values.name.trim();
  if (!name) errors.push(EVENT_MESSAGES.nameRequired);
  else if (name.length > MAX_TEXT) errors.push(EVENT_MESSAGES.nameTooLong);

  const venue = values.venue.trim();
  if (!venue) errors.push(EVENT_MESSAGES.venueRequired);
  else if (venue.length > MAX_TEXT) errors.push(EVENT_MESSAGES.venueTooLong);

  let startsAt: Date | null = null;
  if (!values.startsAt.trim()) errors.push(EVENT_MESSAGES.startsAtRequired);
  else {
    startsAt = parseLocalDateTime(values.startsAt);
    if (!startsAt) errors.push(EVENT_MESSAGES.startsAtInvalid);
    else if (startsAt.getTime() <= now.getTime()) errors.push(EVENT_MESSAGES.startsAtPast);
  }

  const capText = values.capacity.trim();
  const capacity = /^\d+$/.test(capText) ? Number(capText) : NaN;
  if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > MAX_INT) errors.push(EVENT_MESSAGES.capacity);

  const priceCents = parsePriceToCents(values.price);
  if (priceCents === null || priceCents <= 0 || priceCents > MAX_INT) errors.push(EVENT_MESSAGES.price);

  if (errors.length || !startsAt || priceCents === null) return { ok: false, errors, values };
  return { ok: true, value: { name, venue, startsAt, capacity, priceCents }, values };
}

/** 15000 → "150,00" (valor do campo `price` no formulário de edição). */
export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}
