import { cn } from "@/lib/utils";

const MARK_SIZE_CLASSES = {
  sm: "h-7 w-7",
  md: "h-8 w-8",
  lg: "h-10 w-10",
} as const;

export interface PanganRescueMarkProps {
  size?: keyof typeof MARK_SIZE_CLASSES;
  className?: string;
}

/**
 * Minimal geometric PanganRescue brandmark combining a rescue location pin,
 * an inverted food-bowl arc, and a warm terracotta leaf sprout.
 */
export function PanganRescueMark({ size = "md", className }: PanganRescueMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", MARK_SIZE_CLASSES[size], className)}
    >
      <rect width="40" height="40" rx="10" fill="#0F5132" />
      <rect
        x="2.5"
        y="2.5"
        width="35"
        height="35"
        rx="8"
        stroke="#ECFDF5"
        strokeOpacity="0.2"
        strokeWidth="1"
      />
      {/* Geometric rescue location pin silhouette */}
      <path
        d="M20 7C14.477 7 10 11.477 10 17C10 22.85 15.8 29.25 19.12 32.68C19.6 33.18 20.4 33.18 20.88 32.68C24.2 29.25 30 22.85 30 17C30 11.477 25.523 7 20 7Z"
        fill="#FAFAF7"
      />
      {/* Food bowl basin */}
      <path d="M13.5 18.5H26.5A6.5 6.5 0 0 1 13.5 18.5Z" fill="#0F5132" />
      <rect x="13" y="17.25" width="14" height="1.5" rx="0.75" fill="#0F5132" />
      {/* Warm terracotta leaf & emerald sprout stem */}
      <path d="M20 16.5C20 12.8 22.8 10.8 25.5 11.2C25.2 14.2 23 16.5 20 16.5Z" fill="#C2410C" />
      <path
        d="M19.6 16.5C19.1 14.2 17.5 12.7 15.4 12.8"
        stroke="#0F5132"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface PanganRescueLogoProps {
  size?: "sm" | "md";
  showTag?: boolean;
  tagLabel?: string;
  className?: string;
}

export function PanganRescueLogo({
  size = "md",
  showTag = false,
  tagLabel = "ID-CORRIDOR",
  className,
}: PanganRescueLogoProps) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2.5", className)}>
      <PanganRescueMark size={size} />
      <span className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            "truncate font-bold tracking-tight text-ink-primary",
            size === "sm" ? "text-sm" : "text-base",
          )}
        >
          PanganRescue
        </span>
        {showTag ? (
          <span className="hidden rounded border border-border bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-secondary md:inline-block">
            {tagLabel}
          </span>
        ) : null}
      </span>
    </span>
  );
}
