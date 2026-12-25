## ADDED Requirements

### Requirement: Reorder request size limits
Sizes in this requirement are in MiB (1 MB = 1 MiB = 1,048,576 bytes), measured on the UTF-8 bytes of `content`. `POST /api/reorder` SHALL accept at most 10 MB of `content` per sequence (reference and draft). Its request body limit SHALL be derived from that cap as `ceil(2 × 10 MiB × 1.1) + 1 MiB` (23 MiB). The route SHALL reserve a job slot in an `onRequest` hook, before the body is read, and SHALL answer HTTP 429 when running + queued + reserved jobs already reach `maxConcurrent + maxQueued`. The reservation SHALL be released exactly once when the request ends (response sent, client abort, or timeout), or earlier by submit once the job is queued or running, so a job is never counted twice. If the job cannot be created (for example a sequence file write fails), the server SHALL remove the job directory after all pending writes settle and answer HTTP 500 with error "Failed to create job", without exposing server paths. The job manager SHALL write the reference and draft files into the job directory during submit and SHALL keep only their paths on the job, not their content. The reorder dialog SHALL reject files over 10 MB before upload with "File too large: maximum 10 MB per sequence (reference|draft)", and SHALL show "File too large: maximum 10 MB per sequence" when the server answers HTTP 413 or an over-cap HTTP 400. For other server error responses, including HTTP 429, it SHALL show the server's error message.

#### Scenario: Body above the default limit within the cap
- **WHEN** a client sends POST /api/reorder with a body larger than 1 MiB whose sequences are each within 10 MB
- **THEN** the server SHALL return HTTP 201

#### Scenario: Sequence over the per-sequence cap
- **WHEN** the reference or draft content exceeds 10 MB
- **THEN** the server SHALL return HTTP 400 with error "<reference|draft>: content exceeds maximum allowed size"

#### Scenario: Body over the route limit
- **WHEN** a client sends POST /api/reorder with a body larger than 23 MiB
- **THEN** the server SHALL return HTTP 413

#### Scenario: Queue full before the body is read
- **WHEN** `maxConcurrent + maxQueued` slots are running, queued, or reserved by uploads and a client sends POST /api/reorder
- **THEN** the server SHALL return HTTP 429 without reading the body or creating a job
