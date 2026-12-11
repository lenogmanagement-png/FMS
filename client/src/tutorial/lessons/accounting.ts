import type { Lesson, SandboxRequest, TargetSpec, Text } from "../types";
import { PRACTICE_STATEMENT } from "../fixtures/practice";
import { norm, pageStep, readStep, rules, t } from "./helpers";

// ─── Shared pieces ──────────────────────────────────────────────────────────

const num = (v: unknown) => Number(String(v ?? "").replace(/,/g, ""));
const body = (req: SandboxRequest) => (req.body ?? {}) as Record<string, any>;
/** The open document's action button, or the row that opens the document. */
const docTarget = (rowText: string, action: string): TargetSpec => [
  { selector: ".document-modal button", text: action },
  { selector: "tr", text: rowText, then: "button.transaction-cell" },
];
/** The form's save button once a form is open, otherwise `opener`. */
const formTarget = (opener: TargetSpec): TargetSpec => [".modal form button[type='submit']", ...(Array.isArray(opener) ? opener : [opener])];
const headerButton = (text: string): TargetSpec => ({ selector: ".heading-actions button", text });
const statusTarget = (rowText: string): TargetSpec => [".modal form button[type='submit']", { selector: "tr", text: rowText, then: "button.text-link:last-child" }];
const wrongDoc = t("That is a different document. Check the reference in the step.", "Itu dokumen lain. Semak rujukan dalam langkah ini.");
const idIs = (req: SandboxRequest, id: number) => new RegExp(`/${id}(/|$)`).test(req.path);
const taxConfirmed = (req: SandboxRequest) =>
  [body(req).tax_confirmed === true, t("Tick the box confirming you reviewed the SST classification.", "Tandakan kotak yang mengesahkan anda telah menyemak klasifikasi SST.")] as [boolean, Text];

// ─── General Ledger ─────────────────────────────────────────────────────────

export const ledgerLesson: Lesson = {
  id: "ledger",
  module: "accounting",
  title: t("General Ledger", "Lejar Am"),
  summary: t("Read posted entries, correct one with a reversal and prepare a manual journal.", "Baca catatan yang diposkan, betulkan satu dengan pembalikan dan sediakan jurnal manual."),
  minutes: 6,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open General Ledger", "Buka Lejar Am"), t("In the sidebar, under Accounting & Finance, click General Ledger.", "Di bar sisi, di bawah Accounting & Finance, klik General Ledger."), "ledger"),
    {
      id: "immutable",
      title: t("Posted means final", "Diposkan bermakna muktamad"),
      body: t(
        "Every posted journal has equal debits and credits. Read the banner at the top. A posted journal turns out to have a wrong amount. What do you do?",
        "Setiap jurnal yang diposkan mempunyai debit dan kredit yang sama. Baca sepanduk di atas. Satu jurnal yang diposkan didapati mempunyai amaun yang salah. Apakah yang anda lakukan?",
      ),
      page: "ledger",
      check: {
        kind: "choice",
        options: [
          t("Edit the amount on the posted journal", "Edit amaun pada jurnal yang diposkan"),
          t("Reverse it, which posts a new journal with the opposite lines, then post a correct one", "Balikkannya, yang mengeposkan jurnal baharu dengan baris bertentangan, kemudian poskan yang betul"),
          t("Delete it and post it again", "Padamkannya dan poskan semula"),
        ],
        correct: 1,
        why: t("Posted entries are immutable. A reversal keeps the original and its correction side by side in the audit trail.", "Catatan yang diposkan tidak boleh diubah. Pembalikan menyimpan yang asal dan pembetulannya bersebelahan dalam jejak audit."),
      },
      answer: t("Reverse it, then post a correct journal.", "Balikkannya, kemudian poskan jurnal yang betul."),
    },
    {
      id: "reverse",
      title: t("Reverse a journal", "Balikkan jurnal"),
      body: t(
        "GL-DMA-EXP-11-5 (Administration, RM 6,629.40) was posted twice by mistake. Click Reverse on one of its lines, set Reversal date to 30 November 2026 and save.",
        "GL-DMA-EXP-11-5 (Administration, RM 6,629.40) telah diposkan dua kali secara tidak sengaja. Klik Reverse pada salah satu barisnya, tetapkan Reversal date kepada 30 November 2026 dan simpan.",
      ),
      page: "ledger",
      target: formTarget({ selector: "tr", text: "GL-DMA-EXP-11-5", then: "button.text-link" }),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/journals\/\d+\/reverse$/,
        validate: (req) => rules(
          [idIs(req, 900249), t("Reverse GL-DMA-EXP-11-5, the Administration journal.", "Balikkan GL-DMA-EXP-11-5, jurnal Administration.")],
          [body(req).date === "2026-11-30", t("Reversal date must be 30 November 2026.", "Reversal date mestilah 30 November 2026.")],
        ),
      },
      answer: t("Reverse on a GL-DMA-EXP-11-5 line, Reversal date 30/11/2026, Save changes.", "Reverse pada baris GL-DMA-EXP-11-5, Reversal date 30/11/2026, Save changes."),
    },
    {
      id: "new-journal",
      title: t("Prepare a journal", "Sediakan jurnal"),
      body: t(
        "Click New journal. Description: Bank charges November 2026. First line: 6700 Bank charges & finance costs, debit 45. Second line: 1000 Cash at bank, credit 45. Save draft.",
        "Klik New journal. Description: Bank charges November 2026. Baris pertama: 6700 Bank charges & finance costs, debit 45. Baris kedua: 1000 Cash at bank, kredit 45. Save draft.",
      ),
      page: "ledger",
      target: formTarget(headerButton("New journal")),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents$/,
        validate: (req) => {
          const b = body(req);
          const lines = (b.lines ?? []) as { code: string; debit: string; credit: string }[];
          const debit = lines.find((l) => l.code === "6700");
          const credit = lines.find((l) => l.code === "1000");
          const total = (k: "debit" | "credit") => lines.reduce((s, l) => s + num(l[k]), 0);
          return rules(
            [b.kind === "journal", t("Use New journal on the General Ledger page.", "Gunakan New journal di halaman Lejar Am.")],
            [norm(b.description) === "BANK CHARGES NOVEMBER 2026", t("Description must be Bank charges November 2026.", "Description mestilah Bank charges November 2026.")],
            [num(debit?.debit) === 45, t("Debit 45 to 6700 Bank charges & finance costs.", "Debit 45 ke 6700 Bank charges & finance costs.")],
            [num(credit?.credit) === 45, t("Credit 45 to 1000 Cash at bank.", "Kredit 45 ke 1000 Cash at bank.")],
            [total("debit") === total("credit"), t("Total debits must equal total credits.", "Jumlah debit mesti sama dengan jumlah kredit.")],
          );
        },
      },
      answer: t("New journal; Description Bank charges November 2026; 6700 debit 45; 1000 credit 45; Save draft.", "New journal; Description Bank charges November 2026; 6700 debit 45; 1000 kredit 45; Save draft."),
    },
    {
      id: "draft",
      title: t("Where your journal went", "Ke mana jurnal anda pergi"),
      body: t(
        "Your journal is in Draft and approved journals below, not in the posted list. What has to happen before it reaches the ledger?",
        "Jurnal anda berada dalam Draft and approved journals di bawah, bukan dalam senarai yang diposkan. Apakah yang perlu berlaku sebelum ia sampai ke lejar?",
      ),
      page: "ledger",
      check: {
        kind: "choice",
        options: [
          t("Nothing, drafts post overnight", "Tiada, draf diposkan pada waktu malam"),
          t("You post it yourself straight away", "Anda mengeposkannya sendiri dengan segera"),
          t("Submit it, another person approves it, then it is posted", "Hantar, orang lain meluluskannya, kemudian ia diposkan"),
        ],
        correct: 2,
        why: t("Creation and approval rights are separated. Approval Management has its own lesson.", "Hak mencipta dan meluluskan diasingkan. Pengurusan Kelulusan mempunyai pelajarannya sendiri."),
      },
      answer: t("Submit it; an independent approver approves; then post it.", "Hantar; pelulus bebas meluluskan; kemudian poskan."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "The ledger only ever grows: corrections are reversals, never edits. Journals from payments and intercompany postings need their own adjustments, and LFMS refuses a plain reversal for them.",
      "Lejar hanya bertambah: pembetulan ialah pembalikan, bukan suntingan. Jurnal daripada bayaran dan pengeposan antara syarikat memerlukan pelarasan tersendiri, dan LFMS menolak pembalikan biasa untuknya.",
    )),
  ],
};

