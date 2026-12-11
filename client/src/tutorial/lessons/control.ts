import type { Lesson, SandboxRequest, TargetSpec } from "../types";
import { sandboxLog } from "../sandbox";
import { norm, pageStep, readStep, rules, t } from "./helpers";

const num = (v: unknown) => Number(String(v ?? "").replace(/,/g, ""));
const body = (req: SandboxRequest) => (req.body ?? {}) as Record<string, any>;
const idIs = (req: SandboxRequest, id: number) => new RegExp(`/${id}(/|$)`).test(req.path);
const formTarget = (...openers: TargetSpec[]): TargetSpec => [".modal form button[type='submit']", ...openers.flat()];
const docTarget = (rowText: string, action: string): TargetSpec => [
  { selector: ".document-modal button", text: action },
  { selector: "tr", text: rowText, then: "button.transaction-cell" },
];
const wrongDoc = t("That is a different document. Check the reference in the step.", "Itu dokumen lain. Semak rujukan dalam langkah ini.");

// ─── Taxation & Compliance ──────────────────────────────────────────────────

export const taxLesson: Lesson = {
  id: "tax",
  module: "control",
  title: t("Taxation & Compliance", "Percukaian & Pematuhan"),
  summary: t("See what MyInvois readiness means and add a tax classification.", "Lihat maksud kesediaan MyInvois dan tambah klasifikasi cukai."),
  minutes: 4,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Taxation & Compliance", "Buka Percukaian & Pematuhan"), t("Under Control & Reporting, click Taxation & Compliance.", "Di bawah Control & Reporting, klik Taxation & Compliance."), "tax"),
    {
      id: "myinvois",
      title: t("e-Invoice status", "Status e-Invois"),
      body: t("Read the LHDN MyInvois card. Are LFMS invoices sent to LHDN today?", "Baca kad LHDN MyInvois. Adakah invois LFMS dihantar kepada LHDN hari ini?"),
      page: "tax",
      check: {
        kind: "choice",
        options: [
          t("Yes, every posted invoice is validated by LHDN", "Ya, setiap invois yang diposkan disahkan oleh LHDN"),
          t("No: the integration is Not Connected, so invoices are local and not validated", "Tidak: integrasi Not Connected, jadi invois adalah tempatan dan tidak disahkan"),
        ],
        correct: 1,
        why: t("Live submission is disabled until credentials are set up and tested in the LHDN sandbox first.", "Penghantaran langsung dimatikan sehingga kelayakan disediakan dan diuji dalam kotak pasir LHDN dahulu."),
      },
      answer: t("No, it is Not Connected.", "Tidak, ia Not Connected."),
    },
    {
      id: "add-code",
      title: t("Add a tax classification", "Tambah klasifikasi cukai"),
      body: t(
        "Click Add tax code. Classification code: PRACTICE-SV. Tax description: Practice service tax. Rate (%): 8. Keep Effective from. Applicability and treatment: Tutorial practice only. Save changes.",
        "Klik Add tax code. Classification code: PRACTICE-SV. Tax description: Practice service tax. Rate (%): 8. Kekalkan Effective from. Applicability and treatment: Tutorial practice only. Save changes.",
      ),
      page: "tax",
      target: formTarget({ selector: ".heading-actions button", text: "Add tax code" }),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/tax$/,
        validate: (req) => rules(
          [norm(body(req).code) === "PRACTICE-SV", t("Classification code must be PRACTICE-SV.", "Classification code mestilah PRACTICE-SV.")],
          [norm(body(req).name) === "PRACTICE SERVICE TAX", t("Tax description must be Practice service tax.", "Tax description mestilah Practice service tax.")],
          [num(body(req).rate) === 8, t("Rate must be 8.", "Kadar mestilah 8.")],
          [String(body(req).classification ?? "").trim().length >= 3, t("Describe the applicability and treatment.", "Terangkan kebolehgunaan dan layanan.")],
        ),
      },
      answer: t("Add tax code; PRACTICE-SV; Practice service tax; 8; Tutorial practice only; Save changes.", "Add tax code; PRACTICE-SV; Practice service tax; 8; Tutorial practice only; Save changes."),
    },
    {
      id: "review",
      title: t("Review required", "Semakan diperlukan"),
      body: t("Your new classification shows Review required. Why?", "Klasifikasi baharu anda menunjukkan Review required. Mengapa?"),
      page: "tax",
      check: {
        kind: "choice",
        options: [
          t("The rate is wrong", "Kadarnya salah"),
          t("Rates and applicability must be reviewed by the company's tax adviser before use; LFMS applies no exemption by itself", "Kadar dan kebolehgunaan mesti disemak oleh penasihat cukai syarikat sebelum digunakan; LFMS tidak menggunakan sebarang pengecualian sendiri"),
        ],
        correct: 1,
        why: t("Every invoice, bill and expense also asks you to confirm its SST classification before saving.", "Setiap invois, bil dan perbelanjaan juga meminta anda mengesahkan klasifikasi SST sebelum menyimpan."),
      },
      answer: t("It needs review by the tax adviser.", "Ia perlu disemak oleh penasihat cukai."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "Classifications are effective dated: a document uses the one in force on its date. Adding them needs management authority. The Tax Transaction Summary report lists tax by document.",
      "Klasifikasi mempunyai tarikh berkuat kuasa: dokumen menggunakan yang berkuat kuasa pada tarikhnya. Menambahnya memerlukan kuasa pengurusan. Laporan Tax Transaction Summary menyenaraikan cukai mengikut dokumen.",
    )),
  ],
};

