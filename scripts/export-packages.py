"""Export four verified plugin trees into a new release directory."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def add_file(archive, name, data):
    entry = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
    entry.create_system = 3
    entry.external_attr = 0o100644 << 16
    archive.writestr(entry, data, compress_type=archive.compression)


def export(target):
    target = target.resolve()
    if target.exists() or target.is_relative_to(ROOT):
        raise ValueError("Choose a new directory outside the source tree")
    for script in ["build-codex", "build-main-packages", "build-context-packages"]:
        subprocess.run(["node", ROOT / "scripts" / (script + ".mjs"), "--check"], check=True)
    target.parent.mkdir(parents=True, exist_ok=True)
    inventory = []
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        stage = Path(temp) / "release"
        stage.mkdir()
        for product in ["epti", "epti-context"]:
            for host in ["claude", "codex"]:
                source = ROOT / "packages" / (product + "-" + host)
                manifest = json.loads((source / ("." + host + "-plugin") / "plugin.json").read_bytes())
                marker = "package-generation.json" if product == "epti" else "context-generation.json"
                generation = (source / marker).read_bytes()
                expected = dict(json.loads(generation)["files"])
                expected[marker] = hashlib.sha256(generation).hexdigest()
                archive = stage / (source.name + "-" + manifest["version"] + ".zip")
                with zipfile.ZipFile(archive, "x") as bundle:
                    for name, digest in sorted(expected.items()):
                        path = source / name
                        if source not in path.resolve().parents or not path.is_file() or path.is_symlink():
                            raise ValueError("Unexpected package entry " + name)
                        data = path.read_bytes()
                        if hashlib.sha256(data).hexdigest() != digest:
                            raise ValueError("Changed package entry " + name)
                        add_file(bundle, name, data)
                with zipfile.ZipFile(archive) as bundle:
                    if bundle.testzip() or set(bundle.namelist()) != set(expected):
                        raise ValueError("Invalid archive")
                inventory.append(dict(file=archive.name, sha256=hashlib.sha256(archive.read_bytes()).hexdigest(),
                                      generationDigest=expected[marker], files=len(expected)))
        catalog = json.loads((ROOT / ".claude-plugin/marketplace.json").read_bytes())
        catalog["name"] = "epti-portable"
        with zipfile.ZipFile(stage / "EPTI-Claude-Windows.zip", "x", zipfile.ZIP_DEFLATED) as portable:
            add_file(portable, ".claude-plugin/marketplace.json", json.dumps(catalog, indent=2) + "\n")
            add_file(portable, "Install-Claude.cmd", (ROOT / "packaging/Install-Claude.cmd").read_bytes().replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))
            for plugin in catalog["plugins"]:
                folder = plugin["source"].removeprefix("./")
                entry, = [item for item in inventory if item["file"].startswith(Path(folder).name + "-")]
                with zipfile.ZipFile(stage / entry["file"]) as plugin_zip:
                    for name in plugin_zip.namelist():
                        add_file(portable, folder + "/" + name, plugin_zip.read(name))
        windows = stage / "EPTI-Claude-Windows.zip"
        with zipfile.ZipFile(windows) as bundle:
            if bundle.testzip():
                raise ValueError("Invalid Windows bundle")
            inventory.append(dict(file=windows.name, sha256=hashlib.sha256(windows.read_bytes()).hexdigest(),
                                  files=len(bundle.namelist())))
        (stage / "inventory.json").write_bytes((json.dumps(inventory, indent=2) + "\n").encode())
        if target.exists():
            raise FileExistsError(target)
        os.rename(stage, target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    export(parser.parse_args().directory)
