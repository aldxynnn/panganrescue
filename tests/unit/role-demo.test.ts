import { describe, it, expect } from "vitest";
import { initial, simulate } from "@/app/coba/simulation";

describe("role simulation", () => {
  it.each([0, 101, 1.5, NaN])("rejects invalid portions %s", (count) => {
    expect(simulate(initial, { type: "publish", food: "rice", count })).toBe(initial);
  });
  it("ignores stale claims and premature delivery", () => {
    const claim = { type: "advance", id: 1, from: "available" } as const;
    const claimed = simulate(initial, claim);
    expect(simulate(claimed, claim)).toEqual(claimed);
    expect(simulate(claimed, { ...claim, from: "picked" })).toEqual(claimed);
    expect(initial.batches[0]?.stage).toBe("available");
  });
  it("prevents invalid approval and overwriting decisions", () => {
    const approve = { type: "review", name: "Kantin Ceria", decision: "approved" } as const;
    expect(simulate(initial, approve)).toEqual(initial);
    const reviewed = simulate(initial, { ...approve, name: "Dapur Pelita" });
    expect(simulate(reviewed, { ...approve, name: "Dapur Pelita", decision: "revision" })).toEqual(
      reviewed,
    );
    expect(simulate(reviewed, { type: "reset" })).toEqual(initial);
  });
});