// ─── Intercompany ───────────────────────────────────────────────────────────

export const intercompanyLesson: Lesson = {
  id: "intercompany",
  module: "control",
  title: t("Intercompany Transactions", "Urus Niaga Antara Syarikat"),
  summary: t("Approve a payment one company made for another and raise a new request.", "Luluskan bayaran yang dibuat satu syarikat untuk syarikat lain dan keluarkan permintaan baharu."),
  minutes: 5,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Intercompany Transactions", "Buka Urus Niaga Antara Syarikat"), t("Under Control & Reporting, click Intercompany Transactions.", "Di bawah Control & Reporting, klik Intercompany Transactions."), "intercompany"),
    {
      id: "two-approvals",
      title: t("Two companies, two approvals", "Dua syarikat, dua kelulusan"),
      body: t("IC-DEMO-0001: DEMO Beta (DMB) paid RM 15,000 for DEMO Alpha (DMA). When are its entries posted?", "IC-DEMO-0001: DEMO Beta (DMB) membayar RM 15,000 untuk DEMO Alpha (DMA). Bilakah catatannya diposkan?"),
      page: "intercompany",
      check: {
        kind: "choice",
        options: [
          t("When the paying company saves it", "Apabila syarikat pembayar menyimpannya"),
          t("When both companies have approved, and then in both ledgers at once", "Apabila kedua-dua syarikat telah meluluskan, dan kemudian dalam kedua-dua lejar serentak"),
        ],
        correct: 1,
        why: t("The paying company books a due-from and the bank; the beneficiary books the expense and a due-to.", "Syarikat pembayar merekod jumlah terhutang daripada dan bank; penerima merekod perbelanjaan dan jumlah terhutang kepada."),
      },
      answer: t("After both approvals, in both ledgers together.", "Selepas kedua-dua kelulusan, dalam kedua-dua lejar bersama."),
    },
    {
      id: "approve",
      title: t("Approve for DEMO Alpha", "Luluskan untuk DEMO Alpha"),
      body: t("DEMO Beta has already approved. With DEMO Alpha selected at the top, click Approve for DMA on IC-DEMO-0001.", "DEMO Beta telah meluluskan. Dengan DEMO Alpha dipilih di atas, klik Approve for DMA pada IC-DEMO-0001."),
      page: "intercompany",
      target: { selector: "tr", text: "IC-DEMO-0001", then: "button" },
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/intercompany\/\d+\/approve$/,
        validate: (req) => rules(
          [idIs(req, 900301), t("Approve IC-DEMO-0001.", "Luluskan IC-DEMO-0001.")],
          [req.query.get("company") === "900001", t("Select DEMO Alpha at the top first, then approve.", "Pilih DEMO Alpha di atas dahulu, kemudian luluskan.")],
        ),
      },
      answer: t("Company DEMO Alpha, then Approve for DMA on IC-DEMO-0001.", "Syarikat DEMO Alpha, kemudian Approve for DMA pada IC-DEMO-0001."),
    },
    {
      id: "new-request",
      title: t("Raise a request", "Keluarkan permintaan"),
      body: t(
        "DEMO Alpha paid a software licence for DEMO Gamma. Click Create new. Beneficiary company: DEMO GAMMA ENGINEERING SDN BHD. Amount: 8400. Expense paid on behalf: Shared software licence. Save changes.",
        "DEMO Alpha membayar lesen perisian untuk DEMO Gamma. Klik Create new. Beneficiary company: DEMO GAMMA ENGINEERING SDN BHD. Amount: 8400. Expense paid on behalf: Shared software licence. Save changes.",
      ),
      page: "intercompany",
      target: formTarget({ selector: ".heading-actions button", text: "Create new" }),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/intercompany$/,
        validate: (req) => rules(
          [num(body(req).to_company) === 900003, t("Beneficiary must be DEMO GAMMA ENGINEERING SDN BHD.", "Penerima mestilah DEMO GAMMA ENGINEERING SDN BHD.")],
          [num(body(req).amount) === 8400, t("Amount must be 8400.", "Amaun mestilah 8400.")],
          [norm(body(req).description) === "SHARED SOFTWARE LICENCE", t("Description must be Shared software licence.", "Description mestilah Shared software licence.")],
        ),
      },
      answer: t("Create new; DEMO GAMMA ENGINEERING SDN BHD; 8400; Shared software licence; Save changes.", "Create new; DEMO GAMMA ENGINEERING SDN BHD; 8400; Shared software licence; Save changes."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "You cannot approve a request you raised; an independent approver in each company must. The Intercompany Reconciliation Report shows the balances to eliminate on consolidation.",
      "Anda tidak boleh meluluskan permintaan yang anda keluarkan; pelulus bebas dalam setiap syarikat mesti melakukannya. Intercompany Reconciliation Report menunjukkan baki untuk dihapuskan semasa penyatuan.",
    )),
  ],
};

