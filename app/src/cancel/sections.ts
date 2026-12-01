// Seção "cancelamento" (order 30) da página de gestão (F02, R04). Importado por cancel/router.ts.
import { registerManagementSection } from '../events/managementRegistry';

registerManagementSection({
  key: 'cancel',
  order: 30,
  load: async () => ({}),
  view: 'org/sections/cancel',
});
