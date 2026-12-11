import type { Lesson } from "../types";
import { exists } from "../dom";
import { pageStep, readStep, t, visibleText } from "./helpers";

/**
 * LFMS Basics: finding your way around. Every later lesson assumes it.
 * Each step is checked on the screen itself, so the learner moves on only by
 * actually doing the thing.
 */
export const basicsLesson: Lesson = {
  id: "basics",
  module: "basics",
  title: t("LFMS basics", "Asas LFMS"),
  summary: t(
    "Companies, the reporting period, the dashboard, search, notifications, the sidebar and your profile.",
    "Syarikat, tempoh laporan, papan pemuka, carian, notifikasi, bar sisi dan profil anda.",
  ),
  minutes: 5,
  startPage: "dashboard",
  steps: [
    readStep(
      "welcome",
      t("Welcome to LFMS", "Selamat datang ke LFMS"),
      t(
        "You are in tutorial mode. The orange frame means everything on screen is dummy data and nothing you do is saved. Each step tells you what to do, and the lesson moves on only when you have done it correctly.",
        "Anda berada dalam mod tutorial. Bingkai oren bermaksud semua di skrin ialah data contoh dan tiada apa yang anda lakukan akan disimpan. Setiap langkah memberitahu apa yang perlu dilakukan, dan pelajaran hanya diteruskan apabila anda melakukannya dengan betul.",
      ),
    ),
    {
      id: "switch-company",
      title: t("Choose the company", "Pilih syarikat"),
      body: t(
        "Every figure in LFMS belongs to one company. Click the company selector at the top right and choose DEMO Beta.",
        "Setiap angka dalam LFMS milik satu syarikat. Klik pemilih syarikat di bahagian atas kanan dan pilih DEMO Beta.",
      ),
      target: '[data-tour="header-company"]',
      check: { kind: "dom", test: () => visibleText('[data-tour="header-company"]').includes("DEMO Beta") },
      hint: t(
        "The selector shows DEMO Alpha now. Click it, then click DEMO Beta in the list.",
        "Pemilih kini menunjukkan DEMO Alpha. Klik padanya, kemudian klik DEMO Beta dalam senarai.",
      ),
      answer: t(
        "Click DEMO Alpha at the top right, then click DEMO Beta (DEMO BETA SERVICES SDN BHD).",
        "Klik DEMO Alpha di bahagian atas kanan, kemudian klik DEMO Beta (DEMO BETA SERVICES SDN BHD).",
      ),
    },
    {
      id: "period",
      title: t("Choose the reporting month", "Pilih bulan laporan"),
      body: t(
        "The dashboard shows the financial year up to the month on the period button. Click the period button and choose October.",
        "Papan pemuka menunjukkan tahun kewangan sehingga bulan pada butang tempoh. Klik butang tempoh dan pilih Oktober.",
      ),
      target: '[data-tour="period"]',
      page: "dashboard",
      check: { kind: "dom", test: () => visibleText('[data-tour="period"]').startsWith("Oct") },
      hint: t(
        "The button shows the month and year, for example Nov 2026. Click it, then click Oct in the grid of months.",
        "Butang itu menunjukkan bulan dan tahun, contohnya Nov 2026. Klik padanya, kemudian klik Oct dalam grid bulan.",
      ),
    },
    {
      id: "attention",
      title: t("Read the dashboard", "Baca papan pemuka"),
      body: t(
        'Scroll to "Needs your attention" at the bottom of the dashboard. How many documents are waiting for approval?',
        'Tatal ke "Needs your attention" di bahagian bawah papan pemuka. Berapa banyak dokumen sedang menunggu kelulusan?',
      ),
      target: '[data-tour="attention-approvals"]',
      page: "dashboard",
      check: {
        kind: "choice",
        options: [t("2", "2"), t("4", "4"), t("7", "7")],
        correct: 1,
        why: t(
          "Look at the amber number beside Pending approvals.",
          "Lihat nombor berwarna jingga di sebelah Pending approvals.",
        ),
      },
      answer: t("4, the amber number beside Pending approvals.", "4, nombor jingga di sebelah Pending approvals."),
    },
    {
      id: "open-approvals",
      title: t("Go to the approvals", "Pergi ke kelulusan"),
      body: t(
        "Click Pending approvals. LFMS opens Approval Management, where an independent approver reviews documents before they are posted.",
        "Klik Pending approvals. LFMS membuka Approval Management, tempat pelulus bebas menyemak dokumen sebelum ia dipos.",
      ),
      target: '[data-tour="attention-approvals"]',
      page: "dashboard",
      check: { kind: "page", page: "approvals" },
    },
    {
      id: "open-search",
      title: t("Search anything", "Cari apa sahaja"),
      body: t(
        "Global search finds documents by reference, description or customer and supplier. Click the search bar at the top, or press Ctrl + K.",
        "Carian global mencari dokumen mengikut rujukan, keterangan atau pelanggan dan pembekal. Klik bar carian di bahagian atas, atau tekan Ctrl + K.",
      ),
      target: '[data-tour="header-search"]',
      check: { kind: "dom", test: () => exists(".global-search-results") },
    },
    {
      id: "search-open",
      title: t("Open a document", "Buka dokumen"),
      body: t(
        "Type DMA-DRAFT-002 in the search box, then click the result to open the document.",
        "Taip DMA-DRAFT-002 dalam kotak carian, kemudian klik hasilnya untuk membuka dokumen.",
      ),
      target: [".global-search-results input", '[data-tour="header-search"]'],
      check: { kind: "dom", test: () => visibleText(".document-modal h2").trim() === "DMA-DRAFT-002" },
      hint: t(
        "If the search window closed, click the search bar again. The result shows DMA-DRAFT-002 with its amount.",
        "Jika tetingkap carian tertutup, klik bar carian sekali lagi. Hasilnya menunjukkan DMA-DRAFT-002 bersama amaunnya.",
      ),
    },
    {
      id: "notifications",
      title: t("Your notifications", "Notifikasi anda"),
      body: t(
        "Close the document with the X at its top right. Then click the bell at the top to see what needs your attention.",
        "Tutup dokumen dengan X di bahagian atas kanannya. Kemudian klik loceng di bahagian atas untuk melihat perkara yang memerlukan perhatian anda.",
      ),
      target: ['.document-modal .modal-heading .icon-btn', '[data-tour="header-notifications"]'],
      check: { kind: "dom", test: () => exists(".notification-panel") },
    },
    pageStep(
      "open-finance",
      t("Use the sidebar", "Gunakan bar sisi"),
      t(
        "The sidebar lists every module, grouped into Finance, Accounting & Finance, Control & Reporting and Workspace. Click Profit and Loss under Finance.",
        "Bar sisi menyenaraikan semua modul, dikumpulkan kepada Finance, Accounting & Finance, Control & Reporting dan Workspace. Klik Profit and Loss di bawah Finance.",
      ),
      "profit-loss",
    ),
    {
      id: "theme",
      title: t("Light or dark", "Terang atau gelap"),
      body: t(
        "The sun or moon button at the bottom of the sidebar switches between dark and light mode. Click it once. Your choice is remembered in this browser, and you can switch back any time.",
        "Butang matahari atau bulan di bahagian bawah bar sisi menukar antara mod gelap dan terang. Klik sekali. Pilihan anda diingati dalam pelayar ini, dan anda boleh menukarnya semula bila-bila masa.",
      ),
      target: '[data-tour="theme-toggle"]',
      onEnter: (memory) => {
        memory.themeAtStart = document.documentElement.dataset.theme ?? "";
      },
      check: { kind: "dom", test: (memory) => (document.documentElement.dataset.theme ?? "") !== memory.themeAtStart },
    },
    {
      id: "profile",
      title: t("Your profile", "Profil anda"),
      body: t(
        "Click your name at the top right. The menu shows your role, and Sign out is here when you finish work.",
        "Klik nama anda di bahagian atas kanan. Menu ini menunjukkan peranan anda, dan Sign out ada di sini apabila anda selesai bekerja.",
      ),
      target: '[data-tour="header-user-menu"]',
      check: { kind: "dom", test: () => exists(".profile-dropdown") },
    },
    readStep(
      "wrap-up",
      t("You know your way around", "Anda sudah tahu selok-beloknya"),
      t(
        "During lessons you act as a Director, so you see every button. Your real role decides what you can do outside the tutorial. Open the Tutorial button at the top left any time to take another lesson.",
        "Semasa pelajaran anda bertindak sebagai Pengarah, jadi anda melihat semua butang. Peranan sebenar anda menentukan apa yang boleh anda lakukan di luar tutorial. Buka butang Tutorial di bahagian atas kiri bila-bila masa untuk mengikuti pelajaran lain.",
      ),
      { target: '[data-tour="header-tutorial"]' },
    ),
  ],
};