// ─── Accounts Payable ───────────────────────────────────────────────────────

export const payableLesson: Lesson = {
  id: "payable",
  module: "accounting",
  title: t("Accounts Payable", "Akaun Belum Bayar"),
  summary: t("Register a supplier invoice, send it for approval and record a part payment.", "Daftar invois pembekal, hantar untuk kelulusan dan rekod bayaran separa."),
  minutes: 7,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Accounts Payable", "Buka Akaun Belum Bayar"), t("Under Accounting & Finance, click Accounts Payable.", "Di bawah Accounting & Finance, klik Accounts Payable."), "payable"),
    {
      id: "new-bill",
      title: t("Register a supplier invoice", "Daftar invois pembekal"),
      body: t(
        "Click New supplier invoice. Supplier: Southern Logistics Sdn Bhd. Description: Site transport November 2026. Amount: 3200. GL account: 5400 Direct logistics. Leave tax as No SST, tick the confirmation box and Save draft.",
        "Klik New supplier invoice. Supplier: Southern Logistics Sdn Bhd. Description: Site transport November 2026. Amount: 3200. GL account: 5400 Direct logistics. Biarkan cukai sebagai No SST, tandakan kotak pengesahan dan Save draft.",
      ),
      page: "payable",
      target: formTarget(headerButton("New supplier invoice")),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents$/,
        validate: (req) => {
          const b = body(req);
          return rules(
            [b.kind === "purchase", t("Use New supplier invoice on Accounts Payable.", "Gunakan New supplier invoice di Akaun Belum Bayar.")],
            [b.party_id === 900008, t("Supplier must be Southern Logistics Sdn Bhd.", "Pembekal mestilah Southern Logistics Sdn Bhd.")],
            [norm(b.description) === "SITE TRANSPORT NOVEMBER 2026", t("Description must be Site transport November 2026.", "Description mestilah Site transport November 2026.")],
            [num(b.amount) === 3200, t("Amount must be 3200.", "Amaun mestilah 3200.")],
            [b.account_code === "5400", t("GL account must be 5400 Direct logistics.", "GL account mestilah 5400 Direct logistics.")],
            taxConfirmed(req),
          );
        },
        onPass: (_req, res, memory) => { memory.billId = (res as { id?: number })?.id; },
      },
      answer: t("Supplier Southern Logistics Sdn Bhd; Site transport November 2026; 3200; 5400 Direct logistics; tick the SST box; Save draft.", "Supplier Southern Logistics Sdn Bhd; Site transport November 2026; 3200; 5400 Direct logistics; tanda kotak SST; Save draft."),
    },
    {
      id: "submit",
      title: t("Send it for approval", "Hantar untuk kelulusan"),
      body: t(
        "Your invoice is at the top of the Invoice register as Draft. Open it and click Submit for approval.",
        "Invois anda berada di atas Invoice register sebagai Draft. Bukanya dan klik Submit for approval.",
      ),
      page: "payable",
      target: docTarget("Site transport November 2026", "Submit for approval"),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents\/\d+\/submit$/,
        validate: (req, memory) => rules([idIs(req, Number(memory.billId)), t("Submit the supplier invoice you just created.", "Hantar invois pembekal yang baru anda cipta.")]),
      },
      answer: t("Click DMA's new Site transport November 2026 row, then Submit for approval.", "Klik baris Site transport November 2026 yang baharu, kemudian Submit for approval."),
    },
    {
      id: "who-approves",
      title: t("Who approves it", "Siapa meluluskannya"),
      body: t("Your invoice is now Pending approval. Who can approve it?", "Invois anda kini Pending approval. Siapa boleh meluluskannya?"),
      page: "payable",
      check: {
        kind: "choice",
        options: [
          t("You, because you prepared it", "Anda, kerana anda menyediakannya"),
          t("Another person with approval authority, never the person who prepared it", "Orang lain yang mempunyai kuasa kelulusan, bukan orang yang menyediakannya"),
          t("Anyone signed in to LFMS", "Sesiapa yang log masuk ke LFMS"),
        ],
        correct: 1,
        why: t("LFMS enforces maker-checker: it refuses an approval from the person who prepared the document.", "LFMS menguatkuasakan pembuat-penyemak: ia menolak kelulusan daripada orang yang menyediakan dokumen."),
      },
      answer: t("Another person with approval authority.", "Orang lain yang mempunyai kuasa kelulusan."),
    },
    {
      id: "pay",
      title: t("Record a part payment", "Rekod bayaran separa"),
      body: t(
        "DMA-BILL-101 from Apex Industrial Supply is posted and still owed. Open it, click Record payment, set Amount to 50000 and Payment date to 30 November 2026, and save.",
        "DMA-BILL-101 daripada Apex Industrial Supply telah diposkan dan masih terhutang. Bukanya, klik Record payment, tetapkan Amount kepada 50000 dan Payment date kepada 30 November 2026, dan simpan.",
      ),
      page: "payable",
      target: formTarget(docTarget("DMA-BILL-101", "Record payment")),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents\/\d+\/pay$/,
        validate: (req) => rules(
          [idIs(req, 900110), wrongDoc],
          [num(body(req).amount) === 50000, t("Amount must be 50000, a part payment.", "Amaun mestilah 50000, bayaran separa.")],
          [body(req).date === "2026-11-30", t("Payment date must be 30 November 2026.", "Payment date mestilah 30 November 2026.")],
        ),
      },
      answer: t("Open DMA-BILL-101, Record payment, Amount 50000, Payment date 30/11/2026, Save changes.", "Buka DMA-BILL-101, Record payment, Amount 50000, Payment date 30/11/2026, Save changes."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "The payment posts straight to the bank and the payables control account, and the bill keeps the rest as Outstanding. Accounts Payable Aging in Financial Reports lists what is owed by age.",
      "Bayaran diposkan terus ke bank dan akaun kawalan pemiutang, dan bil menyimpan bakinya sebagai Outstanding. Accounts Payable Aging dalam Laporan Kewangan menyenaraikan hutang mengikut umur.",
    )),
  ],
};

