"use client";

import { FileClock, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { AdminAuditLogPanel } from "@/components/features/admin/admin-audit-log-panel";
import { AdminOrganizationsView } from "@/components/features/admin/admin-organizations-view";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";

export type AdminConsoleTab = "organizations" | "audit";

interface AdminOperationsConsoleProps {
  initialTab?: AdminConsoleTab;
}

export function AdminOperationsConsole({
  initialTab = "organizations",
}: AdminOperationsConsoleProps) {
  const { dict } = useI18n();
  const [activeTab, setActiveTab] = useState<AdminConsoleTab>(initialTab);

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      {/* Accessible Admin Console Section Tabs */}
      <div
        role="tablist"
        aria-label={dict.admin.tabsAria}
        className="inline-flex w-full max-w-full flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface p-1.5 sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          id="admin-tab-organizations"
          aria-selected={activeTab === "organizations"}
          aria-controls="admin-panel-organizations"
          data-testid="admin-tab-organizations"
          onClick={() => setActiveTab("organizations")}
          className={cn(
            "inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors sm:flex-initial",
            activeTab === "organizations"
              ? "bg-brand text-white"
              : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
          )}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{dict.admin.tabOrganizations}</span>
        </button>

        <button
          type="button"
          role="tab"
          id="admin-tab-audit"
          aria-selected={activeTab === "audit"}
          aria-controls="admin-panel-audit"
          data-testid="admin-tab-audit"
          onClick={() => setActiveTab("audit")}
          className={cn(
            "inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors sm:flex-initial",
            activeTab === "audit"
              ? "bg-brand text-white"
              : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
          )}
        >
          <FileClock className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{dict.admin.tabAuditLogs}</span>
        </button>
      </div>

      {activeTab === "organizations" ? (
        <div
          role="tabpanel"
          id="admin-panel-organizations"
          aria-labelledby="admin-tab-organizations"
        >
          <AdminOrganizationsView />
        </div>
      ) : (
        <div role="tabpanel" id="admin-panel-audit" aria-labelledby="admin-tab-audit">
          <AdminAuditLogPanel />
        </div>
      )}
    </div>
  );
}
