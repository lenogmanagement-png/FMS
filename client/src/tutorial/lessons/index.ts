import type { Lesson } from "../types";
import { basicsLesson } from "./basics";
import { profitLossLesson } from "./profit-loss";
import { balanceSheetBudgetLesson } from "./balance-sheet-budget";
import { workspaceLesson } from "./workspace";

/** Built lessons, in the order the picker suggests them. */
export const LESSONS: Lesson[] = [basicsLesson, profitLossLesson, balanceSheetBudgetLesson, workspaceLesson];

export function findLesson(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}
