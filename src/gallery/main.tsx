import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "../index.css";
import Gallery from "./Gallery";

createRoot(document.getElementById("root")!).render(<Gallery />);
