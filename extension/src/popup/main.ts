import "@styles";
import "@styles/popup.css";

import { settings } from "@/core/state";
import { bindTheme } from "@/core/utils";
import Popup from "./popup.svelte";

bindTheme(settings, settings.init());

const popup = new Popup({
  target: document.getElementById("root")!,
});

export default popup;
