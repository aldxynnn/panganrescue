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

export function PanganRescueMark({ size = "md", className }: PanganRescueMarkProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 44 44"
      fill="currentColor"
      className={cn("shrink-0", MARK_SIZE_CLASSES[size], className)}
    >
      <path
        fillRule="evenodd"
        d="M1.5 20h41a20.5 20.5 0 0 1-17.1 17.8L22 42l-3.4-4.2A20.5 20.5 0 0 1 1.5 20ZM13.47 25.86Q22 35.86 30.53 25.86A1.35 1.35 0 0 0 28.47 24.14Q22 31.75 15.53 24.14A1.35 1.35 0 0 0 13.47 25.86Z"
      />
      <path d="M20 17C10 17 4.5 11.6 4 4.4 13 4 20 7.5 20 17Z" />
      <path
        className="pr-leaf"
        fill="#e85825"
        d="M23 17C23 6 29.4 1 39 1c-.4 9.4-5.4 15.8-16 16Z"
      />
    </svg>
  );
}
export function PanganRescueLogo({
  size = "md",
  className,
}: {
  size?: "sm" | "md";
  className?: string;
  showTag?: boolean;
  tagLabel?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 font-extrabold tracking-[-.065em]",
        size === "sm" ? "text-lg" : "text-[18px] sm:text-[22px]",
        className,
      )}
    >
      <PanganRescueMark size={size} />
      PanganRescue
    </span>
  );
}
