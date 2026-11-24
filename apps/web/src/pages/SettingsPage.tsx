import { Tabs } from '../components/Tabs';
import SettingsEnergyPage from './SettingsEnergyPage';
import SettingsFiscalPage from './SettingsFiscalPage';
import SettingsSourcesPage from './SettingsSourcesPage';

export default function SettingsPage() {
  return (
    <Tabs
      tabs={[
        { label: 'Energia', content: <SettingsEnergyPage /> },
        { label: 'Fiscal', content: <SettingsFiscalPage /> },
        { label: 'Fontes de Busca', content: <SettingsSourcesPage /> },
      ]}
    />
  );
}
