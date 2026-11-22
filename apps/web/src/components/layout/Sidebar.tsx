import { NavLink } from 'react-router-dom';

const navItems = [
  { to: '/', label: 'Cotação' },
  { to: '/filamentos', label: 'Filamentos' },
  { to: '/manutencao', label: 'Manutenção & Ativos' },
  { to: '/canais', label: 'Canais' },
  { to: '/modelos', label: 'Modelos' },
  { to: '/configuracoes', label: 'Configurações' },
  { to: '/reservas', label: 'Reservas' },
  { to: '/vendas', label: 'Vendas' },
];

export function Sidebar() {
  return (
    <nav className="w-56 shrink-0 bg-gray-900 text-white min-h-screen p-4">
      <h1 className="text-lg font-semibold mb-6">Fatia Certa</h1>
      <ul className="space-y-1">
        {navItems.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `block rounded px-3 py-2 text-sm ${isActive ? 'bg-blue-600' : 'hover:bg-gray-800'}`
              }
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
