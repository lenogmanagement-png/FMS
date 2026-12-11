import type { Lesson, LessonStep, SandboxRequest, Text } from "../types";
import { PRACTICE_FILES } from "../fixtures/practice";
import { norm, pageStep, readStep, rules, t } from "./helpers";

const GAMMA = 900003;
const dialogOpen = () => !!document.querySelector('[aria-labelledby="pl-import-title"]');
const versionsTabOpen = () => !!document.querySelector('#pl-import-tab-versions[aria-selected="true"]');

type Form = { fields?: Record<string, string>; files?: { name: string }[] };
const formOf = (req: SandboxRequest) => (req.body ?? {}) as Form;
function chosenCompanies(req: SandboxRequest): number[] {
  try { return JSON.parse(formOf(req).fields?.companyIds ?? "[]"); } catch { return []; }
}

/** Upload the practice file on the DEMO Gamma row and press Preview upload. */
function previewStep(api: string, file: string, report: Text): LessonStep {
  return {
    id: "upload",
    title: t("Upload the file for DEMO Gamma", "Muat naik fail untuk DEMO Gamma"),
    body: t(
      `Each company has its own row. Click Upload on the DEMO GAMMA ENGINEERING SDN BHD row, choose ${file} from your downloads, then click Preview upload. Nothing is saved yet.`,
      `Setiap syarikat mempunyai barisnya sendiri. Klik Upload pada baris DEMO GAMMA ENGINEERING SDN BHD, pilih ${file} daripada muat turun anda, kemudian klik Preview upload. Belum ada apa yang disimpan.`,
    ),
    // Preview upload once a file is chosen, the DEMO Gamma row until then.
    target: [{ selector: "button.btn.primary:not([disabled])", text: "Preview upload" }, { selector: "tr", text: "DEMO GAMMA ENGINEERING", then: "button" }],
    check: {
      kind: "request",
      method: "POST",
      path: new RegExp(`^/api/${api}/preview$`),
      validate: (req) => {
        const files = formOf(req).files ?? [];
        const companies = chosenCompanies(req);
        return rules(
          [files.length === 1, t("Upload one file only, on the DEMO Gamma row. Use Remove on any other row.", "Muat naik satu fail sahaja, pada baris DEMO Gamma. Gunakan Remove pada baris lain.")],
          [files[0]?.name === file, t(`Choose the practice file ${file}. Download it again from the first step if you need it.`, `Pilih fail latihan ${file}. Muat turun semula dari langkah pertama jika perlu.`)],
          [companies.length === 1 && companies[0] === GAMMA, t("The file must be on the DEMO GAMMA ENGINEERING SDN BHD row.", "Fail mesti berada pada baris DEMO GAMMA ENGINEERING SDN BHD.")],
        );
      },
    },
    hint: t(
      `The Upload button opens your computer's file picker; the file goes to the row you clicked. Use Remove if you put it on the wrong ${report.en} row.`,
      `Butang Upload membuka pemilih fail komputer anda; fail masuk ke baris yang anda klik. Gunakan Remove jika anda meletakkannya pada baris yang salah.`,
    ),
    answer: t(
      `Upload on DEMO GAMMA ENGINEERING SDN BHD, choose ${file}, Preview upload.`,
      `Upload pada DEMO GAMMA ENGINEERING SDN BHD, pilih ${file}, Preview upload.`,
    ),
  };
}

function confirmRules(req: SandboxRequest, name: string, month: { year: number; month: number }): Text[] {
  const a = ((req.body?.assignments as { companyId: number; mtd: { year: number; month: number } | null }[]) ?? [])[0];
  return rules(
    [norm(req.body?.name) === norm(name), t(`Type the version name ${name} in Upload version name.`, `Taip nama versi ${name} dalam Upload version name.`)],
    [a?.companyId === GAMMA, t("The statement must belong to DEMO GAMMA ENGINEERING SDN BHD.", "Penyata mesti milik DEMO GAMMA ENGINEERING SDN BHD.")],
    [a?.mtd?.year === month.year && a?.mtd?.month === month.month,
      t("The month must be November 2026. Change it in the preview table before you confirm.", "Bulan mestilah November 2026. Tukar dalam jadual pratonton sebelum anda mengesahkan.")],
  );
}

