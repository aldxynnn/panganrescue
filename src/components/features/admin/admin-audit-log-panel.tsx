"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  ActionableEmptyState,
  OperationalErrorState,
  RescueFeedSkeleton,
} from "@/components/features/states/async-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AUDIT_ACTION_TYPES,
  AUDIT_ENTITY_TYPES,
  extractAuditEntityRef,
  formatAuditMetadataSummary,
  type PaginatedAuditLogsResult,
} from "@/lib/domain/audit-log";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import type { AuditLogRow } from "@/types/database";

const PAGE_SIZE = 15;

function formatAuditTimestamp(iso: string, locale: "id" | "en"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function getActionBadgeVariant(action: string): "ok" | "brand" | "urgent" | "critical" | "default" {
  if (action === "claim.delivered_pod_verified" || action === "claim.delivered") {
    return "ok";
  }
  if (action === "claim.cancelled") {
    return "critical";
  }
  if (action === "system.demo_reseed" || action === "profile.verification_updated") {
    return "urgent";
  }
  if (action.startsWith("claim.") || action === "listing.created") {
    return "brand";
  }
  return "default";
}

export function AdminAuditLogPanel() {
  const { locale, dict } = useI18n();
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [entityFilter, setEntityFilter] = useState<string>("all");
  const [searchText, setSearchText] = useState<string>("");
  const [page, setPage] = useState<number>(1);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (actionFilter !== "all") params.set("action", actionFilter);
    if (entityFilter !== "all") params.set("entityType", entityFilter);
    if (searchText.trim().length > 0) params.set("search", searchText.trim());
    params.set("page", String(page));
    params.set("pageSize", String(PAGE_SIZE));
    return params.toString();
  }, [actionFilter, entityFilter, searchText, page]);

  const auditQuery = useQuery({
    queryKey: ["admin", "audit-logs", actionFilter, entityFilter, searchText.trim(), page],
    queryFn: async (): Promise<PaginatedAuditLogsResult> => {
      const response = await fetch(`/api/admin/audit-logs?${queryString}`, {
        cache: "no-store",
      });
      const json = (await response.json()) as PaginatedAuditLogsResult & {
        error?: { message?: string };
      };
      if (!response.ok || !Array.isArray(json.logs) || !json.pagination) {
        throw new Error(json.error?.message ?? dict.admin.audit.loadErrorFallback);
      }
      return json;
    },
  });

  const logs: AuditLogRow[] = auditQuery.data?.logs ?? [];
  const pagination = auditQuery.data?.pagination ?? {
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasPrev: false,
    hasNext: false,
  };

  function resolveActorRoleLabel(role: AuditLogRow["actor_role"]): string {
    if (role === "donor" || role === "recipient" || role === "courier" || role === "admin") {
      return dict.common.roles[role];
    }
    return dict.admin.audit.systemActor;
  }

  function resolveActionLabel(action: string): string {
    return dict.admin.audit.actions[action] ?? action;
  }

  function resolveEntityLabel(entityType: AuditLogRow["entity_type"]): string {
    return dict.admin.audit.entities[entityType] ?? entityType;
  }

  const pageStatusText = dict.admin.audit.pageStatusTemplate
    .replace("{page}", String(pagination.page))
    .replace("{totalPages}", String(pagination.totalPages))
    .replace("{total}", String(pagination.total));

  return (
    <div data-testid="admin-audit-log-panel" className="w-full min-w-0 max-w-full space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            {dict.admin.audit.eyebrow}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            {dict.admin.audit.title}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{dict.admin.audit.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="brand" className="font-mono text-[11px] tabular-nums">
            {dict.admin.audit.totalEntries}: {pagination.total}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void auditQuery.refetch()}
            disabled={auditQuery.isFetching}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", auditQuery.isFetching && "animate-spin")}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {dict.admin.audit.refreshLogs}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="min-w-0">
        <CardContent className="grid min-w-0 gap-3 p-4 sm:grid-cols-3">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="adminAuditSearch" className="text-xs text-ink-secondary">
              {dict.admin.audit.searchLabel}
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-secondary"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <Input
                id="adminAuditSearch"
                value={searchText}
                onChange={(event) => {
                  setSearchText(event.target.value);
                  setPage(1);
                }}
                placeholder={dict.admin.audit.searchPlaceholder}
                className="pl-9"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="adminAuditActionFilter" className="text-xs text-ink-secondary">
              {dict.admin.audit.actionFilterLabel}
            </Label>
            <Select
              value={actionFilter}
              onValueChange={(value) => {
                setActionFilter(value);
                setPage(1);
              }}
            >
              <SelectTrigger id="adminAuditActionFilter" className="w-full min-w-0">
                <SelectValue placeholder={dict.admin.audit.allActions} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{dict.admin.audit.allActions}</SelectItem>
                {AUDIT_ACTION_TYPES.map((action) => (
                  <SelectItem key={action} value={action}>
                    {resolveActionLabel(action)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="adminAuditEntityFilter" className="text-xs text-ink-secondary">
              {dict.admin.audit.entityFilterLabel}
            </Label>
            <Select
              value={entityFilter}
              onValueChange={(value) => {
                setEntityFilter(value);
                setPage(1);
              }}
            >
              <SelectTrigger id="adminAuditEntityFilter" className="w-full min-w-0">
                <SelectValue placeholder={dict.admin.audit.allEntities} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{dict.admin.audit.allEntities}</SelectItem>
                {AUDIT_ENTITY_TYPES.map((entityType) => (
                  <SelectItem key={entityType} value={entityType}>
                    {resolveEntityLabel(entityType)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {auditQuery.isLoading ? (
        <RescueFeedSkeleton rows={5} />
      ) : auditQuery.isError ? (
        <OperationalErrorState
          message={
            auditQuery.error instanceof Error
              ? auditQuery.error.message
              : dict.admin.audit.loadErrorFallback
          }
          onRetry={() => void auditQuery.refetch()}
        />
      ) : logs.length === 0 ? (
        <ActionableEmptyState
          title={dict.admin.audit.emptyTitle}
          description={dict.admin.audit.emptyDesc}
          actionLabel={dict.admin.audit.emptyAction}
          onAction={() => {
            setActionFilter("all");
            setEntityFilter("all");
            setSearchText("");
            setPage(1);
          }}
        />
      ) : (
        <>
          {/* Desktop Audit Table */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-subtle text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    <th className="px-4 py-3">{dict.admin.audit.colTime}</th>
                    <th className="px-4 py-3">{dict.admin.audit.colAction}</th>
                    <th className="px-4 py-3">{dict.admin.audit.colActor}</th>
                    <th className="px-4 py-3">{dict.admin.audit.colEntity}</th>
                    <th className="px-4 py-3">{dict.admin.audit.colDetails}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-surface">
                  {logs.map((row) => {
                    const entityRef = extractAuditEntityRef(row);
                    const summaryChips = formatAuditMetadataSummary(row);
                    const isPodVerified = row.metadata["pod_geofence_verified"] === true;

                    return (
                      <tr key={row.id} className="hover:bg-subtle/40">
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink-secondary tabular-nums">
                          {formatAuditTimestamp(row.created_at, locale)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant={getActionBadgeVariant(row.action)}
                              className="font-mono text-[10px]"
                            >
                              {resolveActionLabel(row.action)}
                            </Badge>
                            {isPodVerified ? (
                              <span className="inline-flex items-center gap-1 rounded bg-brand-mint px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand">
                                <ShieldCheck
                                  className="h-3 w-3"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                {dict.admin.audit.podVerifiedTag}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="rounded border border-border bg-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-ink-primary">
                            {resolveActorRoleLabel(row.actor_role)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <p className="text-xs font-medium text-ink-primary">
                            {resolveEntityLabel(row.entity_type)}
                          </p>
                          <p className="font-mono text-[11px] text-ink-secondary tabular-nums">
                            {entityRef ?? dict.admin.audit.noEntityRef}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {summaryChips.length > 0 ? (
                              summaryChips.map((chip) => (
                                <span
                                  key={`${row.id}-${chip}`}
                                  className="rounded border border-border bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink-secondary tabular-nums"
                                >
                                  {chip}
                                </span>
                              ))
                            ) : (
                              <span className="font-mono text-[11px] text-ink-secondary">—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Audit Cards */}
          <div className="space-y-3 md:hidden">
            {logs.map((row) => {
              const entityRef = extractAuditEntityRef(row);
              const summaryChips = formatAuditMetadataSummary(row);

              return (
                <Card key={row.id} className="min-w-0">
                  <CardContent className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <Badge
                        variant={getActionBadgeVariant(row.action)}
                        className="font-mono text-[10px]"
                      >
                        {resolveActionLabel(row.action)}
                      </Badge>
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-ink-secondary tabular-nums">
                        <Clock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        {formatAuditTimestamp(row.created_at, locale)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-medium text-ink-primary">
                        <FileText
                          className="h-3.5 w-3.5 text-brand"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {resolveEntityLabel(row.entity_type)}
                      </span>
                      <span className="font-mono text-[11px] text-ink-secondary tabular-nums">
                        {entityRef ?? dict.admin.audit.noEntityRef}
                      </span>
                      <span className="rounded border border-border bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-primary">
                        {resolveActorRoleLabel(row.actor_role)}
                      </span>
                    </div>

                    {summaryChips.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {summaryChips.map((chip) => (
                          <span
                            key={`${row.id}-m-${chip}`}
                            className="rounded border border-border bg-canvas px-2 py-0.5 font-mono text-[10px] text-ink-secondary tabular-nums"
                          >
                            {chip}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Pagination Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-xs">
            <p className="font-mono text-ink-secondary tabular-nums">{pageStatusText}</p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!pagination.hasPrev || auditQuery.isFetching}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                {dict.admin.audit.prevPage}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!pagination.hasNext || auditQuery.isFetching}
                onClick={() => setPage((prev) => prev + 1)}
              >
                {dict.admin.audit.nextPage}
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
