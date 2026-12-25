export type Tab = [title: string, domain: string];

export interface Session {
  id: string;
  title: string;
  tag?: string;
  /** Written the way the extension writes it: "2 day", "12 min". */
  ago?: string;
  windows: Tab[][];
}

export const openWindows: Tab[][] = [
  [
    ["Flights to Lisbon, 12 to 19 May", "skyscanner.net"],
    ["Flights to Lisbon, 13 to 20 May", "skyscanner.net"],
    ["Flights to Porto, just in case", "skyscanner.net"],
    ["Is Lisbon hilly", "google.com"],
    ["How hilly is Lisbon really", "reddit.com"],
    ["Tram 28 timetable", "carris.pt"],
    ["Tram 28 alternatives", "reddit.com"],
    ["Best pastel de nata, ranked", "timeout.com"],
    ["Best pastel de nata, ranked (2)", "timeout.com"],
    ["Pastel de nata recipe", "bbcgoodfood.com"],
    ["Apartment in Alfama, sleeps 4", "airbnb.com"],
    ["Apartment in Graça, sleeps 2", "airbnb.com"],
    ["Carry-on size limits", "flytap.com"],
    ["Weather in Lisbon in May", "google.com"],
    ["Portuguese for beginners", "youtube.com"],
    ["How to say sorry in Portuguese", "google.com"],
    ["Fado bars that take bookings", "timeout.com"],
    ["Day trips to Sintra", "reddit.com"],
    ["Sintra tickets: sold out", "parquesdesintra.pt"],
  ],
  [
    ["Q3 planning, final", "docs.google.com"],
    ["Q3 planning, final v2", "docs.google.com"],
    ["Inbox (214)", "mail.google.com"],
    ["Calendar", "calendar.google.com"],
    ["Untitled document", "docs.google.com"],
    ["Untitled document", "docs.google.com"],
    ["CSS grid cheat sheet", "css-tricks.com"],
    ["center a div", "google.com"],
    ["center a div vertically", "stackoverflow.com"],
    ["Regex tester", "regex101.com"],
    ["Why is my regex slow", "stackoverflow.com"],
    ["How to abort a merge", "stackoverflow.com"],
    ["Standup notes", "docs.google.com"],
    ["Invoice template", "docs.google.com"],
    ["Time zones, visualised", "time.is"],
    ["Meeting in 4 minutes", "meet.google.com"],
  ],
  [
    ["Sourdough starter, day 1", "youtube.com"],
    ["Sourdough starter, day 4", "youtube.com"],
    ["Why does my starter smell", "reddit.com"],
    ["Is my starter dead", "reddit.com"],
    ["Reviving a dead starter", "reddit.com"],
    ["Strong flour vs plain flour", "bbcgoodfood.com"],
    ["Dutch oven alternatives", "seriouseats.com"],
    ["Proving basket or bowl", "seriouseats.com"],
    ["Banana bread, easy", "bbcgoodfood.com"],
    ["Bread knife reviews", "youtube.com"],
    ["Bakery near me", "google.com"],
    ["How long is bread safe", "google.com"],
  ],
];

/** Tabs that keep opening while the visitor reads the hero. */
export const moreTabs: Tab[] = [
  ["Do I need a plug adapter", "google.com"],
  ["Is 50 tabs a lot", "reddit.com"],
  ["Bakery near me, open now", "google.com"],
  ["Reopen closed tab shortcut", "google.com"],
  ["Untitled document", "docs.google.com"],
  ["Frozen pizza, ranked", "seriouseats.com"],
  ["Flights to Lisbon, 14 to 21 May", "skyscanner.net"],
];

export const saved: Session[] = [
  {
    id: "autosave",
    title: "Autosave",
    tag: "Autosave",
    ago: "12 min",
    windows: [
      [
        ["Inbox (217)", "mail.google.com"],
        ["Standup notes", "docs.google.com"],
        ["Bakery near me, open late", "google.com"],
      ],
    ],
  },
  {
    id: "shelf",
    title: "Kitchen shelf project",
    tag: "Home",
    ago: "2 day",
    windows: [
      [
        ["Oak board, 200 x 30 cm", "ikea.com"],
        ["Shelf brackets that hold books", "ikea.com"],
        ["How to find a stud", "youtube.com"],
        ["How to patch drywall", "youtube.com"],
      ],
      [
        ["Spirit level reviews", "reddit.com"],
        ["Drill bits, set of 10", "ikea.com"],
      ],
    ],
  },
  {
    id: "talk",
    title: "Conference talk",
    tag: "Work",
    ago: "5 day",
    windows: [
      [
        ["Slides, version 9", "docs.google.com"],
        ["How to open a talk", "youtube.com"],
        ["How to stop saying um", "youtube.com"],
        ["Free icons", "github.com"],
        ["Demo app", "github.com"],
        ["Speaker travel policy", "docs.google.com"],
      ],
      [
        ["Flights to Berlin", "skyscanner.net"],
        ["Hotels near the venue", "booking.com"],
        ["Currywurst, ranked", "timeout.com"],
      ],
    ],
  },
  {
    id: "tax",
    title: "Tax documents 2025",
    tag: "Home",
    ago: "3 mo",
    windows: [
      [
        ["Annual statement", "docs.google.com"],
        ["Invoice ledger 2025", "docs.google.com"],
        ["What counts as a home office", "reddit.com"],
        ["Is a standing desk deductible", "reddit.com"],
      ],
    ],
  },
];

export const tags: Record<string, { bg: string; text: string }> = {
  Home: { bg: "#b8801e", text: "#101a17" },
  Work: { bg: "#2f6d8f", text: "#fbf6e9" },
  Autosave: { bg: "#0e5d51", text: "#fbf6e9" },
};

export const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

const faviconColors = [
  "#c23822",
  "#2f6d8f",
  "#b8801e",
  "#0e5d51",
  "#7a4b8c",
  "#4a5b55",
  "#d4663c",
];

export const favicon = (domain: string) =>
  faviconColors[
    [...domain].reduce((sum, char) => sum + char.charCodeAt(0), 0) %
      faviconColors.length
  ]!;
