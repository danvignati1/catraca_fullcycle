import { describe, expect, it } from 'vitest';
import {
  formatBRL,
  formatDateTime,
  parseLocalDateTime,
  parsePriceToCents,
  STATUS_LABELS,
  EVENT_STATUS_LABELS,
  toIsoOffset,
  toLocalInputValue,
} from '../src/lib/format';
import { newId, newTicketCode } from '../src/lib/ids';
import { safeNextPath } from '../src/lib/http';
import { isCardNumber, isEmail } from '../src/lib/validation';

describe('lib/format', () => {
  it('formatBRL', () => {
    expect(formatBRL(123456)).toBe('R$ 1.234,56');
    expect(formatBRL(10000)).toBe('R$ 100,00');
    expect(formatBRL(5)).toBe('R$ 0,05');
    expect(formatBRL(0)).toBe('R$ 0,00');
    expect(formatBRL(123456789)).toBe('R$ 1.234.567,89');
  });

  it('parsePriceToCents aceita 100, 100,00, 100.00, 1.234,56', () => {
    expect(parsePriceToCents('100')).toBe(10000);
    expect(parsePriceToCents('100,00')).toBe(10000);
    expect(parsePriceToCents('100.00')).toBe(10000);
    expect(parsePriceToCents('1.234,56')).toBe(123456);
    expect(parsePriceToCents('10,5')).toBe(1050);
    expect(parsePriceToCents(' R$ 25,90 ')).toBe(2590);
    expect(parsePriceToCents('1.234')).toBe(123400);
    expect(parsePriceToCents('0')).toBe(0);
  });

  it('parsePriceToCents rejeita lixo', () => {
    for (const v of ['', 'abc', '-10', '10,999', '1.2.3', '10 reais', undefined, null]) {
      expect(parsePriceToCents(v as unknown)).toBeNull();
    }
  });

  it('parseLocalDateTime interpreta em America/Sao_Paulo (-03:00)', () => {
    expect(parseLocalDateTime('2026-12-05T21:00')?.toISOString()).toBe('2026-12-06T00:00:00.000Z');
    expect(parseLocalDateTime('2026-01-15T08:30:15')?.toISOString()).toBe('2026-01-15T11:30:15.000Z');
    for (const v of ['', '2026-02-31T10:00', '2026-13-01T10:00', '2026-12-05', 'ontem', '2026-12-05T25:00']) {
      expect(parseLocalDateTime(v)).toBeNull();
    }
  });

  it('toIsoOffset, formatDateTime e toLocalInputValue em -03:00', () => {
    const d = new Date('2026-12-06T00:00:00.000Z');
    expect(toIsoOffset(d)).toBe('2026-12-05T21:00:00-03:00');
    expect(formatDateTime(d)).toBe('05/12/2026 21:00');
    expect(toLocalInputValue(d)).toBe('2026-12-05T21:00');
    expect(toIsoOffset(parseLocalDateTime('2026-12-05T21:00')!)).toBe('2026-12-05T21:00:00-03:00');
  });

  it('STATUS_LABELS e EVENT_STATUS_LABELS', () => {
    expect(STATUS_LABELS).toEqual({
      pending: 'pendente',
      confirmed: 'confirmado',
      declined: 'recusado',
      cancelled: 'cancelado',
      refunded: 'estornado',
    });
    expect(EVENT_STATUS_LABELS).toEqual({ draft: 'rascunho', published: 'publicado', cancelled: 'cancelado' });
  });
});

describe('lib/ids', () => {
  it('newId e newTicketCode', () => {
    expect(newId('usr')).toMatch(/^usr_[a-z0-9]{10}$/);
    expect(newId('evt')).toMatch(/^evt_[a-z0-9]{10}$/);
    expect(newId('tkt')).toMatch(/^tkt_[a-z0-9]{10}$/);
    const codes = new Set(Array.from({ length: 500 }, () => newTicketCode()));
    for (const c of codes) expect(c).toMatch(/^[A-HJ-KMNP-Z2-9]{8}$/);
    expect(codes.size).toBeGreaterThan(490);
  });
});

describe('lib/validation e lib/http', () => {
  it('isEmail', () => {
    expect(isEmail('ana@ex.com')).toBe(true);
    expect(isEmail('invalido')).toBe(false);
    expect(isEmail('a@b')).toBe(false);
    expect(isEmail('a b@ex.com')).toBe(false);
    expect(isEmail(undefined)).toBe(false);
  });

  it('isCardNumber: exatamente 16 dígitos', () => {
    expect(isCardNumber('4000000000000001')).toBe(true);
    expect(isCardNumber('400000000000001')).toBe(false);
    expect(isCardNumber('40000000000000011')).toBe(false);
    expect(isCardNumber('4000 0000 0000 0001')).toBe(false);
  });

  it('safeNextPath só aceita caminho relativo', () => {
    expect(safeNextPath('/org/events')).toBe('/org/events');
    expect(safeNextPath('//evil.com')).toBeNull();
    expect(safeNextPath('https://evil.com')).toBeNull();
    expect(safeNextPath('/\\evil.com')).toBeNull();
    expect(safeNextPath(undefined)).toBeNull();
  });
});
