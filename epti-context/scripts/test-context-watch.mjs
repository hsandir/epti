#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const directory = fileURLToPath(new URL('../../test/context/',import.meta.url));
const files = readdirSync(directory).filter(name => name.endsWith('.test.mjs')).sort();
if (!files.length) throw new Error('Missing Context tests');
const result = spawnSync(process.execPath,['--test',...files.map(name => path.join(directory,name))],{stdio:'inherit'});
process.exitCode = result.status ?? 1;
