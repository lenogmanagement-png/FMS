import type { Routes, SandboxContext } from "../sandbox-kit";
import { registerCore } from "./core";
import { registerFinance } from "./finance";

/** Every screen's dummy data, registered afresh for each lesson run. */
export function registerFixtures(routes: Routes, ctx: SandboxContext): void {
  registerFinance(routes, ctx);
  registerCore(routes, ctx);
}
