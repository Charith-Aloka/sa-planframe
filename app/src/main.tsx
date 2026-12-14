import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "./styles.css";
import App from "./App";

// While a box or an outline is resized, the diagram measures boxes whose size it is changing, and the browser warns
// "ResizeObserver loop completed with undelivered notifications". It is harmless (the next frame measures again), so
// it is not passed on as an error; every other error still is.
window.addEventListener(
  "error",
  (e) => {
    if (!/ResizeObserver loop/.test(e.message)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  },
  true,
);

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
