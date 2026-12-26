import { openWindows, plural, tags } from "@/data/sessions";
import {
  keymap,
  resolveKeybinding,
  type CommandId,
} from "../../../extension/src/core/constants/keymap";
import { isPlainKey, watchInView } from "./motion";
import {
  firstView,
  isSaved,
  renderList,
  renderPane,
  selection,
  summary,
  tabCount,
  visible,
} from "./popup-view";

const section = document.querySelector<HTMLElement>("#inside")!;
const find = <T extends HTMLElement>(selector: string) =>
  section.querySelector<T>(selector)!;

const popup = find("[data-popup]");
const search = find<HTMLInputElement>("[data-search]");
const toast = find("[data-toast]");
const palette = find("[data-palette]");
const paletteInput = palette.querySelector("input")!;
const paletteList = palette.querySelector("ul")!;

const view = firstView({
  id: "current",
  title: "Current session",
  windows: structuredClone(openWindows),
});

function render() {
  const focused = popup.contains(document.activeElement)
    ? (document.activeElement as HTMLElement).dataset.key
    : undefined;

  find("[data-list]").innerHTML = renderList(view);
  find("[data-pane]").innerHTML = renderPane(view);
  find("[data-summary]").innerHTML = summary(view);

  // Replacing the markup drops focus, so hand it to the same control again.
  if (focused)
    popup.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
}

let toastTimer = 0;

function say(message: string, undo?: () => void) {
  clearTimeout(toastTimer);
  toast.textContent = message;

  if (undo) {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = "Undo";
    button.addEventListener("click", () => {
      undo();
      say("Session restored");
    });
    toast.append(button);
  }

  toastTimer = window.setTimeout(() => toast.replaceChildren(), 5000);
}

function select(id: string) {
  // The filter may be hiding the row this has to show.
  if (id !== "current" && !visible(view).some((session) => session.id === id))
    search.value = view.query = "";

  view.selected = id;
  render();
  find("[data-selected]").scrollIntoView({
    block: "nearest",
    inline: "nearest",
  });
}

function step(delta: 1 | -1) {
  const list = visible(view);

  if (!list.length) return;

  const from = list.findIndex(({ id }) => id === view.selected);
  const index =
    from === -1 ? (delta === 1 ? 0 : list.length - 1) : from + delta;

  select(list[(index + list.length) % list.length]!.id);
}

function save() {
  if (isSaved(view)) return say("Change a tab before saving again");

  const id = `saved-${Date.now()}`;

  view.sessions.unshift({
    ...structuredClone(view.current),
    id,
    title: new Date().toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short",
    }),
    ago: "just now",
  });
  view.savedAs = id;
  search.value = view.query = "";
  select(id);
  find(`[data-id="${id}"]`).classList.add("added");
  say("Session saved");
}

function rename() {
  if (view.selected === "current") return say("Select a saved session");

  view.renaming = view.selected;
  select(view.selected);

  const form = find<HTMLFormElement>("[data-rename]");
  const input = form.querySelector("input")!;

  const done = (keep: boolean) => {
    if (!view.renaming) return;

    if (keep && input.value.trim()) selection(view).title = input.value.trim();

    view.renaming = undefined;
    render();
  };

  input.select();
  input.addEventListener("blur", () => done(true));
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    done(true);
  });
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") done(false);
  });
}

function remove() {
  const index = view.sessions.findIndex(({ id }) => id === view.selected);
  const session = view.sessions[index];

  if (!session) return say("Select a saved session");

  view.sessions.splice(index, 1);
  select("current");
  say("Session deleted", () => {
    view.sessions.splice(index, 0, session);
    select(session.id);
  });
}

function retag() {
  const session = selection(view);
  const names = Object.keys(tags);

  session.tag = names[(names.indexOf(session.tag ?? "") + 1) % names.length];
  render();
}

let opener: HTMLElement | undefined;

