import json

import pytest

from brewery import bourbon, db, directory, matching, names, sheet, syncs, visits
from brewery.handlers import admin_api, jobs, match_worker

WHITE = {"backgroundColor": {"red": 1, "green": 1, "blue": 1}}
YELLOW = {"backgroundColor": {"red": 1, "green": 1}}


def cell(v, fmt=WHITE):
    return {"formattedValue": v, "effectiveFormat": fmt}


def grid(us_cols, intl_cols=None, bourbon_cols=None):
    def tab(title, cols, header_row):
        n = max(len(c) for c in cols) if cols else 0
        rows = [{"values": [cell("Total: x")]}] if header_row == 1 else []
        rows += [{"values": [c[0] if isinstance(c[0], dict) else cell(c[0]) for c in cols]}]
        for i in range(1, n):
            rows.append({"values": [(c[i] if isinstance(c[i], dict) else cell(c[i])) if i < len(c) else {}
                                    for c in cols]})
        return {"properties": {"title": title}, "data": [{"rowData": rows}]}
    return {"sheets": [tab("USA", us_cols, 1), tab("Not USA", intl_cols or [["Ontario (1)", "Bellwoods Brewery "]], 1),
                       tab("Bourbon Trail", bourbon_cols or [["2024", "Buffalo Trace"], ["2025", "Buffalo Trace"]], 0)]}


def ba(id_, name, st="WI", city="Madison", t="Brewpub"):
    return {"Id": id_, "Name": name, "Brewery_Type__c": t, "Website": None,
            "BillingAddress": {"countryCode": "US", "stateCode": st, "city": city, "street": "1 Main",
                               "latitude": 43.0, "longitude": -89.0, "postalCode": "53703"}}


@pytest.fixture(autouse=True)
def mem(monkeypatch):
    s = db.MemoryStore()
    db.use(s)
    directory.state_dir.cache_clear()
    monkeypatch.setattr("brewery.snapshot.publish", lambda parts=("visits",): [])
    monkeypatch.setattr("brewery.notify.email", lambda *a, **k: None)
    monkeypatch.setattr("brewery.geo.geocode", lambda *a, **k: {"lat": 1.0, "lon": 2.0, "label": "x"})
    yield s
    db.use(None)


def test_names():
    assert names.core("The Grumpy Troll Brew Pub") == "grumpy troll pub"
    assert names.similarity("Lion's Tail Brewing Co", "Lion’s Tail Brewing Co.") == 1.0
    assert names.similarity("Central Waters Brewing", "Central Waters Brewing Co") == 1.0
    assert names.similarity("Rock Bottom", "Broken Bottle Brewery") < 0.8


def test_parse_colours_and_tabs():
    g = grid([["Wisconsin (2)", "New Glarus", cell("Ale Asylum", YELLOW)], ["Narnia (1)", "Nope"]])
    entries, notes = sheet.parse(g)
    by = {(e.tab, e.name): e for e in entries}
    assert by[("us", "Ale Asylum")].yellow and not by[("us", "New Glarus")].yellow
    assert by[("us", "New Glarus")].region == "WI"
    assert ("intl", "Bellwoods Brewery") in by
    assert [e.year for e in entries if e.tab == "bourbon"] == [2024, 2025]
    assert any("Narnia" in n for n in notes)


