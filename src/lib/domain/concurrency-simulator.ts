import { randomUUID } from "node:crypto";
import { z } from "@/lib/zod";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminSupabaseClient, isSupabaseServiceRoleConfigured } from "@/lib/supabase/admin";
import type { ConcurrencySimAttemptResult } from "@/types/database";

export const CONCURRENCY_SCENARIOS = ["double_claim", "urgent_contention"] as const;
export type ConcurrencyScenario = (typeof CONCURRENCY_SCENARIOS)[number];

export const simulateConcurrencyRequestSchema = z
  .object({
    scenario: z.enum(CONCURRENCY_SCENARIOS).optional().default("double_claim"),
    holdLockMs: z.coerce.number().int().min(15).max(100).optional().default(40),
  })
  .optional()
  .default({ scenario: "double_claim", holdLockMs: 40 });

export type SimulateConcurrencyInput = z.infer<typeof simulateConcurrencyRequestSchema>;

export const concurrencyRequestOutcomeSchema = z.object({
  id: z.enum(["request_a", "request_b"]),
  label: z.enum(["Request A", "Request B"]),
  actorLabel: z.string().min(1),
  httpStatus: z.union([z.literal(200), z.literal(409)]),
  statusLabel: z.string().min(1),
  outcomeCode: z.enum(["LOCK_ACQUIRED", "DOUBLE_CLAIM_PREVENTED"]),
  acquiredLock: z.boolean(),
  lockWaitMs: z.number().nonnegative(),
  durationMs: z.number().nonnegative(),
  startedAtOffsetMs: z.number().nonnegative(),
  completedAtOffsetMs: z.number().nonnegative(),
});

export const concurrencySimulationResultSchema = z.object({
  runId: z.string().uuid(),
  executedAt: z.string().datetime(),
  scenario: z.enum(CONCURRENCY_SCENARIOS),
  executionMode: z.enum(["postgres_for_update", "in_process_mutex"]),
  sqlIsolationStrategy: z.string().min(1),
  sqlLockClause: z.string().min(1),
  constraintGuard: z.string().min(1),
  lockWaitMs: z.number().nonnegative(),
  totalDurationMs: z.number().nonnegative(),
  requests: z.tuple([concurrencyRequestOutcomeSchema, concurrencyRequestOutcomeSchema]),
  invariants: z.object({
    totalRequests: z.literal(2),
    winners: z.number().int().nonnegative(),
    conflicts: z.number().int().nonnegative(),
    doubleClaims: z.number().int().nonnegative(),
    passed: z.boolean(),
  }),
});

export type ConcurrencyRequestOutcome = z.infer<typeof concurrencyRequestOutcomeSchema>;
export type ConcurrencySimulationResult = z.infer<typeof concurrencySimulationResultSchema>;

const SQL_ISOLATION_STRATEGY =
  "PostgreSQL READ COMMITTED + SELECT ... FOR UPDATE (Row-Level Exclusive Lock)";
const SQL_LOCK_CLAUSE =
  "SELECT * INTO v_listing FROM public.surplus_listings WHERE id = p_listing_id FOR UPDATE;";
const CONSTRAINT_GUARD =
  "claims_one_active_per_listing_idx (UNIQUE ON listing_id WHERE status <> 'cancelled')";