// ─── Accounts Receivable ────────────────────────────────────────────────────

export const receivableLesson: Lesson = {
  id: "receivable",
  module: "accounting",
  title: t("Accounts Receivable", "Akaun Belum Terima"),
  summary: t("Read what a customer still owes, raise an invoice and record a receipt.", "Baca baki pelanggan, keluarkan invois dan rekod penerimaan."),
  minutes: 6,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Accounts Receivable", "Buka Akaun Belum Terima"), t("Under Accounting & Finance, click Accounts Receivable.", "Di bawah Accounting & Finance, klik Accounts Receivable."), "receivable"),
    {
      id: "outstanding",
      title: t("Read a balance", "Baca baki"),
      body: t("Find DMA-INV-102 from Meridian Engineering in the Invoice register. How much is still outstanding?", "Cari DMA-INV-102 daripada Meridian Engineering dalam Invoice register. Berapakah baki yang belum dibayar?"),
      page: "receivable",
      check: {
        kind: "choice",
        options: [t("RM 186,500.00", "RM 186,500.00"), t("RM 93,250.00", "RM 93,250.00"), t("RM 0.00", "RM 0.00")],
        correct: 1,
        why: t("Amount is the invoice total; Outstanding is what is left after receipts. Half has been received.", "Amount ialah jumlah invois; Outstanding ialah baki selepas penerimaan. Separuh telah diterima."),
      },
      answer: t("RM 93,250.00 (the Outstanding column).", "RM 93,250.00 (lajur Outstanding)."),
    },
    {
      id: "new-invoice",
      title: t("Raise an invoice", "Keluarkan invois"),
      body: t(
        "Click Create invoice. Customer: East Coast Resources Sdn Bhd. Description: Equipment inspection services. Amount: 18500. GL account: 4100 Maintenance & service revenue. Tick the SST confirmation and Save draft.",
        "Klik Create invoice. Customer: East Coast Resources Sdn Bhd. Description: Equipment inspection services. Amount: 18500. GL account: 4100 Maintenance & service revenue. Tandakan pengesahan SST dan Save draft.",
      ),
      page: "receivable",
      target: formTarget(headerButton("Create invoice")),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents$/,
        validate: (req) => {
          const b = body(req);
          return rules(
            [b.kind === "sales", t("Use Create invoice on Accounts Receivable.", "Gunakan Create invoice di Akaun Belum Terima.")],
            [b.party_id === 900007, t("Customer must be East Coast Resources Sdn Bhd.", "Pelanggan mestilah East Coast Resources Sdn Bhd.")],
            [norm(b.description) === "EQUIPMENT INSPECTION SERVICES", t("Description must be Equipment inspection services.", "Description mestilah Equipment inspection services.")],
            [num(b.amount) === 18500, t("Amount must be 18500.", "Amaun mestilah 18500.")],
            [b.account_code === "4100", t("GL account must be 4100 Maintenance & service revenue.", "GL account mestilah 4100 Maintenance & service revenue.")],
            taxConfirmed(req),
          );
        },
      },
      answer: t("Customer East Coast Resources Sdn Bhd; Equipment inspection services; 18500; 4100; tick the SST box; Save draft.", "Customer East Coast Resources Sdn Bhd; Equipment inspection services; 18500; 4100; tanda kotak SST; Save draft."),
    },
    {
      id: "receipt",
      title: t("Record a receipt", "Rekod penerimaan"),
      body: t(
        "Straits Industrial has paid DMA-INV-103 in full. Open it, click Record receipt, keep the full amount, set Payment date to 30 November 2026 and save.",
        "Straits Industrial telah membayar DMA-INV-103 sepenuhnya. Bukanya, klik Record receipt, kekalkan amaun penuh, tetapkan Payment date kepada 30 November 2026 dan simpan.",
      ),
      page: "receivable",
      target: formTarget(docTarget("DMA-INV-103", "Record receipt")),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents\/\d+\/pay$/,
        validate: (req) => rules(
          [idIs(req, 900113), wrongDoc],
          [num(body(req).amount) === 200000, t("Receive the full RM 200,000.00.", "Terima RM 200,000.00 sepenuhnya.")],
          [body(req).date === "2026-11-30", t("Payment date must be 30 November 2026.", "Payment date mestilah 30 November 2026.")],
        ),
      },
      answer: t("Open DMA-INV-103, Record receipt, Amount 200000, Payment date 30/11/2026, Save changes.", "Buka DMA-INV-103, Record receipt, Amount 200000, Payment date 30/11/2026, Save changes."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "Invoices here are local documents: they are not submitted to or validated by LHDN MyInvois (see Taxation & Compliance). Your new invoice still needs submission and independent approval before it posts.",
      "Invois di sini ialah dokumen tempatan: ia tidak dihantar atau disahkan oleh LHDN MyInvois (lihat Taxation & Compliance). Invois baharu anda masih perlu dihantar dan diluluskan secara bebas sebelum diposkan.",
    )),
  ],
};

// ─── Banking & Reconciliation ───────────────────────────────────────────────

