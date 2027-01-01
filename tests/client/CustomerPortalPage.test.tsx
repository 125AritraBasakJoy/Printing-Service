import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CustomerPortalPage } from '../../src/pages/CustomerPortalPage';
import { api } from '../../src/services/api';
import { Bundle, User } from '../../src/types/print';

const mockUser: User = {
  id: 'u1',
  googleSub: 'g1',
  email: 'joy@example.com',
  name: 'Joy',
  avatarUrl: '',
  createdAt: '2027-01-01T00:00:00Z',
};

const mockBundle: Bundle = {
  id: 'b1',
  accessKey: 'K7M9-P2X4',
  title: 'Passport Copy',
  uploadType: 'single',
  allowDownload: true,
  autoDeleteAfterPrint: false,
  status: 'active',
  expiresAt: '2027-01-02T00:00:00Z',
  createdAt: '2027-01-01T00:00:00Z',
  documents: [{ id: 'd1', originalName: 'passport.pdf', mimeType: 'application/pdf', fileSize: 1200 }],
};

describe('CustomerPortalPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it('handles single & bundle uploads, key copying, preview, toggle download, and delete', async () => {
    const onNotify = vi.fn();
    vi.spyOn(api, 'getMyBundles').mockResolvedValue([mockBundle]);
    vi.spyOn(api, 'uploadBundle').mockResolvedValue({
      accessKey: 'NEW1-KEY2',
      bundle: { ...mockBundle, id: 'b2', accessKey: 'NEW1-KEY2', title: 'New Bundle' },
    });
    vi.spyOn(api, 'updateBundle').mockResolvedValue({ ...mockBundle, allowDownload: false });
    vi.spyOn(api, 'deleteBundle').mockResolvedValue(undefined);

    render(<CustomerPortalPage user={mockUser} onNotify={onNotify} />);

    await waitFor(() => expect(screen.getByText('Passport Copy')).toBeInTheDocument());

    // Submit empty shows error
    fireEvent.click(screen.getByText('Upload Document & Get Key'));
    expect(onNotify).toHaveBeenCalledWith('Please select at least one document to upload.', 'error');

    // Switch to bundle mode, click dropzone, attach 2 files, remove 1, switch back to single
    fireEvent.click(screen.getByText('Click to select 1 document'));
    fireEvent.click(screen.getByText('Bundle'));
    const input = screen.getByLabelText('Choose document files');
    const f1 = new File(['1'], 'a.pdf', { type: 'application/pdf' });
    const f2 = new File(['2'], 'b.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [f1, f2] } });
    expect(screen.getByText(/a\.pdf/)).toBeInTheDocument();
    expect(screen.getByText(/b\.pdf/)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Remove b.pdf'));
    expect(screen.queryByText(/b\.pdf/)).not.toBeInTheDocument();

    fireEvent.change(input, { target: { files: [f2] } });
    fireEvent.click(screen.getByText('Single'));
    expect(screen.queryByText(/b\.pdf/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Label (optional)'), { target: { value: 'My Doc' } });
    fireEvent.click(screen.getByLabelText('Allow shopkeeper to download'));
    fireEvent.click(screen.getByLabelText('Auto-delete after shopkeeper prints'));

    // Open custom expiration dropdown, test outside click close, then select 3 days
    fireEvent.click(screen.getByLabelText('Key expiration'));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Key expiration'));
    fireEvent.click(screen.getByRole('option', { name: '3 days' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Upload Document & Get Key'));
    await waitFor(() => expect(screen.getAllByText('NEW1-KEY2').length).toBeGreaterThan(0));

    fireEvent.click(screen.getByText('Copy Key'));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('NEW1-KEY2'));
    fireEvent.click(screen.getByLabelText('Copy key NEW1-KEY2'));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByText('Copy Store Link'));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(3));

    // Toggle download while 2 bundles exist so both map branches are covered
    fireEvent.click(screen.getAllByText('Download: On')[1]);
    await waitFor(() => expect(api.updateBundle).toHaveBeenCalled());

    // Preview, delete while previewing
    fireEvent.click(screen.getAllByText('View')[0]);
    expect(screen.getByText('Close Preview')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Delete New Bundle'));
    await waitFor(() => expect(api.deleteBundle).toHaveBeenCalledWith('b2'));
    expect(screen.queryByText('Close Preview')).not.toBeInTheDocument();

    // Preview remaining bundle and close manually
    fireEvent.click(screen.getAllByText('View')[0]);
    fireEvent.click(screen.getByText('Close Preview'));
  });

  it('handles API error paths and printed/wiped bundle statuses', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onNotify = vi.fn();

    const printedBundle: Bundle = { ...mockBundle, id: 'b-printed', status: 'printed' };
    const wipedBundle: Bundle = { ...mockBundle, id: 'b-wiped', status: 'wiped', allowDownload: false };
    vi.spyOn(api, 'getMyBundles')
      .mockRejectedValueOnce(new Error('Load failed'))
      .mockResolvedValueOnce([printedBundle, wipedBundle]);
    vi.spyOn(api, 'uploadBundle').mockRejectedValueOnce(new Error(''));
    vi.spyOn(api, 'updateBundle').mockRejectedValueOnce(new Error('Update failed'));
    vi.spyOn(api, 'deleteBundle').mockRejectedValueOnce(new Error('Delete failed'));

    const { rerender } = render(<CustomerPortalPage user={mockUser} onNotify={onNotify} />);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Load failed', 'error'));

    rerender(<CustomerPortalPage user={{ ...mockUser, id: 'u2' }} onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText('printed')).toBeInTheDocument());
    expect(screen.getByText('wiped')).toBeInTheDocument();

    const input = screen.getByLabelText('Choose document files');
    fireEvent.change(input, { target: { files: null } });
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'x.txt', { type: 'text/plain' })] },
    });
    fireEvent.click(screen.getByText('Upload Document & Get Key'));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Upload failed', 'error'));

    fireEvent.click(screen.getByText('Download: On'));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Update failed', 'error'));

    fireEvent.click(screen.getAllByLabelText('Delete Passport Copy')[0]);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Delete failed', 'error'));

    fireEvent.click(screen.getAllByLabelText('Copy key K7M9-P2X4')[0]);
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('K7M9-P2X4'));

    Object.assign(navigator, { clipboard: undefined });
    document.execCommand = vi.fn().mockReturnValue(false);
    fireEvent.click(screen.getAllByLabelText('Copy key K7M9-P2X4')[0]);
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(
        'Could not copy automatically. Please copy manually.',
        'error'
      )
    );
    await new Promise((r) => setTimeout(r, 2100));
    vi.useRealTimers();
  });
});
