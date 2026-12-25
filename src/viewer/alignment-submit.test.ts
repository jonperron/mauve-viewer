import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderAlignment } from './alignment-viewer.ts';
import type { XmfaAlignment } from '../import/xmfa/types.ts';

const alignment: XmfaAlignment = {
  header: { formatVersion: 'Mauve1', sequenceCount: 2, sequenceEntries: [] },
  blocks: [],
  lcbs: [],
  genomes: [
    { index: 1, name: 'g1.fasta', length: 100, format: 'FastA' },
    { index: 2, name: 'g2.fasta', length: 100, format: 'FastA' },
  ],
};

async function openDialogWithTwoSequences(container: HTMLElement): Promise<HTMLDialogElement> {
  const alignBtn = [...container.querySelectorAll<HTMLButtonElement>('.tools-menu-action-btn')]
    .find((b) => b.textContent === 'Align Genomes')!;
  alignBtn.click();
  const dialog = container.querySelector('.alignment-dialog') as HTMLDialogElement;
  const input = dialog.querySelector('.align-seq-file-input') as HTMLInputElement;
  Object.defineProperty(input, 'files', {
    value: [new File(['>a\nACGT'], 'a.fasta'), new File(['>b\nACGT'], 'b.fasta')],
    configurable: true,
  });
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(dialog.querySelectorAll('.align-seq-item')).toHaveLength(2));
  return dialog;
}

describe('alignment submission from the viewer', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    container.remove();
  });

  it('shows a 429 inline and keeps the dialog open', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: 'Server is busy: too many queued jobs, try again later' }),
    }));
    renderAlignment(container, alignment);
    const dialog = await openDialogWithTwoSequences(container);

    (dialog.querySelector('.align-submit-btn') as HTMLButtonElement).click();

    await vi.waitFor(() =>
      expect(dialog.querySelector('.align-error-msg')?.textContent)
        .toBe('Server is busy: too many queued jobs, try again later'),
    );
    expect(dialog.isConnected).toBe(true);
    expect(container.querySelector('.alignment-progress-dialog')).toBeNull();
  });

  it('does not open progress, and cancels the job, when the dialog was closed during submit', async () => {
    let resolveSubmit!: (value: unknown) => void;
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSubmit = resolve; }))
      .mockResolvedValue({ ok: true, status: 204, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    renderAlignment(container, alignment);
    const dialog = await openDialogWithTwoSequences(container);

    (dialog.querySelector('.align-submit-btn') as HTMLButtonElement).click();
    const signal = (fetchMock.mock.calls[0]![1] as RequestInit).signal!;
    (dialog.querySelector('.export-cancel-btn') as HTMLButtonElement).click();
    expect(signal.aborted).toBe(true);

    // A response that arrives anyway (the abort raced the server) must not resurrect the flow
    resolveSubmit({ ok: true, status: 201, json: async () => ({ jobId: 'late-job', status: 'queued' }) });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(fetchMock.mock.calls[1]![0]).toBe('/api/align/late-job');
    expect((fetchMock.mock.calls[1]![1] as RequestInit).method).toBe('DELETE');
    expect(container.querySelector('.alignment-progress-dialog')).toBeNull();
  });
});
