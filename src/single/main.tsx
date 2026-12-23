import "./assets";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import { FlightTracker } from "@/components/flight-tracker";
import { installApiShim } from "./api-shim";
import "@fontsource-variable/instrument-sans";
import "@fontsource/fragment-mono/latin-400.css";
import "../app/globals.css";
import "./single.css";

installApiShim();

createRoot(document.getElementById("root")!).render(
  <>
    <FlightTracker airspaceAvailable={false} />
    <Toaster
      position="bottom-center"
      offset={16}
      mobileOffset={8}
      gap={8}
      style={{ "--toaster-z-index": "70" } as React.CSSProperties}
      toastOptions={{ unstyled: true, className: "w-full" }}
    />
  </>,
);
