import { fingerprint, sourceKey, optionalTools, reviewFor } from './composition.mjs';

const categories={
  instructions:'instructions',tools:'tools',skills:'skills',skill_listing:'skills',invoked_skills:'skills',
  deferred_tools_delta:'tools',agent_listing_delta:'tools',mcp_instructions_delta:'tools',
  hook_additional_context:'hook',hook_success:'hook',
};
const n=v=>v.toLocaleString('en-US',{maximumFractionDigits:2});
export function dailySavings(now=Date.now()) {
  return {from:now-86400000,until:now,scope:'selected session',sessions:0,boundaries:0,measured:0,
    partial:false,reasons:new Set(),groups:new Map(),changes:new Map(),fixed:0,cycles:0,monthly:0};
}

function components(b,until) {
  const groups=new Map(), named=new Map();
  function group(type) {
    const category=categories[type];
    if (!category) return;
    if (!groups.has(category)) groups.set(category,{bytes:0,keys:new Set(),duplicates:0,duplicateKeys:new Map(),deferred:0});
    return groups.get(category);
  }
  function identify(g,key,bytes) {
    if (!key) return;
    if (g.keys.has(key)) {
      g.duplicates+=bytes;g.duplicateKeys.set(key,(g.duplicateKeys.get(key)??0)+bytes);
    }
    g.keys.add(key);
  }
  for (const item of b.retained?.groups??[]) {
    const g=group(item.type);
    if (g) g.bytes+=item.bytes;
  }
  for (const item of b.retained?.items??[]) {
    const g=groups.get(categories[item.type]);
    if (!g) continue;
    identify(g,item[fingerprint],item.bytes);
    const id=item[sourceKey];
    if (id) {
      const key=item.type+'/'+id;
      // An ambiguous same-name entry cannot establish a comparable shorter variant.
      if (named.has(key) && named.get(key)?.identity!==item[fingerprint]) named.set(key,null);
      else named.set(key,{type:categories[item.type],bytes:item.bytes,identity:item[fingerprint],tools:item[optionalTools]});
    }
  }
  for (const item of b.reloadAttachments??[]) {
    const time=Date.parse(item.ts);
    if (!(time>=Date.parse(b.ts) && time<until)) continue;
    const g=group(item.type);
    if (g) {g.bytes+=item.bytes;identify(g,item.identity,item.bytes);}
  }
  return {groups,named};
}

