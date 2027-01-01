import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StorePage } from '../../src/pages/StorePage';
import { api } from '../../src/services/api';
import { Bundle } from '../../src/types/print';

const storeBundle: Bundle = {
  id: 'b1',
  accessKey: 'K7M9-P2X4',
  title: 'Tax Docs',
  uploadType: 'bundle',
  allowDownload: true,
  autoDeleteAfterPrint: true,
  status: 'active',
  expiresAt: '2027-01-02T00:00:00Z',
  createdAt: '2027-01-01T00:00:00Z',
  documents: [
    { id: 'd1', originalName: 'tax1.pdf', mimeType: 'application/pdf', fileSize: 1000 },
    { id: 'd2', originalName: 'tax2.png', mimeType: 'image/png', fileSize: 2000 },
  ],
};

describe('StorePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.print = vi.fn();
  });

  it('validates empty key, handles not found, loads bundle, switches files, prints, marks printed, and resets', async () => {
    const onNotify = vi.fn();
    const getMock = vi.spyOn(api, 'getStoreBundle');
    getMock.mockRejectedValueOnce(new Error('No documents found for this key.'));
    getMock.mockResolvedValueOnce(storeBundle);
    vi.spyOn(api, 'markStorePrinted').mockResolvedValue({
      wiped: true,
      bundle: { ...storeBundle, status: 'wiped', documents: [] },
    });

    render(<StorePage onNotify={onNotify} />);

    // Empty submit
    fireEvent.click(screen.getByText('Open Documents'));
    expect(screen.getByText('Please enter the customer key.')).toBeInTheDocument();

    // Unknown key
    fireEvent.change(screen.getByLabelText('Customer Print Key'), { target: { value: 'BAD1-KEY2' } });
    fireEvent.click(screen.getByText('Open Documents'));
    await waitFor(() =>
      expect(screen.getByText('No documents found for this key.')).toBeInTheDocument()
    );

    // Valid key
    fireEvent.change(screen.getByLabelText('Customer Print Key'), { target: { value: 'k7m9-p2x4' } });
    fireEvent.click(screen.getByText('Open Documents'));
    await waitFor(() => expect(screen.getByText('Tax Docs')).toBeInTheDocument());

    // Print PDF via iframe contentWindow.print()
    const iframe = screen.getByTitle('tax1.pdf') as HTMLIFrameElement;
    const focusSpy = vi.fn();
    const printSpy = vi.fn();
    Object.defineProperty(iframe, 'contentWindow', {
      value: { focus: focusSpy, print: printSpy },
      configurable: true,
    });
    fireEvent.click(screen.getByText('Print Current'));
    expect(focusSpy).toHaveBeenCalled();
    expect(printSpy).toHaveBeenCalled();
    expect(screen.getByText('1/2 printed')).toBeInTheDocument();

    // Use Next File button to advance to second document (image) and print via window.print()
    fireEvent.click(screen.getByText('Next File'));
    expect(screen.getByAltText('tax2.png')).toBeInTheDocument();
    // Click file in sidebar directly
    fireEvent.click(screen.getByText('tax1.pdf'));
    fireEvent.click(screen.getByText('tax2.png'));

    fireEvent.click(screen.getByText('Print Current'));
    expect(window.print).toHaveBeenCalled();
    expect(screen.getByText('2/2 printed')).toBeInTheDocument();

    // Clicking Print Current again on already-printed doc keeps count at 2/2
    fireEvent.click(screen.getByText('Print Current'));
    expect(screen.getByText('2/2 printed')).toBeInTheDocument();

    // Complete Print -> auto-wiped -> Enter Another Key button
    fireEvent.click(screen.getByText('Complete Print'));
    await waitFor(() => expect(screen.getByText('Printed & Auto-Wiped')).toBeInTheDocument());

    // Reset back to key entry
    fireEvent.click(screen.getByText('Enter Another Key'));
    expect(screen.getByText('Store Print Terminal')).toBeInTheDocument();
  });

  it('auto-loads single-doc bundle when initialKey is provided and handles printed(wiped=false) & error', async () => {
    const singleDocBundle: Bundle = {
      ...storeBundle,
      uploadType: 'single',
      autoDeleteAfterPrint: false,
      documents: [storeBundle.documents[0]],
    };
    const onNotify = vi.fn();
    vi.spyOn(api, 'getStoreBundle')
      .mockRejectedValueOnce(new Error(''))
      .mockResolvedValueOnce({ ...singleDocBundle, documents: [] })
      .mockResolvedValueOnce(singleDocBundle);
    vi.spyOn(api, 'markStorePrinted')
      .mockRejectedValueOnce(new Error('Mark failed'))
      .mockRejectedValueOnce(new Error(''))
      .mockResolvedValueOnce({
        wiped: false,
        bundle: { ...singleDocBundle, status: 'printed' },
      });

    render(<StorePage initialKey="K7M9-P2X4" onNotify={onNotify} />);
    await waitFor(() => expect(screen.getByText('Key not found.')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Customer Print Key'), { target: { value: 'K7M9-P2X4' } });
    fireEvent.click(screen.getByText('Open Documents'));
    await waitFor(() => expect(screen.getByText(/0 documents/)).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText('Enter another key'));
    fireEvent.change(screen.getByLabelText('Customer Print Key'), { target: { value: 'K7M9-P2X4' } });
    fireEvent.click(screen.getByText('Open Documents'));
    await waitFor(() => expect(screen.getByText(/1 document/)).toBeInTheDocument());

    fireEvent.click(screen.getByText('Complete Print'));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Mark failed', 'error'));

    fireEvent.click(screen.getByText('Complete Print'));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Failed to complete print job', 'error'));

    fireEvent.click(screen.getByText('Complete Print'));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Print job marked as completed.', 'success'));
    expect(screen.getByText('Completed')).toBeInTheDocument();
  });
});
