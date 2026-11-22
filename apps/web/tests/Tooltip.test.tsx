import { render, screen, fireEvent } from '@testing-library/react';
import { Tooltip } from '../src/components/Tooltip';

describe('Tooltip', () => {
  it('mostra o texto explicativo ao clicar no ícone', () => {
    render(<Tooltip text="Explicação de teste" />);
    expect(screen.queryByText('Explicação de teste')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mais informações' }));
    expect(screen.getByText('Explicação de teste')).toBeInTheDocument();
  });
});
