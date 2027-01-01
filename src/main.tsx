import "@misty-step/manaburn/kit.css";
import "virtual:corker-palette.css";
import "./styles/corker.css";
import "./styles/stage.css";
import "./styles/phone.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
