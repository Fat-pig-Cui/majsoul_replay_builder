#!/usr/bin/env python3
"""Fail when the public Git tree contains local, private, or binary material."""

from __future__ import annotations

import json
import re
import subprocess
import unicodedata
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
MAX_PUBLIC_FILE_BYTES = 2 * 1024 * 1024
FIXED_PATH_NAMES = {Path("AGENTS.md"), Path("tools/package-lock.json")}
CONVENTIONAL_FILE_NAMES = {"README.md", "LICENSE", "NOTICE", "CONTRIBUTING.md", "SECURITY.md", "THIRD_PARTY_NOTICES.md"}
PUBLIC_PATH_COMPONENT = re.compile(r"[a-z0-9_.]+")
HISTORICAL_PRODUCT_READMES = {
    "products/4P/其他牌谱/汪汪录名场面复刻/README.md",
    "products/4P/其他牌谱/第五届火龙果杯决赛/README.md",
    "products/4P/十八倍铳满_一个真实存在的测试对局/README.md",
    "products/4P/影视作品名场面还原/MLeague/README.md",
    "products/根据可见手牌和牌河生成雀魂牌谱/第五届火龙果杯部分对局/README.md",
}
# 真实牌谱白名单: 上游目录原样保留的真实牌谱脚本、说明和抄录 JSON，
# 不适用中文路径、真实牌谱 UUID 与隐私标记检查。
REAL_REPLAY_WHITELIST = {
    "products/4P/其他牌谱/汪汪录名场面复刻/README.md",
    "products/4P/其他牌谱/汪汪录名场面复刻/三十番报菜名.js",
    "products/4P/其他牌谱/汪汪录名场面复刻/三家立直.js",
    "products/4P/其他牌谱/汪汪录名场面复刻/仓颉造字.js",
    "products/4P/其他牌谱/汪汪录名场面复刻/四连岭上.js",
    "products/4P/其他牌谱/汪汪录名场面复刻/振双立一摸.js",
    "products/4P/其他牌谱/汪汪录名场面复刻/无役岭上累满.js",
    "products/4P/其他牌谱/第五届火龙果杯决赛/README.md",
    "products/4P/其他牌谱/第五届火龙果杯决赛/1_第一场.js",
    "products/4P/其他牌谱/第五届火龙果杯决赛/2_第二场.js",
    "products/4P/其他牌谱/第五届火龙果杯决赛/3_第三场.js",
    "products/4P/其他牌谱/第五届火龙果杯决赛/4_第四场.js",
    "products/4P/十八倍铳满_一个真实存在的测试对局/README.md",
    "products/4P/十八倍铳满_一个真实存在的测试对局/paipu.js",
    "products/4P/十八倍铳满_一个真实存在的测试对局/paipu_200610-50aa82d2-577d-4ac3-b0d9-838f1a1d9ac3.json",
}
FORBIDDEN_SUFFIXES = {
    ".majset", ".recorddata", ".head", ".gz", ".wasm", ".data",
    ".bundle", ".dll", ".dylib", ".so", ".exe", ".png", ".jpg",
    ".jpeg", ".ico", ".icns", ".ttf", ".otf", ".wav", ".mp3",
    ".ogg", ".mp4",
}
FORBIDDEN_PARTS = {
    ".claude", ".local", "node_modules", ".python-deps",
    "generated", "runtime-cache-backups", "runtime-fixture",
    "validation-fixture", "asset-overrides", "research-input",
    "assetbundles", "database", "Build",
}
TEXT_PATTERNS = {
    "macOS user path": re.compile(r"/Users/[^/\s]+/"),
    "Linux user path": re.compile(r"/home/[^/\s]+/"),
    "drive-qualified user path": re.compile(r"[A-Za-z]:\\\\Users\\\\[^\\\s]+"),
    "external sibling checkout": re.compile(
        r"(?:\.\./)+majsoul-replay-editor(?:/|\\b)"
    ),
    "private account marker": re.compile(r"(?:qq\.com|Fat_pig)", re.IGNORECASE),
    "private key": re.compile(
        r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"
    ),
    "GitHub token": re.compile(
        r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b"
    ),
    "AWS access key": re.compile(r"\bAKIA[A-Z0-9]{16}\b"),
    "real replay uuid": re.compile(
        r"\b\d{6}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b"
    ),
}
SOURCE_SECRET_PATTERN = re.compile(
    r"base64\.b64decode\(\s*[\"'][A-Za-z0-9+/=]{16,}[\"']"
)


