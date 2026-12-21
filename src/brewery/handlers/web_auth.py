"""Cognito pre-sign-up trigger: only the admin Google accounts (SSM <prefix>/web/admin_emails) may sign in."""

from __future__ import annotations

import json
import logging

from brewery import settings

log = logging.getLogger()
log.setLevel(logging.INFO)


def handler(event, _context):
    email = (((event.get("request") or {}).get("userAttributes") or {}).get("email") or "").lower()
    if email not in settings.admin_emails():
        log.info(json.dumps({"event": "signup_denied", "trigger": event.get("triggerSource")}))
        raise Exception("This account isn't invited.")
    return event
