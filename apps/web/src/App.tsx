import { Routes, Route } from 'react-router-dom';
import { Sidebar } from './components/layout/Sidebar';
import FilamentosPage from './pages/FilamentosPage';
import ManutencaoPage from './pages/ManutencaoPage';
import ChannelsPage from './pages/ChannelsPage';
import PrintableModelsPage from './pages/PrintableModelsPage';

export default function App() {
  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<p className="p-4">Tela de Cotação (em construção)</p>} />
          <Route path="/filamentos" element={<FilamentosPage />} />
          <Route path="/manutencao" element={<ManutencaoPage />} />
          <Route path="/canais" element={<ChannelsPage />} />
          <Route path="/modelos" element={<PrintableModelsPage />} />
        </Routes>
      </main>
    </div>
  );
}
