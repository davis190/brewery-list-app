"""Single-table store (pk/sk) — DynamoDB in AWS, an identical in-memory twin for tests and local runs.

Partitions:
  VISIT            / <visit id>        a place from the sheet (brewery US / intl, bourbon), plus app-owned fields
  DIR#<ST>         / <BA id>           Brewers Association directory, one partition per state
  DIRMETA          / counts            per-state directory counts (visitable) — written by the BA import
  BOURBON          / <slug>            Kentucky Bourbon Trail + Craft Tour catalog
  SYNC             / <iso ts>#<kind>   sync / import / rebuild runs: status, counts, notes
Nothing is ever deleted: removed things are archived/delisted with a timestamp.
"""

from __future__ import annotations

import copy
import functools
import os
from decimal import Decimal
from typing import Any, Protocol

import boto3
from boto3.dynamodb.conditions import Key


def to_db(v: Any) -> Any:
    if isinstance(v, float):
        return Decimal(str(v))
    if isinstance(v, dict):
        return {k: to_db(x) for k, x in v.items() if x is not None}
    if isinstance(v, list):
        return [to_db(x) for x in v]
    return v


def from_db(v: Any) -> Any:
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, dict):
        return {k: from_db(x) for k, x in v.items()}
    if isinstance(v, list):
        return [from_db(x) for x in v]
    return v


class Store(Protocol):
    def get(self, pk: str, sk: str) -> dict | None: ...
    def put(self, item: dict) -> None: ...
    def query(self, pk: str, prefix: str | None = None, desc: bool = False, limit: int | None = None) -> list[dict]: ...
    def batch_put(self, items: list[dict]) -> None: ...
    def add(self, pk: str, sk: str, field: str, n: int) -> int: ...


class DynamoStore:
    def __init__(self, table_name: str):
        self.t = boto3.resource("dynamodb").Table(table_name)

    def get(self, pk, sk):
        r = self.t.get_item(Key={"pk": pk, "sk": sk}).get("Item")
        return from_db(r) if r else None

    def put(self, item):
        self.t.put_item(Item=to_db(item))

    def query(self, pk, prefix=None, desc=False, limit=None):
        cond = Key("pk").eq(pk) & Key("sk").begins_with(prefix) if prefix else Key("pk").eq(pk)
        kw: dict = {"KeyConditionExpression": cond, "ScanIndexForward": not desc}
        out: list[dict] = []
        while True:
            if limit:
                kw["Limit"] = limit - len(out)
            r = self.t.query(**kw)
            out += [from_db(i) for i in r.get("Items", [])]
            if "LastEvaluatedKey" not in r or (limit and len(out) >= limit):
                return out
            kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]

    def batch_put(self, items):
        with self.t.batch_writer(overwrite_by_pkeys=["pk", "sk"]) as w:
            for it in items:
                w.put_item(Item=to_db(it))

    def add(self, pk, sk, field, n):
        r = self.t.update_item(Key={"pk": pk, "sk": sk}, UpdateExpression="ADD #f :n",
                               ExpressionAttributeNames={"#f": field}, ExpressionAttributeValues={":n": n},
                               ReturnValues="UPDATED_NEW")
        return int(r["Attributes"][field])


class MemoryStore:
    def __init__(self):
        self.items: dict[tuple[str, str], dict] = {}

    def get(self, pk, sk):
        it = self.items.get((pk, sk))
        return copy.deepcopy(it) if it else None

    def put(self, item):
        self.items[(item["pk"], item["sk"])] = copy.deepcopy({k: v for k, v in item.items() if v is not None})

    def query(self, pk, prefix=None, desc=False, limit=None):
        rows = sorted((v for (p, s), v in self.items.items() if p == pk and (not prefix or s.startswith(prefix))),
                      key=lambda r: r["sk"], reverse=desc)
        return copy.deepcopy(rows[:limit] if limit else rows)

    def batch_put(self, items):
        for it in items:
            self.put(it)

    def add(self, pk, sk, field, n):
        it = self.items.setdefault((pk, sk), {"pk": pk, "sk": sk})
        it[field] = it.get(field, 0) + n
        return it[field]


_override: Store | None = None


def use(store: Store | None) -> None:
    """Tests/local: swap in a store (MemoryStore). None → back to DynamoDB."""
    global _override
    _override = store
    store_from_env.cache_clear()


@functools.cache
def store_from_env() -> Store:
    return DynamoStore(os.environ["DATA_TABLE"])


def store() -> Store:
    return _override or store_from_env()
