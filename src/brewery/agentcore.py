"""Invoke the AgentCore Runtime (Strands agent). Without AGENT_RUNTIME_ARN (tests, local) it runs in process."""

from __future__ import annotations

import functools
import json
import logging
import os
import time
import uuid

import boto3
from botocore.config import Config

from brewery import settings


@functools.cache
def _client():
    return boto3.client("bedrock-agentcore", region_name=settings.REGION,
                        config=Config(read_timeout=900, connect_timeout=10, retries={"max_attempts": 2}))


ROLE = {"match": "matcher", "bourbon_catalog": "catalog", "history": "catalog"}     # task → settings.MODELS role


def invoke(payload: dict) -> dict:
    arn = os.environ.get("AGENT_RUNTIME_ARN")
    if not arn:
        from brewery.agent.app import handle

        return handle(payload)
    session = f"{payload.get('task', 'task')}-{uuid.uuid4().hex}"     # ≥ 33 chars, one session per task
    t0 = time.monotonic()
    resp = _client().invoke_agent_runtime(agentRuntimeArn=arn, qualifier="DEFAULT", runtimeSessionId=session,
                                          payload=json.dumps(payload).encode())
    out = read_result(resp)
    report(payload.get("task"), out, t0)
    return out


def report(task: str | None, out: dict, t0: float) -> None:
    """App Hub LLM usage: the agent's accumulated token counts for this task (no content). Never raises."""
    try:
        from brewery import apphub_usage

        u = out.get("usage") or {}
        apphub_usage.report(app="brewery", model=settings.MODELS[ROLE.get(task or "", "matcher")], agent=ROLE.get(task or ""),
                            feature=task, tokens={"input": int(u.get("input") or 0), "output": int(u.get("output") or 0)},
                            ok="error" not in out, latency_ms=int((time.monotonic() - t0) * 1000))
    except Exception as e:  # never let reporting break a match
        logging.getLogger(__name__).debug("apphub usage skipped: %s", type(e).__name__)


def read_result(resp: dict) -> dict:
    """The runtime streams SSE (heartbeats, then {"result": ...}); plain JSON is accepted too."""
    body = resp["response"]
    if "text/event-stream" not in (resp.get("contentType") or ""):
        out = json.loads(body.read())
        return out.get("result", out) if isinstance(out, dict) else {"error": "unexpected reply"}
    result = None
    for raw in body.iter_lines():
        line = raw.decode("utf-8", "replace").strip()
        if not line.startswith("data:"):
            continue
        try:
            ev = json.loads(line[5:].strip())
        except json.JSONDecodeError:
            continue
        if isinstance(ev, str):            # some SDK versions double-encode events
            try:
                ev = json.loads(ev)
            except json.JSONDecodeError:
                continue
        if isinstance(ev, dict) and "result" in ev:
            result = ev["result"]
    return result if isinstance(result, dict) else {"error": "agent stream ended without a result"}
