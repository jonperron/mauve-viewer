## 1. Implementation

- [x] 1.1 Add `QueueFullError`, `killWithGrace` and defaults in `server/job-limits.ts`
- [x] 1.2 Add `maxQueued` and `timeoutMs` to the alignment, reorder and scoring job managers
- [x] 1.3 Return 429 from the submit routes on `QueueFullError`
- [x] 1.4 Wire `MAUVE_MAX_QUEUED`, `MAUVE_JOB_TIMEOUT_MS` and `MAUVE_REORDER_JOB_TIMEOUT_MS` in `server/index.ts`

## 2. Verification

- [x] 2.1 Tests for queue full, timeout kill, slot release and timer clearing in all three managers
- [x] 2.2 Update `server/openapi.yaml` with 429 responses
