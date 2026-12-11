/**
 * The practice files a lesson asks the learner to download and upload. They
 * live in client/public/tutorial/ and are made by
 * scripts/make-tutorial-practice-files.ts. Kept apart from the fixtures so a
 * lesson can name them without loading the dummy data.
 */
export const PRACTICE_FILES = {
  profitLoss: "DEMO-Gamma-Profit-and-Loss-Nov-2026.xlsx",
  balanceSheet: "DEMO-Gamma-Balance-Sheet-Nov-2026.xlsx",
  bankStatement: "DEMO-Alpha-bank-statement-Nov-2026.csv",
};

/** The practice bank statement, as the statement import reads it. */
export const PRACTICE_STATEMENT = {
  file: PRACTICE_FILES.bankStatement,
  rows: [
    { date: "2026-11-25", description: "TUTORIAL PRACTICE Customer receipt DMA-INV-111", amount: "195100.00" },
    { date: "2026-11-26", description: "TUTORIAL PRACTICE Payroll DMA-PV-11-0", amount: "-43434.00" },
    { date: "2026-11-27", description: "TUTORIAL PRACTICE Bank service charge", amount: "-25.00" },
    { date: "2026-11-30", description: "TUTORIAL PRACTICE Interest income", amount: "112.40" },
  ],
};
