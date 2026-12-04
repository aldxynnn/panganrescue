"use client";

import { OperationalErrorState } from "@/components/features/states/async-states";
import { useI18n } from "@/lib/i18n/i18n-provider";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { dict } = useI18n();

  return (
    <div className="py-6">
      <OperationalErrorState
        title={dict.dashboard.errorTitle}
        message={error.message || dict.dashboard.errorFallback}
        onRetry={reset}
      />
    </div>
  );
}
