// Adapted from the shadcn/ui New York input. The search field shares its border
// and focus indicator with its icon, so the surrounding label owns those styles.
import type { ComponentProps } from "react";

export function Input({ className = "", type, ...props }: ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={`h-9 w-full min-w-0 bg-transparent outline-none disabled:opacity-50 ${className}`}
      {...props}
    />
  );
}
