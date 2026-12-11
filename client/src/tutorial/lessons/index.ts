import type { Lesson } from "../types";
import { basicsLesson } from "./basics";
import { profitLossLesson } from "./profit-loss";
import { balanceSheetBudgetLesson } from "./balance-sheet-budget";
import { workspaceLesson } from "./workspace";
import { importBalanceSheetLesson, importProfitLossLesson } from "./imports";
import { assetsLesson, bankingLesson, budgetsLesson, ledgerLesson, opexLesson, payableLesson, procurementLesson, projectsLesson, receivableLesson, treasuryLesson } from "./accounting";
import { approvalsLesson, intercompanyLesson, reconciliationLesson, reportsLesson, taxLesson } from "./control";

/** Built lessons, in the order the picker suggests them. */
export const LESSONS: Lesson[] = [
  basicsLesson,
  profitLossLesson,
  balanceSheetBudgetLesson,
  importProfitLossLesson,
  importBalanceSheetLesson,
  workspaceLesson,
  ledgerLesson,
  payableLesson,
  receivableLesson,
  bankingLesson,
  opexLesson,
  budgetsLesson,
  projectsLesson,
  procurementLesson,
  assetsLesson,
  treasuryLesson,
  taxLesson,
  intercompanyLesson,
  reportsLesson,
  reconciliationLesson,
  approvalsLesson,
];

export function findLesson(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}