const PL_VERSION = "November 2026 management accounts";

/** Import an AutoCount Profit and Loss file, check it, confirm it and roll back with versions. */
export const importProfitLossLesson: Lesson = {
  id: "import-profit-loss",
  module: "finance",
  title: t("Import Profit and Loss from AutoCount", "Import Untung dan Rugi dari AutoCount"),
  summary: t(
    "Upload an AutoCount Profit and Loss export with a practice file, read the totals check, confirm it as a version and apply an earlier version.",
    "Muat naik eksport Untung dan Rugi AutoCount dengan fail latihan, baca semakan jumlah, sahkan sebagai versi dan gunakan versi terdahulu.",
  ),
  minutes: 8,
  startPage: "dashboard",
  steps: [
    readStep(
      "practice-file",
      t("Download the practice file", "Muat turun fail latihan"),
      t(
        "Profit and Loss figures come from AutoCount: you export the statement there and upload it here. Download the practice file below. It has the same layout as an AutoCount export, with dummy figures for DEMO Gamma; LFMS refuses it outside the tutorial. Then click Next.",
        "Angka Untung dan Rugi datang dari AutoCount: anda mengeksport penyata di sana dan memuat naiknya di sini. Muat turun fail latihan di bawah. Susun aturnya sama seperti eksport AutoCount, dengan angka contoh untuk DEMO Gamma; LFMS menolaknya di luar tutorial. Kemudian klik Next.",
      ),
      { download: { file: PRACTICE_FILES.profitLoss, label: t("Download practice file", "Muat turun fail latihan") } },
    ),
    pageStep(
      "open-profit-loss",
      t("Open Profit and Loss", "Buka Untung dan Rugi"),
      t("Under Finance in the sidebar, click Profit and Loss.", "Di bawah Finance di bar sisi, klik Profit and Loss."),
      "profit-loss",
    ),
    {
      id: "open-dialog",
      title: t("Open the import", "Buka import"),
      body: t(
        "Click Import Profit and Loss above the company tabs. Then type November 2026 management accounts in Upload version name, so everyone can tell this upload apart later.",
        "Klik Import Profit and Loss di atas tab syarikat. Kemudian taip November 2026 management accounts dalam Upload version name, supaya semua orang boleh membezakan muat naik ini kemudian.",
      ),
      target: { selector: "button", text: "Import Profit and Loss" },
      page: "profit-loss",
      check: { kind: "dom", test: dialogOpen },
    },
    previewStep("profit-loss-imports", PRACTICE_FILES.profitLoss, t("Profit and Loss", "Untung dan Rugi")),
    {
      id: "totals-check",
      title: t("Read the totals check", "Baca semakan jumlah"),
      body: t(
        "The preview opens the statement under the table. Its AutoCount totals check shows Net sales, Gross profit and Net profit with a tick, and the statement row says Matches. What does that tell you?",
        "Pratonton membuka penyata di bawah jadual. AutoCount totals check menunjukkan Net sales, Gross profit dan Net profit dengan tanda betul, dan baris penyata menyatakan Matches. Apakah maksudnya?",
      ),
      check: {
        kind: "choice",
        options: [
          t("The file is already saved in LFMS", "Fail sudah disimpan dalam LFMS"),
          t("LFMS added up the account rows itself and got the same totals as AutoCount printed in the file", "LFMS menjumlahkan baris akaun sendiri dan mendapat jumlah yang sama seperti yang dicetak AutoCount dalam fail"),
          t("The figures are the same as last month's", "Angka sama seperti bulan lepas"),
        ],
        correct: 1,
        why: t(
          "The check compares AutoCount's own summary rows with LFMS's calculation. A cross means an account is in the wrong category in Chart of Accounts.",
          "Semakan membandingkan baris ringkasan AutoCount dengan pengiraan LFMS. Tanda pangkah bermakna akaun berada dalam kategori yang salah dalam Carta Akaun.",
        ),
      },
      answer: t("LFMS's own totals agree with the totals AutoCount printed in the file.", "Jumlah LFMS sendiri sepadan dengan jumlah yang dicetak AutoCount dalam fail."),
    },
    {
      id: "mtd",
      title: t("The M-T-D column", "Lajur M-T-D"),
      body: t(
        "AutoCount labels the current month M-T-D (month to date) without a date. Look at the M-T-D month box in the preview table. Which month will that column be saved as?",
        "AutoCount melabel bulan semasa sebagai M-T-D (bulan hingga kini) tanpa tarikh. Lihat kotak M-T-D month dalam jadual pratonton. Sebagai bulan apakah lajur itu akan disimpan?",
      ),
      check: {
        kind: "choice",
        options: [t("October 2026", "Oktober 2026"), t("November 2026", "November 2026"), t("December 2026", "Disember 2026")],
        correct: 1,
        why: t(
          "LFMS takes the month after the latest dated column (Oct 2026). If that is wrong, change the M-T-D month box before you confirm.",
          "LFMS mengambil bulan selepas lajur bertarikh terkini (Oct 2026). Jika salah, tukar kotak M-T-D month sebelum anda mengesahkan.",
        ),
      },
      answer: t("November 2026, the month after Oct 2026.", "November 2026, bulan selepas Oct 2026."),
    },
    {
      id: "confirm",
      title: t("Confirm the import", "Sahkan import"),
      body: t(
        "Check that Upload version name says November 2026 management accounts, then click Confirm import. All four months for DEMO Gamma are saved together as one version.",
        "Pastikan Upload version name ialah November 2026 management accounts, kemudian klik Confirm import. Keempat-empat bulan untuk DEMO Gamma disimpan bersama sebagai satu versi.",
      ),
      target: { selector: "button", text: "Confirm import" },
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/profit-loss-imports\/[^/]+\/confirm$/,
        validate: (req) => confirmRules(req, PL_VERSION, { year: 2026, month: 11 }),
      },
      answer: t(`Upload version name: ${PL_VERSION}; M-T-D month: November 2026; Confirm import.`, `Upload version name: ${PL_VERSION}; M-T-D month: November 2026; Confirm import.`),
    },
    {
      id: "open-versions",
      title: t("Find your version", "Cari versi anda"),
      body: t(
        "Click Import Profit and Loss again and open the Upload versions tab. Every confirmed upload is listed there.",
        "Klik Import Profit and Loss sekali lagi dan buka tab Upload versions. Setiap muat naik yang disahkan disenaraikan di situ.",
      ),
      target: [{ selector: '[role="tab"]', text: "Upload versions" }, { selector: "button", text: "Import Profit and Loss" }],
      page: "profit-loss",
      check: { kind: "dom", test: versionsTabOpen },
    },
    {
      id: "apply-older",
      title: t("Go back to an earlier version", "Kembali ke versi terdahulu"),
      body: t(
        "Your upload is Latest and In use, and DEMO October close is now only partly in use. Suppose the new file turns out to be wrong: click Apply on DEMO October close, then Confirm apply. Your version stays in the list and can be applied again.",
        "Muat naik anda ialah Latest dan In use, dan DEMO October close kini hanya sebahagian digunakan. Andaikan fail baharu itu salah: klik Apply pada DEMO October close, kemudian Confirm apply. Versi anda kekal dalam senarai dan boleh digunakan semula.",
      ),
      target: [{ selector: "button", text: "Confirm apply" }, '[aria-label="Apply version 900701"]'],
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/profit-loss-imports\/versions\/\d+\/apply$/,
        validate: (req) => rules([/\/900701\//.test(req.path), t("Apply DEMO October close, not another version.", "Gunakan DEMO October close, bukan versi lain.")]),
      },
      answer: t("Apply on the DEMO October close row, then Confirm apply.", "Apply pada baris DEMO October close, kemudian Confirm apply."),
    },
    readStep(
      "wrap-up",
      t("Done", "Selesai"),
      t(
        "Applying an older version only changes which figures the report uses; nothing is deleted. Balance Sheet imports work the same way and have their own lesson. The Budget import is for Directors and takes one consolidated file for all companies.",
        "Menggunakan versi lama hanya menukar angka yang digunakan laporan; tiada apa yang dipadam. Import Kunci Kira-kira berfungsi dengan cara yang sama dan mempunyai pelajarannya sendiri. Import Belanjawan adalah untuk Pengarah dan menerima satu fail disatukan untuk semua syarikat.",
      ),
    ),
  ],
};

