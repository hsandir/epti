// Only local digests and byte counts survive inspection of visible user text.
import { createHash } from 'node:crypto';

export const reportText = Symbol('report text evidence');
const snapshotLimit = 128;
const repeatThreshold = 4096;

export function reportSample() {
  return {entries:new Map(), partial:false};
}

function remember(sample, key, item) {
  if (sample.entries.size < snapshotLimit || sample.entries.has(key)) sample.entries.set(key,item);
  else sample.partial=true;
}

export function inspectReportText(sample, text) {
  if (typeof text !== 'string' || text.length < 128) return;
  const head=text.slice(0,4096).trimStart().toLowerCase();
  if (/^(?:<(?:environment_context|system-reminder|instructions|skills_instructions)\b|# [\w.]+\.md instructions for |this session is being continued)/.test(head)) return;
  const bytes=Buffer.byteLength(text);
  if (bytes<512) return;
  const title=head.split(/\r?\n/,1)[0].replace(/^#+\s*/,'').trim();
  const labelled=/^(?:(?:engineering|epti|project) )?(?:audit report|technical report|evaluation report|context report|review and submit|submission created)(?:\s*[:|].*)?$/.test(title);
  const sections=head.match(/^(?:#{1,3} |\d+[.)] )\S/gm)?.length ?? 0;
  const table=/^\s*\|[^\n]+\|\s*\r?\n\s*\|/m.test(head);
  const document=labelled || (bytes>=2048 && table && sections>=2);
  const digest=value=>createHash('sha256').update(value).digest('base64url');
  const key=digest(text);
  const stem=text.trimEnd().replace(/[.!?,;:]+$/u,'').trimEnd();
  const stemBytes=Buffer.byteLength(stem);
  remember(sample,key,{bytes,document,stemKey:stem===text ? key : digest(stem),stemBytes});
}

export function mergeReportSample(target, source) {
  if (!source) return;
  for (const [key,bytes] of source.entries) remember(target,key,bytes);
  target.partial ||= source.partial;
}

export function reportCarry() {
  const seen=new Map();
  const stems=new Map();
  let editedBytes=0, documentBytes=0, snapshots=0, partial=0, repeats=0, bytes=0, limited=false;
  return {
    observe(boundary) {
      const sample=boundary.retained?.[reportText] ?? boundary.requestLoad?.[reportText];
      if (!sample) return;
      snapshots++;
      if (sample.partial) partial++;
      const edited=new Set();
      for (const [key,item] of sample.entries) {
        if (seen.has(key)) {repeats++; bytes+=item.bytes; if (item.document) documentBytes+=item.bytes; seen.set(key,true); }
        else if (seen.size<4096) {
          seen.set(key,false);
          const previous=stems.get(item.stemKey);
          if (previous && previous!==key && !sample.entries.has(previous) && !edited.has(item.stemKey) && item.stemBytes>=512) {
            editedBytes+=item.stemBytes;
            edited.add(item.stemKey);
          }
        }
        else limited=true;
      }
      for (const [key,item] of sample.entries) {
        if (seen.has(key)) stems.set(item.stemKey,key);
      }
    },
    lines(total) {
      const lines=['','## Repeated reports and submissions','',
        'Visible snapshots: '+snapshots+' of '+total+' observed compactions. Incomplete visible snapshots: '+partial+'.',
        'Exact matches among visible user text blocks of at least 512 bytes in any language. Changed blocks are separate; documents are an estimated subset. Each block counts once per boundary after its first appearance.'];
      if (limited) lines.push('The local comparison limit was reached. Counts are lower bounds.');
      if (snapshots<2) lines.push('Comparable evidence requires two visible snapshots.');
      if (snapshots>0) lines.push('Distinct repeated blocks: '+[...seen.values()].filter(Boolean).length+'. Repeat appearances: '+repeats+'. Repeated visible bytes: '+bytes.toLocaleString('en-US')+'.');
      if (snapshots>0) lines.push('Likely document bytes within repeats: '+documentBytes.toLocaleString('en-US')+'.');
      if (snapshots>0) lines.push('Shared bytes in newly observed variants with only trailing punctuation or spacing edits: '+editedBytes.toLocaleString('en-US')+'.');
      if (bytes+editedBytes>=repeatThreshold) lines.push('At least 4,096 repeated bytes were observed. Review the repeated text for necessary context. For material that can be referenced, keep the original in a local file. Update one short handoff with decisions, open work and source paths. Start a fresh session with the handoff and link only the relevant section in future messages. Compare the next long report before claiming savings.');
      return lines;
    }
  };
}
