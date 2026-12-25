import { favicon, plural, saved, tags } from "@/data/sessions";
import type { Session, Tab } from "@/data/sessions";

export interface View {
  current: Session;
  /** The session the open tabs were saved as, until one of them changes. */
  savedAs?: string;
  sessions: Session[];
  selected: string;
  query: string;
  /** Holds the windows themselves, because removing one shifts the indexes. */
  collapsed: Set<Tab[]>;
  renaming?: string;
}

export const icon = (name: string) =>
  `<svg aria-hidden="true"><use href="#icon-${name}"/></svg>`;

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

const matches = (text: string, query: string) =>
  text.toLowerCase().includes(query.toLowerCase());

function highlight(text: string, query: string) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;

  if (at === -1) return escape(text);

  const end = at + query.length;

  return `${escape(text.slice(0, at))}<mark>${escape(text.slice(at, end))}</mark>${escape(text.slice(end))}`;
}

const facts = (...parts: (string | undefined)[]) =>
  `<span class="facts">${parts
    .filter(Boolean)
    .map((part) => `<span>${part}</span>`)
    .join('<span class="sep">&middot;</span>')}</span>`;

export const tabCount = (session: Session) => session.windows.flat().length;

export const visible = ({ sessions, query }: View) =>
  sessions.filter(
    ({ title, windows }) =>
      matches(title, query) ||
      windows.flat().some(([tab]) => matches(tab, query)),
  );

export const selection = ({ current, sessions, selected }: View) =>
  sessions.find(({ id }) => id === selected) ?? current;

/** False again once that saved session is deleted. */
export const isSaved = ({ sessions, savedAs }: View) =>
  sessions.some(({ id }) => id === savedAs);

/** The same three most common sites the extension lists, then the rest. */
function siteChips(windows: Tab[][]) {
  const counts = new Map<string, number>();

  for (const [, domain] of windows.flat())
    counts.set(domain, (counts.get(domain) ?? 0) + 1);

  const top = [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, 3);
  const others =
    windows.flat().length - top.reduce((sum, [, count]) => sum + count, 0);
  const label = (domain: string) =>
    domain.split(".").length === 2 ? domain.split(".")[0] : domain;

  return `<span class="chips">${top
    .map(([domain, count]) => `<span><b>${count}</b> ${label(domain)}</span>`)
    .join("")}${others ? `<span>${others} others</span>` : ""}</span>`;
}

const actions = [
  ["open", "Restore session"],
  ["tab", "Open in this window"],
  ["rename", "Rename session"],
  ["tag", "Change tag"],
  ["delete", "Delete session"],
];

export function renderList(view: View) {
  const { current, selected, query, renaming } = view;
  const rows = visible(view);

  const row = (session: Session) => `
    <li class="row" data-id="${session.id}" ${session.id === selected ? "data-selected" : ""} style="--band: ${tags[session.tag ?? ""]?.bg ?? "hsl(var(--line))"}">
      ${
        session.id === renaming
          ? `<form data-rename><input data-key="pick-${session.id}" value="${escape(session.title)}" aria-label="Session name" /></form>`
          : `<button type="button" class="pick" data-key="pick-${session.id}" data-pick="${session.id}" aria-pressed="${session.id === selected}">
        <strong>${highlight(session.title, query)}</strong>
        ${facts(plural(session.windows.length, "window"), plural(tabCount(session), "tab"), session.ago, session.tag?.toUpperCase())}
        ${siteChips(session.windows)}
      </button>
      <span class="hover">${actions
        .map(
          ([name, label]) =>
            `<button type="button" data-row-action="${name}" data-key="${name}-${session.id}" aria-label="${label}" title="${label}">${icon(name!)}</button>`,
        )
        .join("")}</span>`
      }
    </li>`;

  return `
    <div class="row now" ${selected === current.id ? "data-selected" : ""}>
      <button type="button" class="pick" data-key="pick-now" data-pick="${current.id}" aria-pressed="${selected === current.id}">
        <strong>Current session</strong>
        ${facts(plural(current.windows.length, "window"), plural(tabCount(current), "tab"))}
        ${siteChips(current.windows)}
      </button>
      <button type="button" class="save" data-key="save" data-save ${isSaved(view) ? "disabled" : ""}>Save</button>
    </div>
    ${rows.length ? `<ul>${rows.map(row).join("")}</ul>` : `<p class="empty">No session or tab matches “${escape(query)}”.</p>`}`;
}

export function renderPane(view: View) {
  const { query, collapsed } = view;
  const session = selection(view);
  const isCurrent = session === view.current;
  const found = session.windows
    .flat()
    .filter(([title]) => matches(title, query));
  const tag = session.tag && tags[session.tag];

  const window = (tabs: Tab[], index: number) => {
    const shown = tabs.filter(([title]) => matches(title, query));

    if (!shown.length) return "";

    const closed = collapsed.has(tabs);

    return `
      <li>
        <div class="window">
          ${icon("window")}<span>Window ${index + 1}</span><i></i>
          <span>${query ? `${shown.length} of ${plural(tabs.length, "tab")}` : plural(tabs.length, "tab")}</span>
          <button type="button" data-collapse="${index}" data-key="fold-${session.id}-${index}" aria-expanded="${!closed}" aria-label="${closed ? "Show" : "Hide"} the tabs in window ${index + 1}">${icon(closed ? "expand" : "collapse")}</button>
        </div>
        ${
          closed
            ? ""
            : `<ul>${shown
                .map(
                  (tab) => `
          <li class="tab">
            <i style="background: ${favicon(tab[1])}">${tab[1][0]!.toUpperCase()}</i>
            <span>${highlight(tab[0], query)}</span>
            <small>${tab[1]}</small>
            <button type="button" data-remove="${index}:${tabs.indexOf(tab)}" aria-label="${isCurrent ? "Close tab" : "Remove from session"}">${icon(isCurrent ? "close" : "delete")}</button>
          </li>`,
                )
                .join("")}</ul>`
        }
      </li>`;
  };

  return `
    <div class="title">
      <strong>${isCurrent ? "Current session" : escape(session.title)}</strong>
      ${facts(
        isCurrent ? "Open now" : undefined,
        plural(session.windows.length, "window"),
        query
          ? `<b>${found.length} of ${plural(tabCount(session), "tab")} match</b>`
          : plural(tabCount(session), "tab"),
        tag &&
          `<em style="background: ${tag.bg}; color: ${tag.text}">${session.tag}</em>`,
      )}
    </div>
    ${found.length ? `<ul class="windows" tabindex="0" aria-label="Windows and tabs">${session.windows.map(window).join("")}</ul>` : `<p class="empty">No tab in this session matches “${escape(query)}”.</p>`}`;
}

export const summary = ({ sessions }: View) =>
  `${plural(sessions.length, "session")} &middot; ${plural(
    sessions.reduce((sum, session) => sum + tabCount(session), 0),
    "tab",
  )}`;

export const firstView = (current: Session): View => ({
  current,
  sessions: structuredClone(saved),
  selected: "talk",
  query: "",
  collapsed: new Set(),
});
