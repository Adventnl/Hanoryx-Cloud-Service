import "@fontsource-variable/space-grotesk";
import "@fontsource/chakra-petch/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import { createRoot } from "react-dom/client";
import "./animations/feedback";
import { App } from "./app/App";
import { startSimulation } from "./app/startSimulation";
import "./styles/index.css";

const stopSimulation = startSimulation();
import.meta.hot?.dispose(stopSimulation);
createRoot(document.getElementById("root")!).render(<App />);
