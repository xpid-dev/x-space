#!/usr/bin/env python3
"""Run the x-space benchmark against a local OpenAI-compatible model server.

This is a reusable, zero-cost alternative to the Vast.ai runner for validating
the full harness end to end on a LAN/local model endpoint:

  1. Load local model settings from flags, environment, or `.env.local`.
  2. Generate a uniform-budget Pi `models.json` (or use --models).
  3. Preflight the endpoint from the host and from inside the benchmark image.
  4. Run scripts/run-bench.sh with the immutable image for the current commit.

No host secrets are written into the generated model config: API keys use the
`${MODEL_API_KEY}` reference and are forwarded to run-bench by environment.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CONTEXT_WINDOW = 262144
DEFAULT_MAX_TOKENS = 32768
DEFAULT_PREFLIGHT_TIMEOUT = 60.0
DEFAULT_THINKING_LEVEL_MAP = {
    "off": "off",
    "minimal": None,
    "low": "low",
    "medium": None,
    "high": "high",
    "xhigh": "xhigh",
}
DEFAULT_SAMPLING_PARAMS = {
    "temperature": 1.0,
    "top_p": 0.95,
    "top_k": 20,
    "min_p": 0.0,
    "presence_penalty": 0.0,
    "repetition_penalty": 1.0,
}
DEFAULT_COMPAT = {
    "supportsStore": False,
    "supportsDeveloperRole": False,
    "supportsReasoningEffort": True,
    "thinkingFormat": "openai",
    "supportsUsageInStreaming": True,
    "maxTokensField": "max_tokens",
    "supportsStrictMode": False,
}
DEFAULT_COST = {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0}


class LocalE2EError(Exception):
    """User-facing setup or preflight failure."""


def parse_env_file(path: Path) -> dict[str, str]:
    """Parse simple KEY=VALUE lines from a local env file."""
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export ") :].strip()
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if key:
            values[key] = value
    return values


def load_local_env(repo_root: Path) -> dict[str, str]:
    merged: dict[str, str] = {}
    for name in (".env", ".env.local"):
        merged.update(parse_env_file(repo_root / name))
    # Process environment overrides files.
    merged.update(os.environ)
    return merged


def normalize_base_url(raw: str) -> str:
    url = raw.strip().rstrip("/")
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise LocalE2EError(f"Invalid model base URL: {raw!r} (expected http(s)://host:port[/v1])")
    if parsed.path in ("", "/"):
        url = f"{url}/v1"
    return url


def slugify_model_id(model_id: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", model_id.lower()).strip("-")
    return slug or "model"


def build_models_config(
    *,
    provider: str,
    base_url: str,
    model_id: str,
    model_name: str,
    context_window: int,
    max_tokens: int,
) -> dict[str, Any]:
    return {
        "$schema": "https://pi.dev/schemas/models.schema.json",
        "providers": {
            provider: {
                "baseUrl": base_url,
                "api": "openai-completions",
                "apiKey": "${MODEL_API_KEY}",
                "authHeader": True,
                "compat": dict(DEFAULT_COMPAT),
                "models": [
                    {
                        "id": model_id,
                        "name": model_name,
                        "reasoning": True,
                        "thinkingLevelMap": dict(DEFAULT_THINKING_LEVEL_MAP),
                        "input": ["text", "image"],
                        "contextWindow": context_window,
                        "maxTokens": max_tokens,
                        "cost": dict(DEFAULT_COST),
                        "samplingParams": dict(DEFAULT_SAMPLING_PARAMS),
                    }
                ],
            }
        },
    }


def _request_json(
    url: str,
    *,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
    api_key: str,
    timeout: float,
) -> Any:
    data = None
    headers = {"Accept": "application/json", "Authorization": f"Bearer {api_key}"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:500]
        raise LocalE2EError(f"{method} {url} returned HTTP {exc.code}: {detail}") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise LocalE2EError(f"Could not reach {url}: {exc}") from exc
    try:
        return json.loads(body)
    except json.JSONDecodeError as exc:
        raise LocalE2EError(f"{method} {url} returned non-JSON response: {body[:300]}") from exc


def preflight_host(
    *,
    base_url: str,
    model_id: str,
    context_window: int,
    api_key: str,
    timeout: float,
) -> dict[str, Any]:
    models = _request_json(f"{base_url}/models", api_key=api_key, timeout=timeout)
    entries = models.get("data") if isinstance(models, dict) else None
    if not isinstance(entries, list):
        raise LocalE2EError(f"GET {base_url}/models did not return an OpenAI-compatible data list")
    found = next((m for m in entries if isinstance(m, dict) and m.get("id") == model_id), None)
    if found is None:
        ids = ", ".join(str(m.get("id")) for m in entries if isinstance(m, dict))
        raise LocalE2EError(f"Model id {model_id!r} not found at {base_url}/models. Available: {ids}")

    max_model_len = found.get("max_model_len")
    if isinstance(max_model_len, (int, float)) and context_window > int(max_model_len):
        raise LocalE2EError(
            f"LOCAL_MODEL_CONTEXT_WINDOW={context_window} exceeds the server's "
            f"max_model_len={int(max_model_len)} for {model_id}"
        )

    chat = _request_json(
        f"{base_url}/chat/completions",
        method="POST",
        payload={
            "model": model_id,
            "messages": [{"role": "user", "content": "Reply with just: ok"}],
            "max_tokens": 16,
            "temperature": 0,
            "stream": False,
        },
        api_key=api_key,
        timeout=timeout,
    )
    choices = chat.get("choices") if isinstance(chat, dict) else None
    if not isinstance(choices, list) or not choices:
        raise LocalE2EError(f"POST {base_url}/chat/completions returned no choices")
    return found


def detect_runtime(preferred: str | None) -> str:
    if preferred and preferred != "auto":
        if preferred not in ("podman", "docker", "container"):
            raise LocalE2EError(f"Unsupported runtime {preferred!r} (use auto, podman, docker, or container)")
        if not shutil.which(preferred):
            raise LocalE2EError(f"Container runtime {preferred!r} is not on PATH")
        return preferred
    for candidate in ("podman", "docker", "container"):
        if shutil.which(candidate):
            return candidate
    raise LocalE2EError("No container runtime found (expected podman, docker, or Apple container)")


def ensure_image(runtime: str, image: str) -> None:
    inspect = subprocess.run(
        [runtime, "image", "inspect", image],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    if inspect.returncode == 0:
        return
    print(f"[local-e2e] Pulling {image} ...", flush=True)
    pull = subprocess.run([runtime, "pull", image], check=False)
    if pull.returncode != 0:
        raise LocalE2EError(f"Failed to pull benchmark image {image}")


CONTAINER_PREFLIGHT_JS = r"""
const base = process.env.PREFLIGHT_BASE_URL;
const model = process.env.PREFLIGHT_MODEL_ID;
const timeoutMs = Number(process.env.PREFLIGHT_TIMEOUT || "60") * 1000;
const key = process.env.MODEL_API_KEY || "local";
const headers = { "Content-Type": "application/json", Authorization: `Bearer ${key}` };
const request = async (path, init = {}) => {
  const res = await fetch(base + path, { ...init, headers, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${path} HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);
  return res;
};
const models = await (await request("/models")).json();
if (!Array.isArray(models.data) || !models.data.some((m) => m.id === model)) {
  throw new Error(`model ${model} not found; available: ${(models.data || []).map((m) => m.id).join(", ")}`);
}
const chat = await request("/chat/completions", {
  method: "POST",
  body: JSON.stringify({
    model,
    messages: [{ role: "user", content: "Reply with just: ok" }],
    max_tokens: 16,
    temperature: 0,
    stream: false,
  }),
});
const body = await chat.json();
if (!Array.isArray(body.choices) || body.choices.length === 0) {
  throw new Error("chat completion returned no choices");
}
console.log(`container preflight ok: ${model}`);
"""


def preflight_container(
    *,
    runtime: str,
    image: str,
    base_url: str,
    model_id: str,
    api_key: str,
    timeout: float,
) -> None:
    ensure_image(runtime, image)
    cmd = [runtime, "run", "--rm"]
    if runtime in ("podman", "docker"):
        cmd.append("--network=host")
    if api_key:
        # Pass by reference so the secret never appears in argv.
        cmd.extend(["-e", "MODEL_API_KEY"])
    cmd.extend(
        [
            "-e",
            f"PREFLIGHT_BASE_URL={base_url}",
            "-e",
            f"PREFLIGHT_MODEL_ID={model_id}",
            "-e",
            f"PREFLIGHT_TIMEOUT={timeout}",
            image,
            "node",
            "--input-type=module",
            "-e",
            CONTAINER_PREFLIGHT_JS,
        ]
    )
    env = os.environ.copy()
    if api_key:
        env["MODEL_API_KEY"] = api_key
    proc = subprocess.run(cmd, env=env, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()
        raise LocalE2EError(
            "Benchmark container could not reach or validate the local model endpoint"
            + (f": {detail[-1000:]}" if detail else "")
        )


def read_models_config(path: Path) -> tuple[str, str, str, int, int]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise LocalE2EError(f"Could not read models config {path}: {exc}") from exc
    providers = data.get("providers") if isinstance(data, dict) else None
    if not isinstance(providers, dict) or len(providers) != 1:
        raise LocalE2EError("--models must define exactly one provider for local preflight")
    provider_name, provider = next(iter(providers.items()))
    models = provider.get("models") if isinstance(provider, dict) else None
    if not isinstance(models, list) or len(models) != 1:
        raise LocalE2EError("--models must define exactly one model for local preflight")
    model = models[0]
    base_url = normalize_base_url(str(provider.get("baseUrl") or ""))
    model_id = str(model.get("id") or "")
    if not model_id:
        raise LocalE2EError("--models model entry is missing id")
    return (
        provider_name,
        base_url,
        model_id,
        int(model.get("contextWindow") or DEFAULT_CONTEXT_WINDOW),
        int(model.get("maxTokens") or DEFAULT_MAX_TOKENS),
    )


def resolve_image(repo_root: Path, image_override: str | None, env: dict[str, str]) -> str:
    if image_override:
        return image_override
    if env.get("BENCH_IMAGE"):
        return env["BENCH_IMAGE"]
    version = "v4"
    version_file = repo_root / "BENCH_VERSION"
    if version_file.is_file():
        version = version_file.read_text(encoding="utf-8").strip() or version
    head = subprocess.check_output(
        ["git", "-C", str(repo_root), "rev-parse", "--short=7", "HEAD"],
        text=True,
    ).strip()
    return f"ghcr.io/xpid-dev/x-space:{version}-{head}"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Run the x-space benchmark against a local OpenAI-compatible model endpoint.",
        epilog=(
            "Settings are read from flags, environment, and .env.local (see .env.example). "
            "Unrecognized options are forwarded to scripts/run-bench.sh."
        ),
    )
    parser.add_argument("--base-url", help="OpenAI-compatible endpoint root (e.g. http://host:8003/v1)")
    parser.add_argument("--model-id", help="Exact model id served by the endpoint")
    parser.add_argument("--model-name", help="Display name recorded in models.json")
    parser.add_argument("--models", help="Use an existing single-model Pi models.json")
    parser.add_argument("--name", help="Benchmark run slug (default: local-<model-id>)")
    parser.add_argument("--run-dir", help="Explicit benchmark run directory")
    parser.add_argument("--image", help="Benchmark container image (default: immutable HEAD tag)")
    parser.add_argument("--runtime", help="Container runtime: auto|podman|docker|container")
    parser.add_argument("--strict", action="store_true", default=True, help="Require image revision == HEAD (default)")
    parser.add_argument("--no-strict", dest="strict", action="store_false", help="Disable run-bench --strict")
    parser.add_argument("--check", action="store_true", help="Run preflight checks only, then exit")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args, extra = parser.parse_known_args(argv)
    if extra and extra[0] == "--":
        extra = extra[1:]

    env = load_local_env(REPO_ROOT)
    temp_dir: str | None = None
    try:
        if args.models:
            models_path = Path(args.models).expanduser().resolve()
            if not models_path.is_file():
                raise LocalE2EError(f"Models file not found: {models_path}")
            provider, base_url, model_id, context_window, max_tokens = read_models_config(models_path)
        else:
            base_url = normalize_base_url(
                str(args.base_url or env.get("LOCAL_MODEL_BASE_URL") or "")
            )
            model_id = str(args.model_id or env.get("LOCAL_MODEL_ID") or "")
            if not model_id:
                raise LocalE2EError(
                    "Set LOCAL_MODEL_BASE_URL and LOCAL_MODEL_ID in .env.local, "
                    "or pass --base-url and --model-id"
                )
            provider = env.get("LOCAL_MODEL_PROVIDER", "local")
            model_name = args.model_name or env.get("LOCAL_MODEL_NAME") or model_id
            context_window = int(env.get("LOCAL_MODEL_CONTEXT_WINDOW", str(DEFAULT_CONTEXT_WINDOW)))
            max_tokens = int(env.get("LOCAL_MODEL_MAX_TOKENS", str(DEFAULT_MAX_TOKENS)))
            config = build_models_config(
                provider=provider,
                base_url=base_url,
                model_id=model_id,
                model_name=model_name,
                context_window=context_window,
                max_tokens=max_tokens,
            )
            temp_dir = tempfile.mkdtemp(prefix="xspace-local-e2e-")
            models_path = Path(temp_dir) / "models.json"
            models_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
            models_path.chmod(0o600)

        api_key = env.get("LOCAL_MODEL_API_KEY") or ""
        timeout = float(env.get("LOCAL_MODEL_PREFLIGHT_TIMEOUT", str(DEFAULT_PREFLIGHT_TIMEOUT)))
        effective_key = api_key or env.get("MODEL_API_KEY") or "local"

        found = preflight_host(
            base_url=base_url,
            model_id=model_id,
            context_window=context_window,
            api_key=effective_key,
            timeout=timeout,
        )
        max_len = found.get("max_model_len")
        print(
            f"[local-e2e] Host preflight ok: model={model_id} baseUrl={base_url} "
            f"contextWindow={context_window}"
            + (f" (server max {int(max_len)})" if isinstance(max_len, (int, float)) else ""),
            flush=True,
        )

        runtime = detect_runtime(args.runtime or env.get("BENCH_RUNTIME"))
        image = resolve_image(REPO_ROOT, args.image, env)
        preflight_container(
            runtime=runtime,
            image=image,
            base_url=base_url,
            model_id=model_id,
            api_key=effective_key,
            timeout=timeout,
        )
        print(f"[local-e2e] Container preflight ok: runtime={runtime} image={image}", flush=True)

        if args.check:
            print(
                f"[local-e2e] Check passed for provider={provider} model={model_id} "
                f"contextWindow={context_window} maxTokens={max_tokens}",
                flush=True,
            )
            return 0

        run_name = args.name
        if not run_name and not args.run_dir:
            run_name = env.get("LOCAL_RUN_NAME") or f"local-{slugify_model_id(model_id)}"

        cmd = [
            str(REPO_ROOT / "scripts" / "run-bench.sh"),
            "--models",
            str(models_path),
            "--image",
            image,
            "--runtime",
            runtime,
        ]
        if args.run_dir:
            cmd.extend(["--run-dir", args.run_dir])
        else:
            cmd.extend(["--name", run_name])
        if args.strict:
            cmd.append("--strict")
        cmd.extend(extra)

        child_env = os.environ.copy()
        if effective_key != "local" or api_key:
            child_env["MODEL_API_KEY"] = effective_key
        print(f"[local-e2e] Running: {shlex.join(cmd)}", flush=True)
        return subprocess.call(cmd, env=child_env)
    except LocalE2EError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    finally:
        if temp_dir:
            shutil.rmtree(temp_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
