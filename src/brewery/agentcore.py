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
    return json.loads(resp["response"].read())
