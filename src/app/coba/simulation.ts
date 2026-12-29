export const foods = {
  rice: ["Nasi kotak", "Boxed meals"],
  bread: ["Roti artisan", "Artisan bread"],
  fruit: ["Buah segar", "Fresh fruit"],
  cakes: ["Kue pilihan", "Assorted cakes"],
};
export type Food = keyof typeof foods;
type Stage = "available" | "claimed" | "assigned" | "picked" | "delivered";
type Batch = { id: number; food: Food; count: number; from: string; stage: Stage };
type Partner = {
  name: string;
  district: string;
  complete: boolean;
  decision: "pending" | "approved" | "revision";
};
type State = { batches: Batch[]; partners: Partner[] };
export const initial: State = {
  batches: [
    { id: 1, food: "rice", count: 24, from: "Dapur Melati", stage: "available" },
    { id: 2, food: "bread", count: 16, from: "Roti Pagi", stage: "available" },
    { id: 3, food: "fruit", count: 12, from: "Kebun Sari", stage: "claimed" },
  ],
  partners: [
    { name: "Dapur Pelita", district: "Tebet", complete: true, decision: "pending" },
    { name: "Kantin Ceria", district: "Menteng", complete: false, decision: "pending" },
  ],
};
const nextStage = {
  available: "claimed",
  claimed: "assigned",
  assigned: "picked",
  picked: "delivered",
} as const;
type Action =
  | { type: "publish"; food: Food; count: number }
  | { type: "advance"; id: number; from: keyof typeof nextStage }
  | { type: "review"; name: string; decision: "approved" | "revision" }
  | { type: "reset" };
// Keep all sample data in React memory, independent of auth and persistent stores.
export function simulate(state: State, action: Action): State {
  switch (action.type) {
    case "reset":
      return initial;
    case "publish": {
      const { food, count } = action;
      if (!Number.isInteger(count) || count < 1 || count > 100) return state;
      const batch: Batch = {
        id: state.batches.length + 1,
        food,
        count,
        from: "Dapur Kita",
        stage: "available",
      };
      return { ...state, batches: [batch, ...state.batches] };
    }
    case "advance":
      return {
        ...state,
        batches: state.batches.map((b) =>
          b.id === action.id && b.stage === action.from
            ? { ...b, stage: nextStage[action.from] }
            : b,
        ),
      };
    case "review":
      return {
        ...state,
        partners: state.partners.map((p) =>
          p.name === action.name &&
          p.decision === "pending" &&
          (p.complete || action.decision === "revision")
            ? { ...p, decision: action.decision }
            : p,
        ),
      };
  }
}
