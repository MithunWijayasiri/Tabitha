import { tv } from "tailwind-variants";

export const tabs = tv({
  base: "",
});

export const tabsContent = tv({
  base: "",
});

export const tabsList = tv({
  base: "flex w-full flex-wrap gap-x-7 gap-y-2",
});

export const tabsTrigger = tv({
  base: [
    "border-b-5 border-transparent pt-1 pb-1.5",
    "font-(family-name:--sign) text-3xl leading-none font-extrabold whitespace-nowrap uppercase",
    "hover:border-(--ink)/30 data-[state=active]:border-(--tomato)",
    "disabled:pointer-events-none disabled:opacity-60",
  ],
});
