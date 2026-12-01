const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Regex simples de e-mail (algo@algo.tld, sem espaços). */
export function isEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && EMAIL_RE.test(value.trim());
}

/** Cartão: exatamente 16 dígitos. */
export function isCardNumber(value: unknown): value is string {
  return typeof value === 'string' && /^\d{16}$/.test(value);
}

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}
