import { Tabs } from '../components/Tabs';
import FilamentTypesPage from './FilamentTypesPage';
import FilamentSpoolsPage from './FilamentSpoolsPage';

export default function FilamentosPage() {
  return (
    <Tabs
      tabs={[
        { label: 'Tipos', content: <FilamentTypesPage /> },
        { label: 'Rolos', content: <FilamentSpoolsPage /> },
      ]}
    />
  );
}
