## Context

Fastify buffers a JSON request body as one string, parses it, and the route then holds the parsed object. A review measured peak memory at about 3.5× the body size per upload. With an 8 × 50 MB alignment cap (441 MiB body), two concurrent uploads OOM-killed a 2 GB container. Job managers also kept the full request, sequence content included, on every queued job and on finished or cancelled jobs for the 5-minute cleanup delay, outside the queue count, so submit-and-cancel loops grew memory without bound.

## Goals / Non-Goals

- Goals: accept real genomes (8 × 15 MB GenBank, 2 × 50 MB); bound memory per upload; release sequence content as soon as it is on disk; refuse work before buffering a body the server cannot queue
- Non-Goals: streaming uploads, rate limiting, authentication, per-client quotas

## Decisions

- Body limits are derived from each route's own caps by `submitBodyLimit(cap, count)` = `ceil(cap × count × 1.1) + 1 MiB`. The 10% covers JSON escaping of newlines and quotes in FASTA and GenBank; the 1 MiB covers names, params and JSON structure. The helper throws at startup if a limit reaches V8's maximum string length (2^29 − 24).
- Alignment is capped on bytes, not on sequence count: 50 MB per sequence and 128 MB in total, so the body limit is `submitBodyLimit(128 MiB, 1)` ≈ 141.8 MiB and peak memory is about 500 MB per upload. Legacy Mauve has no sequence-count limit, and memory, not count, is the real constraint.
- Job managers write sequence files in `submit()`, right after `mkdir`, while the submission still counts in `pendingSubmits`. The job keeps only file paths and parameters. If writing fails, the job directory is removed and `submit()` rejects. Because the job is registered only after its files are written, it cannot be cancelled mid-write, and `startJob()` no longer awaits I/O before spawning.
- Slot reservation: each manager counts running + queued + reserved submissions. `submitSlotHooks()` reserves a slot in the route's `onRequest` hook, before the body is read, and answers 429 with the `QueueFullError` message when none is free, so at most `maxConcurrent + maxQueued` bodies are buffered at once. A reservation is an idempotent `release()` handle, released on `onResponse`, `onRequestAbort` and `onTimeout`, so it is freed exactly once however the request ends (success, 400, 413, client abort). The handler passes it to `submit(request, reservation)`, which releases it once the job is queued or running, so a job is never counted twice. `submit()` without a reservation reserves one itself and throws `QueueFullError` when full.
- Writes use `settleAll()` (`Promise.allSettled`, then rethrow the first failure), so the job directory is removed only after every pending write has finished; a failed job creation answers 500 "Failed to create job" and the details, which contain server paths, go to the log.
- `ScoringJobManager.submit()` no longer waits for the scoring process: `POST /api/score` returns 201 as soon as the job starts or is queued, like alignment and reorder.
- The alignment dialog awaits `onConfirm`: it closes on success and shows the rejection message inline otherwise, replacing the previous silent failure. While pending it locks Submit and the sequence list. Closing the dialog aborts the `AbortSignal` passed to `submitAlignment`; if the job was created anyway, the viewer cancels it and does not open the progress dialog.

## Risks / Trade-offs

- Worst-case memory is bounded by `maxConcurrent + maxQueued` concurrent uploads (22 by default) × about 500 MB for alignment. Deployments with less memory should lower `MAUVE_MAX_QUEUED` or cap connections at a reverse proxy.
- A reservation is held for the whole upload, so slow clients can hold slots and cause 429 for others until they finish or time out.
- A disk-write failure during submit now returns HTTP 500 instead of creating a job that fails.
