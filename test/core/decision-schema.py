"""Development check using jsonschema 4.26 and rfc3339-validator."""
import json
import unittest
from copy import deepcopy
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

ROOT = Path(__file__).resolve().parents[2]
SCHEMAS = ROOT / "schemas"
SAMPLE = ROOT / "test/fixtures/contracts/decision.json"


class DecisionSchemaTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        registry = Registry()
        cls.validators = {}
        for name in ["decision-payload", "decision"]:
            path = SCHEMAS / (name + ".schema.json")
            schema = json.loads(path.read_bytes())
            Draft202012Validator.check_schema(schema)
            schema["$id"] = path.as_uri()
            registry = registry.with_resource(path.as_uri(), Resource.from_contents(schema))
            cls.validators[name] = Draft202012Validator(
                schema, registry=registry, format_checker=FormatChecker()
            )

    def setUp(self):
        self.record = json.loads(SAMPLE.read_bytes())
        self.payload = self.record["payload"]

    def test_record_and_payload(self):
        self.validators["decision"].validate(self.record)
        self.validators["decision-payload"].validate(self.payload)
        self.payload["nextCheck"] = {
            "recipeRef": self.payload["claimRevisionSet"][0], "reason": "Missing run"
        }
        self.validators["decision"].validate(self.record)

    def test_missing_or_extra_fields(self):
        for name, obj in [("decision", self.record), ("decision-payload", self.payload)]:
            for field in obj:
                with self.subTest(schema=name, field=field):
                    self.assertFalse(self.validators[name].is_valid(
                        {k: v for k, v in obj.items() if k != field}
                    ))
            self.assertFalse(self.validators[name].is_valid({**obj, "approved": True}))
        for key in ["id", "decisionId", "digest", "createdAt", "actor"]:
            self.assertFalse(self.validators["decision-payload"].is_valid({**self.payload, key: "x"}))

    def test_bounds_and_bindings(self):
        original = self.payload["claimRevisionSet"][0]
        for change in [
            {"scopeRef": 1}, {"scopeRef": {**self.payload["scopeRef"], "revision": -1}},
            {"policyDigest": "f" * 65}, {"evidenceIds": ["abc"]},
            {"claimRevisionSet": [original, deepcopy(original)]},
            {"factRevisionSet": [{**original, "revision": 2**53}]},
            {"coverageRevisionSet": [{**original, "digest": "unknown"}]},
            {"nextCheck": {"reason": "Missing reference"}},
            {"evaluatedAt": "2026-02-30T00:00:00Z"}, {"evaluatedAt": "2026-11-29T00:00:00+01:00"},
        ]:
            with self.subTest(change=change):
                self.assertFalse(self.validators["decision"].is_valid(
                    {**self.record, "payload": {**self.payload, **change}}
                ))


if __name__ == "__main__":
    unittest.main()
