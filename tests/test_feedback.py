import json

import pytest

from brewery import apphub_feedback, settings
from brewery.handlers import admin_api


def ev(body, email="pat@example.test"):
    return {"rawPath": "/api/admin/feedback", "body": json.dumps(body),
            "requestContext": {"http": {"method": "POST"}, "authorizer": {"jwt": {"claims": {"email": email}}}}}


@pytest.fixture(autouse=True)
def admin(monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", lambda: {"pat@example.test"})


def test_admin_footer_feedback(monkeypatch):
    got = []
    monkeypatch.setattr(apphub_feedback, "log", lambda **kw: got.append(kw) or "FB-ABCDEF")
    r = admin_api.handler(ev({"text": "map pin is in the lake", "page": "/admin/visits"}), None)
    assert r["statusCode"] == 200 and json.loads(r["body"]) == {"id": "FB-ABCDEF"}
    assert got[0]["app"] == "brewery" and got[0]["reporter"] == {"email": "pat@example.test"}


def test_needs_text_and_an_admin():
    assert admin_api.handler(ev({"text": " "}), None)["statusCode"] == 400
    assert admin_api.handler(ev({"text": "x"}, email="other@example.test"), None)["statusCode"] == 403
