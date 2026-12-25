## Why

Fastify's default 1 MiB body limit rejected real genomes with HTTP 413: a bacterial genome is about 5 MB as FASTA and 10–15 MB as GenBank. The submit routes declared per-sequence caps (10 MB for reorder, 50 MB for scoring) that a request could never reach, and alignment had no size cap at all. Raising the limits made memory the binding constraint: a review reproduced two concurrent 441 MiB uploads OOM-killing a 2 GB container, and queued or finished jobs kept every uploaded sequence in memory.

## What Changes

- `POST /api/align`, `/api/reorder` and `/api/score` set a per-route `bodyLimit` derived from their own content caps (`cap × 1.1 + 1 MiB`); every other route keeps the 1 MiB default
- Alignment gets a 50 MB per-sequence cap and a 128 MB total cap (no sequence-count limit, as in legacy Mauve); over-cap requests get HTTP 400
- The three submit routes reserve a job slot before reading the body and answer HTTP 429 when none is free; the reservation is released however the request ends
- `POST /api/score` returns as soon as the job starts; failed job creation answers HTTP 500 without server paths
- Job managers write sequence files during submit and keep only file paths on the job
- Clients map HTTP 413 and over-cap HTTP 400 to "File too large" messages; the alignment dialog pre-checks sizes, stays open during submission and shows submit errors inline

## Capabilities

### Modified Capabilities

- `genome-alignment`: request size limits, early 429, inline submit errors in the dialog
- `contig-reordering`: request size limits, early 429
- `assembly-scoring`: request size limits, early 429

## Impact

- `server/body-limit.ts` (new), `server/job-limits.ts`, the three `routes.ts` and `job-manager.ts` files, `server/openapi.yaml`
- `src/alignment/api-client.ts`, `src/alignment/alignment-dialog.ts`, `src/viewer/alignment-viewer.ts`, `src/contig-reorder/api-client.ts`, `src/contig-reorder/reorder-dialog.ts`, `src/scoring/api-client.ts`
- `doc/genome-alignment.md`, `doc/contig-reorder.md`
