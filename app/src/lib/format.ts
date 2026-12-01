// Formatação e parsing de dinheiro, datas e status — fonte única para todas as features.
// Fuso: America/Sao_Paulo fixo em UTC−03:00 (sem horário de verão; PRD › Fora de escopo).

export const TZ_OFFSET = '-03:00';
const OFFSET_MS = -3 * 60 * 60 * 1000;

/** Rótulos da UI para status de ingresso (PRD § 2). */
export const STATUS_LABELS = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
} as const;

export type TicketStatus = keyof typeof STATUS_LABELS;

/** Rótulos da UI para status de evento. */
export const EVENT_STATUS_LABELS = {
  draft: 'rascunho',
  published: 'publicado',
  cancelled: 'cancelado',
} as const;

export type EventStatus = keyof typeof EVENT_STATUS_LABELS;

/** 123456 → "R$ 1.234,56" (espaço comum, não NBSP). */
export function formatBRL(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const reais = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const centavos = (abs % 100).toString().padStart(2, '0');
  return `${negative ? '-' : ''}R$ ${reais},${centavos}`;
}

/**
 * "100" | "100,00" | "100.00" | "1.234,56" | "1,234.56" | "R$ 10,5" → centavos inteiros.
 * Retorna null se o texto não for um valor monetário reconhecível. Não valida > 0.
 */
export function parsePriceToCents(input: unknown): number | null {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  const s = String(input).trim().replace(/^R\$\s*/i, '');
  let intPart: string;
  let decPart = '';
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+)$/))) {
    intPart = m[1];
  } else if ((m = s.match(/^(\d+)[.,](\d{1,2})$/))) {
    [, intPart, decPart] = m;
  } else if ((m = s.match(/^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/))) {
    intPart = m[1].replace(/\./g, '');
    decPart = m[2] ?? '';
  } else if ((m = s.match(/^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/))) {
    intPart = m[1].replace(/,/g, '');
    decPart = m[2] ?? '';
  } else {
    return null;
  }
  const cents = Number(intPart) * 100 + Number(decPart.padEnd(2, '0') || '0');
  return Number.isSafeInteger(cents) ? cents : null;
}

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

/** Componentes de data/hora no fuso -03:00. */
function localParts(date: Date) {
  const d = new Date(date.getTime() + OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
  };
}

/** Date → "05/12/2026 21:00" (America/Sao_Paulo). */
export function formatDateTime(date: Date | string): string {
  const p = localParts(new Date(date));
  return `${pad(p.day)}/${pad(p.month)}/${p.year} ${pad(p.hour)}:${pad(p.minute)}`;
}

/** Date → "2026-12-05T21:00:00-03:00" (formato da API). */
export function toIsoOffset(date: Date | string): string {
  const p = localParts(new Date(date));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${TZ_OFFSET}`;
}

/** Date → "2026-12-05T21:00" (valor de <input type="datetime-local">). */
export function toLocalInputValue(date: Date | string): string {
  const p = localParts(new Date(date));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/**
 * Valor de <input type="datetime-local"> ("2026-12-05T21:00" ou com ":ss")
 * interpretado em America/Sao_Paulo (-03:00). Retorna null se inválido.
 */
export function parseLocalDateTime(input: unknown): Date | null {
  if (typeof input !== 'string') return null;
  const m = input.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1).map((x) => (x === undefined ? 0 : Number(x)));
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59 || day < 1) return null;
  const utc = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(utc);
  if (check.getUTCDate() !== day || check.getUTCMonth() !== month - 1) return null; // ex.: 31/02
  return new Date(utc - OFFSET_MS);
}
