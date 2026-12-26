import { still, watchInView } from "./motion";

type State = "open" | "saved" | "closed";

const hero = document.querySelector<HTMLElement>("#top")!;
const find = <T extends HTMLElement>(selector: string) =>
  hero.querySelector<T>(selector)!;

const strip = find("[data-strip]");
const stage = find("[data-stage]");
const flying = find("[data-flying]");
const action = find("[data-action]");
const label = find("[data-label]");
const counter = find("[data-count]");

let state: State = "open";
let busy = false;
let countTick: Animation | undefined;

const tabs = () => [...strip.querySelectorAll<HTMLElement>("[data-tab]")];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const labels: Record<State, (count: number) => string> = {
  open: (count) => `Save all ${count} tabs`,
  saved: () => "Now close them",
  closed: (count) => `Bring back all ${count}`,
};

function enter(next: State) {
  state = next;
  action.textContent = labels[state](tabs().length);
}

/** Throws one tab along an arc between the strip and the folder. */
async function fly(tab: HTMLElement, toFolder: boolean, delay: number) {
  if (still) return;

  const box = stage.getBoundingClientRect();
  const from = tab.getBoundingClientRect();
  const tabX = from.left + from.width / 2 - box.left;
  const tabY = from.top + from.height / 2 - box.top;
  const slotX = box.width * (0.24 + Math.random() * 0.5);
  const slotY = box.height * 0.92;
  const lift = Math.min(tabY, slotY) - 30 - Math.random() * 60;
  const spin = (Math.random() - 0.5) * 260;

  await wait(delay);

  const card = document.createElement("i");

  card.style.setProperty(
    "--site",
    tab.querySelector<HTMLElement>("i")!.style.background,
  );
  card.style.offsetPath = `path("M${tabX} ${tabY} Q${slotX} ${lift} ${slotX} ${slotY}")`;
  flying.append(card);

  // Inside `transform`, because the scale and rotate properties would bend the path too.
  const frames = [
    { offsetDistance: "0%", transform: "scale(0.5)" },
    { offsetDistance: "100%", transform: `rotate(${spin}deg)` },
  ];

  await card.animate(toFolder ? frames : frames.reverse(), {
    duration: 760,
    easing: toFolder
      ? "cubic-bezier(.45,.05,.8,.6)"
      : "cubic-bezier(.2,.5,.5,1)",
    fill: "forwards",
  }).finished;
  card.remove();
}

async function save() {
  const all = tabs();
  let kept = 0;

  label.textContent = "Saved just now";
  if (!still)
    label.animate(
      [
        { opacity: 0, transform: "scale(1.38) rotate(-7deg)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 260, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
    );
  counter.textContent = "0";

  await Promise.all(
    all.map(async (tab, i) => {
      await fly(tab, true, i * 24);
      counter.textContent = String(++kept);

      if (!still) {
        countTick?.cancel();
        countTick = counter.animate(
          [
            {
              transform: "translateY(-3px) scale(1.16)",
              color: "var(--tomato)",
            },
            { transform: "none", color: "inherit" },
          ],
          { duration: 150, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
        );
      }
    }),
  );

  if (!still)
    stage.animate(
      [
        { transform: "none" },
        { transform: "scale(1.02, 0.975)" },
        { transform: "scale(0.99, 1.015)" },
        { transform: "none" },
      ],
      { duration: 380, easing: "ease-out" },
    );

  enter("saved");
}

async function close() {
  const all = tabs().reverse();

  if (still) {
    for (const tab of all) tab.style.display = "none";
    enter("closed");
    return;
  }

  for (const tab of all) {
    tab.classList.remove("fresh");
    tab.classList.add("closing");
    await wait(14);
  }

  await wait(160);

  for (const tab of all) {
    tab.style.display = "none";
    tab.classList.remove("closing");
  }

  enter("closed");
}

async function restore() {
  const all = tabs();

  for (const tab of all) {
    tab.style.display = "";
    tab.style.visibility = "hidden";
  }

  await Promise.all(
    all.map(async (tab, i) => {
      await fly(tab, false, i * 24);
      tab.style.visibility = "";
    }),
  );

  enter("open");
}

action.addEventListener("click", async () => {
  if (busy) return;

  busy = true;
  await { open: save, saved: close, closed: restore }[state]();
  busy = false;

  find("[data-status]").textContent = {
    open: `${tabs().length} tabs open again.`,
    saved: `${counter.textContent} tabs saved.`,
    closed: "All tabs closed. The saved ones are still here.",
  }[state];
});

// Tabs keep opening until you save them, or run out of things to look up.
if (!still) {
  const more = JSON.parse(
    document.querySelector("#more-tabs")!.textContent!,
  ) as [title: string, color: string][];
  const inView = watchInView(hero);

  const timer = setInterval(() => {
    if (busy || state !== "open" || document.hidden || !inView()) return;

    const next = more.shift();

    if (!next) return clearInterval(timer);

    const tab = tabs()[0]!.cloneNode(true) as HTMLElement;

    tab.querySelector("i")!.style.background = next[1];
    tab.querySelector("span")!.textContent = next[0];
    tab.classList.add("fresh");
    strip.append(tab);
    enter("open");
    action.animate(
      [
        { transform: "none" },
        { transform: "scale(1.03)" },
        { transform: "none" },
      ],
      { duration: 190, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
    );
  }, 4200);
}
