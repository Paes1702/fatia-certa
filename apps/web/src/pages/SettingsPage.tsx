import { Tabs } from '../components/Tabs';
import SettingsEnergyPage from './SettingsEnergyPage';
import SettingsFiscalPage from './SettingsFiscalPage';

export default function SettingsPage() {
  return (
    <Tabs
      tabs={[
        { label: 'Energia', content: <SettingsEnergyPage /> },
        { label: 'Fiscal', content: <SettingsFiscalPage /> },
      ]}
    />
  );
}
