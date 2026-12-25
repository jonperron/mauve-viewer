## ADDED Requirements

### Requirement: Scoring request size limits
Sizes in this requirement are in MiB (1 MB = 1 MiB = 1,048,576 bytes), measured on the UTF-8 bytes of `content`. `POST /api/score` SHALL accept at most 50 MB of `content` per sequence (reference and assembly). Its request body limit SHALL be derived from that cap as `ceil(2 × 50 MiB × 1.1) + 1 MiB` (111 MiB). When the job queue is full, the route SHALL answer HTTP 429 from an `onRequest` hook, before the body is read. The job manager SHALL write the reference and assembly files into the job directory during submit and SHALL keep only their paths and the options on the job, not their content. The scoring API client SHALL raise "File too large: maximum 50 MB per sequence" on HTTP 413 or an over-cap HTTP 400.

#### Scenario: Body above the default limit within the cap
- **WHEN** a client sends POST /api/score with a body larger than 1 MiB whose sequences are each within 50 MB
- **THEN** the server SHALL return HTTP 201

#### Scenario: Sequence over the per-sequence cap
- **WHEN** the reference or assembly content exceeds 50 MB
- **THEN** the server SHALL return HTTP 400 with error "<reference|assembly>: content exceeds maximum allowed size"

#### Scenario: Body over the route limit
- **WHEN** a client sends POST /api/score with a body larger than 111 MiB
- **THEN** the server SHALL return HTTP 413

#### Scenario: Queue full before the body is read
- **WHEN** the scoring queue is full and a client sends POST /api/score
- **THEN** the server SHALL return HTTP 429 without reading the body or creating a job