// ─── Financial Reports ──────────────────────────────────────────────────────

const activeReport = () => document.querySelector(".report-list button.active")?.textContent?.trim() ?? "";
const exportsBlocked = () => sandboxLog.blocked.filter((b) => b.includes("/api/export")).length;

export const reportsLesson: Lesson = {
  id: "reports",
  module: "control",
  title: t("Financial Reports", "Laporan Kewangan"),
  summary: t("Open a report from the library, read it and download it.", "Buka laporan dari perpustakaan, bacanya dan muat turun."),
  minutes: 4,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Financial Reports", "Buka Laporan Kewangan"), t("Under Control & Reporting, click Financial Reports.", "Di bawah Control & Reporting, klik Financial Reports."), "reports"),
    {
      id: "choose",
      title: t("Choose a report", "Pilih laporan"),
      body: t("The Report library lists 20 reports built from the ledger. Click Accounts Receivable Aging.", "Report library menyenaraikan 20 laporan yang dibina daripada lejar. Klik Accounts Receivable Aging."),
      page: "reports",
      target: { selector: ".report-list button", text: "Accounts Receivable Aging" },
      check: { kind: "dom", test: () => activeReport() === "Accounts Receivable Aging" },
    },
    {
      id: "overdue",
      title: t("Read it", "Bacanya"),
      body: t("Add up the Outstanding of invoices in the 1–30 days bucket. How much is between 1 and 30 days overdue?", "Jumlahkan Outstanding bagi invois dalam baldi 1–30 days. Berapa banyak yang tertunggak antara 1 dan 30 hari?"),
      page: "reports",
      check: {
        kind: "choice",
        options: [t("RM 93,250.00", "RM 93,250.00"), t("RM 293,250.00", "RM 293,250.00"), t("RM 919,050.00", "RM 919,050.00")],
        correct: 1,
        why: t("DMA-INV-102 RM 93,250.00 plus DMA-INV-103 RM 200,000.00. The rest are Current.", "DMA-INV-102 RM 93,250.00 tambah DMA-INV-103 RM 200,000.00. Selebihnya Current."),
      },
      answer: t("RM 293,250.00.", "RM 293,250.00."),
    },
    {
      id: "download",
      title: t("Download it", "Muat turunnya"),
      body: t("Click Download, choose Excel workbook (.xlsx) and click Download report.", "Klik Download, pilih Excel workbook (.xlsx) dan klik Download report."),
      page: "reports",
      target: [".modal form button[type='submit']", { selector: ".report-preview .panel-heading button", text: "Download" }],
      onEnter: (memory) => { memory.exports = exportsBlocked(); },
      check: { kind: "dom", test: (memory) => exportsBlocked() > Number(memory.exports ?? 0) },
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "At work the file downloads. In the tutorial it is stopped, because a real export reads real data. The company and period at the top decide what every report covers; All companies gives a management view before eliminations.",
      "Di tempat kerja fail dimuat turun. Dalam tutorial ia dihentikan, kerana eksport sebenar membaca data sebenar. Syarikat dan tempoh di atas menentukan liputan setiap laporan; All companies memberi paparan pengurusan sebelum penghapusan.",
    )),
  ],
};

