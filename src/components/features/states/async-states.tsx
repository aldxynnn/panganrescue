import Link from "next/link";
import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function RescueFeedSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-label="Loading rescue feed" role="status">
      {Array.from({ length: rows }).map((_, index) => (
        <Card key={index} className="p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <div className="mt-4 flex items-center justify-between">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-8 w-24" />
          </div>
        </Card>
      ))}
    </div>
  );
}

interface ActionableEmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
}

export function ActionableEmptyState({
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: ActionableEmptyStateProps) {
  return (
    <Card className="border-dashed bg-surface">
      <CardContent className="flex flex-col items-center justify-center px-6 py-10 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-subtle text-ink-secondary">
          <Inbox className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <h3 className="text-base font-semibold tracking-tight text-ink-primary">{title}</h3>
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-secondary">{description}</p>
        {actionLabel && actionHref ? (
          <Button asChild className="mt-5" size="sm">
            <Link href={actionHref}>{actionLabel}</Link>
          </Button>
        ) : null}
        {actionLabel && !actionHref && onAction ? (
          <Button className="mt-5" size="sm" onClick={onAction} type="button">
            {actionLabel}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

interface OperationalErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function OperationalErrorState({
  title = "Unable to load operational data",
  message,
  onRetry,
}: OperationalErrorStateProps) {
  return (
    <Card className="border-status-critical/40 bg-surface" role="alert">
      <CardContent className="flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-50 text-status-critical">
            <AlertTriangle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink-primary">{title}</h3>
            <p className="mt-1 text-sm text-ink-secondary">{message}</p>
          </div>
        </div>
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry} type="button">
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Retry
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
