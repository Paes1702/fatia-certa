import { Routes, Route } from 'react-router-dom';
import { Sidebar } from './components/layout/Sidebar';
import FilamentosPage from './pages/FilamentosPage';
import ManutencaoPage from './pages/ManutencaoPage';
import ChannelsPage from './pages/ChannelsPage';
import PrintableModelsPage from './pages/PrintableModelsPage';
import PrintJobsPage from './pages/PrintJobsPage';
import DiscoveredModelsPage from './pages/DiscoveredModelsPage';
import PricingQuotePage from './pages/PricingQuotePage';
import SettingsPage from './pages/SettingsPage';
import ReservesPage from './pages/ReservesPage';
import SalesHistoryPage from './pages/SalesHistoryPage';

export default function App() {
  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<PricingQuotePage />} />
          <Route path="/filamentos" element={<FilamentosPage />} />
          <Route path="/manutencao" element={<ManutencaoPage />} />
          <Route path="/canais" element={<ChannelsPage />} />
          <Route path="/modelos" element={<PrintableModelsPage />} />
          <Route path="/impressoes" element={<PrintJobsPage />} />
          <Route path="/modelos-descobertos" element={<DiscoveredModelsPage />} />
          <Route path="/configuracoes" element={<SettingsPage />} />
          <Route path="/reservas" element={<ReservesPage />} />
          <Route path="/vendas" element={<SalesHistoryPage />} />
        </Routes>
      </main>
    </div>
  );
}
