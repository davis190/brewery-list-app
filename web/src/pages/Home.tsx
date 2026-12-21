import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Bar, ErrorBox, Loading, Section, VisitRow } from "../components/bits";
import { Icon } from "../components/Icon";
import PintGlass from "../components/PintGlass";
import StateTiles from "../components/StateTiles";
import { ago, fmtDate, pct } from "../lib/format";
import { useBourbon, useVisits } from "../lib/hooks";
import { BOURBON_ORIGIN, useWho } from "../lib/site";
import { byRecent } from "../lib/stats";

export default function Home() {
  const { snap, error, mine, stats, sum } = useVisits();
  const { data: bourbon } = useBourbon();
  const { name } = useWho();
  const facts = useMemo(() => {
    const brews = mine.filter((v) => v.kind === "brewery");
    const year = String(new Date().getFullYear());
    const thisYear = brews.filter((v) => v.first_visit?.startsWith(year)).length;
    // newest state = the state whose earliest dated visit is latest
    const first = new Map<string, string>();
    for (const v of brews) if (v.tab === "us" && v.region && v.first_visit && (!first.has(v.region) || v.first_visit < first.get(v.region)!)) first.set(v.region, v.first_visit);
    const newest = [...first.entries()].sort((a, b) => b[1].localeCompare(a[1]))[0];
    return { year, thisYear, newest, recent: byRecent(brews.filter((v) => v.first_visit)).slice(0, 6) };
  }, [mine]);
  if (error) return <ErrorBox error={error} />;
  if (!snap || !sum) return <Loading />;
  const listed = bourbon?.distilleries.filter((d) => d.listed && !d.secondary) ?? [];
  const bourbonDone = listed.filter((d) => mine.some((v) => v.ref?.id === d.id)).length;
  const top = [...stats].filter((s) => s.visited).sort((a, b) => b.visited - a.visited);
  const left = 50 - sum.states;
  const tagline = sum.states >= 50 ? "Every state. Cheers." : sum.states >= 25 ? `Past halfway to a brewery in all 50 — ${left} to go.` : `On the way to a brewery in all 50 — ${left} to go.`;
  return (
    <div className="page home">
      <section className="hero-home">
        <div className="hero-copy">
          <p className="eyebrow">{name}'s brewery list</p>
          <h1><span className="big-num">{sum.breweries.toLocaleString()}</span> breweries<br />across <span className="big-num">{sum.states}</span> states</h1>
          <p className="hero-sub">{tagline}</p>
          <div className="hero-actions">
            <Link to="/nearby" className="pill-btn gold"><Icon name="locate" size={16} /> Near me</Link>
            <Link to="/map" className="pill-btn"><Icon name="map" size={16} /> Map</Link>
            <Link to="/timeline" className="pill-btn wide-only"><Icon name="clock" size={16} /> Timeline</Link>
          </div>
        </div>
        <Link to="/states" className="hero-pint" aria-label={`${sum.states} of 50 states — see all states`}>
          <PintGlass value={sum.states} total={50} />
          <span className="pint-cap">states</span>
        </Link>
      </section>

      <div className="facts-row">
        <Link to="/timeline" className="fact card">
          <span className="fact-k">This year</span>
          <span className="fact-v">{facts.thisYear || "—"}</span>
          <span className="fact-s">{facts.thisYear === 1 ? "new brewery" : "new breweries"} in {facts.year}</span>
        </Link>
        {facts.newest ? (
          <Link to={`/states/${facts.newest[0]}`} className="fact card">
            <span className="fact-k">Newest state</span>
            <span className="fact-v">{snap.states[facts.newest[0]] ?? facts.newest[0]}</span>
            <span className="fact-s">since {fmtDate(facts.newest[1])}</span>
          </Link>
        ) : (
          <Link to="/states" className="fact card"><span className="fact-k">States</span><span className="fact-v">{sum.states}</span><span className="fact-s">{left} to go</span></Link>
        )}
        {top[0] && (
          <Link to={`/states/${top[0].code}`} className="fact card">
            <span className="fact-k">Home turf</span>
            <span className="fact-v">{top[0].name}</span>
            <span className="fact-s">{top[0].visited} breweries · {pct(top[0].matched, top[0].total)}% of the state</span>
          </Link>
        )}
        <Link to="/world" className="fact card">
          <span className="fact-k">Abroad</span>
          <span className="fact-v">{sum.intl}</span>
          <span className="fact-s">{sum.countries ? `${sum.countries} ${sum.countries === 1 ? "country" : "places"} outside the US` : "outside the US"}</span>
        </Link>
      </div>

      <div className="home-grid">
        <Section title="Across the country" right={<Link to="/map" className="link">Open map →</Link>}>
          <div className="card pad tiles-card"><StateTiles stats={stats} /><p className="tiles-key"><i className="k0" /> Not yet <i className="k1" /> A few <i className="k2" /> Lots</p></div>
        </Section>
        <Section title="Top states" right={<Link to="/states" className="link">All {sum.states} →</Link>}>
          <ul className="list card">
            {top.slice(0, 6).map((s, i) => (
              <li key={s.code} className="row">
                <Link to={`/states/${s.code}`} className="row-main">
                  <span className="row-title"><span className="rank">{i + 1}</span>{s.name}<span className="row-count">{s.visited}</span></span>
                  <Bar value={s.matched} total={s.total} label={`${s.name} progress`} />
                  <span className="row-sub">{pct(s.matched, s.total)}% of {s.total.toLocaleString()} listed</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <a className="promo-bourbon card" href={BOURBON_ORIGIN}>
        <span className="promo-glass" aria-hidden>🥃</span>
        <span className="promo-copy">
          <strong>See bourbon trail progress</strong>
          <span>{listed.length ? `${bourbonDone} of ${listed.length} Kentucky Bourbon Trail distilleries` : "The Kentucky Bourbon Trail"} · bourbon.claytondavis.dev</span>
        </span>
        <span className="promo-go" aria-hidden>→</span>
      </a>

      <Section title="Latest visits" right={<Link to="/timeline" className="link">Timeline →</Link>}>
        {facts.recent.length ? <ul className="list card">{facts.recent.map((v) => <VisitRow key={v.id} v={v} showRegion />)}</ul>
          : <div className="card pad muted">Visit dates are being filled in — check back soon.</div>}
      </Section>
      <p className="updated muted">Synced from the list {ago(snap.last_sync?.finished_at || snap.generated_at)}.</p>
    </div>
  );
}
