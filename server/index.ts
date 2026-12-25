import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new RangeError(`Invalid PORT: ${process.env.PORT}`);
}
const HOST = process.env.HOST ?? '0.0.0.0';
const STATIC_ROOT = process.env.STATIC_ROOT
  ?? resolve(__dirname, '..', 'public');
const BINARY_DIR = process.env.MAUVE_BINARY_DIR
  ?? resolve(__dirname, '..', '..', 'bin', 'linux-x64');
const WORK_DIR = process.env.MAUVE_WORK_DIR
  ?? resolve(__dirname, '..', '.mauve-jobs');
const MAX_CONCURRENT = Number(process.env.MAUVE_MAX_CONCURRENT ?? 2);
if (!Number.isInteger(MAX_CONCURRENT) || MAX_CONCURRENT < 1) {
  throw new RangeError(`Invalid MAUVE_MAX_CONCURRENT: ${process.env.MAUVE_MAX_CONCURRENT}`);
}
const MAX_QUEUED = Number(process.env.MAUVE_MAX_QUEUED ?? 20);
if (!Number.isInteger(MAX_QUEUED) || MAX_QUEUED < 0) {
  throw new RangeError(`Invalid MAUVE_MAX_QUEUED: ${process.env.MAUVE_MAX_QUEUED}`);
}
const JOB_TIMEOUT_MS = Number(process.env.MAUVE_JOB_TIMEOUT_MS ?? 2 * 60 * 60 * 1000);
// setTimeout overflows above 2^31-1 ms and would fire immediately
if (!Number.isInteger(JOB_TIMEOUT_MS) || JOB_TIMEOUT_MS < 1 || JOB_TIMEOUT_MS > 2 ** 31 - 1) {
  throw new RangeError(`Invalid MAUVE_JOB_TIMEOUT_MS: ${process.env.MAUVE_JOB_TIMEOUT_MS}`);
}

const MAUVE_JAR = process.env.MAUVE_JAR;
const REORDER_WORK_DIR = process.env.MAUVE_REORDER_WORK_DIR
  ?? resolve(__dirname, '..', '.mauve-reorder-jobs');
const REORDER_MAX_CONCURRENT = Number(process.env.MAUVE_REORDER_MAX_CONCURRENT ?? 1);
if (!Number.isInteger(REORDER_MAX_CONCURRENT) || REORDER_MAX_CONCURRENT < 1) {
  throw new RangeError(
    `Invalid MAUVE_REORDER_MAX_CONCURRENT: ${process.env.MAUVE_REORDER_MAX_CONCURRENT}`,
  );
}

const app = buildApp({
  logger: true,
  staticRoot: STATIC_ROOT,
  alignment: {
    binaryDir: BINARY_DIR,
    workDir: WORK_DIR,
    maxConcurrent: MAX_CONCURRENT,
    maxQueued: MAX_QUEUED,
    timeoutMs: JOB_TIMEOUT_MS,
  },
  contigReorder: MAUVE_JAR
    ? {
        jarPath: MAUVE_JAR,
        workDir: REORDER_WORK_DIR,
        maxConcurrent: REORDER_MAX_CONCURRENT,
        maxQueued: MAX_QUEUED,
        timeoutMs: JOB_TIMEOUT_MS,
      }
    : undefined,
});

try {
  await app.listen({ port: PORT, host: HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
