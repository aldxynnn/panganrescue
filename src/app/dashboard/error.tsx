"use client";

import { OperationalErrorState } from "@/components/features/states/async-states";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="py-6">
      <OperationalErrorState
        title="Dashboard data stream interrupted"
        message={error.message || "Unable to fetch dashboard operations data."}
        onRetry={reset}
      />
    </div>
  );
}