def test_apply_sheet_lifecycle():
    e1, _ = sheet.parse(grid([["Wisconsin", "New Glarus", cell("Ale Asylum", YELLOW), "Capital Brewery"]]))
    r = visits.apply_sheet(e1, now="2026-01-01T00:00:00Z")
    assert len(r["new"]) == 6 - 1 and len(r["to_match"]) == 5     # bourbon twice → one visit
    v = visits.get("us:wi:ale-asylum")
    assert v["ashley_sheet"] is False and visits.get("us:wi:new-glarus")["ashley_sheet"] is True
    bt = visits.get("bourbon:ky:buffalo-trace")
    assert bt["years"] == [2024, 2025] and bt["first_visit"] == {"date": "2024", "source": "sheet_year"}
    assert visits.get("intl:ontario:bellwoods-brewery")["ashley_sheet"] is False
    # app-owned fields survive; a rename carries them; removal archives (never deletes); return un-archives
    v["notes"] = "great"
    v["first_visit"] = {"date": "2020-05-01", "source": "manual"}
    visits.save(v)
    e2, _ = sheet.parse(grid([["Wisconsin", "New Glarus", cell("Ale Asylum Brewing", YELLOW)]]))
    r = visits.apply_sheet(e2, now="2026-02-01T00:00:00Z")
    assert visits.get("us:wi:capital-brewery")["archived"] is True
    assert r["renamed"] == [["us:wi:ale-asylum", "us:wi:ale-asylum-brewing"]]
    assert visits.get("us:wi:ale-asylum-brewing")["notes"] == "great"
    r = visits.apply_sheet(e1, now="2026-03-01T00:00:00Z")
    assert "us:wi:capital-brewery" in r["returned"] and not visits.get("us:wi:capital-brewery")["archived"]


def test_ba_import_delists_and_exact():
    directory.import_feed([ba("a", "New Glarus Brewing Co"), ba("b", "Ale Asylum"), ba("c", "Ale Asylum", city="X"),
                           ba("d", "Brand", t="Beer Brand")], now="t1")
    assert db.store().get("DIRMETA", "counts")["visitable"]["WI"] == 3
    assert directory.exact("New Glarus Brewing", "WI")["id"] == "a"
    assert directory.exact("Ale Asylum", "WI") is None          # two rows → ambiguous → agent
    directory.import_feed([ba("a", "New Glarus Brewing Co")], now="t2")
    assert directory.get("WI", "b")["listed"] is False and directory.get("WI", "b")["delisted_at"] == "t2"


def _setup_visit(name="Ale Asylum"):
    directory.import_feed([ba("a", "New Glarus Brewing Co"), ba("b", "Ale Asylum Brewpub", city="Madison"),
                           ba("c", "Ale Asylum Tap", city="Sun Prairie")])
    e, _ = sheet.parse(grid([["Wisconsin", "New Glarus", name]]))
    visits.apply_sheet(e)
    return visits.get(f"us:wi:{names.slug(name)}")


def test_match_exact_skips_model():
    _setup_visit()
    v = matching.match_visit("us:wi:new-glarus", invoke=lambda p: pytest.fail("model called"))
    assert v["match"]["state"] == "matched" and v["match"]["method"] == "exact"
    assert v["place"]["city"] == "Madison"


def test_match_policy():
    _setup_visit()
    hi = lambda p: {"decision": "match", "candidate_id": "b", "confidence": "high", "closed": False, "reasoning": "r"}
    v = matching.match_visit("us:wi:ale-asylum", invoke=hi)
    assert v["match"]["state"] == "matched" and v["match"]["ref"] == {"type": "ba", "id": "b", "state": "WI"}
    med = lambda p: {"decision": "match", "candidate_id": "c", "confidence": "medium"}
    v = matching.match_visit("us:wi:ale-asylum", invoke=med)
    assert v["match"]["state"] == "needs_review" and v["match"]["proposal"]["ref"]["id"] == "c"
    bogus = lambda p: {"decision": "match", "candidate_id": "zzz", "confidence": "high"}
    assert matching.match_visit("us:wi:ale-asylum", invoke=bogus)["match"]["state"] == "needs_review"
    us_located = lambda p: {"decision": "located", "confidence": "high", "closed": True,
                            "place": {"name": "x", "lat": 1, "lon": 2}}
    v = matching.match_visit("us:wi:ale-asylum", invoke=us_located)
    assert v["match"]["state"] == "located" and v["closed"] is True and v["place"]["lat"] == 1
    elsewhere = lambda p: {"decision": "located", "confidence": "high", "place": {"name": "x", "region": "IN", "lat": 1, "lon": 2}}
    v = matching.match_visit("us:wi:ale-asylum", invoke=elsewhere)
    assert v["match"]["state"] == "needs_review" and "sheet lists it under WI" in v["match"]["proposal"]["reasoning"]
    us_maybe = lambda p: {"decision": "located", "confidence": "medium", "place": {"name": "x", "lat": 1, "lon": 2}}
    v = matching.match_visit("us:wi:ale-asylum", invoke=us_maybe)
    assert v["match"]["state"] == "needs_review"
    v = matching.approve(v)
    assert v["match"]["state"] == "located" and v["place"]["lat"] == 1
    intl = lambda p: {"decision": "located", "confidence": "high", "place": {"name": "B", "lat": 43.6, "lon": -79.4}}
    assert matching.match_visit("intl:ontario:bellwoods-brewery", invoke=intl)["match"]["state"] == "located"
    boom = lambda p: (_ for _ in ()).throw(RuntimeError("x"))
    assert matching.match_visit("us:wi:ale-asylum", invoke=boom)["match"]["state"] == "failed"


