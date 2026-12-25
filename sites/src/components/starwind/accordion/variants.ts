import { tv } from "tailwind-variants";

export const accordion = tv({
  base: "border-t-2 border-current",
});

export const accordionContent = tv({
  base: [
    "overflow-hidden",
    "data-[state=closed]:animate-accordion-up data-[state=closed]:h-0",
    "data-[state=open]:animate-accordion-down",
  ],
});

export const accordionItem = tv({
  base: "border-b-2 border-current",
});

export const accordionTrigger = tv({
  base: [
    "flex w-full items-center justify-between gap-4 py-5 text-start",
    "font-(family-name:--sign) text-3xl leading-none font-extrabold uppercase hover:text-(--marigold)",
    "[&[data-state=open]>svg]:rotate-180",
    "disabled:pointer-events-none disabled:opacity-60",
  ],
});
