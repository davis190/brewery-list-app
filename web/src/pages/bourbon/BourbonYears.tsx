import { Empty, ErrorBox, Loading } from "../../components/bits";
import { useTrail } from "./trail";

export default function BourbonYears() {
  const t = useTrail();
  if (t.error) return <ErrorBox error={t.error} />;
  if (!t.snap) return <Loading />;
  return (
    <div className="page">
      <h1>Trips by year</h1>
      {!t.years.length ? <Empty>No trip years yet.</Empty> : (
        <div className="years">
          {t.years.map(([y, list]) => (
            <div key={y} className="card pad">
              <h3>{y} <span className="muted small">· {list.length} {list.length === 1 ? "distillery" : "distilleries"}</span></h3>
              <ul className="plain">{list.map((v) => <li key={v.id}>{v.name}{v.city ? <span className="muted"> · {v.city}</span> : null}</li>)}</ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
