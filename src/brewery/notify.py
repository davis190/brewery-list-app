"""Email alerts (SNS topic with the owner's email subscribed). Short, no secrets."""

from __future__ import annotations

import logging
import os

import boto3

log = logging.getLogger(__name__)


def email(subject: str, body: str) -> None:
    topic = os.environ.get("ALERT_TOPIC")
    if not topic:
        log.info("alert (no topic): %s", subject)
        return
    try:
        boto3.client("sns").publish(TopicArn=topic, Subject=subject[:99], Message=body[:60000])
    except Exception:
        log.exception("alert email failed")
