import { Tabs } from '../components/Tabs';
import MaintenanceItemsPage from './MaintenanceItemsPage';
import PrinterAssetsPage from './PrinterAssetsPage';

export default function ManutencaoPage() {
  return (
    <Tabs
      tabs={[
        { label: 'Itens de Manutenção', content: <MaintenanceItemsPage /> },
        { label: 'Ativos de Impressora', content: <PrinterAssetsPage /> },
      ]}
    />
  );
}
