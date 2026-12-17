import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { digest, requireValue } from '../shared/strict-json.mjs';

// Rule IDs bind predicates to their source headings independently of order. Each fact
// describes a feature or effect to review, rather than the outcome of a check.
const domains = {
  api: 'API-01=api.response API-02=api.errors API-03=http.cache API-04=delivery.retry_possible API-05=api.tier API-06=api.collection',
  ai: 'AI-01=model.untrusted_input AI-02=model.output AI-03=model.cost AI-04=model.fallback',
  bound: 'BOUND-01=workspace.import BOUND-02=package.export',
  comp: 'COMP-01=audit.activity COMP-02=personal.data COMP-03=user.consent COMP-04=data.at_rest COMP-05=records.hold COMP-06=records.deletion',
  data: 'DATA-01=query.collection DATA-02=query.batch DATA-03=tenant.data DATA-04=time.value DATA-05=records.soft_delete DATA-06=query.raw DATA-07=tenant.isolation DATA-08=schema.changed',
  db: 'DB-01=database.key DB-02=migration.changed DB-03=migration.changed DB-04=migration.changed',
  e2e: 'E2E-01=journey.changed E2E-02=journey.changed E2E-03=journey.redirect E2E-04=journey.changed',
  g: 'G-01=typed.code G-02=code.duplication G-03=code.removal G-04=nullable.value G-05=configuration.value G-06=effect.persistent G-07=enum.used',
  gov: 'GOV-01=policy.changed GOV-05=hooks.configured|hooks.required GOV-06=environment.changed GOV-11=architecture.changed GOV-12=feature.flag GOV-13=dependency.changed GOV-14=build.changed GOV-15=policy.changed',
  int: 'INT-01=webhook.received INT-02=external.api INT-03=token.stored',
  job: 'JOB-01=scheduled.route JOB-02=job.concurrent JOB-03=job.in_progress JOB-04=queue.dead_letter JOB-05=delivery.retry_possible',
  obs: 'OBS-01=logging.changed OBS-02=request.distributed OBS-03=errors.handled OBS-04=telemetry.changed',
  orient: 'ORIENT-01=ticket.created ORIENT-02=program.tracked ORIENT-03=architecture.changed ORIENT-04=audit.requested',
  perf: 'PERF-01=processing.collection PERF-02=cache.used PERF-03=polling.used PERF-04=cache.used',
  qual: 'QUAL-01=implementation.changed QUAL-02=implementation.changed QUAL-03=implementation.changed QUAL-04=behavior.removed|coverage.gap QUAL-05=errors.handled QUAL-06=behavior.removed|code.removal|removal.proposed',
  rel: 'REL-01=dependency.failure REL-02=external.api REL-03=external.api',
  rt: 'RT-01=socket.connected RT-02=room.membership RT-03=realtime.state',
  scc: 'SCC-01=type.contract SCC-02=enum.used|enum.defined SCC-03=specification.changed SCC-04=ui.design SCC-05=question.open SCC-06=fixture.used SCC-07=feature.disabled SCC-08=audit.activity SCC-09=data.field SCC-10=dto.mapped SCC-11=implementation.shared SCC-11.1=package.export SCC-11.2=dto.mapped SCC-12=work.deferred',
  sec: 'SEC-01=route.exposed SEC-02=protected.data SEC-03=input.external SEC-04=secret.used SEC-05=client.boundary SEC-06=route.exposed SEC-07=upload.received SEC-08=credentials.rotated SEC-09=session.used SEC-10=html.rendered',
  test: 'TEST-01=critical.behavior TEST-02=route.exposed TEST-03=protected.data TEST-04=integration.changed TEST-05=external.api TEST-06=job.handler TEST-07=execution.concurrent TEST-08=test.database TEST-09=tests.shared',
  ux: 'UX-01=ui.changed UX-02=ui.async UX-03=ui.errors UX-04=execution.concurrent UX-05=navigation.changed',
};

export function loadRules(directory) {
  const units = [];
  for (const [domain, keys] of Object.entries(domains)) {
    const text = fs.readFileSync(fileURLToPath(new URL(domain + '.md', directory)), 'utf8').replaceAll('\r\n', '\n');
    const blocks = [...text.matchAll(/^### ([A-Z0-9]+-[0-9.]+): ([^\n]+)\n([\s\S]*?)(?=^### |(?![\s\S]))/gm)];
    const facts = new Map(keys.split(' ').map(entry => entry.split('=')));
    requireValue(blocks.length === facts.size, 'CATALOG_INVALID');
    for (const [, id, title, body] of blocks) {
      requireValue(facts.has(id), 'CATALOG_INVALID');
      const requires = facts.get(id).split('|');
      if (id === 'JOB-05') requires.push('job.handler','webhook.received');
      if (id === 'SCC-03') requires.push('implementation.changed','audit.requested','code.planned');
      const unit = { id, domain: domain.toUpperCase(), title, requires, body: body.trim() };
      units.push({ ...unit, revisionDigest: digest(unit) });
    }
  }
  requireValue(units.length === 119 && new Set(units.map(unit => unit.id)).size === 119, 'CATALOG_INVALID');
  return units;
}

export function selectRules(catalog, { facts = {}, mandatory = [], profile = 'standard' }) {
  requireValue(['fast', 'standard', 'deep', 'auto'].includes(profile));
  requireValue(facts && typeof facts === 'object' && !Array.isArray(facts) && Array.isArray(mandatory));
  const ids = new Set(catalog.map(unit => unit.id));
  const keys = new Set(catalog.flatMap(unit => unit.requires));
  requireValue(mandatory.every(id => ids.has(id)) &&
    Object.entries(facts).every(([key, value]) => keys.has(key) && [true, false, null].includes(value)));
  return catalog.map(unit => {
    const values = unit.requires.map(key => facts[key]);
    // Each fact is an independent reason to examine this rule. Exclusion needs every reason to be false.
    const applicability = mandatory.includes(unit.id) || values.includes(true) ? 'applicable'
      : values.every(value => value === false) ? 'not_applicable' : 'unknown';
    return { ...unit, applicability };
  });
}

export function reviewUnits(units, profile) {
  const applicable=units.filter(unit => unit.applicability === 'applicable');
  const domains=new Set(applicable.map(unit => unit.domain));
  const unknown=units.filter(unit => unit.applicability === 'unknown').map(unit => {
    if (profile === 'fast' || (profile !== 'deep' && domains.size && !domains.has(unit.domain))) {
      return {id:unit.id,domain:unit.domain,title:unit.title,applicability:'unknown',revisionDigest:unit.revisionDigest};
    }
    return unit;
  });
  return [...applicable,...unknown];
}

export function rulePage(units, selection, cursor, limit = 3200) {
  const fingerprint = digest({ selection, units: units.map(unit => [unit.id, unit.revisionDigest, unit.applicability]) });
  const parts = (cursor ?? (fingerprint + ':0')).split(':');
  const [pin, index] = parts;
  requireValue(parts.length === 2 && pin === fingerprint && /^(0|[1-9]\d*)$/.test(index) && +index <= units.length, 'CURSOR_INVALID');
  const page = [];
  let offset = Number(index);
  for (; offset < units.length; offset++) {
    const unit = units[offset];
    if (page.length && Buffer.byteLength(JSON.stringify([...page, unit])) > limit) break;
    page.push(unit);
  }
  return { kind: 'rule_page', assurance: 'advisory', units: page, remaining: units.length - offset,
    nextCursor: offset < units.length ? fingerprint + ':' + offset : null };
}
