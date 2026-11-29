"""Export the Claude directory plugin into a new directory."""
import json
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
if len(sys.argv) != 2:
    sys.exit("Usage: python scripts/export-claude-directory.py NEW_DIRECTORY")

target = Path(sys.argv[1]).resolve()
name = "epti-engineering-review"
source = root / ".claude-plugin" / "plugin.json"
manifest = json.loads(source.read_bytes())
manifest.update(
    name=name,
    displayName="Enterprise Phase Transition Inspection",
    repository="https://github.com/hsandir/epti-engineering-review",
    documentationUrl="https://github.com/hsandir/epti-engineering-review#readme",
    privacyPolicyUrl="https://github.com/hsandir/epti/blob/v2/PRIVACY.md",
)
del manifest["engines"]
for setting in manifest["userConfig"].values():
    setting.pop("options", None)

target.mkdir()
metadata = target / ".claude-plugin"
metadata.mkdir()
(metadata / "plugin.json").write_bytes((json.dumps(manifest, indent=2) + "\n").encode())
catalog = {
    "name": "epti-directory",
    "owner": manifest["author"],
    "metadata": {"description": manifest["description"]},
    "plugins": [{"name": name, "source": "./", "description": manifest["description"]}],
}
(metadata / "marketplace.json").write_bytes((json.dumps(catalog, indent=2) + "\n").encode())
shutil.copyfile(source.with_name("icon.png"), metadata / "icon.png")
shutil.copyfile(root / "LICENSE", target / "LICENSE")
shutil.copyfile(root / "packaging/claude-directory/README.md", target / "README.md")
for file in (root / "skills").rglob("*.md"):
    dest = target / file.relative_to(root)
    dest.parent.mkdir(parents=True, exist_ok=True)
    skill = file.read_text(encoding="utf-8").replace("/epti:", f"/{name}:")
    dest.write_bytes(skill.encode("utf-8"))