def test_bourbon_catalog_and_match():
    rows = [{"name": "Buffalo Trace Distillery", "tour": "bourbon_trail", "city": "Frankfort", "address": "113 GT"},
            {"name": "Willett Distillery", "tour": "craft_tour", "city": "Bardstown"}]
    r = bourbon.apply_catalog(rows, now="t1", geocoder=lambda *a: {"lat": 38.0, "lon": -84.0})
    assert r["added"] == 2
    _setup_visit()
    v = matching.match_visit("bourbon:ky:buffalo-trace", invoke=lambda p: pytest.fail("model"))
    assert v["match"]["ref"] == {"type": "bourbon", "id": "buffalo-trace-distillery"}
    assert v["place"]["tour"] == "bourbon_trail"
    r = bourbon.apply_catalog(rows[:1], now="t2", geocoder=lambda *a: None)
    assert r["delisted"] == 1 and bourbon.get("willett-distillery")["listed"] is False


def _event(method, path, body=None, email="me@x.com", query=None):
    return {"rawPath": path, "requestContext": {"http": {"method": method},
            "authorizer": {"jwt": {"claims": {"email": email}}}}, "body": json.dumps(body) if body else None,
            "queryStringParameters": query}


def test_admin_api(monkeypatch):
    monkeypatch.setattr("brewery.settings.admin_emails", lambda: {"me@x.com"})
    _setup_visit()
    assert admin_api.handler(_event("GET", "/api/admin/visits", email="no@x.com"), None)["statusCode"] == 403
    r = admin_api.handler(_event("PATCH", "/api/admin/visits/us:wi:ale-asylum",
                                 {"first_visit": {"date": "2019-07-04"}, "rating": 4, "notes": " hi "}), None)
    assert r["statusCode"] == 200
    v = visits.get("us:wi:ale-asylum")
    assert v["first_visit"]["date"] == "2019-07-04" and v["first_visit"]["source"] == "manual" and v["notes"] == "hi"
    assert admin_api.handler(_event("PATCH", "/api/admin/visits/us:wi:ale-asylum",
                                    {"first_visit": {"date": "July"}}), None)["statusCode"] == 400
    # timeline import: never overwrites a manual date; fills blanks; earlier date wins otherwise
    r = json.loads(admin_api.handler(_event("POST", "/api/admin/first-visits", {"items": [
        {"id": "us:wi:ale-asylum", "date": "2018-01-01"}, {"id": "us:wi:new-glarus", "date": "2021-06-01",
                                                          "evidence": "Timeline: 45 min"}]}), None)["body"])
    assert r["updated"] == ["us:wi:new-glarus"] and r["skipped"][0]["why"] == "has a manual date"
    r = admin_api.handler(_event("POST", "/api/admin/visits/us:wi:ale-asylum/choose",
                                 {"ref": {"type": "ba", "id": "b", "state": "WI"}}), None)
    assert json.loads(r["body"])["match"]["state"] == "matched"
    r = json.loads(admin_api.handler(_event("GET", "/api/admin/directory", query={"state": "wi", "q": "ale"}),
                                     None)["body"])
    assert r["rows"][0]["name"].startswith("Ale Asylum")