def public_files() -> list[Path]:
    result = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
        cwd=ROOT,
        check=True,
        stdout=subprocess.PIPE,
    )
    return sorted({ROOT / value.decode() for value in result.stdout.split(b"\0")
                   if value and ((ROOT / value.decode()).exists()
                                 or (ROOT / value.decode()).is_symlink())})


def main() -> None:
    errors: list[str] = []
    files = public_files()
    manifest = json.loads((ROOT / "products/manifest.json").read_text(encoding="utf-8"))
    product_sources = {
        unicodedata.normalize("NFC", f"products/{name}")
        for name, entry in manifest["scenarios"].items()
        if entry.get("source") == f"products/{name}"
        and name.endswith(".js")
        and all(part and not part.startswith(".") for part in name.split("/"))
        and name.isprintable()
        and "\\" not in name
    }
    product_readmes = {
        (parent / "README.md").as_posix()
        for name in product_sources
        for parent in Path(name).parents
        if parent.parts[:1] == ("products",)
    }
    upstream_paths = product_sources | product_readmes | HISTORICAL_PRODUCT_READMES | REAL_REPLAY_WHITELIST
    for path in files:
        relative = path.relative_to(ROOT)
        preserves_upstream_name = unicodedata.normalize("NFC", relative.as_posix()) in upstream_paths
        name_parts = relative.parts[:-1] if relative.name in CONVENTIONAL_FILE_NAMES else relative.parts
        if (relative not in FIXED_PATH_NAMES and not preserves_upstream_name
                and any(not PUBLIC_PATH_COMPONENT.fullmatch(part) for part in name_parts)):
            errors.append(f"public path must use lowercase and underscores: {relative}")
            continue
        if path.is_symlink():
            errors.append(f"public symlink is not allowed: {relative}")
            continue
        if relative.suffix.lower() in FORBIDDEN_SUFFIXES:
            errors.append(f"forbidden binary extension: {relative}")
            continue
        if (FORBIDDEN_PARTS.intersection(relative.parts)
                or any(re.match(r"original-\d", part) for part in relative.parts[:-1])):
            errors.append(f"forbidden local/generated path: {relative}")
            continue

        payload = path.read_bytes()
        if len(payload) > MAX_PUBLIC_FILE_BYTES:
            errors.append(f"public file exceeds 2 MiB: {relative}")
            continue
        if b"\0" in payload:
            errors.append(f"NUL byte detected: {relative}")
            continue
        try:
            text = payload.decode("utf-8")
        except UnicodeDecodeError:
            errors.append(f"not UTF-8 text: {relative}")
            continue

        # The checker contains the privacy signatures it enforces, so applying
        # those signatures to this source file would only detect their regexes.
        if (relative != Path("scripts/check_public_tree.py")
                and relative.as_posix() not in REAL_REPLAY_WHITELIST):
            for label, pattern in TEXT_PATTERNS.items():
                if pattern.search(text):
                    errors.append(f"{label}: {relative}")
        if relative.suffix.lower() in {".py", ".js", ".sh"}:
            if SOURCE_SECRET_PATTERN.search(text):
                errors.append(f"embedded base64 key material: {relative}")
        if relative.name.startswith(".env"):
            for line in text.splitlines():
                stripped = line.strip()
                if not stripped or stripped.startswith("#") or "=" not in stripped:
                    continue
                name, value = stripped.split("=", 1)
                if name.strip() and value.strip():
                    errors.append(f"populated environment value: {relative}")
                    break

    required = {
        Path("LICENSE"),
        Path("src/LICENSE"), Path("src/NOTICE"),
        Path("products/LICENSE"), Path("products/NOTICE"), Path("products/manifest.json"),
    }
    available = {path.relative_to(ROOT) for path in files}
    for path in sorted(required - available):
        errors.append(f"required public file missing: {path}")

    if errors:
        raise SystemExit("public tree check failed:\n- " + "\n- ".join(errors))
    print(f"PASS public tree: {len(files)} UTF-8 text files")


if __name__ == "__main__":
    main()
