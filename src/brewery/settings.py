"""Environment + SSM. Secrets/IDs live in SSM under SSM_PREFIX (default /brewery-app) — never in code or logs."""

from __future__ import annotations

import functools
import os
from datetime import UTC, datetime

import boto3

SSM_PREFIX = os.environ.get("SSM_PREFIX", "/brewery-app")
REGION = os.environ.get("AWS_REGION", "us-east-1")

# Bedrock models (inference profiles). Sonnet 5.5 isn't enabled in this account; 4.6 is.
MODELS = {
    "matcher": os.environ.get("MATCHER_MODEL", "us.anthropic.claude-sonnet-4-6"),
    # Reading two official member lists is extraction, not judgment — Haiku is plenty and has its own quota.
    "catalog": os.environ.get("CATALOG_MODEL", "us.anthropic.claude-haiku-4-5-20251001-v1:0"),
}


def now() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def today() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%d")


@functools.cache
def _ssm():
    return boto3.client("ssm", region_name=REGION)


@functools.lru_cache(maxsize=32)
def param(name: str, default: str | None = None) -> str | None:
    """Read <SSM_PREFIX>/<name> (decrypted). Cached for the life of the process."""
    try:
        return _ssm().get_parameter(Name=f"{SSM_PREFIX}/{name}", WithDecryption=True)["Parameter"]["Value"].strip()
    except _ssm().exceptions.ParameterNotFound:
        return default


def admin_emails() -> set[str]:
    raw = param("web/admin_emails", "") or ""
    return {e.strip().lower() for e in raw.split(",") if e.strip()}
