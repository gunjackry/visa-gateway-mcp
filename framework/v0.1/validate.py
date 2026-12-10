"""Fixture validation only. Install jsonschema with format dependencies first."""
import json
from pathlib import Path
from jsonschema import Draft202012Validator, FormatChecker
P=Path(__file__).parent
def load(n): return json.loads((P/n).read_text())
schema=load('framework.schema.json')
Draft202012Validator.check_schema(schema)
v=Draft202012Validator(schema,format_checker=FormatChecker())
m,s,f=[load(n) for n in ('visitor.mapping.json','visitor.session.json','feedback.example.json')]
for doc in (m,s,f):
    v.validate(doc)
    assert all(doc[k]==m[k] for k in ('schema_version','mapping_id','mapping_version'))
def index(items,key='id'):
    out={x[key]:x for x in items}
    assert len(out)==len(items),'duplicate ID'
    return out
q=index(m['questions']); sources=index(m['sources']); types=index(m['evidence_types']); checks=index(m['checks']); evidence=index(s['evidence']); answers=index(s['answers'],'question_id')
assert set(answers)==set(q)
for x in q.values():
    assert x['source_id'] in sources and set(x['evidence_types'])<=set(types)
for x in evidence.values(): assert x['type_id'] in types
for k,a in answers.items():
    for r in a['provenance']:
        assert evidence[r['evidence_id']]['type_id'] in q[k]['evidence_types']
for c in checks.values():
    assert set(c['question_ids'])<=set(q) and c['source_id'] in sources
for g in f['groups']: assert g['target_id'] in set(q)|set(checks)|{m['route']['id']}
assert s['state']=='blocked' and answers['accommodation']['value'] is None
assert s['review']['approved_revision'] is None
assert answers['arrival']['value']<=answers['departure']['value']
from copy import deepcopy
bad=deepcopy(f); bad['groups'][0]['count']=4; assert not v.is_valid(bad)
bad=deepcopy(f); bad['groups'][0]['answer']='synthetic forbidden field'; assert not v.is_valid(bad)
bad=deepcopy(s); bad['answers'][0]['provenance']=[]; assert not v.is_valid(bad)
print('PASS: schema, 3 fixtures, basic reference integrity, and 3 negative structural tests.')