// ─── Reconciliation Centre ──────────────────────────────────────────────────

const statusTarget = (rowText: string): TargetSpec => [".modal form button[type='submit']", { selector: "tr", text: rowText, then: "button.text-link:last-child" }];

export const reconciliationLesson: Lesson = {
  id: "reconciliation",
  module: "control",
  title: t("Reconciliation Centre", "Pusat Penyesuaian"),
  summary: t("Move reconciliations through review and verification.", "Gerakkan penyesuaian melalui semakan dan pengesahan."),
  minutes: 4,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Reconciliation Centre", "Buka Pusat Penyesuaian"), t("Under Control & Reporting, click Reconciliation Centre.", "Di bawah Control & Reporting, klik Reconciliation Centre."), "reconciliation"),
    {
      id: "review",
      title: t("Send one for review", "Hantar satu untuk semakan"),
      body: t("Trade receivables control (REC-002) is Prepared. Click Update status, choose Under review and save.", "Trade receivables control (REC-002) adalah Prepared. Klik Update status, pilih Under review dan simpan."),
      page: "reconciliation",
      target: statusTarget("REC-002"),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/resources\/\d+\/transition$/,
        validate: (req) => rules(
          [idIs(req, 900003), t("Update REC-002, Trade receivables control.", "Kemas kini REC-002, Trade receivables control.")],
          [body(req).status === "Under review", t("New status must be Under review.", "Status baharu mestilah Under review.")],
        ),
      },
      answer: t("Update status on REC-002, Under review, Save changes.", "Update status pada REC-002, Under review, Save changes."),
    },
    {
      id: "verify",
      title: t("Verify one", "Sahkan satu"),
      body: t("You have checked October bank reconciliation (REC-001) and it agrees. Update its status to Verified.", "Anda telah menyemak October bank reconciliation (REC-001) dan ia sepadan. Kemas kini statusnya kepada Verified."),
      page: "reconciliation",
      target: statusTarget("REC-001"),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/resources\/\d+\/transition$/,
        validate: (req) => rules(
          [idIs(req, 900002), t("Update REC-001, October bank reconciliation.", "Kemas kini REC-001, October bank reconciliation.")],
          [body(req).status === "Verified", t("New status must be Verified.", "Status baharu mestilah Verified.")],
        ),
      },
      answer: t("Update status on REC-001, Verified, Save changes.", "Update status pada REC-001, Verified, Save changes."),
    },
    {
      id: "approve",
      title: t("Approve and lock", "Lulus dan kunci"),
      body: t("REC-001 is Verified; next are Approved and Locked. Who may make those moves?", "REC-001 adalah Verified; seterusnya Approved dan Locked. Siapa boleh membuat langkah itu?"),
      page: "reconciliation",
      check: {
        kind: "choice",
        options: [
          t("Whoever prepared the reconciliation", "Sesiapa yang menyediakan penyesuaian"),
          t("Management with approval authority who did not prepare it", "Pengurusan dengan kuasa kelulusan yang tidak menyediakannya"),
        ],
        correct: 1,
        why: t("Each move is kept in the audit history, so a locked reconciliation shows who prepared, verified and approved it.", "Setiap langkah disimpan dalam sejarah audit, jadi penyesuaian yang dikunci menunjukkan siapa menyediakan, mengesahkan dan meluluskannya."),
      },
      answer: t("Independent management approval.", "Kelulusan pengurusan bebas."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "The order is Prepared, Under review, Verified, Approved, Locked. A reviewer can send one back with Adjustment required. Bank statement matching itself is done in Banking & Reconciliation.",
      "Turutannya Prepared, Under review, Verified, Approved, Locked. Penyemak boleh menghantarnya kembali dengan Adjustment required. Pemadanan penyata bank sendiri dilakukan dalam Banking & Reconciliation.",
    )),
  ],
};

// ─── Approval Management ────────────────────────────────────────────────────

