import { Tabs } from '../components/Tabs';
import SettingsEnergyPage from './SettingsEnergyPage';
import SettingsFiscalPage from './SettingsFiscalPage';
import SettingsSourcesPage from './SettingsSourcesPage';

export default function SettingsPage() {
  const mercadoLivreConectado = new URLSearchParams(window.location.search).get('mercadoLivreConectado');

  return (
    <Tabs
      tabs={[
        { label: 'Energia', content: <SettingsEnergyPage /> },
        { label: 'Fiscal', content: <SettingsFiscalPage /> },
        { label: 'Fontes de Busca', content: <SettingsSourcesPage /> },
      ]}
      initialTabLabel={mercadoLivreConectado ? 'Fontes de Busca' : undefined}
    />
  );
}
