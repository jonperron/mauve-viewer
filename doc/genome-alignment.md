# Genome Alignment

This guide explains how to run a new multi-genome alignment when your Mauve Viewer deployment enables the alignment feature and alignment server.

## Before You Start

Genome alignment requires a server deployment with native Mauve binaries.

- The server must expose alignment endpoints.
- The host running the server must provide mauveAligner and progressiveMauve binaries.
- You need at least 2 input sequences.
- Each sequence file can be at most 50 MB, and all files together at most 128 MB. A typical bacterial genome is about 5 MB as FASTA and 10–15 MB as GenBank, so you can align about 8 GenBank bacterial genomes at once.

Supported sequence formats in the alignment dialog:

- fasta
- genbank
- embl
- raw

## Run a New Alignment

1. Open the alignment action in your viewer deployment.
2. In the Align Sequences dialog, add at least 2 sequences:
	- drag and drop files into the sequence area, or
	- click the drop zone to browse files.
3. Confirm or change each sequence format in the per-sequence format selector.
4. Choose the algorithm:
	- progressiveMauve (default), or
	- mauveAligner.
5. Configure shared parameters.
6. Configure algorithm-specific options.
7. Click Align. If the files are too large or the server cannot accept the job, the dialog stays open and shows the error below the sequence list.
8. Follow progress in the Alignment Progress dialog.
9. When the job completes, retrieve the XMFA (eXtended Multi-FastA) result and load it into the viewer.

## Shared Parameters

| Parameter | Description | Default |
|---|---|---|
| Default seed weight | Automatically chooses seed size from input genome lengths | enabled |
| Seed weight | Manual seed size when default mode is disabled (range 3-21) | 15 |
| Min LCB weight | Filters weak Locally Collinear Blocks (LCBs) below the threshold | default |
| Assume collinear genomes | Aligns as collinear when rearrangement detection is not needed | disabled |
| Full alignment | Runs gapped alignment refinement after LCB detection | enabled |

## Algorithm-Specific Options

### progressiveMauve

| Option | Effect | Default |
|---|---|---|
| Use seed families | Uses multiple spaced seed patterns for sensitivity | disabled |
| Iterative refinement | Runs extra refinement iterations | enabled |
| Sum-of-pairs LCB scoring | Scores LCBs using pairwise scheme; disable for ancestral scoring mode | enabled |

### mauveAligner

| Option | Effect | Default |
|---|---|---|
| Extend LCBs | Extends candidate LCBs before final filtering | enabled |

## Track Progress and Cancel Jobs

After submission, the progress dialog shows:

- current status message
- cumulative log output
- a Cancel button while the job is active

If you cancel:

- the server stops queued or running work
- the job transitions to cancelled
- you can close the dialog

## Common Errors

| Symptom | Typical Cause | What to Do |
|---|---|---|
| At least two sequences are required | Fewer than 2 sequences were submitted | Add one or more sequences |
| Invalid algorithm | Unsupported algorithm value | Use progressiveMauve or mauveAligner |
| Invalid sequence format | Unsupported format value | Switch format to fasta, genbank, embl, or raw |
| File too large: maximum 50 MB per sequence | A sequence file is larger than 50 MB | Split the file or remove sequences you do not need |
| Files too large: maximum 128 MB in total | All sequence files together are larger than 128 MB | Remove sequences until the total is 128 MB or less |
| Server is busy: too many queued jobs, try again later | The server's job queue is full | Wait for running jobs to finish, then click Align again |
| Result not available | Job is still running, failed, or cancelled | If running, wait for completion. If failed, adjust parameters or inputs and resubmit. If cancelled, submit again. |

## Related Guides

- [File Formats](file-formats.md)
- [Viewer](viewer.md)
- [Navigation](navigation.md)
- [Data Export](export.md)
