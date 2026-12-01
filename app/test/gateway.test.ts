// F03 — Gateway simulado (AC-F03-6): tabela de finais e intervalos em scale 1 (sem esperar).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decide } from '../src/sales/gateway';

const N = 300;

function sample(card: string, scale = 1) {
  return Array.from({ length: N }, () => decide(card, scale));
}

describe('AC-F03-6 — gateway.decide (scale 1)', () => {
  it.each([
    ['4000000000000001', 'approved', 2000, 5000],
    ['4000000000000002', 'declined', 2000, 5000],
    ['4000000000000003', 'approved', 30000, 40000],
    ['4000000000000004', 'declined', 30000, 40000],
    ['4000000000009999', 'declined', 2000, 5000],
    ['1234567812345670', 'declined', 2000, 5000],
  ] as const)('final de %s → %s em [%d, %d] ms', (card, outcome, min, max) => {
    for (const d of sample(card)) {
      expect(d.outcome).toBe(outcome);
      expect(d.delayMs).toBeGreaterThanOrEqual(min);
      expect(d.delayMs).toBeLessThanOrEqual(max);
    }
  });

  it('faixas rápidas sorteiam em [2000, 4500] para confirmar em ≤ 5 s contados da compra', () => {
    for (const card of ['4000000000000001', '4000000000000002', '4000000000005555']) {
      for (const d of sample(card)) {
        expect(d.delayMs).toBeGreaterThanOrEqual(2000);
        expect(d.delayMs).toBeLessThanOrEqual(4500);
      }
    }
  });

  it('atraso é aleatório (não constante)', () => {
    const delays = new Set(sample('4000000000000003').map((d) => d.delayMs));
    expect(delays.size).toBeGreaterThan(10);
  });

  it('scale multiplica o atraso', () => {
    for (const d of sample('4000000000000003', 0.01)) {
      expect(d.delayMs).toBeGreaterThanOrEqual(300);
      expect(d.delayMs).toBeLessThanOrEqual(400);
    }
    expect(decide('4000000000000001', 0).delayMs).toBe(0);
  });

  it('não lê nenhuma chave/credencial de pagamento', () => {
    const src = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/sales/gateway.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/process\.env/);
    expect(src).not.toMatch(/api[_-]?key|secret|token/i);
  });
});