export const bankingLesson: Lesson = {
  id: "banking",
  module: "accounting",
  title: t("Banking & Reconciliation", "Perbankan & Penyesuaian"),
  summary: t("Match statement lines to recorded payments, import a statement and see why locking waits.", "Padankan baris penyata dengan bayaran yang direkod, import penyata dan lihat mengapa penguncian menunggu."),
  minutes: 7,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Banking & Reconciliation", "Buka Perbankan & Penyesuaian"), t("Under Accounting & Finance, click Banking & Reconciliation.", "Di bawah Accounting & Finance, klik Banking & Reconciliation."), "banking"),
    {
      id: "lock",
      title: t("Can it be locked?", "Bolehkah ia dikunci?"),
      body: t("Read the Reconciliation status panel and the Status column. Can this reconciliation be approved and locked now?", "Baca panel Reconciliation status dan lajur Status. Bolehkah penyesuaian ini diluluskan dan dikunci sekarang?"),
      page: "banking",
      check: {
        kind: "choice",
        options: [
          t("Yes, press Approve & lock", "Ya, tekan Approve & lock"),
          t("No, statement lines are still Unmatched", "Tidak, baris penyata masih Unmatched"),
          t("Only after the month is over", "Hanya selepas bulan tamat"),
        ],
        correct: 1,
        why: t("LFMS refuses to lock while any statement line is Unmatched.", "LFMS enggan mengunci selagi ada baris penyata yang Unmatched."),
      },
      answer: t("No: 4 of 9 lines are Unmatched.", "Tidak: 4 daripada 9 baris masih Unmatched."),
    },
    {
      id: "match",
      title: t("Match a statement line", "Padankan baris penyata"),
      body: t(
        "Click Find match on DMA-PV-10-5 (minus RM 6,554.00). LFMS offers only recorded payments with exactly that amount. Choose it and Confirm match.",
        "Klik Find match pada DMA-PV-10-5 (tolak RM 6,554.00). LFMS hanya menawarkan bayaran yang direkod dengan amaun yang sama tepat. Pilihnya dan Confirm match.",
      ),
      page: "banking",
      target: formTarget({ selector: "tr", text: "DMA-PV-10-5", then: "button" }),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/banking\/\d+\/match$/,
        validate: (req) => rules(
          [idIs(req, 900008), t("Match the DMA-PV-10-5 line.", "Padankan baris DMA-PV-10-5.")],
          [num(body(req).payment_id) > 0, t("Choose the payment in the list.", "Pilih bayaran dalam senarai.")],
        ),
      },
      answer: t("Find match on DMA-PV-10-5, choose DMA-PV-10-5, Confirm match.", "Find match pada DMA-PV-10-5, pilih DMA-PV-10-5, Confirm match."),
    },
    readStep(
      "practice-file",
      t("Download a practice statement", "Muat turun penyata latihan"),
      t(
        "Bank statements come in as CSV or Excel files with date, description and amount columns; payments are negative. Download the practice statement below, then click Next.",
        "Penyata bank masuk sebagai fail CSV atau Excel dengan lajur date, description dan amount; bayaran adalah negatif. Muat turun penyata latihan di bawah, kemudian klik Next.",
      ),
      { download: { file: PRACTICE_STATEMENT.file, label: t("Download practice statement", "Muat turun penyata latihan") } },
    ),
    {
      id: "import",
      title: t("Import the statement", "Import penyata"),
      body: t(
        `Click Import statement, choose ${PRACTICE_STATEMENT.file}, click Preview import and check the 4 lines, then Confirm import.`,
        `Klik Import statement, pilih ${PRACTICE_STATEMENT.file}, klik Preview import dan semak 4 baris, kemudian Confirm import.`,
      ),
      page: "banking",
      target: formTarget(headerButton("Import statement")),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/banking\/import$/,
        when: (req) => (body(req).fields as Record<string, string> | undefined)?.confirm === "true",
        validate: (req) => rules([
          ((body(req).files as { name: string }[] | undefined) ?? [])[0]?.name === PRACTICE_STATEMENT.file,
          t(`Choose the practice file ${PRACTICE_STATEMENT.file}.`, `Pilih fail latihan ${PRACTICE_STATEMENT.file}.`),
        ]),
      },
      answer: t(`Import statement, choose ${PRACTICE_STATEMENT.file}, Preview import, Confirm import.`, `Import statement, pilih ${PRACTICE_STATEMENT.file}, Preview import, Confirm import.`),
    },
    {
      id: "no-entries",
      title: t("What the import did", "Apa yang dilakukan import"),
      body: t("The 4 new lines are in the table. What happened in the ledger?", "4 baris baharu berada dalam jadual. Apa yang berlaku dalam lejar?"),
      page: "banking",
      check: {
        kind: "choice",
        options: [
          t("Nothing: they wait as Unmatched until each is matched to a recorded payment or receipt", "Tiada: ia menunggu sebagai Unmatched sehingga setiap satu dipadankan dengan bayaran atau penerimaan yang direkod"),
          t("Four journals were posted", "Empat jurnal telah diposkan"),
          t("The matching invoices were marked paid", "Invois yang sepadan ditandakan sebagai dibayar"),
        ],
        correct: 0,
        why: t("Statement imports never create accounting entries. Record the payment or receipt first, then match. Importing the same file twice skips duplicates.", "Import penyata tidak pernah mencipta catatan perakaunan. Rekod bayaran atau penerimaan dahulu, kemudian padankan. Mengimport fail yang sama dua kali melangkau pendua."),
      },
      answer: t("They wait as Unmatched; nothing is posted.", "Ia menunggu sebagai Unmatched; tiada yang diposkan."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "When every line is matched, Approve & lock closes the reconciliation, and it needs management authority. The Bank Reconciliation Report in Financial Reports shows the result. LFMS refuses the practice statement outside the tutorial.",
      "Apabila setiap baris dipadankan, Approve & lock menutup penyesuaian, dan ia memerlukan kuasa pengurusan. Bank Reconciliation Report dalam Laporan Kewangan menunjukkan hasilnya. LFMS menolak penyata latihan di luar tutorial.",
    )),
  ],
};

// ─── Expenses & OPEX ────────────────────────────────────────────────────────

