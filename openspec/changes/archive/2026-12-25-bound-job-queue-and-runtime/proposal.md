## Why

The alignment, contig-reorder and scoring job managers kept an unbounded in-memory queue (each entry retaining its full request body) and placed no limit on how long a spawned process could run. An unauthenticated client could exhaust memory by queueing jobs, or occupy every slot indefinitely with a few slow jobs.

## What Changes

- Each job manager accepts `maxQueued` (default 20); submissions beyond it are rejected with `QueueFullError` before any job directory is created, and the submit routes return HTTP 429
- Each job manager accepts `timeoutMs` (default 2 hours); an over-long process gets SIGTERM, then SIGKILL after 5 s, and the job is marked `failed` with `Job exceeded time limit`
- `server/index.ts` reads `MAUVE_MAX_QUEUED` and `MAUVE_JOB_TIMEOUT_MS` for alignment and contig-reorder, plus `MAUVE_REORDER_JOB_TIMEOUT_MS` (falls back to `MAUVE_JOB_TIMEOUT_MS`) for contig-reorder

## Capabilities

### Modified Capabilities

- `genome-alignment`: queue and runtime limits for alignment jobs
- `contig-reordering`: queue and runtime limits for reorder jobs
- `assembly-scoring`: queue and runtime limits for scoring jobs

## Impact

- `server/job-limits.ts` (new), the three `job-manager.ts` and `routes.ts` files, `server/index.ts`, `server/openapi.yaml`
