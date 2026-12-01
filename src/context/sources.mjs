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
    const sameFile = other => other.isFile() && other.dev===stat.dev && other.ino===stat.ino && other.birthtimeNs===stat.birthtimeNs;
    async function checkedStat() {
      const current=await lstat(path,{bigint:true});
      if (!sameFile(current) || relative(path,await realpath(path))!=='') throw sourceError('SOURCE_SCOPE_MISMATCH');
      return current;
    }
    async function verify(prefix) {
      try {
        const current=await checkedStat();
        if (fingerprint(path,current)===digest) return 0;
        if (!prefix || expectedDigest || current.size<=stat.size) throw sourceError('SOURCE_SCOPE_MISMATCH');
        if (prefix.budget<prefix.length) throw sourceError('BYTE_LIMIT_EXCEEDED');
        const buffer=Buffer.allocUnsafe(64*1024);
        const hash=createHash('sha256');
        let position=0;
        while (position<prefix.length) {
          if (performance.now()>=prefix.deadline) throw sourceError('DEADLINE_EXCEEDED');
          const {bytesRead}=await handle.read(buffer,0,Math.min(buffer.length,prefix.length-position),position);
          if (!bytesRead) throw sourceError('SOURCE_SCOPE_MISMATCH');
          hash.update(buffer.subarray(0,bytesRead));
          position+=bytesRead;
        }
        if (hash.digest('hex')!==prefix.hash || fingerprint(path,await checkedStat())!==fingerprint(path,current))
          throw sourceError('SOURCE_SCOPE_MISMATCH');
        return position;
      } catch (error) {
        if (['DEADLINE_EXCEEDED','BYTE_LIMIT_EXCEEDED'].includes(error.code)) throw error;
        throw sourceError('SOURCE_SCOPE_MISMATCH');
      }
    }
    if (!stat.isFile() || stat.ino===0n || !sameFile(before) ||
        (digest!==fingerprint(path,before) && stat.size<=before.size)) throw sourceError('SOURCE_SCOPE_MISMATCH');
    if (expectedDigest != null && expectedDigest !== digest) throw sourceError('CURSOR_SOURCE_CHANGED');
    await checkedStat();
    return { handle, digest, size: stat.size, verify };
  } catch (error) {
    if (handle) await handle.close();
    if (['CURSOR_SOURCE_CHANGED','SOURCE_SCOPE_MISMATCH'].includes(error.code)) throw error;
    throw sourceError(expectedDigest ? 'CURSOR_SOURCE_CHANGED' : 'SOURCE_UNAVAILABLE');
  }
}
