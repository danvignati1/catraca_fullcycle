// Gateway de pagamento SIMULADO (F03, AC-F03-6). Decide pelo final do cartão; nenhuma chave/credencial é lida.
import { randomInt } from 'node:crypto';
import { config } from '../config';

export type GatewayOutcome = 'approved' | 'declined';
export type GatewayDecision = { outcome: GatewayOutcome; delayMs: number };

/**
 * Faixas "rápidas" (brief: 2–5 s). O sorteio usa [2000, 4500] para que, somado ao intervalo do
 * worker (250 ms) e à latência, a confirmação apareça em até 5 s contados da compra (AC-F03-2).
 */
export const FAST_RANGE_MS: readonly [number, number] = [2000, 4500];
/** Faixas "lentas" (brief: 30–40 s). */
export const SLOW_RANGE_MS: readonly [number, number] = [30000, 40000];

/** Tabela do brief: final do cartão → resultado e faixa de atraso (antes de × scale). */
export const GATEWAY_TABLE: Record<string, { outcome: GatewayOutcome; range: readonly [number, number] }> = {
  '0001': { outcome: 'approved', range: FAST_RANGE_MS },
  '0002': { outcome: 'declined', range: FAST_RANGE_MS },
  '0003': { outcome: 'approved', range: SLOW_RANGE_MS },
  '0004': { outcome: 'declined', range: SLOW_RANGE_MS },
};
const DEFAULT_RULE = { outcome: 'declined' as const, range: FAST_RANGE_MS };

/** `{outcome, delayMs}` pelo final do cartão; atraso aleatório na faixa × `scale` (`GATEWAY_TIME_SCALE`). */
export function decide(cardNumber: string, scale: number = config.GATEWAY_TIME_SCALE): GatewayDecision {
  const rule = GATEWAY_TABLE[cardNumber.slice(-4)] ?? DEFAULT_RULE;
  const [min, max] = rule.range;
  const base = randomInt(min, max + 1);
  return { outcome: rule.outcome, delayMs: Math.max(0, Math.round(base * scale)) };
}

export const gateway = { decide };