export const opexLesson: Lesson = {
  id: "opex",
  module: "accounting",
  title: t("Expenses & OPEX", "Perbelanjaan & OPEX"),
  summary: t("Record an operating expense and learn what a payroll import creates.", "Rekod perbelanjaan operasi dan ketahui apa yang dicipta oleh import gaji."),
  minutes: 4,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Expenses & OPEX", "Buka Perbelanjaan & OPEX"), t("Under Accounting & Finance, click Expenses & OPEX.", "Di bawah Accounting & Finance, klik Expenses & OPEX."), "opex"),
    {
      id: "new-expense",
      title: t("Record an expense", "Rekod perbelanjaan"),
      body: t(
        "Click New expense. Description: Printer toner and paper. Amount: 680. GL account: 6800 Administrative expenses. Department: Corporate. Tick the SST confirmation and Save draft.",
        "Klik New expense. Description: Printer toner and paper. Amount: 680. GL account: 6800 Administrative expenses. Department: Corporate. Tandakan pengesahan SST dan Save draft.",
      ),
      page: "opex",
      target: formTarget(headerButton("New expense")),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents$/,
        validate: (req) => {
          const b = body(req);
          return rules(
            [b.kind === "expense", t("Use New expense on Expenses & OPEX.", "Gunakan New expense di Perbelanjaan & OPEX.")],
            [norm(b.description) === "PRINTER TONER AND PAPER", t("Description must be Printer toner and paper.", "Description mestilah Printer toner and paper.")],
            [num(b.amount) === 680, t("Amount must be 680.", "Amaun mestilah 680.")],
            [b.account_code === "6800", t("GL account must be 6800 Administrative expenses.", "GL account mestilah 6800 Administrative expenses.")],
            [b.department === "Corporate", t("Department must be Corporate.", "Department mestilah Corporate.")],
            taxConfirmed(req),
          );
        },
      },
      answer: t("New expense; Printer toner and paper; 680; 6800; Corporate; tick the SST box; Save draft.", "New expense; Printer toner and paper; 680; 6800; Corporate; tanda kotak SST; Save draft."),
    },
    {
      id: "payroll",
      title: t("Payroll costs", "Kos gaji"),
      body: t(
        "Import payroll reads a payroll summary from HRMS: category, department, period and amount, never individual pay. What do the imported payroll costs become?",
        "Import payroll membaca ringkasan gaji dari HRMS: kategori, jabatan, tempoh dan amaun, bukan gaji individu. Imported payroll costs menjadi apa?",
      ),
      page: "opex",
      check: {
        kind: "choice",
        options: [
          t("Posted ledger entries straight away", "Catatan lejar yang terus diposkan"),
          t("Draft expenses that need review and independent approval", "Draf perbelanjaan yang perlu disemak dan diluluskan secara bebas"),
          t("Payslips shown on the dashboard", "Slip gaji yang dipaparkan di papan pemuka"),
        ],
        correct: 1,
        why: t("Imports never post on their own; every expense goes through the same approval as one typed in.", "Import tidak pernah mengeposkan sendiri; setiap perbelanjaan melalui kelulusan yang sama seperti yang ditaip."),
      },
      answer: t("Draft expenses for review and independent approval.", "Draf perbelanjaan untuk semakan dan kelulusan bebas."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "Expenses follow the same path as invoices: Draft, Pending approval, Approved, Posted, then paid with Record payment. The Monthly OPEX and Departmental Expense reports summarise them.",
      "Perbelanjaan mengikut laluan yang sama seperti invois: Draft, Pending approval, Approved, Posted, kemudian dibayar dengan Record payment. Laporan Monthly OPEX dan Departmental Expense meringkaskannya.",
    )),
  ],
};

// ─── Budgeting & Forecasting ────────────────────────────────────────────────

export const budgetsLesson: Lesson = {
  id: "budgets",
  module: "accounting",
  title: t("Budgeting & Forecasting", "Belanjawan & Ramalan"),
  summary: t("Read budget against actual, approve a budget, add one and move a forecast to review.", "Baca belanjawan berbanding sebenar, luluskan belanjawan, tambah satu dan hantar ramalan untuk semakan."),
  minutes: 7,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Budgeting & Forecasting", "Buka Belanjawan & Ramalan"), t("Under Accounting & Finance, click Budgeting & Forecasting.", "Di bawah Accounting & Finance, klik Budgeting & Forecasting."), "budgets"),
    {
      id: "least-left",
      title: t("Read the variance", "Baca varians"),
      body: t("In Budget vs Actual, which approved budget has the least money left in the Variance column?", "Dalam Budget vs Actual, belanjawan yang diluluskan manakah mempunyai baki paling sedikit dalam lajur Variance?"),
      page: "budgets",
      check: {
        kind: "choice",
        options: [t("Corporate payroll", "Corporate payroll"), t("Utilities", "Utilities"), t("Office rental", "Office rental")],
        correct: 1,
        why: t("Variance is budget minus actual minus committed purchase orders. Utilities has RM 8,753.80 left.", "Varians ialah belanjawan tolak sebenar tolak pesanan belian yang komited. Utilities berbaki RM 8,753.80."),
      },
      answer: t("Utilities, RM 8,753.80 left.", "Utilities, berbaki RM 8,753.80."),
    },
    {
      id: "approve",
      title: t("Approve a budget", "Luluskan belanjawan"),
      body: t("Professional fees is a Draft prepared by a colleague. Click Approve budget on its row.", "Professional fees ialah Draft yang disediakan oleh rakan sekerja. Klik Approve budget pada barisnya."),
      page: "budgets",
      target: { selector: "tr", text: "Professional fees", then: "button" },
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/budgets\/\d+\/approve$/,
        validate: (req) => rules([idIs(req, 900007), t("Approve the Professional fees budget.", "Luluskan belanjawan Professional fees.")]),
      },
      answer: t("Approve budget on the Professional fees row.", "Approve budget pada baris Professional fees."),
    },
    {
      id: "new-budget",
      title: t("Add a budget", "Tambah belanjawan"),
      body: t(
        "Click Add budget. Budget name: Insurance. Financial year: 2026. GL account: 6400 Insurance. Annual budget: 30000. Department: Corporate. Save changes.",
        "Klik Add budget. Budget name: Insurance. Financial year: 2026. GL account: 6400 Insurance. Annual budget: 30000. Department: Corporate. Save changes.",
      ),
      page: "budgets",
      target: formTarget({ selector: ".panel-heading button", text: "Add budget" }),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/budgets$/,
        validate: (req) => {
          const b = body(req);
          return rules(
            [norm(b.name) === "INSURANCE", t("Budget name must be Insurance.", "Budget name mestilah Insurance.")],
            [num(b.year) === 2026, t("Financial year must be 2026.", "Financial year mestilah 2026.")],
            [b.account_code === "6400", t("GL account must be 6400 Insurance.", "GL account mestilah 6400 Insurance.")],
            [num(b.amount) === 30000, t("Annual budget must be 30000.", "Annual budget mestilah 30000.")],
          );
        },
      },
      answer: t("Add budget; Insurance; 2026; 6400 Insurance; 30000; Corporate; Save changes.", "Add budget; Insurance; 2026; 6400 Insurance; 30000; Corporate; Save changes."),
    },
    {
      id: "own-budget",
      title: t("Your own budget", "Belanjawan anda sendiri"),
      body: t("Your Insurance budget shows Approve budget too. What happens if you click it?", "Belanjawan Insurance anda juga menunjukkan Approve budget. Apa berlaku jika anda mengkliknya?"),
      page: "budgets",
      check: {
        kind: "choice",
        options: [
          t("It is approved", "Ia diluluskan"),
          t("LFMS refuses: an independent approver is required", "LFMS menolak: pelulus bebas diperlukan"),
          t("It is deleted", "Ia dipadam"),
        ],
        correct: 1,
        why: t("Only approved budgets count in Approved annual budget and in Budget vs Actual reporting.", "Hanya belanjawan yang diluluskan dikira dalam Approved annual budget dan laporan Budget vs Actual."),
      },
      answer: t("LFMS refuses; someone else must approve it.", "LFMS menolak; orang lain mesti meluluskannya."),
    },
    {
      id: "forecast",
      title: t("Send a forecast for review", "Hantar ramalan untuk semakan"),
      body: t("Under Forecast scenarios, Base case November is a Draft. Click Update status, choose Under review and save.", "Di bawah Forecast scenarios, Base case November ialah Draft. Klik Update status, pilih Under review dan simpan."),
      page: "budgets",
      target: statusTarget("FC-001"),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/resources\/\d+\/transition$/,
        validate: (req) => rules(
          [idIs(req, 900004), t("Update the Base case November forecast.", "Kemas kini ramalan Base case November.")],
          [body(req).status === "Under review", t("New status must be Under review.", "Status baharu mestilah Under review.")],
        ),
      },
      answer: t("Update status on FC-001, New status Under review, Save changes.", "Update status pada FC-001, New status Under review, Save changes."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "Forecasts move Draft, Under review, Verified, Approved; approval needs someone other than the preparer. The imported monthly Budget under Finance is separate and has its own lesson.",
      "Ramalan bergerak Draft, Under review, Verified, Approved; kelulusan memerlukan orang selain penyedia. Belanjawan bulanan yang diimport di bawah Finance adalah berasingan dan mempunyai pelajarannya sendiri.",
    )),
  ],
};

