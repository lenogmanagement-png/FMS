import type { Routes, SandboxContext } from "../sandbox-kit";
import { registerAccounting } from "./accounting";
import { registerCore } from "./core";
import { registerFinance } from "./finance";
import { registerImports } from "./imports";

/** Every screen's dummy data, registered afresh for each lesson run. */
export function registerFixtures(routes: Routes, ctx: SandboxContext): void {
  registerFinance(routes, ctx);
  registerImports(routes, ctx);
  registerAccounting(routes, ctx);
  registerCore(routes, ctx);
}