export function addSession(report,session) {
  report.sessions++;
  const rows=session.boundaries;
  const excluded=session.dailyOverflow??0;
  report.boundaries+=excluded;
  if (session.dailyUndated) {report.partial=true;report.reasons.add('UNDATED_BOUNDARY');}
  if (session.unclassifiedLargeRow) {report.partial=true;report.reasons.add('UNCLASSIFIED_LARGE_ROW');}
  if (excluded) report.partial=true;
  for (const reason of session.coverage.reasons) {
    // A projected large row preserves its boundary. Inspect component coverage on each counted row.
    if (['LINE_LIMIT_EXCEEDED','REQUEST_SAMPLE_LIMIT'].includes(reason)) continue;
    report.partial=true;report.reasons.add(reason);
  }
  const anchor=session.dailyAnchor??rows.findLast(b=>Date.parse(b.ts)<report.from);
  const window=rows.filter(b=>Date.parse(b.ts)>=report.from && Date.parse(b.ts)<report.until);
  if (rows.some(b=>!b.ts)) {report.partial=true;report.reasons.add('UNDATED_BOUNDARY');}
  let previous=null, previousGroups=null, previousSaved=null;
  const shortest=new Map(), cycles=[];
  let latestSaved=null;
  for (const b of anchor?[anchor,...window]:window) {
    const inWindow=b!==anchor;
    if (inWindow) report.boundaries++;
    if (b.baseStatus==='inconsistent') {
      report.partial=true;report.reasons.add('CONFLICTING_RECORD');
      previous=null;previousGroups=null;previousSaved=null;latestSaved=null;
      continue;
    }
    const {groups,named}=components(b,report.until);
    const reductions=new Map([...groups].map(([type,g])=>[type,g.duplicates]));
    const opportunities=new Map();
    for (const [type,g] of groups) for (const [key,bytes] of g.duplicateKeys) opportunities.set(type+'/duplicate/'+key,bytes);
    for (const [id,item] of named) {
      if (!item) continue;
      const defer=item.tools && b.toolCalls && !b.counterGap && !b.unboundCall && !item.tools.some(key=>b.toolCalls.has(key));
      const reduction=defer ? item.bytes : Math.max(0,item.bytes-(shortest.get(id)??item.bytes));
      if (reduction>0) {
        opportunities.set((defer?'defer/':'variant/')+id,reduction);
        reductions.set(item.type,reductions.get(item.type)+reduction);
        if (defer) groups.get(item.type).deferred+=reduction;
      }
      if (shortest.has(id) || shortest.size<8192) shortest.set(id,Math.min(item.bytes,shortest.get(id)??Infinity));
      if (!inWindow) continue;
      if (!report.changes.has(id) && report.changes.size>=8192) continue;
      const time=Date.parse(b.ts),p=report.changes.get(id)??{type:item.type,from:time,until:time,before:item.bytes,after:item.bytes};
      if (time<p.from) {p.from=time;p.before=item.bytes;}
      else if (time===p.from && item.bytes!==p.before) p.before=null;
      if (time>p.until) {p.until=time;p.after=item.bytes;}
      else if (time===p.until && item.bytes!==p.after) p.after=null;
      report.changes.set(id,p);
    }
    latestSaved=groups.size?opportunities:null;
    if (inWindow) {
      if (groups.size) report.measured++;
      for (const [type,g] of groups) {
        const total=report.groups.get(type)??{type,events:0,compared:0,matched:0,tokens:0,candidate:0,duplicate:0,deferred:0};
        total.events++;total.tokens+=g.bytes/4;total.candidate+=reductions.get(type)/4;total.duplicate+=g.duplicates/4;total.deferred+=g.deferred/4;
        const prior=previousGroups?.get(type);
        if (prior?.keys.size && g.keys.size && previous?.number+1===b.number) {
          const match=[...g.keys].some(id=>prior.keys.has(id));
          // A positive match survives truncation; a negative match requires complete item lists.
          if (match || !(b.retained?.visible>b.retained?.items.length || previous.retained?.visible>previous.retained?.items.length)) {
            total.compared++;if (match) total.matched++;
          }
        }
        report.groups.set(type,total);
      }
      if (['manual','idle'].includes(b.trigger)) report.fixed++;
      const sample=previous?.corroboratedFirst??previous?.firstObserved;
      const base=previous?.base??sample?.usage?.input_tokens.value;
      const model=sample?.model??previous?.boundaryModel;
      if (previous && previous.number+1===b.number && b.trigger!=='manual' && b.trigger!=='idle' &&
          base>0 && b.pre>base && model && model===b.boundaryModel &&
          ((sample?.windowTokens>0 && sample.windowTokens===b.window) ||
           (previous.boundaryWindow!=null && previous.boundaryWindow===b.boundaryWindow)) && previousSaved!=null) {
        cycles.push({growth:b.pre-base,saved:previousSaved,base});
      }
    }
    previous=b;previousSaved=latestSaved;previousGroups=groups;
  }
  // Cap historical gains at the opportunity still present in the last observed reload of this session.
  if (latestSaved!=null) for (const cycle of cycles) {
    let saved=0;
    for (const [key,bytes] of cycle.saved) saved+=Math.min(bytes,latestSaved.get(key)??0)/4;
    if (saved>cycle.base) continue;
    report.cycles++;
    report.monthly+=30*saved/(cycle.growth+saved);
  }
}
export function savingsLines(s) {
  const lines=['','## Last 24 hours of post-compaction loads','',
    'Scope: '+s.scope+' on this host. '+new Date(s.from).toISOString()+' to '+new Date(s.until).toISOString()+' (end exclusive).',
    'Read '+s.sessions+' session(s); '+s.boundaries+' dated compaction(s) in range; '+s.measured+' with visible candidates.'+
    (s.partial?' Partial coverage ('+[...s.reasons].join(', ')+').':''),'',
    '| Component | Seen / dated compactions | Matches / comparable previous loads | Visible tokens (estimate) | Potential reduction in those loads (tokens) |',
    '| --- | --- | --- | --- | --- |'];
  const groups=[...s.groups.values()].sort((a,b)=>b.candidate-a.candidate || b.tokens-a.tokens);
  for (const g of groups) lines.push('| '+g.type+' | '+g.events+' / '+s.boundaries+' | '+
    (g.compared?g.matched+' / '+g.compared:'no comparable load')+' | '+n(g.tokens)+' | '+(g.candidate?n(g.candidate):'no quantified change')+' |');
  if (groups.length) lines.push('| **Visible total** | '+s.measured+' / '+s.boundaries+' | - | '+
    n(groups.reduce((sum,g)=>sum+g.tokens,0))+' | '+(groups.some(g=>g.candidate)?n(groups.reduce((sum,g)=>sum+g.candidate,0)):'no quantified change')+' |');
  else lines.push('','No visible candidate sizes in the selected interval.');
  lines.push('','A match uses identical content in the previous compaction of the same session, including the last one before the reporting window. Size estimates use visible bytes / 4.');
  for (const g of groups) {
    const actions=[];
    if (g.duplicate) actions.push('keep one copy of identical content ('+n(g.duplicate)+' tokens)');
    const variant=g.candidate-g.duplicate-g.deferred;
    if (variant>0) actions.push('review a smaller observed version of the same component ('+n(variant)+' tokens)');
    if (g.deferred) actions.push('defer external tool groups with no recorded direct call ('+n(g.deferred)+' tokens), if they can remain unloaded including indirect use');
    lines.push('- '+g.type+': '+(actions.length?actions.join('; ')+'.':reviewFor(g.type)+' Further savings depend on the edit.'));
  }
  if (!s.partial && s.boundaries>0 && s.cycles+s.fixed===s.boundaries && s.measured===s.boundaries && s.monthly>0) {
    lines.push('','30-day projection: about '+n(s.monthly)+' fewer compactions ('+n(30*s.boundaries)+' at the observed rate, about '+n(30*s.boundaries-s.monthly)+' after the changes) if this day repeats. '+
      'Based on '+s.cycles+' observed growth interval(s). Each saved token extends the space between reload and trigger; workload and trigger sizes are held fixed. Unclassified triggers are assumed automatic.');
  } else lines.push('','30-day projection: insufficient evidence. '+s.cycles+' comparable growth interval(s) for '+s.boundaries+
    ' dated compaction(s). A projection needs complete boundary coverage and a quantified reduction still present in the latest reload.');
  const changes=[...s.changes.values()].filter(p=>p.before!=null && p.after!=null && p.before!==p.after && p.from<p.until)
    .sort((a,b)=>Math.abs(b.before-b.after)-Math.abs(a.before-a.after)).slice(0,3);
  if (changes.length) {
    lines.push('','Observed size changes for the same named component:','','| Component | Earlier estimated tokens | Later estimated tokens | Change per load |','| --- | --- | --- | --- |');
    for (const p of changes) lines.push('| '+p.type+' | '+n(p.before/4)+' | '+n(p.after/4)+' | '+n((p.after-p.before)/4)+' |');
  }
  return lines;
}
