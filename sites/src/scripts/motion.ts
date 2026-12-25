export const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Tracks whether the element crosses the middle of the viewport. */
export function watchInView(el: Element, onChange?: (inView: boolean) => void) {
  let inView = false;

  new IntersectionObserver(
    ([entry]) => {
      inView = entry!.isIntersecting;
      onChange?.(inView);
    },
    { rootMargin: "-50% 0px -50% 0px" },
  ).observe(el);

  return () => inView;
}

/** One tab stop for a set of buttons; arrow keys move inside it. */
export function rove(container: HTMLElement) {
  const buttons = [...container.querySelectorAll<HTMLButtonElement>("button")];

  container.addEventListener("focusin", (ev) => {
    for (const button of buttons)
      button.tabIndex = button === ev.target ? 0 : -1;
  });

  container.addEventListener("keydown", (ev) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      ev.key
    ];

    if (!step) return;

    const from = buttons.indexOf(document.activeElement as HTMLButtonElement);

    ev.preventDefault();
    buttons[(from + step + buttons.length) % buttons.length]?.focus();
  });
}

/** True when a key press belongs to the page, not to a field or a browser shortcut. */
export const isPlainKey = (ev: KeyboardEvent) =>
  !ev.repeat &&
  !ev.altKey &&
  !ev.metaKey &&
  !(ev.target as Element).closest("input, textarea, [contenteditable]");
