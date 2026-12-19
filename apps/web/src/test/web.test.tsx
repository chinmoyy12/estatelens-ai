import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { AuthProvider } from '../lib/auth-context';
import { AuthPage } from '../pages/AuthPage';

describe('EstateLens Web UI Components', () => {
  it('renders custom BrandLogo wordmark', () => {
    render(<BrandLogo />);
    expect(screen.getByText(/EstateLens/i)).toBeInTheDocument();
    expect(screen.getByText(/REAL ESTATE INTELLIGENCE/i)).toBeInTheDocument();
  });

  it('renders AuthPage login and registration switcher', () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthPage />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Sign in to EstateLens AI/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Account/i })).toBeInTheDocument();
  });
});
