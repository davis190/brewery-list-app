"""AgentCore Runtime server wrapper (HTTP /invocations + /ping).

The entrypoint streams (SSE): a heartbeat every 15 s, then {"result": ...}. A non-streaming invocation that takes
longer than ~2 minutes is cut off by the service ("Runtime initialization time exceeded"), and the bourbon catalog
research takes several minutes.
"""

from __future__ import annotations

import logging
import queue
import threading

from bedrock_agentcore.runtime import BedrockAgentCoreApp

from brewery.agent.app import handle

logging.basicConfig(level=logging.INFO)
for noisy in ("strands", "botocore", "urllib3"):
    logging.getLogger(noisy).setLevel(logging.WARNING)
app = BedrockAgentCoreApp()
HEARTBEAT_S = 15


@app.entrypoint
def invoke(payload, context=None):
    q: queue.Queue = queue.Queue(maxsize=1)
    threading.Thread(target=lambda: q.put(handle(payload or {})), daemon=True).start()
    while True:
        try:
            yield {"result": q.get(timeout=HEARTBEAT_S)}
            return
        except queue.Empty:
            yield {"heartbeat": True}
