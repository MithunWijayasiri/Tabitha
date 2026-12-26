import "@styles";
import "@styles/options.css";

import { settings } from "@/core/state";
import { bindTheme } from "@/core/utils";
import Options from "./options.svelte";

bindTheme(settings, settings.init());

const options = new Options({
  target: document.getElementById("root")!,
});

export default options;