def test_sync_job_and_finalize(monkeypatch):
    monkeypatch.setattr("brewery.settings.param", lambda n, d=None: "x")
    g = grid([["Wisconsin", "New Glarus", "Ale Asylum"]])
    monkeypatch.setattr("brewery.sheet.fetch_grid", lambda *a: g)
    queued = []
    monkeypatch.setattr(jobs, "enqueue", lambda ids, run_id: queued.extend((i, run_id) for i in ids))
    directory.import_feed([ba("a", "New Glarus Brewing Co")])
    run = jobs.run_sync("admin")
    assert run["status"] == "matching" and len(queued) == 4
    monkeypatch.setattr("brewery.agentcore.invoke", lambda p: {"decision": "unknown", "confidence": "low"})
    monkeypatch.setattr(matching, "match_visit",
                        lambda vid, invoke=None: matching.__dict__["_orig"](vid, invoke=lambda p: {
                            "decision": "unknown", "confidence": "low"}))
    for vid, rid in queued:
        match_worker.handler({"Records": [{"body": json.dumps({"visit_id": vid, "run_id": rid})}]}, None)
    done = syncs.get(run["id"])
    assert done["status"] == "ok" and done["counts"]["match_matched"] == 1
    # a near-empty sheet read never archives everything
    monkeypatch.setattr("brewery.sheet.fetch_grid", lambda *a: {"sheets": []})
    assert jobs.run_sync("admin")["status"] == "failed"
    assert not any(v.get("archived") for v in visits.all_visits())


matching.__dict__["_orig"] = matching.match_visit


def test_agent_stream_parsing():
    from brewery import agentcore

    class Body:
        def __init__(self, lines):
            self.lines = lines

        def iter_lines(self):
            return iter(self.lines)

        def read(self):
            return b'{"result": {"decision": "match"}}'

    sse = {"contentType": "text/event-stream", "response": Body([b'data: {"heartbeat": true}', b"",
                                                                  b'data: {"result": {"distilleries": [1]}}'])}
    assert agentcore.read_result(sse) == {"distilleries": [1]}
    dbl = {"contentType": "text/event-stream", "response": Body([b'data: "{\\"result\\": {\\"x\\": 1}}"'])}
    assert agentcore.read_result(dbl) == {"x": 1}
    assert agentcore.read_result({"contentType": "application/json", "response": Body([])}) == {"decision": "match"}
    assert "error" in agentcore.read_result({"contentType": "text/event-stream", "response": Body([b"data: {}"])})


def test_kbt_official_parse():
    from brewery import kbt

    card = ('<li id="distillery_1" class="distillery-item"><button data-pname="x" data-pcategory="Distillery" '
            'data-pregion="Louisville"></button><h4>Angel&#8217;s Envy Distillery</h4><footer>'
            '<a class="l-btn l-btn--explore" href="https://kybourbontrail.com/distillery/angels-envy/">Explore</a>'
            '</footer></li>')
    room = card.replace("distillery_1", "distillery_2").replace("Angel&#8217;s Envy Distillery",
                                                                "Whiskey Thief Tasting &amp; Listening Room")
    loc = {"infoboxcontent": "<div><p style='x'>Angel’s Envy Distillery</p></div>", "lat": 38.25, "lng": -85.74,
           "meta_value": 'a:2:{s:7:"address";s:46:"500 East Main Street, Louisville, KY 40202, USA";}'}
    pages = {kbt.BASE: {"results": card, "locations": [loc], "totalpage": 2},
             f"{kbt.BASE}?page=2": {"results": room + card, "totalpage": 2}}
    rows = kbt.fetch(get=pages.__getitem__)
    assert [r["name"] for r in rows] == ["Angel’s Envy Distillery", "Whiskey Thief Tasting & Listening Room"]
    a, b = rows
    assert a["city"] == "Louisville" and a["lat"] == 38.25 and a["region"] == "Louisville" and not a["secondary"]
    assert b["secondary"] and b.get("lat") is None
    assert not kbt.is_secondary("Buzzard’s Roost Distillery & Tasting Room")