const BS_VERSION = "November 2026 balance sheet";

/** Import an AutoCount Balance Sheet file and choose the month its balances are as at. */
export const importBalanceSheetLesson: Lesson = {
  id: "import-balance-sheet",
  module: "finance",
  title: t("Import Balance Sheet from AutoCount", "Import Kunci Kira-kira dari AutoCount"),
  summary: t(
    "Upload an AutoCount Balance Sheet with a practice file, choose the month the balances are as at and confirm it.",
    "Muat naik Kunci Kira-kira AutoCount dengan fail latihan, pilih bulan baki tersebut dan sahkan.",
  ),
  minutes: 5,
  startPage: "dashboard",
  steps: [
    readStep(
      "practice-file",
      t("Download the practice file", "Muat turun fail latihan"),
      t(
        "A Balance Sheet export from AutoCount has one balance column with no date. Download the practice file below (dummy balances for DEMO Gamma), then click Next.",
        "Eksport Kunci Kira-kira dari AutoCount mempunyai satu lajur baki tanpa tarikh. Muat turun fail latihan di bawah (baki contoh untuk DEMO Gamma), kemudian klik Next.",
      ),
      { download: { file: PRACTICE_FILES.balanceSheet, label: t("Download practice file", "Muat turun fail latihan") } },
    ),
    pageStep(
      "open-balance-sheet",
      t("Open Balance Sheet", "Buka Kunci Kira-kira"),
      t("Under Finance, click Balance Sheet.", "Di bawah Finance, klik Balance Sheet."),
      "balance-sheet",
    ),
    {
      id: "open-dialog",
      title: t("Open the import", "Buka import"),
      body: t(
        "Click Import Balance Sheet, then type November 2026 balance sheet in Upload version name.",
        "Klik Import Balance Sheet, kemudian taip November 2026 balance sheet dalam Upload version name.",
      ),
      target: { selector: "button", text: "Import Balance Sheet" },
      page: "balance-sheet",
      check: { kind: "dom", test: dialogOpen },
    },
    previewStep("balance-sheet-imports", PRACTICE_FILES.balanceSheet, t("Balance Sheet", "Kunci Kira-kira")),
    {
      id: "as-at",
      title: t("Choose Balance as at", "Pilih Balance as at"),
      body: t(
        "The file's title says As at 30/11/2026, but the balance column itself has no date, so LFMS suggests the current month. Set Balance as at to November 2026, check the totals show a tick, then click Confirm import.",
        "Tajuk fail menyatakan As at 30/11/2026, tetapi lajur baki itu sendiri tiada tarikh, jadi LFMS mencadangkan bulan semasa. Tetapkan Balance as at kepada November 2026, pastikan jumlah menunjukkan tanda betul, kemudian klik Confirm import.",
      ),
      target: '[aria-label^="Balance as at for"]',
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/balance-sheet-imports\/[^/]+\/confirm$/,
        validate: (req) => confirmRules(req, BS_VERSION, { year: 2026, month: 11 }),
      },
      hint: t(
        "Total assets must equal total liabilities and equity including PROFIT/(LOSS). A cross means an account sits in the wrong category.",
        "Jumlah aset mesti sama dengan jumlah liabiliti dan ekuiti termasuk PROFIT/(LOSS). Tanda pangkah bermakna akaun berada dalam kategori yang salah.",
      ),
      answer: t(`Upload version name: ${BS_VERSION}; Balance as at: November 2026; Confirm import.`, `Upload version name: ${BS_VERSION}; Balance as at: November 2026; Confirm import.`),
    },
    readStep(
      "wrap-up",
      t("Done", "Selesai"),
      t(
        "Export one balance column per file. Each confirmed month replaces earlier imported figures for that company and month, and the Upload versions tab lets you apply an earlier version at any time.",
        "Eksport satu lajur baki bagi setiap fail. Setiap bulan yang disahkan menggantikan angka import terdahulu bagi syarikat dan bulan itu, dan tab Upload versions membolehkan anda menggunakan versi terdahulu pada bila-bila masa.",
      ),
    ),
  ],
};