// ─── Project Financials ─────────────────────────────────────────────────────

export const projectsLesson: Lesson = {
  id: "projects",
  module: "accounting",
  title: t("Project Financials", "Kewangan Projek"),
  summary: t("Read a project's profit at completion, update a forecast and register a project.", "Baca untung projek semasa siap, kemas kini ramalan dan daftar projek."),
  minutes: 5,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Project Financials", "Buka Kewangan Projek"), t("Under Accounting & Finance, click Project Financials.", "Di bawah Accounting & Finance, klik Project Financials."), "projects"),
    {
      id: "completion",
      title: t("Profit at completion", "Untung semasa siap"),
      body: t("On the PRJ-001 card, what is the Estimated profit at completion?", "Pada kad PRJ-001, berapakah Estimated profit at completion?"),
      page: "projects",
      check: {
        kind: "choice",
        options: [t("RM 712,152.00", "RM 712,152.00"), t("RM 3,266,552.00", "RM 3,266,552.00"), t("RM 4,500,000.00", "RM 4,500,000.00")],
        correct: 1,
        why: t("Contract value minus direct costs so far minus forecast cost to complete. RM 712,152.00 is the gross profit so far.", "Nilai kontrak tolak kos langsung setakat ini tolak ramalan kos untuk siap. RM 712,152.00 ialah untung kasar setakat ini."),
      },
      answer: t("RM 3,266,552.00.", "RM 3,266,552.00."),
    },
    {
      id: "forecast",
      title: t("Update a forecast", "Kemas kini ramalan"),
      body: t("Click Edit on Offshore Platform Upgrade (PRJ-002) and set Forecast cost to complete to 1350000. Save changes.", "Klik Edit pada Offshore Platform Upgrade (PRJ-002) dan tetapkan Forecast cost to complete kepada 1350000. Save changes."),
      page: "projects",
      target: formTarget({ selector: ".project-card", text: "PRJ-002", then: ".project-foot button.text-link" }),
      check: {
        kind: "request",
        method: "PATCH",
        path: /^\/api\/projects\/\d+$/,
        validate: (req) => rules(
          [idIs(req, 900002), t("Edit Offshore Platform Upgrade, PRJ-002.", "Edit Offshore Platform Upgrade, PRJ-002.")],
          [num(body(req).forecast_cost) === 1350000, t("Forecast cost to complete must be 1350000.", "Forecast cost to complete mestilah 1350000.")],
        ),
      },
      answer: t("Edit on PRJ-002, Forecast cost to complete 1350000, Save changes.", "Edit pada PRJ-002, Forecast cost to complete 1350000, Save changes."),
    },
    {
      id: "new-project",
      title: t("Register a project", "Daftar projek"),
      body: t(
        "Click New project. Project name: Kemaman Pipeline Inspection. Project code: PRJ-004. Customer name: East Coast Resources Sdn Bhd. Contract value: 1200000. Approved budget: 850000. Project manager: any name. Save changes.",
        "Klik New project. Project name: Kemaman Pipeline Inspection. Project code: PRJ-004. Customer name: East Coast Resources Sdn Bhd. Contract value: 1200000. Approved budget: 850000. Project manager: sebarang nama. Save changes.",
      ),
      page: "projects",
      target: formTarget(headerButton("New project")),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/projects$/,
        validate: (req) => {
          const b = body(req);
          return rules(
            [norm(b.name) === "KEMAMAN PIPELINE INSPECTION", t("Project name must be Kemaman Pipeline Inspection.", "Project name mestilah Kemaman Pipeline Inspection.")],
            [norm(b.code) === "PRJ-004", t("Project code must be PRJ-004.", "Project code mestilah PRJ-004.")],
            [num(b.contract_value) === 1200000, t("Contract value must be 1200000.", "Contract value mestilah 1200000.")],
            [num(b.budget) === 850000, t("Approved budget must be 850000.", "Approved budget mestilah 850000.")],
          );
        },
      },
      answer: t("New project; Kemaman Pipeline Inspection; PRJ-004; East Coast Resources Sdn Bhd; 1200000; 850000; Save changes.", "New project; Kemaman Pipeline Inspection; PRJ-004; East Coast Resources Sdn Bhd; 1200000; 850000; Save changes."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "Revenue, cost and collections on each card come from posted documents that name the project, so choose the project on invoices, bills and expenses. Report on a card opens the Project Profitability Report.",
      "Hasil, kos dan kutipan pada setiap kad datang daripada dokumen yang diposkan yang menamakan projek, jadi pilih projek pada invois, bil dan perbelanjaan. Report pada kad membuka Project Profitability Report.",
    )),
  ],
};

