#!/usr/bin/env python3
"""Reproduce the standalone Context source inventory and check a synthetic CLI report.

Build tool only. Install tiktoken==0.12.0 first. Use --fetch-encodings once
for a cold build cache. Default operation verifies existing local encoder data.
Run --write to refresh the inventory after an intentional skill change.
"""
import argparse
import hashlib
import importlib.metadata
import json
import os
import pathlib
import re
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
VERSION = "0.12.0"
DIGESTS = {
    "o200k_base": "446a9538cb6c348e3516120d7c08b09f57c36495e2acfffe59a5bf8b0cfb1a2d",
    "cl100k_base": "223921b76ee99bde995b7ff738513eef100fb51d18c93597a113bcffe865b2a7",
}


def encoders(fetch):
    import tiktoken
    from tiktoken.load import read_file_cached
    if importlib.metadata.version("tiktoken") != VERSION:
        raise ValueError("Expected tiktoken " + VERSION)
    cache = pathlib.Path(os.environ.get("TIKTOKEN_CACHE_DIR") or pathlib.Path(tempfile.gettempdir()) / "data-gym-cache")
    os.environ["TIKTOKEN_CACHE_DIR"] = str(cache)
    for name, expected in DIGESTS.items():
        url = f"https://openaipublic.blob.core.windows.net/encodings/{name}.tiktoken"
        local = cache / hashlib.sha1(url.encode()).hexdigest()
        if fetch:
            data = read_file_cached(url, expected)
        else:
            data = local.read_bytes()
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(f"Encoder hash mismatch for {name}")
    return {name: tiktoken.get_encoding(name) for name in DIGESTS}


def measure(data, encoding):
    text = data.decode("utf-8")
    counts = {name: len(enc.encode(text, disallowed_special=())) for name, enc in encoding.items()}
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "counts": counts, "refTok": max(counts.values())}


def shipped_skill(host):
    profile = json.loads((ROOT / f"packaging/profiles/context-{host}.json").read_bytes())
    raw = (ROOT / profile["skillSource"]).read_bytes().replace(b"\r\n", b"\n")
    if host == "codex":
        raw = raw.replace(b"../../../runtime/", b"../../runtime/")
    # The two supported Context frontmatters have one plain description line.
    front = re.match(rb"---\r?\n(?:[^\r\n]+\r?\n)+?---\r?\n(?:\r?\n)*", raw)
    if not front:
        raise ValueError(f"Invalid {host} skill frontmatter")
    match = re.search(rb"(?m)^description: ([^\r\n]+)", front[0])
    if not match:
        raise ValueError(f"Missing {host} skill description")
    return {"description": match[1], "body": raw[front.end():]}


def model_fixture(host, encoding):
    with tempfile.TemporaryDirectory(prefix="context-token-fixture-") as tmp:
        folder = pathlib.Path(tmp)
        selected = folder / "selected.jsonl"
        base = {"schema_version": "1", "host": host, "session_id": "synthetic",
                "scope_id": "synthetic-project", "stream_id": "synthetic-stream", "cwd": str(folder)}
        usage = ({"input_tokens": 40, "output_tokens": 2, "cached_input_tokens": 10, "cache_write_input_tokens": 0}
                 if host == "codex" else {"input_tokens": 30, "output_tokens": 2, "cache_read_input_tokens": 10,
                                         "cache_creation_input_tokens": 0})
        events = [
            dict(event_kind="session_opened"), dict(event_kind="compaction_completed", boundary_id="b1", trigger="auto"),
            dict(event_kind="model_request_started", request_id="r1", request_kind="sampling"),
            dict(event_kind="model_request_completed", request_id="r1", request_kind="sampling", usage=usage),
            dict(event_kind="session_closed")
        ]
        selected.write_bytes(b"".join((json.dumps({**base, **e, "source_seq": i}) + "\n").encode()
                                       for i, e in enumerate(events, start=1)))
        env = os.environ.copy()
        for key in ("CODEX_THREAD_ID", "CLAUDE_SESSION_ID", "CLAUDE_PROJECT_DIR"):
            env.pop(key, None)
        command = ["node", str(ROOT / "src/context-watch.mjs"), "report", "--host", host,
                   "--view", "model", "--format", "json", "--transcript", str(selected)]
        raw = subprocess.check_output(command, cwd=folder, env=env, timeout=35)
        page = json.loads(raw)
        summary = next(r["data"] for r in page["records"] if r["kind"] == "summary")
        if page["scope_status"] != "bound" or summary["first_followup_input"]["value"] != 40:
            raise ValueError(f"Fixture lost its measured {host} request")
        return measure(raw, encoding)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch-encodings", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    encoding = encoders(args.fetch_encodings)
    budgets = json.loads((ROOT / "packaging/context-budgets.v1.json").read_bytes())
    hosts = {}
    for host in ("claude", "codex"):
        parts = {part: measure(data, encoding) for part, data in shipped_skill(host).items()}
        hosts[host] = parts
        body = parts["body"]["refTok"]
        report = model_fixture(host, encoding)
        print(f"{host}: description {parts['description']['refTok']} refTok, body {body} refTok, "
              f"normal report {report['counts']} ({report['bytes']} bytes)")
        if body > budgets["context_body"]["hard"]:
            raise ValueError(f"{host} shipped body exceeds the hard token limit")
        if body > budgets["context_body"]["target"]:
            print(f"{host} shipped body exceeds the design target")
        cap = budgets["normal_model_report"]
        if report["refTok"] > cap["target"] or report["bytes"] > cap["max_bytes"]:
            raise ValueError(f"{host} normal model report exceeds its fixture budget")
    inventory = {"version": "1", "tokenizer": {"name": "tiktoken", "version": VERSION,
                 "encodings": DIGESTS}, "hosts": hosts}
    path = ROOT / "packaging/context-tokens.v1.json"
    result = (json.dumps(inventory, indent=2) + "\n").encode()
    if args.write:
        path.write_bytes(result)
    elif path.read_bytes() != result:
        raise ValueError("Stale source inventory; rebuild with --write")


if __name__ == "__main__":
    main()
