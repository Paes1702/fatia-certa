import { render, screen } from '@testing-library/react';
import App from '../src/App';

describe('App', () => {
  it('renderiza o título do app', () => {
    render(<App />);
    expect(screen.getByText('Fatia Certa')).toBeInTheDocument();
  });
});
