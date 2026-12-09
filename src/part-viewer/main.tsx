import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "../index.css";
import Viewer from "./Viewer";

createRoot(document.getElementById("root")!).render(<Viewer />);
