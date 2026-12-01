// Slots da página de gestão `/org/events/:id` (R04). F05 registra "painel" (10) e "checkin" (20);
// F06 registra "cancelamento" (30). O registro é feito no módulo da feature (importado em routes.ts).
import type { Request } from 'express';
import type { EventRow } from './service';

export type ManagementSection = {
  /** Identificador único; também é a chave de `sectionMessages`. */
  key: string;
  /** Ordem de exibição (crescente), depois dos dados/edição do evento. */
  order: number;
  /** Dados extras para a view da seção (o evento já é passado como `event`). */
  load(event: EventRow, req: Request): Promise<Record<string, unknown>>;
  /** Caminho EJS relativo a `app/src/views`, ex. `org/sections/panel` (com ou sem `.ejs`), ou absoluto. */
  view: string;
};

const sections = new Map<string, ManagementSection>();

/** Registra (ou substitui, se a `key` já existir) uma seção da página de gestão. */
export function registerManagementSection(s: ManagementSection): void {
  sections.set(s.key, s);
}

/** Remove uma seção (uso em testes). */
export function unregisterManagementSection(key: string): void {
  sections.delete(key);
}

/** Seções registradas, ordenadas por `order` (empate: `key`). */
export function listSections(): ManagementSection[] {
  return [...sections.values()].sort((a, b) => a.order - b.order || a.key.localeCompare(b.key));
}
