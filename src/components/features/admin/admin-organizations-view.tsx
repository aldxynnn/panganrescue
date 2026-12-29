"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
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
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import type { AdminOrganizationRecord } from "@/services/admin";

export function AdminOrganizationsView() {
  const { dict } = useI18n();
  const queryClient = useQueryClient();
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [verifiedFilter, setVerifiedFilter] = useState<string>("all");
  const [searchText, setSearchText] = useState<string>("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (roleFilter !== "all") params.set("role", roleFilter);
    if (verifiedFilter !== "all") params.set("verified", verifiedFilter);
    if (searchText.trim().length > 0) params.set("search", searchText.trim());
    return params.toString();
  }, [roleFilter, verifiedFilter, searchText]);

  const orgsQuery = useQuery({
    queryKey: ["admin", "organizations", roleFilter, verifiedFilter, searchText.trim()],
    queryFn: async () => {
      const response = await fetch(`/api/admin/organizations?${queryString}`);
      const json = (await response.json()) as {
        organizations?: AdminOrganizationRecord[];
        error?: { message?: string };
      };
      if (!response.ok || !json.organizations) {
        throw new Error(json.error?.message ?? dict.admin.loadErrorFallback);
      }
      return json.organizations;
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (payload: { profileId: string; verified: boolean }) => {
      setPendingId(payload.profileId);
      setActionError(null);
      const response = await fetch("/api/admin/organizations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await response.json()) as {
        organization?: AdminOrganizationRecord;
        error?: { message?: string };
      };
      if (!response.ok || !json.organization) {
        throw new Error(json.error?.message ?? dict.admin.updateErrorFallback);
      }
      return json.organization;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "organizations"] });
    },
    onError: (err: Error) => {
      setActionError(err.message);
    },
    onSettled: () => {
      setPendingId(null);
    },
  });

  const organizations = orgsQuery.data ?? [];
  const verifiedCount = organizations.filter((org) => org.verified).length;
  const pendingCount = organizations.length - verifiedCount;

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            {dict.admin.eyebrow}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            {dict.admin.title}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{dict.admin.subtitle}</p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void orgsQuery.refetch()}
          disabled={orgsQuery.isFetching}
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", orgsQuery.isFetching && "animate-spin")}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          {dict.admin.refreshDirectory}
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <Card className="min-w-0">
          <CardContent className="p-3 sm:p-4">
            <p className="text-xs text-ink-secondary [overflow-wrap:anywhere]">
              {dict.admin.totalProfiles}
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-ink-primary tabular-nums sm:text-2xl">
              {organizations.length}
            </p>
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardContent className="p-3 sm:p-4">
            <p className="text-xs text-ink-secondary [overflow-wrap:anywhere]">
              {dict.admin.verifiedPartners}
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-status-ok tabular-nums sm:text-2xl">
              {verifiedCount}
            </p>
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardContent className="p-3 sm:p-4">
            <p className="text-xs text-ink-secondary [overflow-wrap:anywhere]">
              {dict.admin.pendingReview}
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-status-urgentInk tabular-nums sm:text-2xl">
              {pendingCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="min-w-0">
        <CardContent className="grid min-w-0 gap-3 p-4 sm:grid-cols-3">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="adminOrgSearch" className="text-xs text-ink-secondary">
              {dict.admin.searchLabel}
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-secondary"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <Input
                id="adminOrgSearch"
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder={dict.admin.searchPlaceholder}
                className="pl-9"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="adminRoleFilter" className="text-xs text-ink-secondary">
              {dict.admin.roleFilterLabel}
            </Label>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger id="adminRoleFilter" className="w-full min-w-0">
                <SelectValue placeholder={dict.admin.allRoles} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{dict.admin.allRoles}</SelectItem>
                <SelectItem value="donor">{dict.common.roles.donor}</SelectItem>
                <SelectItem value="recipient">{dict.common.roles.recipient}</SelectItem>
                <SelectItem value="courier">{dict.common.roles.courier}</SelectItem>
                <SelectItem value="admin">{dict.common.roles.admin}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="adminVerifiedFilter" className="text-xs text-ink-secondary">
              {dict.admin.statusFilterLabel}
            </Label>
            <Select value={verifiedFilter} onValueChange={setVerifiedFilter}>
              <SelectTrigger id="adminVerifiedFilter" className="w-full min-w-0">
                <SelectValue placeholder={dict.admin.allStatuses} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{dict.admin.allStatuses}</SelectItem>
                <SelectItem value="false">{dict.admin.pendingOnly}</SelectItem>
                <SelectItem value="true">{dict.admin.verifiedOnly}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {actionError ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-status-critical/40 bg-status-criticalTint px-4 py-3 text-xs text-status-criticalInk"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {orgsQuery.isLoading ? (
        <RescueFeedSkeleton rows={4} />
      ) : orgsQuery.isError ? (
        <OperationalErrorState
          message={
            orgsQuery.error instanceof Error
              ? orgsQuery.error.message
              : dict.admin.loadErrorFallback
          }
          onRetry={() => void orgsQuery.refetch()}
        />
      ) : organizations.length === 0 ? (
        <ActionableEmptyState
          title={dict.admin.emptyTitle}
          description={dict.admin.emptyDesc}
          actionLabel={dict.admin.emptyAction}
          onAction={() => {
            setRoleFilter("all");
            setVerifiedFilter("all");
            setSearchText("");
          }}
        />
      ) : (
        <>
          {/* Desktop Verification Table */}
          <Card className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-subtle text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    <th className="px-4 py-3">{dict.admin.colOrg}</th>
                    <th className="px-4 py-3">{dict.admin.colRoleType}</th>
                    <th className="px-4 py-3">{dict.admin.colAddress}</th>
                    <th className="px-4 py-3">{dict.admin.colStatus}</th>
                    <th className="px-4 py-3 text-right">{dict.admin.colAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-surface">
                  {organizations.map((org) => {
                    const isUpdating = pendingId === org.id && toggleMutation.isPending;

                    return (
                      <tr key={org.id} className="hover:bg-subtle/40">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-ink-primary">
                            {org.organization_name ?? org.full_name}
                          </p>
                          <p className="text-xs text-ink-secondary">{org.full_name}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant="brand"
                              className="font-mono text-xs uppercase tracking-wider"
                            >
                              {dict.common.roles[org.role]}
                            </Badge>
                            <span className="font-mono text-xs text-ink-secondary">
                              {dict.common.orgTypes[org.organization_type] ?? org.organization_type}
                            </span>
                          </div>
                        </td>
                        <td className="max-w-xs px-4 py-3.5 text-xs text-ink-secondary">
                          <span className="line-clamp-2">{org.address ?? "—"}</span>
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge
                            variant={org.verified ? "ok" : "urgent"}
                            className="font-mono text-xs uppercase tracking-wider"
                          >
                            {org.verified ? dict.common.verified : dict.common.pending}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant={org.verified ? "outline" : "default"}
                            disabled={isUpdating}
                            onClick={() =>
                              toggleMutation.mutate({
                                profileId: org.id,
                                verified: !org.verified,
                              })
                            }
                          >
                            {isUpdating ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                            ) : org.verified ? (
                              <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            )}
                            {org.verified ? dict.admin.revoke : dict.admin.verify}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Verification Cards */}
          <div className="space-y-3 md:hidden">
            {organizations.map((org) => {
              const isUpdating = pendingId === org.id && toggleMutation.isPending;

              return (
                <Card key={org.id} className="min-w-0">
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-ink-primary">
                          {org.organization_name ?? org.full_name}
                        </p>
                        <p className="text-xs text-ink-secondary">{org.full_name}</p>
                      </div>
                      <Badge
                        variant={org.verified ? "ok" : "urgent"}
                        className="shrink-0 font-mono text-xs uppercase tracking-wider"
                      >
                        {org.verified ? dict.common.verified : dict.common.pending}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                      <Badge variant="brand" className="font-mono text-xs uppercase tracking-wider">
                        {dict.common.roles[org.role]}
                      </Badge>
                      <span className="font-mono">
                        {dict.common.orgTypes[org.organization_type] ?? org.organization_type}
                      </span>
                    </div>

                    {org.address ? (
                      <p className="flex items-start gap-1.5 text-xs text-ink-secondary">
                        <MapPin
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="break-words">{org.address}</span>
                      </p>
                    ) : null}

                    <Button
                      type="button"
                      variant={org.verified ? "outline" : "default"}
                      className="min-h-[44px] w-full"
                      disabled={isUpdating}
                      onClick={() =>
                        toggleMutation.mutate({
                          profileId: org.id,
                          verified: !org.verified,
                        })
                      }
                    >
                      {isUpdating ? (
                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                      ) : org.verified ? (
                        <XCircle className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                      )}
                      {org.verified ? dict.admin.revokeFull : dict.admin.verifyFull}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
