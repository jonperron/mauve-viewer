## ADDED Requirements

### Requirement: Contig reordering job queue and runtime limits
The server SHALL bound the contig reordering job queue to `maxQueued` waiting jobs (default 20, env `MAUVE_MAX_QUEUED`, shared with alignment jobs) and SHALL limit each job process to `timeoutMs` of runtime (env `MAUVE_REORDER_JOB_TIMEOUT_MS`, falling back to `MAUVE_JOB_TIMEOUT_MS`, default 2 hours). A reorder job runs up to 15 alignments, so its limit is configured separately. When all concurrent slots are busy and the queue is full, `POST /api/reorder` SHALL return HTTP 429 with an `error` message and SHALL NOT create a job or job directory. When a running job exceeds the time limit, the server SHALL send SIGTERM to the process, send SIGKILL if it has not exited after a 5-second grace period, and mark the job `failed` with error `Job exceeded time limit`. The job's slot SHALL be released once, when the process exits, and the next queued job SHALL then start.

#### Scenario: Submit while the queue is full
- **WHEN** `maxConcurrent` jobs are running, `maxQueued` jobs are queued, and a new job is submitted
- **THEN** the server SHALL return HTTP 429 and SHALL NOT create a job directory

#### Scenario: Job exceeds the time limit
- **WHEN** a running job's process runs longer than `timeoutMs`
- **THEN** the server SHALL kill the process, set the job status to `failed` with error `Job exceeded time limit`, and start the next queued job once the process has exited
