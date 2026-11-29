#!/usr/bin/env node
if (process.argv.length > 2) {
  const { main } = await import('./context/cli.mjs');
  await main();
}
