import { z } from "zod";

export const financialYearEndSchema = z.string().regex(/^\d{2}\/\d{2}$/, "Use DD/MM for the financial year end.")
  .refine(value => {
    const [day, month] = value.split("/").map(Number);
    return month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(2000, month, 0)).getUTCDate();
  }, "Choose a valid financial year-end day and month.");
