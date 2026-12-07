#!/usr/bin/env python3
"""Rebuild the `# Icon:` header of the WeRead scriptlet from a PNG cover.

The Kindle home screen uses the base64 PNG in the scriptlet header as the
"book cover".  This script replaces only that line and leaves the install
logic untouched.

Usage:
    python build_scriptlet.py [--cover cover.png] [--scriptlet 微信读书.sh]
                              [--output 微信读书.sh]

Defaults resolve relative to the repository root, so running it without
arguments regenerates assets/scriptlet/微信读书.sh from the bundled cover.
"""

import argparse
import base64
import sys
from pathlib import Path

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
ICON_PREFIX = "# Icon: data:image/png;base64,"


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    default_cover = root / "assets" / "scriptlet" / "cover.png"
    default_scriptlet = root / "assets" / "scriptlet" / "微信读书.sh"

    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--cover", default=str(default_cover),
                    help="3:4 PNG used as the home-screen cover")
    ap.add_argument("--scriptlet", default=str(default_scriptlet),
                    help="existing scriptlet whose Icon line is replaced")
    ap.add_argument("--output", default=None,
                    help="write result here instead of overwriting --scriptlet")
    args = ap.parse_args()

    cover = Path(args.cover)
    scriptlet = Path(args.scriptlet)

    if not cover.is_file():
        print(f"error: cover not found: {cover}", file=sys.stderr)
        return 1
    data = cover.read_bytes()
    if not data.startswith(PNG_MAGIC):
        print(f"error: cover must be a PNG file: {cover}", file=sys.stderr)
        return 1
    if not scriptlet.is_file():
        print(f"error: scriptlet not found: {scriptlet}", file=sys.stderr)
        return 1

    text = scriptlet.read_bytes().decode("utf-8")
    lines = text.split("\n")
    hits = [i for i, line in enumerate(lines) if line.startswith("# Icon:")]
    if len(hits) != 1:
        print("error: expected exactly one '# Icon:' line in the scriptlet",
              file=sys.stderr)
        return 1

    icon_line = ICON_PREFIX + base64.b64encode(data).decode("ascii")
    lines[hits[0]] = icon_line
    out = Path(args.output) if args.output else scriptlet
    out.write_bytes("\n".join(lines).encode("utf-8"))

    print(f"ok: wrote {out}")
    print(f"    icon line: {len(icon_line)} chars from {cover.name} ({len(data)} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
