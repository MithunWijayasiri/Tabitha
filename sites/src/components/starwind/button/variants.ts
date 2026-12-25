import { tv } from "tailwind-variants";

export const button = tv({
  base: [
    "inline-flex items-center justify-center gap-2 rounded-[10px] border-3 border-(--ink) no-underline",
    "font-(family-name:--sign) leading-none font-extrabold whitespace-nowrap uppercase",
    "shadow-[0_5px_0_var(--ink)] transition-[translate,box-shadow,background-color] duration-100",
    "hover:translate-y-[2px] hover:shadow-[0_3px_0_var(--ink)]",
    "active:translate-y-[5px] active:shadow-[0_0_0_var(--ink)]",
    "disabled:pointer-events-none disabled:opacity-60",
    "data-disabled:pointer-events-none data-disabled:opacity-60",
  ],
  variants: {
    variant: {
      default: "bg-(--cream) text-(--ink) hover:bg-white",
      primary: "bg-(--tomato) text-(--cream) hover:bg-[#d5452c]",
    },
    size: {
      sm: "h-10 px-4 text-xl",
      md: "h-14 px-6 text-[1.6875rem]",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "md",
  },
});
