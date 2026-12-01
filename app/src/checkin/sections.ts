// Seções "Painel" (10) e "Check-in" (20) da página de gestão de F02 (R04). Importado por router.ts.
import { registerManagementSection } from '../events/managementRegistry';
import { stats } from './panelService';

registerManagementSection({
  key: 'panel',
  order: 10,
  view: 'org/sections/panel',
  async load(event) {
    return { stats: await stats(event.id) };
  },
});

registerManagementSection({
  key: 'checkin',
  order: 20,
  view: 'org/sections/checkin',
  async load() {
    return {};
  },
});
