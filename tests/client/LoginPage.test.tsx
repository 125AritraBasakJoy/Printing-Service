import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LoginPage } from '../../src/pages/LoginPage';
import { api } from '../../src/services/api';
import { User } from '../../src/types/print';

const mockUser: User = {
  id: 'u1',
  googleSub: 'g1',
  email: 'joy@example.com',
  name: 'Joy',
  avatarUrl: '',
  createdAt: '2027-01-01T00:00:00Z',
};

describe('LoginPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders dev login, Google GIS callback, delayed GSI polling, and authLoading/authError', async () => {
    const onAuth = vi.fn();
    const onGoToStore = vi.fn();
    const onNotify = vi.fn();

    vi.spyOn(api, 'devLogin')
      .mockResolvedValueOnce(mockUser)
      .mockRejectedValueOnce(new Error(''));
    vi.spyOn(api, 'loginWithGoogle').mockResolvedValue(mockUser);

    let gisCallback: ((r: { credential: string }) => Promise<void> | void) | null = null;
    window.google = {
      accounts: {
        id: {
          initialize: (cfg) => {
            gisCallback = cfg.callback;
          },
          renderButton: vi.fn(),
        },
      },
    };

    const { rerender } = render(
      <LoginPage
        authConfig={{ googleEnabled: false, googleClientId: null, devLoginEnabled: true }}
        onAuthenticated={onAuth}
        onGoToStore={onGoToStore}
        onNotify={onNotify}
      />
    );

    fireEvent.click(screen.getByText('Continue with Local Demo Account'));
    await waitFor(() => expect(onAuth).toHaveBeenCalledWith(mockUser));

    fireEvent.click(screen.getByText('Continue with Local Demo Account'));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Login failed', 'error'));

    fireEvent.click(screen.getByText('Are you a shopkeeper? Go to /store'));
    expect(onGoToStore).toHaveBeenCalled();

    rerender(
      <LoginPage
        authConfig={{ googleEnabled: true, googleClientId: 'cid', devLoginEnabled: false }}
        onAuthenticated={onAuth}
        onGoToStore={onGoToStore}
        onNotify={onNotify}
      />
    );

    expect(gisCallback).not.toBeNull();
    await gisCallback!({ credential: 'google-tok' });
    expect(api.loginWithGoogle).toHaveBeenCalledWith('google-tok');

    vi.spyOn(api, 'loginWithGoogle').mockRejectedValueOnce(new Error(''));
    await gisCallback!({ credential: 'bad' });
    expect(onNotify).toHaveBeenCalledWith('Google login failed', 'error');

    vi.useFakeTimers({ shouldAdvanceTime: true });
    delete window.google;
    const onRetry = vi.fn();
    rerender(
      <LoginPage
        authConfig={{ googleEnabled: true, googleClientId: 'cid', devLoginEnabled: false }}
        authLoading={true}
        authError="Backend offline"
        onRetryAuth={onRetry}
        onAuthenticated={onAuth}
        onGoToStore={onGoToStore}
        onNotify={onNotify}
      />
    );
    expect(screen.getByText('Connecting to authentication service...')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Retry Connection'));
    expect(onRetry).toHaveBeenCalled();

    const renderBtn = vi.fn();
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn(),
          renderButton: renderBtn,
        },
      },
    };
    vi.advanceTimersByTime(200);
    expect(renderBtn).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
