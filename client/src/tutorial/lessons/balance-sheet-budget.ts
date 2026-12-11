import type { Lesson } from "../types";
import { pageStep, readStep, t } from "./helpers";

const selectValue = (label: string) =>
  document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)?.value ?? null;

/** Balance Sheet (balances, not sums) and the one group Budget. */
export const balanceSheetBudgetLesson: Lesson = {
  id: "balance-sheet-budget",
  module: "finance",
  title: t("Balance Sheet and Budget", "Kunci Kira-kira dan Bajet"),
  summary: t(
    "How Balance Sheet columns differ from Profit and Loss, the PROFIT/(LOSS) row, and the single group Budget.",
    "Perbezaan lajur Kunci Kira-kira berbanding Untung dan Rugi, baris PROFIT/(LOSS), dan Bajet tunggal kumpulan.",
  ),
  minutes: 5,
  startPage: "dashboard",
  steps: [
    pageStep(
      "open-balance-sheet",
      t("Open the Balance Sheet", "Buka Kunci Kira-kira"),
      t("In the sidebar, under Finance, click Balance Sheet.", "Di bar sisi, di bawah Finance, klik Balance Sheet."),
      "balance-sheet",
    ),
    readStep(
      "balances",
      t("Month end balances", "Baki hujung bulan"),
      t(
        "Each Balance Sheet column is the balance at the end of that month, from the AutoCount Balance Sheet file imported for it. A month with no import shows 0.00. Retained Earnings also carries AutoCount's PROFIT/(LOSS) line for the year to date.",
        "Setiap lajur Kunci Kira-kira ialah baki pada akhir bulan tersebut, daripada fail Kunci Kira-kira AutoCount yang diimport. Bulan tanpa import menunjukkan 0.00. Retained Earnings juga membawa baris PROFIT/(LOSS) AutoCount bagi tahun semasa.",
      ),
      { page: "balance-sheet" },
    ),
    {
      id: "quarterly",
      title: t("Switch to quarters", "Tukar kepada suku tahun"),
      body: t("Choose Quarterly in the View box.", "Pilih Quarterly dalam kotak View."),
      target: 'select[aria-label="View"]',
      page: "balance-sheet",
      check: { kind: "dom", test: () => selectValue("View") === "quarterly" },
    },
    {
      id: "quarter-means",
      title: t("What a quarter shows", "Apa yang ditunjukkan oleh suku tahun"),
      body: t(
        "Compare the Q1 column with the monthly figures you saw. What does Q1 show on the Balance Sheet?",
        "Bandingkan lajur Q1 dengan angka bulanan yang anda lihat. Apakah yang ditunjukkan oleh Q1 pada Kunci Kira-kira?",
      ),
      page: "balance-sheet",
      check: {
        kind: "choice",
        options: [
          t("January, February and March added together", "Januari, Februari dan Mac dijumlahkan"),
          t("The closing balance at the end of March", "Baki penutup pada akhir Mac"),
          t("The average of the three months", "Purata tiga bulan tersebut"),
        ],
        correct: 1,
        why: t(
          "Balances are a position on a date, so adding three months together would count the same money three times.",
          "Baki ialah kedudukan pada satu tarikh, jadi menjumlahkan tiga bulan akan mengira wang yang sama tiga kali.",
        ),
      },
      answer: t(
        "The closing balance at the end of March. A quarter or a year shows its last month with figures, never a sum, and there is no Total column.",
        "Baki penutup pada akhir Mac. Suku tahun atau tahun menunjukkan bulan terakhirnya yang mempunyai angka, bukan jumlah, dan tiada lajur Total.",
      ),
    },
    pageStep(
      "open-budget",
      t("Open the Budget", "Buka Bajet"),
      t("Now click Budget under Finance.", "Sekarang klik Budget di bawah Finance."),
      "finance-budget",
    ),
    {
      id: "budget-scope",
      title: t("One budget", "Satu bajet"),
      body: t(
        "Notice the Budget has no company tabs. Why?",
        "Perhatikan bahawa Bajet tidak mempunyai tab syarikat. Mengapa?",
      ),
      page: "finance-budget",
      check: {
        kind: "choice",
        options: [
          t("No company has a budget yet", "Belum ada syarikat yang mempunyai bajet"),
          t("Only DEMO Alpha has a budget", "Hanya DEMO Alpha mempunyai bajet"),
          t("It is one consolidated budget for the whole group", "Ia satu bajet disatukan untuk seluruh kumpulan"),
        ],
        correct: 2,
        why: t(
          'Read the line just above the table: "Consolidated budget · all companies".',
          'Baca baris di atas jadual: "Consolidated budget · all companies".',
        ),
      },
      answer: t(
        "It is one consolidated budget for the whole group, imported from one file, and only Directors and Admins can import it.",
        "Ia satu bajet disatukan untuk seluruh kumpulan, diimport daripada satu fail, dan hanya Pengarah dan Pentadbir boleh mengimportnya.",
      ),
    },
    readStep(
      "wrap-up",
      t("Done", "Selesai"),
      t(
        "Profit and Loss adds months together; the Balance Sheet never does; the Budget is one figure set for the group. All three are filled by importing AutoCount files.",
        "Untung dan Rugi menjumlahkan bulan; Kunci Kira-kira tidak pernah; Bajet ialah satu set angka untuk kumpulan. Ketiga-tiganya diisi dengan mengimport fail AutoCount.",
      ),
    ),
  ],
};
