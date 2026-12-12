import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5",
  {
    variants: {
      variant: {
        default: "border-border bg-subtle text-ink-primary",
        brand: "border-brand/25 bg-brand-mint text-brand",
        terracotta: "border-brand-terracotta/30 bg-brand-terracottaTint text-brand-terracotta",
        ok: "border-status-ok/30 bg-brand-mint text-status-ok",
        urgent: "border-status-urgent/35 bg-status-urgentTint text-status-urgentInk",
        critical: "border-status-critical/35 bg-status-criticalTint text-status-criticalInk",
        expired: "border-status-expired/35 bg-subtle text-status-expiredInk",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
