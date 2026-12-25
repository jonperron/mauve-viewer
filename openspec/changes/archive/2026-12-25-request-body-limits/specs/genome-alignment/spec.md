## ADDED Requirements

### Requirement: Alignment request size limits
Sizes in this requirement are in MiB (1 MB = 1 MiB = 1,048,576 bytes), measured on the UTF-8 bytes of `content`. `POST /api/align` SHALL accept at most 50 MB of `content` per sequence and at most 128 MB of `content` across all sequences; there SHALL be no limit on the number of sequences beyond that. Its request body limit SHALL be derived from the total cap as `ceil(128 MiB × 1.1) + 1 MiB` (148,688,077 bytes, about 141.8 MiB): 10% headroom for JSON escaping plus 1 MiB for the rest of the body. The derived limit SHALL stay below V8's maximum string length (2^29 − 24), because Fastify buffers the JSON body as one string. All other API routes SHALL keep Fastify's default 1 MiB body limit. The route SHALL reserve a job slot in an `onRequest` hook, before the body is read, and SHALL answer HTTP 429 when running + queued + reserved jobs already reach `maxConcurrent + maxQueued`. The reservation SHALL be released exactly once when the request ends (response sent, client abort, or timeout), or earlier by submit once the job is queued or running, so a job is never counted twice. If the job cannot be created (for example a sequence file write fails), the server SHALL remove the job directory after all pending writes settle and answer HTTP 500 with error "Failed to create job", without exposing server paths. The job manager SHALL write the sequence files into the job directory during submit and SHALL keep only their paths and the parameters on the job, not the sequence content. The alignment dialog SHALL check the per-sequence and total caps before upload, SHALL stay open while the job is submitted, SHALL show any submit error (size, HTTP 413, HTTP 429) inline, SHALL close only when the submission succeeds, and SHALL clear the inline error when the sequence list changes. While a submission is pending, the dialog SHALL disable Submit and adding or removing sequences. Closing the dialog while a submission is pending SHALL abort the request; if the server still creates the job, the viewer SHALL cancel it and SHALL NOT open the progress dialog.

#### Scenario: Body above the default limit within the caps
- **WHEN** a client sends POST /api/align with a body larger than 1 MiB whose sequences are each within 50 MB and within 128 MB in total
- **THEN** the server SHALL accept the request and return HTTP 201

#### Scenario: Sequence over the per-sequence cap
- **WHEN** a client sends POST /api/align where `sequences[i].content` exceeds 50 MB
- **THEN** the server SHALL return HTTP 400 with error "sequences[i]: content exceeds maximum allowed size"

#### Scenario: Total over the cap
- **WHEN** a client sends POST /api/align whose sequences are each within 50 MB but exceed 128 MB in total
- **THEN** the server SHALL return HTTP 400 with error "sequences: total content exceeds maximum allowed size"

#### Scenario: Body over the route limit
- **WHEN** a client sends POST /api/align with a body larger than 148,688,077 bytes
- **THEN** the server SHALL return HTTP 413

#### Scenario: Queue full before the body is read
- **WHEN** `maxConcurrent + maxQueued` requests are still uploading their bodies and another client sends POST /api/align
- **THEN** the server SHALL return HTTP 429 without reading the body or creating a job

#### Scenario: Reservation released when the upload ends without a job
- **WHEN** a POST /api/align request ends with HTTP 400, HTTP 413, or a client abort
- **THEN** the slot it reserved SHALL be free for the next request

#### Scenario: Client reports oversize uploads
- **WHEN** the alignment API client receives HTTP 413 or the total-size HTTP 400
- **THEN** it SHALL raise "Files too large: maximum 128 MB in total"; for the per-sequence HTTP 400 it SHALL raise "File too large: maximum 50 MB per sequence"; the alignment dialog SHALL show the message inline

## MODIFIED Requirements

### Requirement: REST API for alignment job submission
The server SHALL expose a `POST /api/align` endpoint that accepts a JSON body with `sequences` (array of at least 2 items, each with `name`, `content`, and `format`) and `params` (with `algorithm` and alignment-specific options). On valid input, it SHALL create a job, return HTTP 201 with `{ jobId, status: "queued" }`. On invalid input, it SHALL return HTTP 400 with an error message.

#### Scenario: Submit a valid alignment request
- **WHEN** a client sends POST /api/align with at least 2 sequences within the size limits and a valid algorithm
- **THEN** the server SHALL return HTTP 201 with a unique jobId and status "queued"

#### Scenario: Submit with fewer than two sequences
- **WHEN** a client sends POST /api/align with fewer than 2 sequences
- **THEN** the server SHALL return HTTP 400 with error "At least two sequences are required"

#### Scenario: Submit with invalid algorithm
- **WHEN** a client sends POST /api/align with an algorithm other than "mauveAligner" or "progressiveMauve"
- **THEN** the server SHALL return HTTP 400 with error "Invalid algorithm"

#### Scenario: Submit with invalid sequence format
- **WHEN** a client sends POST /api/align with a sequence format not in [fasta, genbank, embl, raw]
- **THEN** the server SHALL return HTTP 400 with the invalid format identified in the error
