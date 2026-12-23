"""App Hub: agent token counts per task, admin actions and sign-ins (names and counts only)."""
import time

from brewery import agentcore, apphub_signin, apphub_usage
from brewery.handlers import admin_api


def test_agent_usage_reported_per_task(monkeypatch):
    sent = []
    monkeypatch.setattr(apphub_usage, "report", lambda **kw: sent.append(kw))
    agentcore.report("match", {"decision": "x", "usage": {"input": 100, "output": 20}}, time.monotonic())
    r = sent[0]
    assert r["app"] == "brewery" and r["feature"] == "match" and r["agent"] == "matcher"
    assert r["tokens"] == {"input": 100, "output": 20} and r["ok"] is True


def test_admin_actions(monkeypatch):
    sent = []
    monkeypatch.setattr(apphub_usage, "event", lambda **kw: sent.append(kw["action"]))
    admin_api._activity("POST", "/api/admin/visits/v1/approve", "a@example.test")
    admin_api._activity("PUT", "/api/admin/trips/t1", "a@example.test")
    admin_api._activity("GET", "/api/admin/visits", "a@example.test")
    assert sent == ["visit_approve", "trip_save"]


def test_signin_trigger_never_blocks(monkeypatch):
    monkeypatch.setenv("APPHUB_APP", "brewery")
    monkeypatch.delenv("APPHUB_USAGE", raising=False)

    def boom(*a):
        raise RuntimeError("down")
    monkeypatch.setattr(apphub_signin, "_send", boom)
    e = {"triggerSource": "TokenGeneration_HostedAuth", "request": {"userAttributes": {"email": "a@example.test"}}, "response": {}}
    assert apphub_signin.handler(e, None) is e
