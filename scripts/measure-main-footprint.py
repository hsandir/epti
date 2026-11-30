"""Check the shipped discovery descriptions and bodies for both hosts."""
import json
import re
import runpy
from pathlib import Path

root = Path(__file__).resolve().parents[1]
tools = runpy.run_path(str(root / 'scripts/measure-context-footprint.py'))
encoding = tools['encoders'](False)

for host in ['codex', 'claude']:
    totals = dict(policy=0, entries=0, context=0, descriptions=0)
    for product in ['epti', 'epti-context']:
        skills = sorted((root / 'packages' / (product + '-' + host) / 'skills').glob('*/SKILL.md'))
        if len(skills) != (7 if product == 'epti' else 1):
            raise ValueError('Missing discoverable skills')
        for file in skills:
            raw = file.read_bytes().replace(b'\r\n', b'\n')
            match = re.match(rb'---\n(.*?)\n---\n\n?(.*)\Z', raw, re.S)
            desc = re.search(rb'(?m)^description: ([^\n]+)$', match[1])[1]
            totals['descriptions'] += tools['measure'](desc, encoding)['refTok']
            group = 'context' if product == 'epti-context' else 'policy' if file.parent.name == 'policy' else 'entries'
            totals[group] += tools['measure'](match[2], encoding)['refTok']
    totals['total'] = sum(totals.values())
    print(host, json.dumps(totals))
    for group, maximum in dict(policy=384, entries=336, context=144, descriptions=128, total=992).items():
        if totals[group] > maximum:
            raise ValueError(host + ' exceeds the source budget for ' + group)
