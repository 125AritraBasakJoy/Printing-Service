import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Navbar } from '../../src/components/Navbar';
import { DocumentViewer, formatBytes } from '../../src/components/DocumentViewer';
import { copyText } from '../../src/utils/clipboard';

describe('Navbar & DocumentViewer', () => {
  it('renders Navbar in light/dark mode with and without user', () => {
    const onNavigate = vi.fn();
    const onToggleTheme = vi.fn();
    const onLogout = vi.fn();

    const { rerender } = render(
      <Navbar
        route="portal"
        onNavigate={onNavigate}
        theme="light"
        onToggleTheme={onToggleTheme}
        user={null}
        onLogout={onLogout}
      />
    );

    fireEvent.click(screen.getByText('Store'));
    expect(onNavigate).toHaveBeenCalledWith('store');
    fireEvent.click(screen.getByText('My Portal'));
    expect(onNavigate).toHaveBeenCalledWith('portal');
    fireEvent.click(screen.getByText('PrintDrop'));
    expect(onNavigate).toHaveBeenCalledWith('portal');
    fireEvent.click(screen.getByLabelText('Switch to dark mode'));
    expect(onToggleTheme).toHaveBeenCalled();

    rerender(
      <Navbar
        route="store"
        onNavigate={onNavigate}
        theme="dark"
        onToggleTheme={onToggleTheme}
        user={{
          id: 'u1',
          googleSub: 'g1',
          email: 'joy@test.com',
          name: 'Joy',
          avatarUrl: '',
          createdAt: '',
        }}
        onLogout={onLogout}
      />
    );

    expect(screen.getByText('Joy')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Switch to light mode'));
    fireEvent.click(screen.getByLabelText('Sign out'));
    expect(onLogout).toHaveBeenCalled();
  });

  it('formats bytes and renders DocumentViewer for image and pdf', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.00 MB');

    const onPrint = vi.fn();
    const { rerender } = render(
      <DocumentViewer
        doc={{ id: 'd1', originalName: 'photo.png', mimeType: 'image/png', fileSize: 1024 }}
        viewUrl="/img.png"
        downloadUrl="/img.png?download=1"
        allowDownload={true}
        onPrint={onPrint}
      />
    );

    expect(screen.getByAltText('photo.png')).toBeInTheDocument();
    expect(screen.getByText('Download')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Print'));
    expect(onPrint).toHaveBeenCalled();

    rerender(
      <DocumentViewer
        doc={{ id: 'd2', originalName: 'file.pdf', mimeType: 'application/pdf', fileSize: 5000 }}
        viewUrl="/file.pdf"
        allowDownload={false}
      />
    );
    expect(screen.getByTitle('file.pdf')).toHaveAttribute('src', '/file.pdf#view=FitH&navpanes=0');

    rerender(
      <DocumentViewer
        doc={{ id: 'd3', originalName: 'note.txt', mimeType: 'text/plain', fileSize: 100 }}
        viewUrl="/note.txt"
        allowDownload={false}
      />
    );
    expect(screen.getByTitle('note.txt')).toHaveAttribute('src', '/note.txt');
  });

  it('copies text via navigator.clipboard and falls back to execCommand on insecure origins', async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    expect(await copyText('ABC')).toBe(true);

    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    document.execCommand = vi.fn().mockReturnValue(true);
    expect(await copyText('DEF')).toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');

    Object.assign(navigator, { clipboard: undefined });
    document.execCommand = vi.fn().mockReturnValue(false);
    expect(await copyText('GHI')).toBe(false);
  });
});
