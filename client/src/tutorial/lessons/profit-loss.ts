import type { Lesson } from "../types";
import { exists } from "../dom";
import { plFigure } from "../fixtures/finance";
import { pageStep, readStep, t } from "./helpers";

const GAMMA = 900003;

/** True when the company tab whose label is `name` is the selected one. */
function tabSelected(name: string): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>('.company-report-tabs [role="tab"][aria-selected="true"]')).some(
    (el) => (el.innerText ?? "").trim() === name,
  );
}

const selectValue = (label: string) =>
  document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)?.value ?? null;

/** The Profit and Loss report: companies, months, views, levels and the consolidated tab. */
export const profitLossLesson: Lesson = {
  id: "profit-loss",
  module: "finance",
  title: t("Reading the Profit and Loss", "Membaca Untung dan Rugi"),
  summary: t(
    "Switch companies, read a month's gross profit, change the view and breakdown level, and use the consolidated and fiscal year views.",
    "Tukar syarikat, baca untung kasar sebulan, tukar paparan dan tahap pecahan, serta gunakan paparan disatukan dan tahun fiskal.",
  ),
  minutes: 7,
  startPage: "dashboard",
  steps: [
    readStep(
      "intro",
      t("Profit and Loss", "Untung dan Rugi"),
      t(
        "Profit and Loss shows each company's monthly figures from the AutoCount files Finance imports. The account categories and their order (Sales, Sales Adjustment, Cost of Goods Sold, Other Income, Expenses, Tax) come from the Chart of Accounts.",
        "Untung dan Rugi menunjukkan angka bulanan setiap syarikat daripada fail AutoCount yang diimport oleh Kewangan. Kategori akaun dan susunannya (Sales, Sales Adjustment, Cost of Goods Sold, Other Income, Expenses, Tax) datang daripada Carta Akaun.",
      ),
    ),
    pageStep(
      "open",
      t("Open Profit and Loss", "Buka Untung dan Rugi"),
      t("In the sidebar, under Finance, click Profit and Loss.", "Di bar sisi, di bawah Finance, klik Profit and Loss."),
      "profit-loss",
    ),
    {
      id: "company-tab",
      title: t("Choose a company", "Pilih syarikat"),
      body: t(
        "Each company has its own tab above the report. Click the DEMO Gamma tab.",
        "Setiap syarikat mempunyai tabnya sendiri di atas laporan. Klik tab DEMO Gamma.",
      ),
      target: { selector: '.company-report-tabs [role="tab"]', text: "DEMO Gamma" },
      page: "profit-loss",
      check: { kind: "dom", test: () => tabSelected("DEMO Gamma") },
    },
    {
      id: "gross-profit",
      title: t("Read a figure", "Baca satu angka"),
      body: t(
        "Scroll down to the GROSS PROFIT row. What is DEMO Gamma's gross profit for Mar 2026?",
        "Tatal ke bawah ke baris GROSS PROFIT. Berapakah untung kasar DEMO Gamma bagi Mar 2026?",
      ),
      page: "profit-loss",
      check: {
        kind: "choice",
        // Correct answer first in the data, shown second on the card.
        options: [
          t(plFigure(GAMMA, 3, "salesAndAdjustmentsTotals"), plFigure(GAMMA, 3, "salesAndAdjustmentsTotals")),
          t(plFigure(GAMMA, 3, "grossProfitTotals"), plFigure(GAMMA, 3, "grossProfitTotals")),
          t(plFigure(GAMMA, 3, "netProfitBeforeTaxTotals"), plFigure(GAMMA, 3, "netProfitBeforeTaxTotals")),
        ],
        correct: 1,
        why: t(
          "That figure is from another row. Find the row named GROSS PROFIT, just under TOTAL COST OF GOODS SOLD, in the Mar 2026 column.",
          "Angka itu daripada baris lain. Cari baris GROSS PROFIT, betul-betul di bawah TOTAL COST OF GOODS SOLD, dalam lajur Mar 2026.",
        ),
      },
      answer: t(
        `${plFigure(GAMMA, 3, "grossProfitTotals")}. Gross profit is total sales and adjustments minus total cost of goods sold.`,
        `${plFigure(GAMMA, 3, "grossProfitTotals")}. Untung kasar ialah jumlah jualan dan pelarasan tolak jumlah kos barang dijual.`,
      ),
    },
    {
      id: "quarterly",
      title: t("Change the view", "Tukar paparan"),
      body: t(
        "The View box turns months into quarters, a whole year or a custom range. Choose Quarterly.",
        "Kotak View menukar bulan kepada suku tahun, setahun penuh atau julat pilihan. Pilih Quarterly.",
      ),
      target: 'select[aria-label="View"]',
      page: "profit-loss",
      check: { kind: "dom", test: () => selectValue("View") === "quarterly" },
    },
    {
      id: "level",
      title: t("Summarise by level", "Ringkaskan mengikut tahap"),
      body: t(
        "Breakdown level hides detail. Choose Level 1 · Account categories to see only the category totals.",
        "Breakdown level menyembunyikan butiran. Pilih Level 1 · Account categories untuk melihat jumlah kategori sahaja.",
      ),
      target: 'select[aria-label="Breakdown level"]',
      page: "profit-loss",
      check: { kind: "dom", test: () => selectValue("Breakdown level") === "1" },
    },
    {
      id: "consolidated",
      title: t("All companies together", "Semua syarikat bersama"),
      body: t(
        "The first tab, Consolidated, adds every company's figures together. Click Consolidated.",
        "Tab pertama, Consolidated, menjumlahkan angka semua syarikat. Klik Consolidated.",
      ),
      target: { selector: '.company-report-tabs [role="tab"]', text: "Consolidated" },
      page: "profit-loss",
      check: { kind: "dom", test: () => tabSelected("Consolidated") },
    },
    {
      id: "fiscal",
      title: t("The company's own year", "Tahun syarikat sendiri"),
      body: t(
        "Fiscal Year shows the current financial year from each company's year end, set in Workspace, Companies. Tick Fiscal Year.",
        "Fiscal Year menunjukkan tahun kewangan semasa berdasarkan tarikh akhir tahun setiap syarikat, yang ditetapkan di Workspace, Companies. Tandakan Fiscal Year.",
      ),
      target: { selector: "label.profit-loss-zero", text: "Fiscal Year" },
      page: "profit-loss",
      check: { kind: "dom", test: () => exists('[aria-label="Fiscal year period"]') },
      hint: t(
        "Fiscal Year is a tick box beside Financial year. If you do not see it, set View back to Monthly first.",
        "Fiscal Year ialah kotak tanda di sebelah Financial year. Jika tidak kelihatan, tukar View kembali kepada Monthly dahulu.",
      ),
    },
    readStep(
      "wrap-up",
      t("Where the figures come from", "Dari mana angka datang"),
      t(
        'The line "File version" above the table names the AutoCount upload each month comes from. Importing those files has its own lesson. Changing the view never changes a figure; it only regroups the columns.',
        'Baris "File version" di atas jadual menamakan muat naik AutoCount bagi setiap bulan. Mengimport fail itu mempunyai pelajarannya sendiri. Menukar paparan tidak pernah mengubah angka; ia hanya menyusun semula lajur.',
      ),
    ),
  ],
};
