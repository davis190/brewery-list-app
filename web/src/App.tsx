import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Empty, Loading } from "./components/bits";
import BourbonLayout from "./components/BourbonLayout";
import Layout from "./components/Layout";
import { BOURBON_ORIGIN, isBourbonHost, useWho } from "./lib/site";
import BourbonHome from "./pages/bourbon/BourbonHome";
import BourbonYears from "./pages/bourbon/BourbonYears";
import Home from "./pages/Home";
import Search from "./pages/Search";
import StateDetail from "./pages/StateDetail";
import States from "./pages/States";
import Timeline from "./pages/Timeline";
import World from "./pages/World";

const MapPage = lazy(() => import("./pages/MapPage"));
const Nearby = lazy(() => import("./pages/Nearby"));
const Admin = lazy(() => import("./pages/admin/Admin"));
const Callback = lazy(() => import("./pages/admin/Callback"));
const BourbonMap = lazy(() => import("./pages/bourbon/BourbonMap"));

/** The bourbon trail lives on its own site now. */
function ToBourbonSite() {
  useEffect(() => { location.replace(BOURBON_ORIGIN); }, []);
  return <Loading what="Opening the Bourbon Trail" />;
}

const BOURBON_TITLES: Record<string, string> = { "/map": "Map", "/nearby": "Nearby", "/years": "Trips" };
const TITLES: Record<string, string> = { "/": "Brewery List", "/states": "States", "/map": "Map", "/nearby": "Nearby",
  "/timeline": "Timeline", "/world": "Outside the US", "/search": "Search", "/admin": "Admin" };

export default function App() {
  const loc = useLocation();
  const { name } = useWho();
  useEffect(() => {
    const t = isBourbonHost ? BOURBON_TITLES[loc.pathname] ?? ""
      : TITLES[loc.pathname] ?? (loc.pathname.startsWith("/states/") ? loc.pathname.slice(8).toUpperCase() : "");
    document.title = isBourbonHost ? `${t ? t + " · " : ""}Clayton's Bourbon Trail` : `${t ? t + " · " : ""}${name}'s Brewery List`;
    window.scrollTo(0, 0);
  }, [loc.pathname, name]);
  if (isBourbonHost) return (
    <BourbonLayout>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<BourbonHome />} />
          <Route path="/map" element={<BourbonMap />} />
          <Route path="/nearby" element={<Nearby mode="bourbon" />} />
          <Route path="/years" element={<BourbonYears />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BourbonLayout>
  );
  return (
    <Layout>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/states" element={<States />} />
          <Route path="/states/:code" element={<StateDetail />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/nearby" element={<Nearby />} />
          <Route path="/bourbon" element={<ToBourbonSite />} />
          <Route path="/timeline" element={<Timeline />} />
          <Route path="/world" element={<World />} />
          <Route path="/search" element={<Search />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="/auth/callback" element={<Callback />} />
          <Route path="*" element={<Empty>That page doesn't exist.</Empty>} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
