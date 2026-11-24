import { useState } from 'react';
import { NavLink } from 'react-router-dom';

const navItems = [
  { to: '/', label: 'Cotação' },
  { to: '/filamentos', label: 'Filamentos' },
  { to: '/manutencao', label: 'Manutenção & Ativos' },
  { to: '/canais', label: 'Canais' },
  { to: '/modelos', label: 'Modelos' },
  { to: '/impressoes', label: 'Impressões' },
  { to: '/modelos-descobertos', label: 'Modelos Descobertos' },
  { to: '/configuracoes', label: 'Configurações' },
  { to: '/reservas', label: 'Reservas' },
  { to: '/vendas', label: 'Vendas' },
];

export function Sidebar() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <nav className="w-56 shrink-0 bg-gray-900 text-white min-h-screen p-4">
      <div className="flex items-center justify-between mb-6 md:mb-6">
        <h1 className="text-lg font-semibold">Fatia Certa</h1>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="md:hidden rounded px-2 py-1 text-sm hover:bg-gray-800"
          aria-label="Alternar menu"
        >
          ☰
        </button>
      </div>
      <ul className={`space-y-1 ${isOpen ? 'block' : 'hidden'} md:block`}>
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
