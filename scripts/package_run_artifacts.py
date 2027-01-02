#!/usr/bin/env python3
"""Package benchmark run evidence for downloadable release assets.

The default bundle contains run metadata and raw evidence, but not app source.
Pass --include-app to make a self-contained bundle. Generated dependencies,
build output, symlinks, and likely secret files are never packaged.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import sys
import tarfile
from pathlib import Path, PurePosixPath
from typing import Iterable

SCHEMA_VERSION = 1
DEFAULT_ENTRIES = (
    "meta.json",
    "models.sanitized.json",
    "git-log.txt",
    "history.bundle",
    "sessions",
    "milestones",
    "eval",
)
GENERATED_DIRS = {
    ".git",
    ".svelte-kit",
    ".tmp",
    "__pycache__",
    "build",
    "node_modules",
    "playwright-report",
    "test-results",
}
SENSITIVE_NAMES = {
    ".git-credentials",
    "credentials",
    "id_ed25519",
    "id_rsa",
    "models.json",
    "vast-suite.json",
}
SENSITIVE_SUFFIXES = (".pem", ".key", ".p12", ".pfx")


def parse_args(argv: Iterable[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--run",
        action="append",
        required=True,
        type=Path,
        help="Run directory to package; repeat for multiple runs",
    )
    parser.add_argument(
        "--output-dir",
        required=True,
        type=Path,
        help="Directory for archives, checksums, and manifest",
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        help="Manifest path (default: OUTPUT_DIR/manifest.json)",
    )
    parser.add_argument(
        "--include-app",
        action="store_true",
        help="Include app source in addition to raw evidence",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Replace existing output files",
    )
    return parser.parse_args(argv)


def is_sensitive(name: str) -> bool:
    """Reject likely credentials while allowing documented examples."""
    lower = name.lower()
    if lower in {".env.example", "models.example.json", "vast-suite.example.json"}:
        return False
    if lower == ".env" or lower.startswith(".env."):
        return True
    if lower in SENSITIVE_NAMES or lower.endswith(".models.json"):
        return True
    return lower.endswith(SENSITIVE_SUFFIXES)


def source_label(path: Path) -> str:
    try:
        return path.resolve().relative_to(Path.cwd().resolve()).as_posix()
    except ValueError:
        return str(path)


def collect_files(run: Path, include_app: bool) -> list[tuple[Path, PurePosixPath]]:
    if not run.is_dir():
        raise ValueError(f"run directory does not exist: {run}")
    if not (run / "meta.json").is_file():
        raise ValueError(f"run directory has no meta.json: {run}")

    entries = list(DEFAULT_ENTRIES)
    if include_app:
        entries.append("app")
    collected: dict[PurePosixPath, Path] = {}

    def add_file(path: Path, relative: PurePosixPath) -> None:
        if path.is_symlink():
            raise ValueError(f"refusing to package symlink: {path}")
        if is_sensitive(path.name):
            raise ValueError(f"refusing to package likely secret file: {path}")
        if not path.is_file():
            raise ValueError(f"not a regular file: {path}")
        collected[relative] = path

    for entry in entries:
        path = run / entry
        if not path.exists() and not path.is_symlink():
            continue
        relative = PurePosixPath(entry)
        if path.is_symlink():
            raise ValueError(f"refusing to package symlink: {path}")
        if path.is_file():
            add_file(path, relative)
            continue
        if not path.is_dir():
            raise ValueError(f"unsupported run entry: {path}")
        for current, dirs, files in os.walk(path, followlinks=False):
            current_path = Path(current)
            dirs[:] = sorted(d for d in dirs if d not in GENERATED_DIRS)
            for name in sorted(files):
                file_path = current_path / name
                file_relative = relative / file_path.relative_to(path)
                add_file(file_path, PurePosixPath(file_relative))

    return [
        (path, relative)
        for relative, path in sorted(collected.items(), key=lambda item: item[0].as_posix())
    ]


def asset_name(run: Path) -> str:
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", run.name).strip("-.")
    if not name:
        raise ValueError(f"cannot derive a safe asset name from: {run}")
    return f"{name}-evidence.tar.gz"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_archive(run: Path, files: list[tuple[Path, PurePosixPath]], output: Path) -> None:
    """Write a reproducible tar.gz with normalized ownership and timestamps."""
    with output.open("wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode="w", format=tarfile.PAX_FORMAT) as archive:
                for path, relative in files:
                    arcname = PurePosixPath(run.name) / relative
                    info = archive.gettarinfo(str(path), arcname=arcname.as_posix())
                    info.uid = 0
                    info.gid = 0
                    info.uname = ""
                    info.gname = ""
                    info.mtime = 0
                    info.mode = 0o755 if path.stat().st_mode & 0o111 else 0o644
                    with path.open("rb") as handle:
                        archive.addfile(info, handle)


def package_runs(args: argparse.Namespace) -> dict:
    output_dir = args.output_dir.resolve()
    manifest_path = (args.manifest or args.output_dir / "manifest.json").resolve()
    runs = [run.resolve() for run in args.run]
    if len({run.name for run in runs}) != len(runs):
        raise ValueError("run directory names must be unique")
    if any(output_dir == run or run in output_dir.parents for run in runs):
        raise ValueError("output directory must not be inside a run directory")

    entries = []
    planned_outputs = [manifest_path]
    for run in runs:
        name = asset_name(run)
        archive = output_dir / name
        planned_outputs.extend([archive, output_dir / f"{name}.sha256"])
    if not args.force:
        existing = [path for path in planned_outputs if path.exists()]
        if existing:
            raise ValueError(f"refusing to overwrite existing output: {existing[0]}")
    output_dir.mkdir(parents=True, exist_ok=True)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)

    for run in runs:
        files = collect_files(run, args.include_app)
        if not files:
            raise ValueError(f"no packageable files found in: {run}")
        name = asset_name(run)
        archive = output_dir / name
        write_archive(run, files, archive)
        checksum = sha256_file(archive)
        checksum_path = output_dir / f"{name}.sha256"
        checksum_path.write_text(f"{checksum}  {name}\n", encoding="utf-8")
        entries.append(
            {
                "run": run.name,
                "source": source_label(run),
                "archive": name,
                "archiveBytes": archive.stat().st_size,
                "sha256": checksum,
                "fileCount": len(files),
                "uncompressedBytes": sum(path.stat().st_size for path, _ in files),
                "includesApp": args.include_app,
            }
        )
        print(f"{run.name}: {name} ({len(files)} files, {checksum})")

    manifest = {"schemaVersion": SCHEMA_VERSION, "assets": entries}
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"manifest: {manifest_path}")
    return manifest


def main(argv: Iterable[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        package_runs(args)
    except (OSError, ValueError, tarfile.TarError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