// ─── Procurement & Commitments ──────────────────────────────────────────────

export const procurementLesson: Lesson = {
  id: "procurement",
  module: "accounting",
  title: t("Procurement & Commitments", "Perolehan & Komitmen"),
  summary: t("Raise a purchase order, record what was received and see how it limits supplier invoices.", "Keluarkan pesanan belian, rekod apa yang diterima dan lihat bagaimana ia mengehadkan invois pembekal."),
  minutes: 6,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Procurement & Commitments", "Buka Perolehan & Komitmen"), t("Under Accounting & Finance, click Procurement & Commitments.", "Di bawah Accounting & Finance, klik Procurement & Commitments."), "procurement"),
    {
      id: "commitment",
      title: t("What a purchase order does", "Apa yang dilakukan pesanan belian"),
      body: t("Each approved order shows an Open commitment. Has that amount been posted as an expense?", "Setiap pesanan yang diluluskan menunjukkan Open commitment. Adakah amaun itu telah diposkan sebagai perbelanjaan?"),
      page: "procurement",
      check: {
        kind: "choice",
        options: [
          t("Yes, approving the order posts it", "Ya, meluluskan pesanan mengeposkannya"),
          t("No, it is reserved against the budget until supplier invoices are posted", "Tidak, ia dikhaskan terhadap belanjawan sehingga invois pembekal diposkan"),
        ],
        correct: 1,
        why: t("Commitments show in Budget vs Actual as Committed, so you see money promised before it is spent.", "Komitmen dipaparkan dalam Budget vs Actual sebagai Committed, jadi anda melihat wang yang dijanjikan sebelum dibelanjakan."),
      },
      answer: t("No, it is only reserved until invoices post.", "Tidak, ia hanya dikhaskan sehingga invois diposkan."),
    },
    {
      id: "new-po",
      title: t("Raise a purchase order", "Keluarkan pesanan belian"),
      body: t(
        "Click Create new. Supplier: Summit Office Solutions. Description: Office furniture for site office. Amount: 12000. GL account: 6800 Administrative expenses. Save draft.",
        "Klik Create new. Supplier: Summit Office Solutions. Description: Office furniture for site office. Amount: 12000. GL account: 6800 Administrative expenses. Save draft.",
      ),
      page: "procurement",
      target: formTarget(headerButton("Create new")),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents$/,
        validate: (req) => {
          const b = body(req);
          return rules(
            [b.kind === "purchase_order", t("Use Create new on Procurement & Commitments.", "Gunakan Create new di Perolehan & Komitmen.")],
            [b.party_id === 900010, t("Supplier must be Summit Office Solutions.", "Pembekal mestilah Summit Office Solutions.")],
            [norm(b.description) === "OFFICE FURNITURE FOR SITE OFFICE", t("Description must be Office furniture for site office.", "Description mestilah Office furniture for site office.")],
            [num(b.amount) === 12000, t("Amount must be 12000.", "Amaun mestilah 12000.")],
            [b.account_code === "6800", t("GL account must be 6800 Administrative expenses.", "GL account mestilah 6800 Administrative expenses.")],
          );
        },
      },
      answer: t("Create new; Summit Office Solutions; Office furniture for site office; 12000; 6800; Save draft.", "Create new; Summit Office Solutions; Office furniture for site office; 12000; 6800; Save draft."),
    },
    {
      id: "receive",
      title: t("Record what arrived", "Rekod apa yang tiba"),
      body: t("Borneo Technical Services has delivered part of DMA-PO-002. Click Receive service on its row, set the received value to 40000 and save.", "Borneo Technical Services telah menghantar sebahagian DMA-PO-002. Klik Receive service pada barisnya, tetapkan nilai yang diterima kepada 40000 dan simpan."),
      page: "procurement",
      target: formTarget({ selector: "tr", text: "DMA-PO-002", then: "button.btn" }),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/procurement\/\d+\/receive$/,
        validate: (req) => rules(
          [idIs(req, 900134), t("Receive against DMA-PO-002.", "Terima terhadap DMA-PO-002.")],
          [num(body(req).amount) === 40000, t("Received value must be 40000.", "Nilai diterima mestilah 40000.")],
        ),
      },
      answer: t("Receive service on DMA-PO-002, value 40000, Save changes.", "Receive service pada DMA-PO-002, nilai 40000, Save changes."),
    },
    {
      id: "invoice-limit",
      title: t("The received value limits invoices", "Nilai diterima mengehadkan invois"),
      body: t("Borneo now sends an invoice for RM 60,000 against DMA-PO-002. Can it be posted?", "Borneo kini menghantar invois RM 60,000 terhadap DMA-PO-002. Bolehkah ia diposkan?"),
      page: "procurement",
      check: {
        kind: "choice",
        options: [
          t("Yes, the order is for RM 97,000", "Ya, pesanan bernilai RM 97,000"),
          t("No, an invoice linked to an order cannot post beyond what was received, RM 40,000", "Tidak, invois yang dikaitkan dengan pesanan tidak boleh diposkan melebihi apa yang diterima, RM 40,000"),
        ],
        correct: 1,
        why: t("This three way check (order, receipt, invoice) stops paying for what has not arrived.", "Semakan tiga hala ini (pesanan, penerimaan, invois) menghalang pembayaran untuk apa yang belum tiba."),
      },
      answer: t("No, only up to the RM 40,000 received.", "Tidak, hanya sehingga RM 40,000 yang diterima."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "Your new order is a Draft: it needs submission and independent approval before it commits budget. On a supplier invoice, choose the order under Purchase order to link them.",
      "Pesanan baharu anda ialah Draft: ia perlu dihantar dan diluluskan secara bebas sebelum mengkomitkan belanjawan. Pada invois pembekal, pilih pesanan di bawah Purchase order untuk memautkannya.",
    )),
  ],
};

// ─── Fixed Assets ───────────────────────────────────────────────────────────

