// Concrete colours for things CSS can't reach (MapLibre paint). Match the tokens in styles.css.
const dark = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;

/** Brewery-site map pins: navy on the light basemap, lager gold on the dark one; unvisited = slate. */
export const PIN = {
  get visited() { return dark() ? "#f2b632" : "#1d3461"; },
  get todo() { return dark() ? "#7d8aa3" : "#97a0b0"; },
  get ring() { return dark() ? "#0b1220" : "#ffffff"; },
  get ink() { return dark() ? "#eef1f6" : "#14213d"; },
};
