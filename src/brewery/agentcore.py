"""Invoke the AgentCore Runtime (Strands agent). Without AGENT_RUNTIME_ARN (tests, local) it runs in process."""

from __future__ import annotations

import functools
import json
import os
import uuid

import boto3
from botocore.config import Config

from brewery import settings


@functools.cache
def _client():
    return boto3.client("bedrock-agentcore", region_name=settings.REGION,
                        config=Config(read_timeout=900, connect_timeout=10, retries={"max_attempts": 2}))


def invoke(payload: dict) -> dict:
    arn = os.environ.get("AGENT_RUNTIME_ARN")
    if not arn:
        from brewery.agent.app import handle

        return handle(payload)
    session = f"{payload.get('task', 'task')}-{uuid.uuid4().hex}"     # ≥ 33 chars, one session per task
    resp = _client().invoke_agent_runtime(agentRuntimeArn=arn, qualifier="DEFAULT", runtimeSessionId=session,
                                          payload=json.dumps(payload).encode())
    return read_result(resp)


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
