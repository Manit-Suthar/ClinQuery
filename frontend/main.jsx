import { LucideProvider } from "lucide-react";
import { createRoot } from "react-dom/client";
import { MotionConfig, useReducedMotion } from "framer-motion";
import App from "./src/App";
// Bundle the Google Fonts for offline presentations.
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/inter";
import "./src/index.css";

function Instrument() {
  const reduced = useReducedMotion();
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: reduced ? 0 : 0.4, ease: [0.22, 0.75, 0.28, 1] }}
    >
      <LucideProvider size={17} strokeWidth={1.5}>
        <App />
      </LucideProvider>
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")).render(<Instrument />);
