import { Worker } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';

// The supervisor owns the deadline, including stalled worker I/O and output delivery.
export async function main(argv = process.argv.slice(2)) {
  if (argv.length === 0) return;
  if (argv[0] !== 'report') {
    process.stderr.write('INVALID_INPUT\n');
    process.exitCode = 64;
    return;
  }
  const end = performance.timeOrigin + 30_000;
  const worker = new Worker(new URL('./report-worker.mjs', import.meta.url), {
    workerData:{argv:argv.slice(1),end,terminal:Boolean(process.stdout.isTTY)},
    resourceLimits:{maxOldGenerationSizeMb:100},
  });
  const timer = setTimeout(() => {
    worker.terminate();
    process.stderr.write('DEADLINE_EXCEEDED\n');
    process.exit(75);
  }, Math.max(0,end - performance.timeOrigin - performance.now()));
  let received = false;
  function finish(message, status) {
    if (received) return;
    received = true;
    process.exitCode = status;
    const stream = status ? process.stderr : process.stdout;
    stream.on('error', () => { clearTimeout(timer); process.exitCode = 75; });
    stream.write(message, () => clearTimeout(timer));
  }
  worker.once('message', result => finish(result.text,result.status));
  worker.once('error', () => finish('REPORT_UNAVAILABLE\n',69));
  worker.once('exit', () => { if (!received) finish('REPORT_UNAVAILABLE\n',69); });
}
