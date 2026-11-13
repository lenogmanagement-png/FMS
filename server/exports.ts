import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import type { FinancialReport } from "./reports";
import { money, Decimal } from "./money";
export function pdfReport(
  res: any,
  result: FinancialReport,
  company: string,
  demo: boolean,
) {
  const pdf = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: 38,
    bufferPages: true,
  });
  res.type("application/pdf");
  res.attachment("LFMS-" + result.title.replace(/[^a-z0-9]/gi, "-") + ".pdf");
  pdf.pipe(res);
  const left = 38,
    width = 766;
  pdf
    .fillColor("#215b43")
    .font("Helvetica-Bold")
    .fontSize(25)
    .text("LENOG.", left, 33);
  pdf
    .fontSize(9)
    .fillColor("#8d9a8a")
    .text("FINANCE MANAGEMENT SYSTEM", 170, 43);
  pdf
    .font("Helvetica-Bold")
    .fillColor("#2b4232")
    .fontSize(15)
    .text(company, left, 83, { width });
  pdf.fontSize(18).text(result.title, left, 108, { width });
  pdf
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#7b8b76")
    .text(
      `Period: ${new Date(result.period.from).toLocaleDateString("en-GB")} – ${new Date(result.period.to).toLocaleDateString("en-GB")}    |    MYR (RM)    |    Accrual basis`,
      left,
      136,
    );
  pdf.text(
    `Prepared: ${new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })}${demo ? "    |    FICTIONAL DEMONSTRATION DATA" : ""}`,
    left,
    152,
  );
  let y = 180;
  const weights = result.columns.map((c) =>
    c.key === "name" || c.key === "description" ? 2.8 : c.money ? 1.5 : 1.3,
  );
  const weight = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => (w / weight) * width);
  function header() {
    let x = left;
    pdf.rect(left, y, width, 27).fill("#edf3e9");
    result.columns.forEach((c, i) => {
      pdf
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor("#5e7851")
        .text(c.label, x + 8, y + 9, {
          width: widths[i] - 16,
          align: c.money ? "right" : "left",
          lineBreak: false,
        });
      x += widths[i];
    });
    y += 27;
  }
  header();
  for (const r of result.rows) {
    if (y + 32 > 530) {
      pdf.addPage();
      y = 40;
      header();
    }
    if (r.section) pdf.rect(left, y, width, 28).fill("#f7faf3");
    if (r.total)
      pdf
        .moveTo(left, y)
        .lineTo(left + width, y)
        .strokeColor("#d4e1c9")
        .lineWidth(0.8)
        .stroke();
    let x = left;
    result.columns.forEach((c, i) => {
      const v = r[c.key];
      let content = v == null ? "" : String(v);
      if (c.money && v != null)
        content =
          "RM " +
          new Decimal(v)
            .toNumber()
            .toLocaleString("en-MY", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            });
      pdf
        .font(r.total || r.section ? "Helvetica-Bold" : "Helvetica")
        .fontSize(8)
        .fillColor(r.section || r.total ? "#3a6030" : "#62775a")
        .text(content, x + 8, y + 9, {
          width: widths[i] - 16,
          height: 22,
          align: c.money ? "right" : "left",
          ellipsis: true,
        });
      x += widths[i];
    });
    y += 30;
    pdf
      .moveTo(left, y)
      .lineTo(left + width, y)
      .strokeColor("#eef2e9")
      .lineWidth(0.4)
      .stroke();
  }
  if (result.notes.length) {
    y += 13;
    for (const n of result.notes) {
      if (y > 510) {
        pdf.addPage();
        y = 40;
      }
      pdf
        .font("Helvetica")
        .fontSize(8)
        .fillColor("#94a185")
        .text(n, left, y, { width });
      y = pdf.y + 8;
    }
  }
  const range = pdf.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    pdf.switchToPage(i);
    pdf
      .fontSize(7)
      .fillColor("#9caa8e")
      .text(
        "LENOG Finance Management System  |  " +
          (demo
            ? "Fictional demonstration data"
            : "Confidential financial information"),
        left,
        562,
        { lineBreak: false },
      );
    pdf.text(`${i + 1} / ${range.count}`, 750, 562, { lineBreak: false });
  }
  pdf.end();
}
export async function spreadsheetReport(
  res: any,
  result: FinancialReport,
  company: string,
  demo: boolean,
  format: string,
) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "LENOG Finance Management System";
  wb.created = new Date();
  const ws = wb.addWorksheet("Financial Report", {
    views: [{ state: "frozen", ySplit: 7 }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true },
  });
  ws.addRow([company]);
  ws.addRow([result.title]);
  ws.addRow([
    `Period: ${new Date(result.period.from).toLocaleDateString("en-GB")} – ${new Date(result.period.to).toLocaleDateString("en-GB")} | MYR (RM) | Accrual basis`,
  ]);
  ws.addRow([
    "Prepared: " +
      new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" }),
  ]);
  ws.addRow([demo ? "FICTIONAL DEMONSTRATION DATA" : "Confidential"]);
  ws.addRow([]);
  ws.addRow(result.columns.map((c) => c.label));
  for (const r of result.rows) {
    const row = ws.addRow(
      result.columns.map((c) =>
        r[c.key] == null
          ? null
          : c.money
            ? new Decimal(r[c.key]).toNumber()
            : r[c.key],
      ),
    );
    if (r.total || r.section) {
      row.font = { bold: true, color: { argb: "FF315A27" } };
      row.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF0F5E9" },
      };
    }
    result.columns.forEach((c, i) => {
      if (c.money)
        row.getCell(i + 1).numFmt = '"RM" #,##0.00;[Red]("RM" #,##0.00)';
    });
  }
  for (const note of result.notes) ws.addRow([note]);
  ws.columns.forEach((c, i) => {
    c.width = result.columns[i]?.key === "name" ? 45 : 23;
  });
  ws.getRow(1).font = { bold: true, size: 17, color: { argb: "FF175B45" } };
  ws.getRow(2).font = { bold: true, size: 14 };
  ws.getRow(7).font = { bold: true, color: { argb: "FF315A27" } };
  ws.getRow(7).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFEAF2E4" },
  };
  if (format === "csv") {
    res.attachment("LFMS-report.csv");
    res.type("text/csv").send(await wb.csv.writeBuffer());
  } else {
    res.attachment("LFMS-report.xlsx");
    res
      .type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .send(await wb.xlsx.writeBuffer());
  }
}