function roundMs(value: number): number {
  return Math.max(0, Math.round(value * 100) / 100);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildStatusLabel(acquired: boolean): string {
  return acquired ? "200 OK — Lock Acquired" : "409 Conflict — Double Claim Prevented";
}

function summarizeSimulation(params: {
  runId: string;
  scenario: ConcurrencyScenario;
  executionMode: "postgres_for_update" | "in_process_mutex";
  requestA: ConcurrencyRequestOutcome;
  requestB: ConcurrencyRequestOutcome;
  totalDurationMs: number;
}): ConcurrencySimulationResult {
  const outcomes: [ConcurrencyRequestOutcome, ConcurrencyRequestOutcome] = [
    params.requestA,
    params.requestB,
  ];
  const winners = outcomes.filter((item) => item.acquiredLock && item.httpStatus === 200).length;
  const conflicts = outcomes.filter((item) => !item.acquiredLock && item.httpStatus === 409).length;
  const doubleClaims = Math.max(0, winners - 1);
  const conflicted = outcomes.find((item) => item.httpStatus === 409);

  return {
    runId: params.runId,
    executedAt: new Date().toISOString(),
    scenario: params.scenario,
    executionMode: params.executionMode,
    sqlIsolationStrategy: SQL_ISOLATION_STRATEGY,
    sqlLockClause: SQL_LOCK_CLAUSE,
    constraintGuard: CONSTRAINT_GUARD,
    lockWaitMs: roundMs(
      conflicted?.lockWaitMs ?? Math.max(params.requestA.lockWaitMs, params.requestB.lockWaitMs),
    ),
    totalDurationMs: roundMs(params.totalDurationMs),
    requests: outcomes,
    invariants: {
      totalRequests: 2,
      winners,
      conflicts,
      doubleClaims,
      passed: winners === 1 && conflicts === 1 && doubleClaims === 0,
    },
  };
}

/**
 * Isolated async exclusive row-lock mutex mirroring PostgreSQL `SELECT ... FOR UPDATE`
 * semantics in-process without touching production database rows.
 */
class AsyncRowMutex {
  private tail: Promise<void> = Promise.resolve();

  async runExclusive<T>(task: (lockWaitMs: number) => Promise<T>): Promise<T> {
    const requestedAt = performance.now();
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    const lockWaitMs = roundMs(performance.now() - requestedAt);
    try {
      return await task(lockWaitMs);
    } finally {
      release();
    }
  }
}

/**
 * Executes 2 genuinely overlapping concurrent claim requests against an isolated ephemeral
 * slot protected by an exclusive row-lock mutex.
 */
export async function runInProcessConcurrencySimulation(
  input: Partial<SimulateConcurrencyInput> = {},
): Promise<ConcurrencySimulationResult> {
  const parsed = simulateConcurrencyRequestSchema.parse(input);
  const runId = randomUUID();
  const mutex = new AsyncRowMutex();
  let slotStatus: "available" | "claimed" = "available";
  const raceOrigin = performance.now();

  const executeAttempt = async (
    id: "request_a" | "request_b",
    label: "Request A" | "Request B",
    actorLabel: string,
    yieldMicrotask: boolean,
  ): Promise<ConcurrencyRequestOutcome> => {
    if (yieldMicrotask) {
      await Promise.resolve();
    }

    const startedAtOffsetMs = roundMs(performance.now() - raceOrigin);
    const attemptStart = performance.now();

    const result = await mutex.runExclusive(async (lockWaitMs) => {
      if (slotStatus !== "available") {
        return {
          acquired: false,
          lockWaitMs,
        };
      }

      // Hold exclusive lock briefly so the second concurrent request genuinely blocks waiting
      await sleep(parsed.holdLockMs);
      slotStatus = "claimed";
      return {
        acquired: true,
        lockWaitMs,
      };
    });

    const durationMs = roundMs(performance.now() - attemptStart);
    const completedAtOffsetMs = roundMs(performance.now() - raceOrigin);

    return {
      id,
      label,
      actorLabel,
      httpStatus: result.acquired ? 200 : 409,
      statusLabel: buildStatusLabel(result.acquired),
      outcomeCode: result.acquired ? "LOCK_ACQUIRED" : "DOUBLE_CLAIM_PREVENTED",
      acquiredLock: result.acquired,
      lockWaitMs: result.lockWaitMs,
      durationMs,
      startedAtOffsetMs,
      completedAtOffsetMs,
    };
  };

  // Both requests execute concurrently: Request A enters the exclusive lock on tick 0
  // while Request B enters 1 microtask later and genuinely blocks for the full lock hold duration.
  const [requestA, requestB] = await Promise.all([
    executeAttempt("request_a", "Request A", "Panti Asuhan Menteng (Recipient #1)", false),
    executeAttempt("request_b", "Request B", "Relawan Nasi Malam (Recipient #2)", true),
  ]);

  return summarizeSimulation({
    runId,
    scenario: parsed.scenario,
    executionMode: "in_process_mutex",
    requestA,
    requestB,
    totalDurationMs: performance.now() - raceOrigin,
  });
}

const postgresAttemptSchema = z.object({
  acquired: z.boolean(),
  http_status: z.number().int(),
  outcome_code: z.enum(["LOCK_ACQUIRED", "DOUBLE_CLAIM_PREVENTED", "SLOT_NOT_FOUND"]),
  lock_wait_ms: z.number().nonnegative(),
  duration_ms: z.number().nonnegative(),
});

const MAX_INFLIGHT_DB_SIMULATIONS = 4;
let inflightDbSimulations = 0;

/**
 * Executes a real 2-transaction PostgreSQL `SELECT ... FOR UPDATE` race against the isolated
 * `private.concurrency_simulation_slots` scratch table when `SUPABASE_SERVICE_ROLE_KEY` is
 * configured; falls back transparently to the isolated in-process exclusive lock simulator.
 */
export async function runConcurrencySimulation(
  input: Partial<SimulateConcurrencyInput> = {},
): Promise<ConcurrencySimulationResult> {
  const parsed = simulateConcurrencyRequestSchema.parse(input);

  if (
    !isSupabaseConfigured() ||
    !isSupabaseServiceRoleConfigured() ||
    inflightDbSimulations >= MAX_INFLIGHT_DB_SIMULATIONS
  ) {
    return runInProcessConcurrencySimulation(parsed);
  }

  const runId = randomUUID();
  const adminClient = createAdminSupabaseClient();
  inflightDbSimulations += 1;

  try {
    const init = await adminClient.rpc("init_concurrency_sim_slot", { p_run_id: runId });
    if (init.error || !init.data) {
      return runInProcessConcurrencySimulation(parsed);
    }

    const raceOrigin = performance.now();

    const executeDbAttempt = async (
      id: "request_a" | "request_b",
      label: "Request A" | "Request B",
      actorLabel: string,
      arrivalDelayMs: number,
    ): Promise<ConcurrencyRequestOutcome | null> => {
      if (arrivalDelayMs > 0) {
        await sleep(arrivalDelayMs);
      }

      const startedAtOffsetMs = roundMs(performance.now() - raceOrigin);
      const rpcRes = await adminClient.rpc("attempt_concurrency_sim_claim", {
        p_run_id: runId,
        p_actor_label: label,
        p_hold_ms: parsed.holdLockMs,
      });
      const completedAtOffsetMs = roundMs(performance.now() - raceOrigin);

      if (rpcRes.error || !rpcRes.data) {
        return null;
      }

      const validated = postgresAttemptSchema.safeParse(rpcRes.data as ConcurrencySimAttemptResult);
      if (!validated.success || validated.data.outcome_code === "SLOT_NOT_FOUND") {
        return null;
      }

      const acquired = validated.data.acquired && validated.data.http_status === 200;

      return {
        id,
        label,
        actorLabel,
        httpStatus: acquired ? 200 : 409,
        statusLabel: buildStatusLabel(acquired),
        outcomeCode: acquired ? "LOCK_ACQUIRED" : "DOUBLE_CLAIM_PREVENTED",
        acquiredLock: acquired,
        lockWaitMs: roundMs(validated.data.lock_wait_ms),
        durationMs: roundMs(validated.data.duration_ms),
        startedAtOffsetMs,
        completedAtOffsetMs,
      };
    };

    const [requestA, requestB] = await Promise.all([
      executeDbAttempt("request_a", "Request A", "Panti Asuhan Menteng (Recipient #1)", 0),
      executeDbAttempt("request_b", "Request B", "Relawan Nasi Malam (Recipient #2)", 8),
    ]);

    if (!requestA || !requestB) {
      return runInProcessConcurrencySimulation(parsed);
    }

    return summarizeSimulation({
      runId,
      scenario: parsed.scenario,
      executionMode: "postgres_for_update",
      requestA,
      requestB,
      totalDurationMs: performance.now() - raceOrigin,
    });
  } catch {
    return runInProcessConcurrencySimulation(parsed);
  } finally {
    inflightDbSimulations = Math.max(0, inflightDbSimulations - 1);
    try {
      await adminClient.rpc("cleanup_concurrency_sim_slot", { p_run_id: runId });
    } catch {
      // Non-fatal: scratch rows auto-prune after 10 minutes.
    }
  }
}
