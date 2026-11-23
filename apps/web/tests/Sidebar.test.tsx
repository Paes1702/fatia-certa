import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from '../src/components/layout/Sidebar';

describe('Sidebar', () => {
  it('começa com a lista de navegação oculta (mobile) e alterna ao clicar no botão hamburguer', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>
    );

    const list = screen.getByRole('list');
    expect(list.className).toContain('hidden');

    fireEvent.click(screen.getByLabelText('Alternar menu'));
    expect(list.className).not.toContain('hidden');

    fireEvent.click(screen.getByLabelText('Alternar menu'));
    expect(list.className).toContain('hidden');
  });

  it('sempre mostra o link ativo e o título, independente do estado de colapso', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>
    );
    expect(screen.getByText('Fatia Certa')).toBeInTheDocument();
    expect(screen.getByText('Cotação')).toBeInTheDocument();
  });
});
