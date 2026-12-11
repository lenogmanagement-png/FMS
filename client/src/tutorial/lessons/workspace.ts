import type { Lesson } from "../types";
import { norm, pageStep, readStep, rules, t } from "./helpers";

/** Companies (profile and financial year end) and the shared Chart of Accounts. */
export const workspaceLesson: Lesson = {
  id: "workspace",
  module: "workspace",
  title: t("Companies and Chart of Accounts", "Syarikat dan Carta Akaun"),
  summary: t(
    "Set a company's financial year end, add an account to the shared Chart of Accounts and see who it applies to.",
    "Tetapkan akhir tahun kewangan syarikat, tambah akaun ke Carta Akaun dikongsi dan lihat kepada siapa ia terpakai.",
  ),
  minutes: 6,
  startPage: "dashboard",
  steps: [
    pageStep(
      "open-companies",
      t("Open Companies", "Buka Syarikat"),
      t("In the sidebar, under Workspace, click Companies.", "Di bar sisi, di bawah Workspace, klik Companies."),
      "companies",
    ),
    {
      id: "year-end",
      title: t("Set a financial year end", "Tetapkan akhir tahun kewangan"),
      body: t(
        "DEMO Delta closes its books in June. Click Edit on the DEMO DELTA MARINE row, set Financial year end month to June and the year to 2027, then Save changes.",
        "DEMO Delta menutup akaunnya pada bulan Jun. Klik Edit pada baris DEMO DELTA MARINE, tetapkan Financial year end month kepada June dan tahun kepada 2027, kemudian Save changes.",
      ),
      target: { selector: "tr", text: "DEMO DELTA MARINE", then: "button" },
      page: "companies",
      check: {
        kind: "request",
        method: "PATCH",
        path: /^\/api\/companies\/900004$/,
        validate: (req) =>
          rules(
            [req.body?.year_end === "30/06", t("The year end month must be June.", "Bulan akhir tahun mestilah Jun.")],
            [Number(req.body?.year_end_year) === 2027, t("The year end year must be 2027.", "Tahun akhir tahun mestilah 2027.")],
          ),
      },
      hint: t(
        "Fiscal Year in Profit and Loss and Balance Sheet uses this setting. Only the month and year are chosen; the day is always the last day of the month.",
        "Fiscal Year dalam Untung dan Rugi serta Kunci Kira-kira menggunakan tetapan ini. Hanya bulan dan tahun dipilih; hari sentiasa hari terakhir bulan itu.",
      ),
      answer: t(
        "Edit on DEMO DELTA MARINE SDN BHD, Financial year end month: June, Financial year end year: 2027, Save changes.",
        "Edit pada DEMO DELTA MARINE SDN BHD, Financial year end month: June, Financial year end year: 2027, Save changes.",
      ),
    },
    pageStep(
      "open-chart",
      t("Open the Chart of Accounts", "Buka Carta Akaun"),
      t("Under Workspace, click Chart of Accounts.", "Di bawah Workspace, klik Chart of Accounts."),
      "chart-accounts",
    ),
    {
      id: "add-account",
      title: t("Add an account", "Tambah akaun"),
      body: t(
        "Accounts are grouped under their category. Click Add account on the Expenses row, then enter GL account code 6950, Account name Training and development, Classification expense, no parent, and save.",
        "Akaun dikumpulkan di bawah kategorinya. Klik Add account pada baris Expenses, kemudian masukkan GL account code 6950, Account name Training and development, Classification expense, tanpa induk, dan simpan.",
      ),
      target: '[aria-label="Add account under Expenses"]',
      page: "chart-accounts",
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/accounts$/,
        validate: (req) =>
          rules(
            [String(req.body?.code ?? "").trim() === "6950", t("GL account code must be 6950.", "GL account code mestilah 6950.")],
            [norm(req.body?.name) === "TRAINING AND DEVELOPMENT", t("Account name must be Training and development.", "Account name mestilah Training and development.")],
            [req.body?.category_id === 11, t("Category must be Expenses. Use Add account on the Expenses row.", "Kategori mestilah Expenses. Gunakan Add account pada baris Expenses.")],
            [req.body?.type === "expense", t("Classification must be expense.", "Classification mestilah expense.")],
            [!req.body?.parent_code, t("Leave Parent account as No parent.", "Biarkan Parent account sebagai No parent.")],
          ),
      },
      answer: t(
        "Add account on the Expenses row; GL account code 6950; Account name Training and development; Classification expense; Parent account No parent; Save changes.",
        "Add account pada baris Expenses; GL account code 6950; Account name Training and development; Classification expense; Parent account No parent; Save changes.",
      ),
    },
    {
      id: "shared",
      title: t("Who gets the new account", "Siapa mendapat akaun baharu"),
      body: t(
        "Read the line under the CHART OF ACCOUNTS heading. Which companies now have account 6950?",
        "Baca baris di bawah tajuk CHART OF ACCOUNTS. Syarikat manakah yang kini mempunyai akaun 6950?",
      ),
      page: "chart-accounts",
      check: {
        kind: "choice",
        options: [
          t("Only DEMO Alpha, the company selected at the top", "Hanya DEMO Alpha, syarikat yang dipilih di atas"),
          t("Every company, including companies created later", "Semua syarikat, termasuk syarikat yang dicipta kemudian"),
          t("Only companies that already have figures", "Hanya syarikat yang sudah mempunyai angka"),
        ],
        correct: 1,
        why: t(
          "The chart is universal: one list of accounts shared by all companies. Only the figures are kept per company.",
          "Carta ini universal: satu senarai akaun dikongsi oleh semua syarikat. Hanya angka disimpan bagi setiap syarikat.",
        ),
      },
      answer: t(
        "Every company, including companies created later. Financial figures stay separate per company.",
        "Semua syarikat, termasuk syarikat yang dicipta kemudian. Angka kewangan kekal berasingan bagi setiap syarikat.",
      ),
    },
    readStep(
      "wrap-up",
      t("Done", "Selesai"),
      t(
        "Categories are only labels that place accounts in Profit and Loss and the Balance Sheet; they are never posting accounts. Importing a whole chart and Reset are Director and Admin tasks and are not part of this tutorial.",
        "Kategori hanyalah label yang meletakkan akaun dalam Untung dan Rugi serta Kunci Kira-kira; ia bukan akaun pengeposan. Mengimport seluruh carta dan Reset ialah tugas Pengarah dan Pentadbir dan bukan sebahagian daripada tutorial ini.",
      ),
    ),
  ],
};