function togglePalette(open = palette.hidden) {
  if (open) opener = document.activeElement as HTMLElement;

  palette.hidden = !open;

  // The palette covers the rest of the popup, so focus must not reach it.
  for (const part of popup.querySelectorAll<HTMLElement>(
    ":scope > :not([data-palette])",
  ))
    part.inert = !palette.hidden;

  if (!open) {
    const key = opener?.dataset.key;

    // A render can have replaced the opener, so look it up again by its key.
    const target = key ? find(`[data-key="${key}"]`) : opener;

    paletteInput.blur();
    target?.focus({ preventScroll: true });
    opener = undefined;

    return;
  }

  paletteInput.value = "";
  listCommands();
  paletteInput.focus({ preventScroll: true });
}

function listCommands() {
  const query = paletteInput.value.trim().toLowerCase();

  paletteList.replaceChildren(
    ...keymap
      .filter(
        ({ id, action }) =>
          id !== "palette" && action.toLowerCase().includes(query),
      )
      .map(({ id, action, keys }) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        const hint = document.createElement("kbd");

        button.type = "button";
        button.textContent = action;
        hint.textContent = keys.join(" + ");
        button.append(hint);
        button.addEventListener("click", () => run(id));
        item.append(button);

        return item;
      }),
  );
}

const commands: Record<CommandId, () => void> = {
  palette: () => togglePalette(),
  save,
  rename,
  search: () => search.focus({ preventScroll: true }),
  current: () => select("current"),
  next: () => step(1),
  previous: () => step(-1),
  delete: remove,
};

function run(id: CommandId) {
  const key = find(`[data-command="${id}"]`);

  key.classList.add("down");
  setTimeout(() => key.classList.remove("down"), 160);
  if (id !== "palette") togglePalette(false);
  commands[id]();
}

popup.addEventListener("click", (ev) => {
  const button = (ev.target as Element).closest("button");

  if (!button) return;

  const { pick, rowAction, collapse, remove: tab } = button.dataset;

  if (pick) select(pick);
  else if ("save" in button.dataset) save();
  else if ("theme" in button.dataset)
    popup.dataset.theme = popup.dataset.theme === "dark" ? "light" : "dark";
  else if (collapse) {
    const tabs = selection(view).windows[Number(collapse)]!;

    if (!view.collapsed.delete(tabs)) view.collapsed.add(tabs);
    render();
  } else if (tab) {
    const [window, index] = tab.split(":").map(Number) as [number, number];
    const { windows } = selection(view);

    windows[window]!.splice(index, 1);
    if (!windows[window]!.length) windows.splice(window, 1);
    if (view.selected === "current") view.savedAs = undefined;
    render();
  } else if (rowAction) {
    select(button.closest<HTMLElement>("[data-id]")!.dataset.id!);

    const session = selection(view);

    if (rowAction === "rename") rename();
    else if (rowAction === "delete") remove();
    else if (rowAction === "tag") retag();
    else
      say(
        rowAction === "open"
          ? `Would open ${plural(session.windows.length, "window")}, ${plural(tabCount(session), "tab")}`
          : `Would open ${plural(tabCount(session), "tab")} in this window`,
      );
  }
});

search.addEventListener("input", () => {
  view.query = search.value.trim();
  render();
});

search.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape") return;

  search.value = view.query = "";
  search.blur();
  render();
});

paletteInput.addEventListener("input", listCommands);
palette.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") togglePalette(false);

  if (ev.key === "Enter" && ev.target === paletteInput) {
    ev.preventDefault();
    paletteList.querySelector("button")?.click();
  }
});
palette.addEventListener("click", (ev) => {
  if (ev.target === palette) togglePalette(false);
});

for (const key of section.querySelectorAll<HTMLElement>("[data-command]"))
  key.addEventListener("click", () => run(key.dataset.command as CommandId));

// Left focused, the boxes would swallow keys meant for the rest of the page.
const inView = watchInView(section, (visible) => {
  if (visible) return;

  // Closing the palette can hand focus back to the search box, so blur that last.
  togglePalette(false);
  search.blur();
});

addEventListener("keydown", (ev) => {
  const binding = resolveKeybinding(ev);

  if (!binding || !inView()) return;
  if (binding.id !== "palette" && (!palette.hidden || !isPlainKey(ev))) return;

  ev.preventDefault();
  run(binding.id);
});
