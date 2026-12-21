import { Link } from "react-router-dom";
import { Bar, ErrorBox, Loading, Ring, Section, Stat, VisitRow } from "../components/bits";
import StateTiles from "../components/StateTiles";
import { ago, pct } from "../lib/format";
import { useBourbon, useVisits } from "../lib/hooks";
import { BOURBON_ORIGIN, useWho } from "../lib/site";
import { byRecent } from "../lib/stats";

export default function Home() {
  const { snap, error, mine, stats, sum } = useVisits();
  const { data: bourbon } = useBourbon();
  const { name } = useWho();
  if (error) return <ErrorBox error={error} />;
  if (!snap || !sum) return <Loading />;
  const listed = bourbon?.distilleries.filter((d) => d.listed && !d.secondary) ?? [];
  const bourbonHit = new Set(mine.filter((v) => v.ref?.type === "bourbon").map((v) => v.ref!.id));
  const top = [...stats].filter((s) => s.visited).sort((a, b) => b.visited - a.visited);
  const recent = byRecent(mine.filter((v) => v.first_visit && v.kind !== "bourbon")).slice(0, 6);
  return (
    <div className="page">
      <section className="hero card">
        <div className="hero-copy">
          <p className="eyebrow">{name}'s tally</p>
          <h1>{sum.breweries.toLocaleString()} breweries in {sum.states} states</h1>
          <p className="muted">Working toward a brewery in all 50. {pct(sum.matched, sum.total)}% of the
            {" "}{sum.total.toLocaleString()} breweries the Brewers Association lists, so far.</p>
        </div>
        <Ring value={sum.states} total={50}><strong>{sum.states}</strong><span>of 50</span></Ring>
      </section>

      <div className="stats">
        <Stat value={sum.breweries} label="US breweries" to="/states" />
        <Stat value={sum.states} label="States" sub={`${50 - sum.states} to go`} to="/states" />
        <Stat value={`${listed.filter((d) => bourbonHit.has(d.id)).length}/${listed.length || "–"}`} label="Bourbon trail" sub="Own site ↗" href={BOURBON_ORIGIN} />
        <Stat value={sum.intl} label="Outside the US" sub={sum.countries ? `${sum.countries} places` : undefined} to="/world" />
      </div>

      <Section title="Across the country" right={<Link to="/map" className="link">Open map →</Link>}>
        <div className="card pad"><StateTiles stats={stats} /></div>
      </Section>

      <a className="promo-bourbon card" href={BOURBON_ORIGIN}>
        <span className="promo-glass" aria-hidden>🥃</span>
        <span className="promo-copy">
          <strong>See bourbon trail progress</strong>
          <span>{listed.length ? `${listed.filter((d) => bourbonHit.has(d.id)).length} of ${listed.length} Kentucky Bourbon Trail distilleries` : "The Kentucky Bourbon Trail"} · bourbon.claytondavis.dev</span>
        </span>
        <span className="promo-go" aria-hidden>→</span>
      </a>

      <div className="two-col">
        <Section title="Top states" right={<Link to="/states" className="link">All states →</Link>}>
          <ul className="list card">
            {top.slice(0, 8).map((s) => (
              <li key={s.code} className="row">
                <Link to={`/states/${s.code}`} className="row-main">
                  <div className="row-title">{s.name}<span className="row-count">{s.visited}</span></div>
                  <Bar value={s.matched} total={s.total} label={`${s.name} progress`} />
                  <div className="row-sub">{pct(s.matched, s.total)}% of {s.total.toLocaleString()} listed</div>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Latest visits" right={<Link to="/timeline" className="link">Timeline →</Link>}>
          {recent.length ? <ul className="list card">{recent.map((v) => <VisitRow key={v.id} v={v} showRegion />)}</ul>
            : <div className="card pad muted">Visit dates are being filled in — check back soon.</div>}
        </Section>
      </div>
      <p className="updated muted">Synced from the list {ago(snap.last_sync?.finished_at || snap.generated_at)}.</p>
    </div>
  );
}
