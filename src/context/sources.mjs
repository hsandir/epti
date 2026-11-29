import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';

export function sourceError(code) {
  return Object.assign(new Error(code), { code });
}

function fingerprint(path, stat) {
  return createHash('sha256').update(JSON.stringify([
    path, ...[stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].map(String),
  ])).digest('hex');
}

// An explicit file selection authorizes this one path. Never discover a replacement.
export async function openSelected(file, expectedDigest) {
  let handle;
  try {
    if (typeof file !== 'string' || !file || file.includes('\0')) throw sourceError('SOURCE_SCOPE_MISMATCH');
    const path = resolve(file);
    const before = await lstat(path, { bigint: true });
    if (!before.isFile() || relative(path, await realpath(path)) !== '') throw sourceError('SOURCE_SCOPE_MISMATCH');
    handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const stat = await handle.stat({ bigint: true });
    const digest = fingerprint(path, stat);
    async function verify() {
      try {
        const current = await lstat(path, { bigint: true });
        if (current.isFile() && fingerprint(path, current) === digest &&
            relative(path, await realpath(path)) === '' && fingerprint(path, await handle.stat({ bigint:true })) === digest) return;
      } catch {
        // A file disappearing during the observation invalidates the selected snapshot.
      }
      throw sourceError('SOURCE_SCOPE_MISMATCH');
    }
    if (!stat.isFile() || stat.ino === 0n || digest !== fingerprint(path, before)) throw sourceError('SOURCE_SCOPE_MISMATCH');
    if (expectedDigest != null && expectedDigest !== digest) throw sourceError('CURSOR_SOURCE_CHANGED');
    await verify();
    return { handle, digest, size: stat.size, verify };
  } catch (error) {
    if (handle) await handle.close();
    if (['CURSOR_SOURCE_CHANGED','SOURCE_SCOPE_MISMATCH'].includes(error.code)) throw error;
    throw sourceError(expectedDigest ? 'CURSOR_SOURCE_CHANGED' : 'SOURCE_UNAVAILABLE');
  }
}