def test_review_places_stay_off_public_map():
    from brewery import visits

    v = {"id": "us:wi:x", "name": "X", "kind": "brewery", "tab": "us", "region": "WI",
         "place": {"name": "X", "city": "Middlebury", "lat": 41.6, "lon": -85.7},
         "match": {"state": "needs_review"}}
    assert visits.public(v)["lat"] is None and visits.public(v)["city"] is None
    v["match"] = {"state": "located"}
    assert visits.public(v)["lat"] == 41.6


def test_first_visit_merge_rules():
    from brewery.handlers.admin_api import _keep_reason as keep

    assert keep("2015-02-15", "timeline", "2015-02", "nearby_trip")            # a guess never blurs a real date
    assert keep("2015-02", "nearby_trip", "2015-02-15", "timeline") is None     # more precise wins
    assert keep("2015-02", "nearby_trip", "2016-07-01", "timeline") is None     # real evidence beats a trip guess
    assert keep("2017-07-10", "timeline", "2016-05", "nearby_trip") is None     # earlier wins
    assert keep("2016-05", "nearby_trip", "2017-01", "nearby_trip")             # later guess loses
    assert keep("2015", "sheet_year", "2015-06-01", "timeline") is None
    assert keep("2015-06-01", "manual", "2014-01-01", "timeline")               # manual stays


def test_trips_detect_and_overrides():
    from brewery import trips

    def v(i, date, lat, lon, region="CO", src="timeline"):
        return {"id": i, "tab": "us", "region": region, "first_visit": {"date": date, "source": src},
                "place": {"lat": lat, "lon": lon}}
    vs = [v("a", "2018-02-21", 39.74, -104.99), v("b", "2018-02-23", 39.48, -106.04),   # Denver → Breck
          v("c", "2018-02", 39.75, -105.0, src="nearby_trip"),                            # ≈ joins it
          v("d", "2019-05-09", 40.17, -105.10),                                          # alone: not a trip
          v("m1", "2018-02-22", 43.04, -87.91, "WI"), v("m2", "2018-02-22", 43.05, -87.92, "WI"),   # Milwaukee
          v("g1", "2017-03-31", 44.51, -88.01, "WI"), v("g2", "2017-04-01", 44.52, -88.02, "WI")]   # Green Bay
    ts = trips.with_overrides(vs)
    co = next(t for t in ts if t["regions"] == ["CO"])
    assert co["visits"] == ["a", "b"] and co["approx"] == ["c"] and not co["hidden"]
    wi = next(t for t in ts if t["regions"] == ["WI"])
    assert wi["visits"] == ["g1", "g2"] and wi["hidden"]          # home-state outing hidden by default
    assert len(ts) == 2                                          # Milwaukee visits and singles aren't trips
    trips.set_override(co["id"], co["members"], name="Ski week")
    trips.set_override(wi["id"], wi["members"], hidden=False)
    vs.append(v("e", "2018-02-20", 39.6, -106.0))                # an earlier brewery joins: name sticks
    ts = trips.with_overrides(vs)
    co = next(t for t in ts if t["regions"] == ["CO"])
    assert co["name"] == "Ski week" and co["start"] == "2018-02-20"
    assert len(trips.public(vs)) == 2                            # the shown Green Bay trip is now public
