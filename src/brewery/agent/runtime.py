"""AgentCore Runtime server wrapper (HTTP /invocations + /ping)."""

from __future__ import annotations

import logging

from bedrock_agentcore.runtime import BedrockAgentCoreApp

from brewery.agent.app import handle

logging.basicConfig(level=logging.INFO)
for noisy in ("strands", "botocore", "urllib3"):
    logging.getLogger(noisy).setLevel(logging.WARNING)
app = BedrockAgentCoreApp()


@app.entrypoint
def invoke(payload, context=None):
    return handle(payload or {})
