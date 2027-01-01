import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../../src/App';
import { api } from '../../src/services/api';

describe('App router & theme', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('navigates between /login, customer portal (/), and /store, toggles theme, and handles logout', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(api, 'getAuthConfig').mockResolvedValue({
      googleEnabled: false,
      googleClientId: null,
      devLoginEnabled: true,
    });
    vi.spyOn(api, 'getCurrentUser').mockResolvedValue({
      id: 'u1',
      googleSub: 'g1',
      email: 'joy@test.com',
      name: 'Joy',
      avatarUrl: '',
      createdAt: '',
    });
    vi.spyOn(api, 'getMyBundles').mockResolvedValue([]);
    vi.spyOn(api, 'logout').mockResolvedValue(undefined);

    render(<App />);

    await waitFor(() => expect(screen.getByText('Joy')).toBeInTheDocument());

    // Toggle dark mode and back to light mode
    fireEvent.click(screen.getByLabelText('Switch to dark mode'));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    fireEvent.click(screen.getByLabelText('Switch to light mode'));
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Navigate to /store
    fireEvent.click(screen.getByText('Store'));
    expect(window.location.pathname).toBe('/store');
    expect(screen.getByText('Store Print Terminal')).toBeInTheDocument();

    // Popstate back to /
    window.history.replaceState(null, '', '/');
    fireEvent(window, new PopStateEvent('popstate'));
    await waitFor(() => expect(screen.getByText('Upload Documents')).toBeInTheDocument());

    // Trigger error toast and verify auto-dismiss timer
    fireEvent.click(screen.getByText('Upload Document & Get Key'));
    expect(screen.getByText('Please select at least one document to upload.')).toBeInTheDocument();
    await waitFor(
      () =>
        expect(
          screen.queryByText('Please select at least one document to upload.')
        ).not.toBeInTheDocument(),
      { timeout: 5000 }
    );
    vi.useRealTimers();

    // Sign out -> lands on /login
    fireEvent.click(screen.getByLabelText('Sign out'));
    await waitFor(() => expect(window.location.pathname).toBe('/login'));

    // Click "Are you a shopkeeper? Go to /store" from /login
    fireEvent.click(screen.getByText('Are you a shopkeeper? Go to /store'));
    expect(window.location.pathname).toBe('/store');

    // Click Sign In in Navbar -> goes to /login, then dev login lands on /
    fireEvent.click(screen.getByText('Sign In'));
    expect(window.location.pathname).toBe('/login');
    vi.spyOn(api, 'devLogin').mockResolvedValue({
      id: 'u1',
      googleSub: 'g1',
      email: 'joy@test.com',
      name: 'Joy',
      avatarUrl: '',
      createdAt: '',
    });
    fireEvent.click(screen.getByText('Continue with Local Demo Account'));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(screen.getByText('Upload Documents')).toBeInTheDocument();
  });

  it('redirects authenticated user from /login to / and parses /store?key= and /store/KEY', async () => {
    localStorage.setItem('printdrop_theme', 'dark');
    window.history.replaceState(null, '', '/login');
    vi.spyOn(api, 'getAuthConfig').mockResolvedValue({
      googleEnabled: false,
      googleClientId: null,
      devLoginEnabled: true,
    });
    vi.spyOn(api, 'getCurrentUser').mockResolvedValue({
      id: 'u1',
      googleSub: 'g1',
      email: 'joy@test.com',
      name: 'Joy',
      avatarUrl: '',
      createdAt: '',
    });
    vi.spyOn(api, 'getMyBundles').mockResolvedValue([]);
    vi.spyOn(api, 'getStoreBundle').mockRejectedValue(new Error('Not found'));

    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/'));

    window.history.replaceState(null, '', '/store?key=QUERY-1234');
    fireEvent(window, new PopStateEvent('popstate'));
    await waitFor(() => expect(api.getStoreBundle).toHaveBeenCalledWith('QUERY-1234'));

    window.history.replaceState(null, '', '/store/PATH-5678');
    fireEvent(window, new PopStateEvent('popstate'));
    await waitFor(() => expect(api.getStoreBundle).toHaveBeenCalledWith('PATH-5678'));
  });

  it('shows backend offline error and retries auth config on /login', async () => {
    vi.spyOn(api, 'getAuthConfig')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({
        googleEnabled: false,
        googleClientId: null,
        devLoginEnabled: true,
      });
    vi.spyOn(api, 'getCurrentUser').mockRejectedValue(new Error('Offline'));

    render(<App />);
    await waitFor(() =>
      expect(screen.getByText(/Cannot reach backend API on port 5000/)).toBeInTheDocument()
    );

    fireEvent.click(screen.getByText('Retry Connection'));
    await waitFor(() =>
      expect(screen.getByText('Continue with Local Demo Account')).toBeInTheDocument()
    );
  });
});