export const approvalsLesson: Lesson = {
  id: "approvals",
  module: "control",
  title: t("Approval Management", "Pengurusan Kelulusan"),
  summary: t("Approve, post and reject documents prepared by others.", "Lulus, poskan dan tolak dokumen yang disediakan oleh orang lain."),
  minutes: 6,
  startPage: "dashboard",
  steps: [
    pageStep("open", t("Open Approval Management", "Buka Pengurusan Kelulusan"), t("Under Control & Reporting, click Approval Management.", "Di bawah Control & Reporting, klik Approval Management."), "approvals"),
    {
      id: "approve",
      title: t("Approve a supplier invoice", "Luluskan invois pembekal"),
      body: t("Open DMA-DRAFT-002 (Hydraulic pump assembly, RM 28,450.00), prepared by a colleague. Check it and click Approve.", "Buka DMA-DRAFT-002 (Hydraulic pump assembly, RM 28,450.00), disediakan oleh rakan sekerja. Semak dan klik Approve."),
      page: "approvals",
      target: docTarget("DMA-DRAFT-002", "Approve"),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents\/\d+\/(approve|reject)$/,
        validate: (req) => rules([idIs(req, 900137), wrongDoc], [/\/approve$/.test(req.path), t("Approve this one; it is in order.", "Luluskan yang ini; ia teratur.")]),
      },
      answer: t("Open DMA-DRAFT-002, Approve.", "Buka DMA-DRAFT-002, Approve."),
    },
    {
      id: "post",
      title: t("Post it", "Poskannya"),
      body: t("DMA-DRAFT-002 is now Approved, ready to post. Open it again and click Post to general ledger.", "DMA-DRAFT-002 kini Approved, sedia untuk diposkan. Bukanya semula dan klik Post to general ledger."),
      page: "approvals",
      target: docTarget("DMA-DRAFT-002", "Post to general ledger"),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents\/\d+\/post$/,
        validate: (req) => rules([idIs(req, 900137), wrongDoc]),
      },
      answer: t("Open DMA-DRAFT-002, Post to general ledger.", "Buka DMA-DRAFT-002, Post to general ledger."),
    },
    {
      id: "reject",
      title: t("Reject one", "Tolak satu"),
      body: t("DMA-DRAFT-004 (Annual software renewal, RM 12,500.00) has no quotation attached. Open it and click Reject.", "DMA-DRAFT-004 (Annual software renewal, RM 12,500.00) tiada sebut harga dilampirkan. Bukanya dan klik Reject."),
      page: "approvals",
      target: docTarget("DMA-DRAFT-004", "Reject"),
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/documents\/\d+\/(approve|reject)$/,
        validate: (req) => rules([idIs(req, 900139), wrongDoc], [/\/reject$/.test(req.path), t("Reject this one, it has no supporting document.", "Tolak yang ini, ia tiada dokumen sokongan.")]),
      },
      answer: t("Open DMA-DRAFT-004, Reject.", "Buka DMA-DRAFT-004, Reject."),
    },
    {
      id: "own",
      title: t("Your own documents", "Dokumen anda sendiri"),
      body: t("Why does LFMS refuse when you approve a document you prepared yourself?", "Mengapa LFMS menolak apabila anda meluluskan dokumen yang anda sediakan sendiri?"),
      page: "approvals",
      check: {
        kind: "choice",
        options: [
          t("Maker-checker: the person who prepares a transaction cannot also approve it", "Pembuat-penyemak: orang yang menyediakan urus niaga tidak boleh meluluskannya juga"),
          t("Only Admins can approve", "Hanya Pentadbir boleh meluluskan"),
        ],
        correct: 0,
        why: t("Approval needs management authority and a different person from the preparer.", "Kelulusan memerlukan kuasa pengurusan dan orang yang berbeza daripada penyedia."),
      },
      answer: t("Maker-checker control.", "Kawalan pembuat-penyemak."),
    },
    readStep("wrap-up", t("Done", "Selesai"), t(
      "Posting writes a balanced journal that cannot be edited afterwards. A rejected document goes back to its preparer. The bell and the dashboard show how many documents wait for you.",
      "Pengeposan menulis jurnal seimbang yang tidak boleh disunting selepas itu. Dokumen yang ditolak kembali kepada penyedianya. Loceng dan papan pemuka menunjukkan bilangan dokumen yang menunggu anda.",
    )),
  ],
};
