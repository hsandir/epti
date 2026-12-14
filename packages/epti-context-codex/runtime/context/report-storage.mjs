import path from 'node:path';
import { tmpdir, userInfo } from 'node:os';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, opendir, realpath, rmdir, unlink } from 'node:fs/promises';

export async function reportDirectory(days) {
  if (days === 0) return null;
  const base=await realpath(tmpdir());
  const owner=createHash('sha256').update(userInfo().homedir).digest('hex').slice(0,24);
  const root=path.join(base,'epti-reports-'+owner);
  await mkdir(root,{recursive:true,mode:0o700});
  const stat=await lstat(root);
  if (!stat.isDirectory() || await realpath(root)!==root ||
      (process.getuid && (stat.uid!==process.getuid() || (stat.mode & 0o077)!==0))) {
    throw new Error('Report directory unavailable');
  }
  const cutoff=Date.now()-days*86400000;
  for await (const entry of await opendir(root)) {
    if (!entry.isDirectory() || !/^report-[a-zA-Z0-9]{6}$/.test(entry.name)) continue;
    const dir=path.join(root,entry.name), file=path.join(dir,'report.md');
    try {
      if (await realpath(dir)!==dir) continue;
      const saved=await lstat(file);
      if (!saved.isFile() || saved.mtimeMs>=cutoff) continue;
      await unlink(file);
      await rmdir(dir);
    } catch (error) {
      if (!['ENOENT','ENOTEMPTY','EBUSY','EPERM','EACCES'].includes(error.code)) throw error;
    }
  }
  return mkdtemp(path.join(root,'report-'));
}
