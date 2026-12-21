import "@fontsource-variable/space-grotesk";
import "@fontsource/chakra-petch/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import { createRoot } from "react-dom/client";
import "./animations/feedback";
import { App } from "./app/App";
import "./styles/index.css";

if (import.meta.env.MODE === "demo") {
  import("./app/startSimulation").then(({ startSimulation }) => {
    const stop = startSimulation();
    import.meta.hot?.dispose(stop);
  });
}
createRoot(document.getElementById("root")!).render(<App />);