export const assetsLesson: Lesson = {
  id: "assets",
  module: "accounting",
  title: t("Fixed Assets", "Aset Tetap"),
  summary: t("Register an asset and generate its capitalisation journal.", "Daftar aset dan jana jurnal permodalannya."),
  minutes: 5,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Fixed Assets", "Buka Aset Tetap"), t("Under Accounting & Finance, click Fixed Assets.", "Di bawah Accounting & Finance, klik Fixed Assets."), "assets"),
    {
      id: "new-asset",
      title: t("Register an asset", "Daftar aset"),
      body: t(
        "Click Add record. Record name: Survey drone. Amount: 24000. Category: Equipment. Useful life (months): 36. Depreciation method: Straight line. Save changes.",
        "Klik Add record. Record name: Survey drone. Amount: 24000. Category: Equipment. Useful life (months): 36. Depreciation method: Straight line. Save changes.",
      ),
      page: "assets",
      target: formTarget({ selector: ".panel-heading button", text: "Add record" }),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/resources\/assets$/,
        validate: (req) => {
          const b = body(req);
          const d = (b.details ?? {}) as Record<string, string>;
          return rules(
            [norm(b.name) === "SURVEY DRONE", t("Record name must be Survey drone.", "Record name mestilah Survey drone.")],
            [num(b.amount) === 24000, t("Amount must be 24000.", "Amaun mestilah 24000.")],
            [num(d.usefulLife) === 36, t("Useful life must be 36 months.", "Useful life mestilah 36 bulan.")],
            [d.method === "Straight line", t("Depreciation method must be Straight line.", "Depreciation method mestilah Straight line.")],
          );
        },
      },
      answer: t("Add record; Survey drone; 24000; Equipment; 36; Straight line; Save changes.", "Add record; Survey drone; 24000; Equipment; 36; Straight line; Save changes."),
    },
    {
      id: "capitalise",
      title: t("Capitalise an asset", "Permodalkan aset"),
      body: t(
        "The Engineering workstation (FA-001) is in service but Not capitalised. Click Capitalise on its row, keep the accounting month November 2026 and save.",
        "Engineering workstation (FA-001) sedang digunakan tetapi Not capitalised. Klik Capitalise pada barisnya, kekalkan bulan perakaunan November 2026 dan simpan.",
      ),
      page: "assets",
      target: formTarget({ selector: "tr", text: "FA-001", then: "button.text-link" }),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/assets\/\d+\/(capitalize|depreciation)$/,
        validate: (req) => rules(
          [/\/capitalize$/.test(req.path), t("Use Capitalise, not Depreciate.", "Gunakan Capitalise, bukan Depreciate.")],
          [idIs(req, 900001), t("Capitalise the Engineering workstation, FA-001.", "Permodalkan Engineering workstation, FA-001.")],
          [body(req).month === "2026-11", t("Accounting month must be November 2026.", "Bulan perakaunan mestilah November 2026.")],
        ),
      },
      answer: t("Capitalise on FA-001, Accounting month November 2026, Save changes.", "Capitalise pada FA-001, bulan perakaunan November 2026, Save changes."),
    },
    {
      id: "depreciate",
      title: t("Depreciation", "Susut nilai"),
      body: t(
        "Capitalise created a draft journal CAP-FA-900001 for approval. If you click Depreciate on the workstation now, what happens?",
        "Capitalise mencipta draf jurnal CAP-FA-900001 untuk kelulusan. Jika anda klik Depreciate pada stesen kerja itu sekarang, apa berlaku?",
      ),
      page: "assets",
      check: {
        kind: "choice",
        options: [
          t("A depreciation journal is posted", "Jurnal susut nilai diposkan"),
          t("LFMS refuses until the capitalisation journal is approved and posted", "LFMS menolak sehingga jurnal permodalan diluluskan dan diposkan"),
        ],
        correct: 1,
        why: t("Depreciation is straight line over the useful life, into 6900 and accumulated depreciation 1590, and only after capitalisation is posted.", "Susut nilai adalah garis lurus sepanjang hayat berguna, ke 6900 dan susut nilai terkumpul 1590, dan hanya selepas permodalan diposkan."),
      },
      answer: t("It is refused until capitalisation is posted.", "Ia ditolak sehingga permodalan diposkan."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "Asset records sit outside the ledger; only the journals they generate reach it, after independent approval. Net book value appears once capitalisation is posted.",
      "Rekod aset berada di luar lejar; hanya jurnal yang dijananya sampai ke lejar, selepas kelulusan bebas. Nilai buku bersih muncul selepas permodalan diposkan.",
    )),
  ],
};

// ─── Cash Flow & Treasury ───────────────────────────────────────────────────

export const treasuryLesson: Lesson = {
  id: "treasury",
  module: "accounting",
  title: t("Cash Flow & Treasury", "Aliran Tunai & Perbendaharaan"),
  summary: t("Read cash and facility headroom and record a bank facility.", "Baca tunai dan ruang kemudahan serta rekod kemudahan bank."),
  minutes: 4,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Cash Flow & Treasury", "Buka Aliran Tunai & Perbendaharaan"), t("Under Accounting & Finance, click Cash Flow & Treasury.", "Di bawah Accounting & Finance, klik Cash Flow & Treasury."), "treasury"),
    {
      id: "headroom",
      title: t("Facility headroom", "Ruang kemudahan"),
      body: t("Working capital facility FAC-001 is RM 500,000.00; its details line shows the amount used. How much can still be drawn?", "Working capital facility FAC-001 bernilai RM 500,000.00; baris butirannya menunjukkan amaun yang digunakan. Berapa banyak yang masih boleh dikeluarkan?"),
      page: "treasury",
      check: {
        kind: "choice",
        options: [t("RM 125,000.00", "RM 125,000.00"), t("RM 375,000.00", "RM 375,000.00"), t("RM 500,000.00", "RM 500,000.00")],
        correct: 1,
        why: t("RM 500,000 limit minus RM 125,000 utilised.", "Had RM 500,000 tolak RM 125,000 yang digunakan."),
      },
      answer: t("RM 375,000.00.", "RM 375,000.00."),
    },
    {
      id: "new-facility",
      title: t("Record a facility", "Rekod kemudahan"),
      body: t("Click Add record. Record name: Trade financing line. Amount: 300000. Category: Trade finance. Save changes.", "Klik Add record. Record name: Trade financing line. Amount: 300000. Category: Trade finance. Save changes."),
      page: "treasury",
      target: formTarget({ selector: ".panel-heading button", text: "Add record" }),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/resources\/treasury$/,
        validate: (req) => rules(
          [norm(body(req).name) === "TRADE FINANCING LINE", t("Record name must be Trade financing line.", "Record name mestilah Trade financing line.")],
          [num(body(req).amount) === 300000, t("Amount must be 300000.", "Amaun mestilah 300000.")],
        ),
      },
      answer: t("Add record; Trade financing line; 300000; Trade finance; Save changes.", "Add record; Trade financing line; 300000; Trade finance; Save changes."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "Cash available and the trend come from posted bank movements; inflows and outflows from open receivables and payables. Facilities start as Draft and are approved through Update status.",
      "Tunai tersedia dan trend datang daripada pergerakan bank yang diposkan; aliran masuk dan keluar daripada penghutang dan pemiutang terbuka. Kemudahan bermula sebagai Draft dan diluluskan melalui Update status.",
    )),
  ],
};
