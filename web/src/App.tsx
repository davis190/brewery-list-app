import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Empty, Loading } from "./components/bits";
import Layout from "./components/Layout";
import { isBourbonHost, useWho } from "./lib/site";
import Bourbon from "./pages/Bourbon";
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

const TITLES: Record<string, string> = { "/": "Brewery List", "/states": "States", "/map": "Map", "/nearby": "Nearby",
  "/bourbon": "Bourbon Trail", "/timeline": "Timeline", "/world": "Outside the US", "/search": "Search", "/admin": "Admin" };

export default function App() {
  const loc = useLocation();
  const { name } = useWho();
  useEffect(() => {
    const t = TITLES[loc.pathname] ?? (loc.pathname.startsWith("/states/") ? loc.pathname.slice(8).toUpperCase() : "");
    document.title = `${t ? t + " · " : ""}${name}'s ${isBourbonHost ? "Bourbon Trail" : "Brewery List"}`;
    window.scrollTo(0, 0);
  }, [loc.pathname, name]);
  return (
    <Layout>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={isBourbonHost ? <Navigate to="/bourbon" replace /> : <Home />} />
          <Route path="/states" element={<States />} />
          <Route path="/states/:code" element={<StateDetail />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/nearby" element={<Nearby />} />
          <Route path="/bourbon" element={<Bourbon />} />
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
