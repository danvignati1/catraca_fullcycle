// Renderização da página de gestão (R04), reutilizada por rotas de outras features que
// re-renderizam a página após um POST (ex.: F05 check-in → 200 com a mensagem na seção).
import path from 'node:path';
import ejs from 'ejs';
import type { Request, Response } from 'express';
import { toLocalInputValue } from '../lib/format';
import { listSections } from './managementRegistry';
import type { EventRow } from './service';
import { centsToInput, type EventFormValues } from './validation';

export type ManagementPageExtra = {
  /** Status HTTP (default 200). */
  status?: number;
  /** Erros gerais exibidos no topo (partial `errors`). */
  errors?: string[];
  /** Valores do formulário de edição (default: dados atuais do evento). */
  values?: EventFormValues;
  /**
   * Mensagens por seção: `sectionMessages[key]` chega à view da seção como `sectionMessage`
   * (formato livre, ex. `{ ok: true, message: 'Entrada liberada' }`). Somado a `res.locals.sectionMessages`.
   */
  sectionMessages?: Record<string, unknown>;
};

export function eventFormValues(event: EventRow): EventFormValues {
  return {
    name: event.name,
    startsAt: toLocalInputValue(event.starts_at),
    venue: event.venue,
    capacity: String(event.capacity),
    price: centsToInput(event.price_cents),
  };
}

function viewFile(req: Request, view: string): string {
  const file = view.endsWith('.ejs') ? view : `${view}.ejs`;
  return path.isAbsolute(file) ? file : path.join(req.app.get('views') as string, file);
}

/** Renderiza `/org/events/:id` com os dados do evento, edição/publicar e as seções registradas. */
export async function renderManagementPage(
  req: Request,
  res: Response,
  event: EventRow,
  extra: ManagementPageExtra = {},
): Promise<void> {
  const sectionMessages: Record<string, unknown> = {
    ...((res.locals.sectionMessages as Record<string, unknown> | undefined) ?? {}),
    ...(extra.sectionMessages ?? {}),
  };
  const sections: { key: string; html: string }[] = [];
  for (const s of listSections()) {
    const data = await s.load(event, req);
    const html = await ejs.renderFile(viewFile(req, s.view), {
      ...res.locals,
      ...data,
      event,
      sectionMessage: sectionMessages[s.key] ?? null,
    });
    sections.push({ key: s.key, html });
  }
  res.status(extra.status ?? 200).render('org/event-manage', {
    title: event.name,
    event,
    values: extra.values ?? eventFormValues(event),
    errors: extra.errors ?? [],
    canEdit: event.status !== 'cancelled',
    canPublish: event.status === 'draft',
    sections,
  });
}
