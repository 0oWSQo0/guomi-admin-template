#!/usr/bin/env python3
"""生成确定性的 CycloneDX SBOM（同一依赖树输出字节一致）。

用法: python3 deploy/gen-sbom.py [version]
输出: docs/sbom-V<version>.json
"""
import datetime
import json
import os
import subprocess
import sys
import uuid

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FIXED_TIME = "2026-12-16T00:00:00Z"
FIXED_NAMESPACE = uuid.UUID("6f9619ff-8b86-d011-b42d-00c04fc964ff")


def version() -> str:
    if len(sys.argv) > 1:
        return sys.argv[1]
    out = subprocess.check_output(["go", "run", "./cmd/server", "version"], cwd=os.path.join(REPO, "backend"))
    return out.decode().split()[1]


def go_mods():
    out = subprocess.check_output(["go", "list", "-m", "-json", "all"], cwd=os.path.join(REPO, "backend"))
    raw = out.decode()
    dec = json.JSONDecoder()
    i, mods = 0, []
    while i < len(raw):
        while i < len(raw) and raw[i].isspace():
            i += 1
        if i >= len(raw):
            break
        obj, i = dec.raw_decode(raw, i)
        mods.append(obj)
    return [m for m in mods if m.get("Main") is not True and m.get("Version")]


def npm_deps():
    with open(os.path.join(REPO, "frontend", "package-lock.json")) as fh:
        lock = json.load(fh)
    deps = []
    for path, pkg in lock.get("packages", {}).items():
        if not path or "version" not in pkg:
            continue
        name = path.split("node_modules/")[-1]
        if not name:
            continue
        deps.append({"name": name, "version": pkg["version"],
                     "scope": "optional" if pkg.get("dev") else "required"})
    return deps


def main():
    ver = version()
    components = []
    for m in go_mods():
        p, v = m["Path"], m["Version"]
        components.append({"type": "library", "bom-ref": f"pkg:golang/{p}@{v}",
                           "name": p, "version": v, "purl": f"pkg:golang/{p}@{v}"})
    for d in npm_deps():
        p, v = d["name"], d["version"]
        components.append({"type": "library", "bom-ref": f"pkg:npm/{p}@{v}",
                           "name": p, "version": v, "purl": f"pkg:npm/{p}@{v}",
                           "scope": d["scope"]})
    components.sort(key=lambda c: c["bom-ref"])
    serial = uuid.uuid5(FIXED_NAMESPACE, f"guomi-admin-template@{ver}")
    bom = {
        "bomFormat": "CycloneDX", "specVersion": "1.5",
        "serialNumber": f"urn:uuid:{serial}", "version": 1,
        "metadata": {
            "timestamp": FIXED_TIME,
            "component": {"type": "application",
                          "bom-ref": f"pkg:generic/guomi-admin-template@{ver}",
                          "name": "guomi-admin-template", "version": ver,
                          "description": "国密合规后台管理系统模板"},
        },
        "components": components,
    }
    path = os.path.join(REPO, "docs", f"sbom-V{ver}.json")
    with open(path, "w") as fh:
        json.dump(bom, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    print(f"SBOM: {path} ({len(components)} components)")


if __name__ == "__main__":
    main()
