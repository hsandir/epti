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
    if file.relative_to(root).as_posix() == "skills/policy/references/runtime.md":
        continue
    dest = target / file.relative_to(root)
    dest.parent.mkdir(parents=True, exist_ok=True)
    skill = file.read_text(encoding="utf-8").replace("/epti:", f"/{name}:")
    skill = skill.replace("For local commands read `references/runtime.md`. With no runtime report advisory evidence and gaps.",
                        "This directory edition reports advisory evidence and gaps.")
    skill = skill.replace("Use the status command in the policy runtime guide. ", "")
    skill = skill.replace("Read the local runtime status. Report its available adapters and limits.",
                         "Report that this directory edition provides advisory skills only.")
    skill = skill.replace("If runtime access is available, use the rule catalog for complete rule units.",
                         "Use the bundled rule index and domain files for complete rule units.")
    dest.write_bytes(skill.encode("utf-8"))
