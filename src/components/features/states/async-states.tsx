"use client";

import Link from "next/link";
import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/i18n/i18n-provider";

export function RescueFeedSkeleton({ rows = 3 }: { rows?: number }) {
  const { dict } = useI18n();

  return (
    <div className="space-y-3" aria-label={dict.common.loadingRescueFeed} role="status">
      {Array.from({ length: rows }).map((_, index) => (
        <Card key={index} className="p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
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
      <CardContent className="flex flex-col items-center justify-center px-5 py-10 text-center sm:px-6">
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

export function OperationalErrorState({ title, message, onRetry }: OperationalErrorStateProps) {
  const { dict } = useI18n();
  const resolvedTitle = title ?? dict.common.errorDefaultTitle;

  return (
    <Card className="border-status-critical/40 bg-surface" role="alert">
      <CardContent className="flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-status-criticalTint text-status-criticalInk">
            <AlertTriangle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink-primary">{resolvedTitle}</h3>
            <p className="mt-1 break-words text-sm text-ink-secondary">{message}</p>
          </div>
        </div>
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry} type="button" className="shrink-0">
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {dict.common.retry}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
