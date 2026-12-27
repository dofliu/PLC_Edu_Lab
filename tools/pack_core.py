#!/usr/bin/env python3
"""Bundle pure-Python plc_st core + plc_edu runtime into a single zip for Pyodide."""

from __future__ import annotations

import argparse
import pathlib
import zipfile

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent

# Pure stdlib subset of plc_st (verified zero C/network/subprocess/thread imports).
PLC_ST_SKIP = {
    "web.py",
    "cli.py",
    "llm.py",
    "llm_eval.py",
    "rag.py",
    "embed.py",
    "docreader.py",
    "benchmark.py",
    "spec_draft.py",
    "spec_edit.py",
    "spec_answers.py",
    "spec_assets.py",
    "__main__.py",
}


def pack(plc_st_root: pathlib.Path, out_zip: pathlib.Path) -> tuple[int, int]:
    out_zip.parent.mkdir(parents=True, exist_ok=True)
    src_pkg = plc_st_root / "plc_st"
    edu_pkg = REPO_ROOT / "py_runtime" / "plc_edu"

    count = 0
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for p in sorted(src_pkg.glob("*.py")):
            if p.name in PLC_ST_SKIP:
                continue
            zf.write(p, arcname=f"plc_st/{p.name}")
            count += 1
        for p in sorted(edu_pkg.glob("*.py")):
            zf.write(p, arcname=f"plc_edu/{p.name}")
            count += 1
    return count, out_zip.stat().st_size


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--plc-st-root",
        type=pathlib.Path,
        default=REPO_ROOT.parent / "PLC_ST_Auto",
        help="Path to dofliu/PLC_ST_Auto checkout",
    )
    ap.add_argument(
        "--out",
        type=pathlib.Path,
        default=REPO_ROOT / "frontend" / "public" / "py_runtime" / "plc_edu_runtime.zip",
    )
    args = ap.parse_args()
    count, size = pack(args.plc_st_root, args.out)
    print(f"Packed {count} Python files -> {args.out} ({size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
