"""Read-only web research for the agent: AgentCore Web Search + a safe https page fetcher.

Fetched content is untrusted: it goes to the model as data and can't trigger writes (the agent has no write tools).
Safe fetch: https only, public addresses only (checked per hop), ≤3 redirects, size/time caps, no cookies.
"""

from __future__ import annotations

import functools
import html
import ipaddress
import re
import socket
import urllib.error
import urllib.parse
import urllib.request

import boto3

from brewery import settings

MAX_BYTES = 3_000_000


class Blocked(RuntimeError):
    pass


@functools.cache
def _client():
    return boto3.client("bedrock-agentcore", region_name=settings.REGION)


def search(query: str, max_results: int = 6) -> list[dict]:
    q = " ".join(query.split())[:200]
    resp = _client().invoke_web_search(webSearchId="web-search.v1", searchQuery=q, maxResults=max_results)
    return [{"title": r.get("title"), "url": r.get("url"), "text": (r.get("text") or "")[:900]}
            for r in resp.get("results", [])]


def _check(url: str) -> None:
    p = urllib.parse.urlparse(url)
    if p.scheme != "https" or not p.hostname or p.username or p.password or p.port not in (None, 443):
        raise Blocked("only plain https URLs can be fetched")
    try:
        ipaddress.ip_address(p.hostname)
        raise Blocked("bare IP addresses are not fetched")
    except ValueError:
        pass
    infos = socket.getaddrinfo(p.hostname, 443, proto=socket.IPPROTO_TCP)
    for i in infos:
        a = ipaddress.ip_address(i[4][0])
        if not a.is_global:
            raise Blocked("host resolves to a non-public address")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def fetch(url: str, max_chars: int = 25000) -> dict:
    opener = urllib.request.build_opener(_NoRedirect)
    for _ in range(4):
        _check(url)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; brewery-list/2.0)"})  # noqa: S310 — https + public host checked
        try:
            with opener.open(req, timeout=15) as r:
                raw = r.read(MAX_BYTES).decode(r.headers.get_content_charset() or "utf-8", "replace")
                break
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308) and e.headers.get("Location"):
                url = urllib.parse.urljoin(url, e.headers["Location"])
                continue
            raise
    else:
        raise Blocked("too many redirects")
    title = re.search(r"<title[^>]*>(.*?)</title>", raw, re.S | re.I)
    text = re.sub(r"<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", raw, flags=re.S | re.I)
    text = re.sub(r"<(br|p|div|li|tr|h[1-6])\b[^>]*>", "\n", text, flags=re.I)
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n", text).strip()
    return {"url": url, "title": html.unescape(title.group(1).strip()) if title else "", "text": text[:max_chars]}
