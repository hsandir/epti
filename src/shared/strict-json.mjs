import fs from 'node:fs';
import { createHash } from 'node:crypto';

export function fail(code) {
  throw Object.assign(new Error(code), { code });
}

export function requireValue(condition, code = 'INVALID_INPUT') {
  if (!condition) fail(code);
}

export function fields(object, required, optional = []) {
  requireValue(object && typeof object === 'object' && !Array.isArray(object));
  const allowed = new Set([...required, ...optional]);
  requireValue(required.every(key => Object.hasOwn(object, key)) &&
    Object.keys(object).every(key => allowed.has(key)));
}

export const MAX_BYTES = 256 * 1024;
export const hash = data => createHash('sha256').update(data).digest('hex');

// Validate JSON grammar with the native parser, then reject repeated decoded keys,
// unsafe numbers and invalid Unicode before any operation can consume the value.
export function strictJSON(bytes, max = MAX_BYTES) {
  requireValue(Buffer.byteLength(bytes) <= max, 'LIMIT_EXCEEDED');
  try {
    const text = typeof bytes === 'string' ? bytes : new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const result = JSON.parse(text);
    const stack = [];
    const tokens = /"(?:[^"\\]|\\.)*"|[{}\[\]:]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
    for (const match of text.matchAll(tokens)) {
      const token = match[0];
      if (token === '{' || token === '[') {
        stack.push(token === '{' ? new Set() : null);
        requireValue(stack.length <= 64, 'LIMIT_EXCEEDED');
      } else if (token === '}' || token === ']') stack.pop();
      else if (token.startsWith('"')) {
        const value = JSON.parse(token);
        requireValue(value.isWellFormed());
        let end = match.index + token.length;
        while (/\s/.test(text[end] ?? 'x')) end++;
        if (text[end] === ':') {
          const keys = stack.at(-1);
          requireValue(keys && !keys.has(value));
          keys.add(value);
        }
      } else if (token !== ':') {
        const number = Number(token);
        requireValue(Number.isFinite(number) && (!Number.isInteger(number) || Number.isSafeInteger(number)));
      }
    }
    return result;
  } catch (error) {
    if (error.code === 'LIMIT_EXCEEDED') throw error;
    fail('INVALID_INPUT');
  }
}

export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  requireValue(value === null || typeof value === 'boolean' ||
    typeof value === 'string' && value.isWellFormed() || typeof value === 'number' && Number.isFinite(value));
  return JSON.stringify(value);
}

export const digest = value => hash(canonical(value));

export function readBounded(file, max = MAX_BYTES, expectedIdentity) {
  const fd = fs.openSync(file, 'r');
  try {
    if (expectedIdentity) {
      const opened = fs.fstatSync(fd,{bigint:true});
      requireValue(opened.dev === expectedIdentity.dev && opened.ino === expectedIdentity.ino &&
        opened.birthtimeNs === expectedIdentity.birthtimeNs,'SOURCE_SCOPE_MISMATCH');
    }
    const stat = fs.fstatSync(fd);
    requireValue(stat.isFile() && stat.size <= max, 'LIMIT_EXCEEDED');
    const bytes = Buffer.alloc(stat.size + 1);
    let used = 0;
    while (used < bytes.length) {
      const n = fs.readSync(fd, bytes, used, bytes.length - used, null);
      if (!n) break;
      used += n;
    }
    const after = fs.fstatSync(fd);
    requireValue(used === stat.size && after.size === stat.size && after.mtimeMs === stat.mtimeMs && after.ctimeMs === stat.ctimeMs, 'SOURCE_CHANGED');
    return bytes.subarray(0, used);
  } finally { fs.closeSync(fd); }
}
