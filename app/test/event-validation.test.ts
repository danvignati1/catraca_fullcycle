import { describe, expect, it } from 'vitest';
import { centsToInput, EVENT_MESSAGES, validateEventInput } from '../src/events/validation';

const NOW = new Date('2026-12-01T12:00:00-03:00');
const valid = { name: ' Show ', startsAt: '2026-12-31T20:00', venue: ' Porão ', capacity: '2', price: '100,00' };

function errorsOf(body: Record<string, unknown>): string[] {
  const r = validateEventInput(body, NOW);
  return r.ok ? [] : r.errors;
}

describe('events/validation (R01)', () => {
  it('aceita evento válido, com trim e conversões', () => {
    const r = validateEventInput(valid, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toEqual({
      name: 'Show',
      venue: 'Porão',
      startsAt: new Date('2026-12-31T23:00:00Z'),
      capacity: 2,
      priceCents: 10000,
    });
  });

  it.each([
    ['100', 10000],
    ['100,00', 10000],
    ['100.00', 10000],
    ['1.234,56', 123456],
    ['0,50', 50],
  ])('preço %s → %i centavos', (price, cents) => {
    const r = validateEventInput({ ...valid, price }, NOW);
    expect(r.ok && r.value.priceCents).toBe(cents);
  });

  it.each(['0', '0,00', '-10', 'abc', '', '99999999999'])('preço inválido %j', (price) => {
    expect(errorsOf({ ...valid, price })).toEqual([EVENT_MESSAGES.price]);
  });

  it.each(['0', '1.5', '-1', 'abc', '', '2147483648', '1e3'])('lotação inválida %j', (capacity) => {
    expect(errorsOf({ ...valid, capacity })).toEqual([EVENT_MESSAGES.capacity]);
  });

  it('lotação 1 é aceita', () => {
    expect(validateEventInput({ ...valid, capacity: '1' }, NOW).ok).toBe(true);
  });

  it('campos obrigatórios', () => {
    expect(errorsOf({ ...valid, name: '  ' })).toEqual([EVENT_MESSAGES.nameRequired]);
    expect(errorsOf({ ...valid, venue: undefined })).toEqual([EVENT_MESSAGES.venueRequired]);
    expect(errorsOf({ ...valid, startsAt: '' })).toEqual([EVENT_MESSAGES.startsAtRequired]);
    expect(errorsOf({})).toHaveLength(5);
  });

  it('textos acima de 200 caracteres', () => {
    expect(errorsOf({ ...valid, name: 'x'.repeat(201) })).toEqual([EVENT_MESSAGES.nameTooLong]);
    expect(errorsOf({ ...valid, venue: 'x'.repeat(201) })).toEqual([EVENT_MESSAGES.venueTooLong]);
  });

  it('data inválida e data no passado/agora', () => {
    expect(errorsOf({ ...valid, startsAt: '31/12/2026 20:00' })).toEqual([EVENT_MESSAGES.startsAtInvalid]);
    expect(errorsOf({ ...valid, startsAt: '2026-02-31T20:00' })).toEqual([EVENT_MESSAGES.startsAtInvalid]);
    expect(errorsOf({ ...valid, startsAt: '2026-11-30T20:00' })).toEqual([EVENT_MESSAGES.startsAtPast]);
    expect(errorsOf({ ...valid, startsAt: '2026-12-01T12:00' })).toEqual([EVENT_MESSAGES.startsAtPast]);
    expect(errorsOf({ ...valid, startsAt: '2026-12-01T12:01' })).toEqual([]);
  });

  it('campos repetidos (array) não quebram e são rejeitados', () => {
    expect(errorsOf({ ...valid, name: ['a', 'b'] })).toEqual([EVENT_MESSAGES.nameRequired]);
  });

  it('centsToInput', () => {
    expect(centsToInput(15000)).toBe('150,00');
    expect(centsToInput(123456)).toBe('1234,56');
    expect(centsToInput(5)).toBe('0,05');
  });
});
