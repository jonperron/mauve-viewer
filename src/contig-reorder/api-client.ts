/**
 * REST API client for the Mauve Contig Mover (MCM) reordering service.
 *
 * Provides typed wrappers for all /api/reorder/** endpoints.
 */
import type {
  ReorderClientConfig,
  ReorderJobCreated,
  ReorderJobStatusResponse,
  ReorderRequest,
  ReorderResult,
} from './types.ts';

/** Per-sequence cap; mirrors MAX_SEQUENCE_BYTES in server/contig-reorder/routes.ts — keep in sync. */
export const MAX_SEQUENCE_MB = 10;

export const FILE_TOO_LARGE_MESSAGE = `File too large: maximum ${MAX_SEQUENCE_MB} MB per sequence`;

/** Maps a 413 or an over-cap 400 to a clear size message. */
function submitErrorMessage(status: number, body: unknown, fallback: string): string {
  const message = extractErrorMessage(body, fallback);
  return status === 413 || message.endsWith('content exceeds maximum allowed size') ? FILE_TOO_LARGE_MESSAGE : message;
}

function extractErrorMessage(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const err = (body as { readonly error: unknown }).error;
    if (typeof err === 'string') return err;
  }
  return fallback;
}

/**
 * Submit a new contig reordering job.
 *
 * POST /api/reorder
 */
export async function submitReorder(
  config: ReorderClientConfig,
  request: ReorderRequest,
): Promise<ReorderJobCreated> {
  const response = await fetch(`${config.baseUrl}/api/reorder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => ({}));
    throw new Error(
      submitErrorMessage(response.status, body, `Reorder submission failed (${response.status})`),
    );
  }
  const data: unknown = await response.json();
  return data as ReorderJobCreated;
}

/**
 * Poll the status of a reorder job.
 *
 * GET /api/reorder/:jobId/status
 */
export async function getReorderStatus(
  config: ReorderClientConfig,
  jobId: string,
): Promise<ReorderJobStatusResponse> {
  const response = await fetch(
    `${config.baseUrl}/api/reorder/${encodeURIComponent(jobId)}/status`,
  );
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(body, `Failed to get reorder status (${response.status})`),
    );
  }
  const data: unknown = await response.json();
  return data as ReorderJobStatusResponse;
}

/**
 * Cancel a running or queued reorder job.
 *
 * DELETE /api/reorder/:jobId
 */
export async function cancelReorder(
  config: ReorderClientConfig,
  jobId: string,
): Promise<void> {
  const response = await fetch(
    `${config.baseUrl}/api/reorder/${encodeURIComponent(jobId)}`,
    { method: 'DELETE' },
  );
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(body, `Failed to cancel reorder job (${response.status})`),
    );
  }
}

/**
 * Download the result of a completed reorder job.
 *
 * GET /api/reorder/:jobId/result
 */
export async function getReorderResult(
  config: ReorderClientConfig,
  jobId: string,
): Promise<ReorderResult> {
  const response = await fetch(
    `${config.baseUrl}/api/reorder/${encodeURIComponent(jobId)}/result`,
  );
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(body, `Failed to get reorder result (${response.status})`),
    );
  }
  const data: unknown = await response.json();
  return data as ReorderResult;
}
