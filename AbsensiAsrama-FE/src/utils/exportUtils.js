/**
 * Utilitas untuk Mengunduh Laporan Resmi Presensi & Perizinan Asrama
 * Mendukung ekspor Laporan Excel terformat (.xls) dan Cetak / Simpan PDF Resmi
 */
import { showToast } from "./toast";

function escapeHtml(val) {
  if (val === null || val === undefined) return "-";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getStatusCellStyle(val) {
  const s = String(val || "").trim().toLowerCase();
  if (s === "hadir" || s.includes("disetujui")) {
    return { bg: "#dcfce7", color: "#166534", weight: "bold" };
  }
  if (s === "izin" || s.includes("menunggu") || s.includes("tinjau") || s.includes("pending")) {
    return { bg: "#dbeafe", color: "#1e40af", weight: "bold" };
  }
  if (s === "sakit") {
    return { bg: "#fef3c7", color: "#92400e", weight: "bold" };
  }
  if (s === "alpha" || s.includes("tolak") || s.includes("batal") || s === "belum presensi") {
    return { bg: "#fee2e2", color: "#991b1b", weight: "bold" };
  }
  return null;
}

function isCenteredHeader(headerText) {
  const h = String(headerText || "").toLowerCase();
  return (
    h === "no" ||
    h === "no." ||
    h === "hadir" ||
    h === "izin" ||
    h === "sakit" ||
    h === "alpha" ||
    h.includes("kepatuhan") ||
    h.includes("persentase") ||
    h === "lantai" ||
    h === "status" ||
    h.includes("status ") ||
    h === "waktu" ||
    h === "sesi"
  );
}

function isTextIdentifierHeader(headerText) {
  const h = String(headerText || "").toLowerCase();
  return h.includes("nim") || h.includes("nip") || h.includes("id");
}

/**
 * Download data dalam format Laporan Excel Terformat (.xls) lengkap dengan Kop, Metadata, dan Ringkasan
 * @param {string} filename Nama file (misal: "Laporan_Kehadiran.xls")
 * @param {string} sheetTitle Judul utama laporan
 * @param {string[]} headers Array nama kolom
 * @param {Array<Array<string|number>>} rows Data baris
 * @param {object} [options] Opsi tambahan: subtitle, metaInfo, summaryRow, signerName, signerRole
 */
export function downloadExcelHtml(filename, sheetTitle, headers, rows, options = {}) {
  if (!rows || rows.length === 0) {
    showToast("Tidak ada data untuk diunduh.", "warning");
    return false;
  }

  const {
    subtitle = "Unit Pelaksana Teknis (UPT) Asrama Mahasiswa Universitas Andalas",
    metaInfo = [],
    summaryRow = null,
    signerName = "",
    signerRole = ""
  } = options;

  const colCount = Math.max(headers.length, 1);
  const dateStr = new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  const metaRowsHtml =
    metaInfo.length > 0
      ? `
        <tr><td colspan="${colCount}" style="height: 6px; border: none;"></td></tr>
        ${metaInfo
          .map(
            (m) => `
          <tr>
            <td colspan="2" style="font-weight: bold; background-color: #f8fafc; border: 1px solid #cbd5e1; padding: 6px 10px; font-size: 11px; color: #1e293b;">${escapeHtml(m.label)}</td>
            <td colspan="${Math.max(colCount - 2, 1)}" style="background-color: #ffffff; border: 1px solid #cbd5e1; padding: 6px 10px; font-size: 11px; color: #0f172a;">: ${escapeHtml(m.value)}</td>
          </tr>`
          )
          .join("")}
        <tr><td colspan="${colCount}" style="height: 8px; border: none;"></td></tr>
      `
      : `<tr><td colspan="${colCount}" style="height: 8px; border: none;"></td></tr>`;

  const summaryHtml =
    Array.isArray(summaryRow) && summaryRow.length > 0
      ? `
        <tfoot>
          <tr>
            ${summaryRow
              .map((cell, idx) => {
                const align = isCenteredHeader(headers[idx]) ? "center" : "left";
                return `<td style="background-color: #eff6ff; color: #1e3a8a; font-weight: bold; border: 1px solid #93c5fd; padding: 9px 10px; font-size: 11.5px; text-align: ${align};">${escapeHtml(cell)}</td>`;
              })
              .join("")}
          </tr>
        </tfoot>
      `
      : "";

  const signerHtml =
    signerName || signerRole
      ? `
        <table>
          <tr><td colspan="${colCount}" style="height: 16px; border: none;"></td></tr>
          <tr>
            <td colspan="${Math.max(colCount - 2, 1)}" style="border: none;"></td>
            <td colspan="2" style="border: none; text-align: center; font-size: 11px; color: #1e293b;">
              Padang, ${escapeHtml(dateStr)}<br/>
              ${escapeHtml(signerRole || "Penanggung Jawab")}<br/><br/><br/>
              <strong style="text-decoration: underline;">${escapeHtml(signerName || "Petugas Asrama")}</strong>
            </td>
          </tr>
        </table>
      `
      : "";

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
        <!--[if gte mso 9]>
        <xml>
          <x:ExcelWorkbook>
            <x:ExcelWorksheets>
              <x:ExcelWorksheet>
                <x:Name>Laporan Resmi</x:Name>
                <x:WorksheetOptions>
                  <x:DisplayGridlines/>
                </x:WorksheetOptions>
              </x:ExcelWorksheet>
            </x:ExcelWorksheets>
          </x:ExcelWorkbook>
        </xml>
        <![endif]-->
        <style>
          body { font-family: Calibri, Arial, sans-serif; color: #0f172a; }
          table { border-collapse: collapse; width: 100%; }
          th {
            background-color: #1e3a8a;
            color: #ffffff;
            border: 1px solid #1e40af;
            padding: 10px 10px;
            font-weight: bold;
            font-size: 11.5px;
            text-align: center;
            vertical-align: middle;
          }
          td {
            border: 1px solid #cbd5e1;
            padding: 7px 10px;
            font-size: 11px;
            vertical-align: middle;
          }
        </style>
      </head>
      <body>
        <table>
          <tr>
            <td colspan="${colCount}" style="border: none; text-align: center; font-size: 11px; font-weight: bold; color: #334155; letter-spacing: 0.5px;">
              KEMENTERIAN PENDIDIKAN TINGGI, SAINS, DAN TEKNOLOGI · UNIVERSITAS ANDALAS
            </td>
          </tr>
          <tr>
            <td colspan="${colCount}" style="border: none; border-bottom: 2px solid #1e3a8a; text-align: center; font-size: 15px; font-weight: bold; color: #0f172a; padding: 4px 0 6px 0;">
              ${escapeHtml(sheetTitle)}
            </td>
          </tr>
          <tr>
            <td colspan="${colCount}" style="border: none; text-align: center; font-size: 10.5px; color: #475569; padding-top: 4px;">
              ${escapeHtml(subtitle)} · Dicetak: ${escapeHtml(dateStr)}
            </td>
          </tr>
          ${metaRowsHtml}
        </table>

        <table>
          <thead>
            <tr>
              ${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r, idx) => `
              <tr style="background-color: ${idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">
                ${r
                  .map((cell, colIdx) => {
                    const headerLabel = headers[colIdx] || "";
                    const statusStyle = getStatusCellStyle(cell);
                    const align = isCenteredHeader(headerLabel) ? "center" : "left";
                    const textFormat = isTextIdentifierHeader(headerLabel) ? "mso-number-format:'\\@';" : "";
                    if (statusStyle) {
                      return `<td style="text-align: center; background-color: ${statusStyle.bg}; color: ${statusStyle.color}; font-weight: ${statusStyle.weight}; ${textFormat}">${escapeHtml(cell)}</td>`;
                    }
                    return `<td style="text-align: ${align}; ${textFormat}">${escapeHtml(cell)}</td>`;
                  })
                  .join("")}
              </tr>`
              )
              .join("")}
          </tbody>
          ${summaryHtml}
        </table>

        ${signerHtml}
      </body>
    </html>
  `;

  const blob = new Blob(["\uFEFF" + html], { type: "application/vnd.ms-excel;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename.endsWith(".xls") ? filename : `${filename}.xls`);
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (document.body.contains(link)) document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1000);
  showToast("Laporan Excel (.xls) berhasil diunduh.", "success");
  return true;
}

/**
 * Mencetak / Menyimpan Dokumen PDF Resmi dengan Kop Surat Asrama Universitas Andalas
 * @param {object} param0
 */
export function printOfficialDocument({
  title = "REKAPITULASI RESMI",
  subtitle = "Unit Pelaksana Teknis Asrama Mahasiswa Universitas Andalas",
  metaInfo = [],
  headers = [],
  rows = [],
  summaryRow = null,
  signerName = "Fasilitator Asrama",
  signerRole = "Fasilitator / Pembina Asrama"
}) {
  if (!rows || rows.length === 0) {
    showToast("Tidak ada data untuk dicetak / disimpan ke PDF.", "warning");
    return false;
  }

  const printWindow = window.open("", "_blank", "width=960,height=740");
  if (!printWindow) {
    showToast("Popup diblokir oleh browser. Harap izinkan pop-up untuk mencetak atau menyimpan laporan PDF.", "error");
    return false;
  }

  const dateStr = new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  const summaryHtml =
    Array.isArray(summaryRow) && summaryRow.length > 0
      ? `
        <tfoot>
          <tr style="background-color: #eff6ff; font-weight: bold;">
            <td style="text-align: center;">-</td>
            ${summaryRow
              .map((col, idx) => {
                const align = isCenteredHeader(headers[idx]) ? "center" : "left";
                return `<td style="text-align: ${align}; color: #1e3a8a;">${escapeHtml(col)}</td>`;
              })
              .join("")}
          </tr>
        </tfoot>
      `
      : "";

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="UTF-8">
      <title>${escapeHtml(title)} - Universitas Andalas</title>
      <style>
        @page { size: A4; margin: 14mm; }
        body {
          font-family: 'Times New Roman', Times, serif;
          margin: 0;
          padding: 24px 28px;
          color: #111827;
          line-height: 1.4;
          background: #ffffff;
        }
        .toolbar {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          margin-bottom: 16px;
          padding-bottom: 12px;
          border-bottom: 1px dashed #cbd5e1;
          font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif;
        }
        .btn-print {
          background-color: #007aff;
          color: #ffffff;
          border: none;
          padding: 8px 16px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .btn-close {
          background-color: #f1f5f9;
          color: #334155;
          border: 1px solid #cbd5e1;
          padding: 8px 14px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .header {
          text-align: center;
          border-bottom: 3px double #000;
          padding-bottom: 10px;
          margin-bottom: 18px;
        }
        .header h3 {
          margin: 0;
          font-size: 14pt;
          font-weight: bold;
          text-transform: uppercase;
          letter-spacing: 0.4px;
        }
        .header h4 {
          margin: 3px 0;
          font-size: 12.5pt;
          font-weight: bold;
          text-transform: uppercase;
        }
        .header p {
          margin: 2px 0 0;
          font-size: 9.5pt;
          font-style: italic;
          color: #374151;
        }
        .doc-title {
          text-align: center;
          margin: 14px 0 14px;
        }
        .doc-title h2 {
          margin: 0 0 4px 0;
          font-size: 12.5pt;
          font-weight: bold;
          text-decoration: underline;
          text-transform: uppercase;
        }
        .doc-title span {
          font-size: 10pt;
          color: #4b5563;
        }
        .meta-box {
          background-color: #f9fafb;
          border: 1px solid #d1d5db;
          border-radius: 4px;
          padding: 10px 14px;
          margin-bottom: 14px;
        }
        .meta-table {
          width: 100%;
          font-size: 10pt;
          border-collapse: collapse;
        }
        .meta-table td {
          padding: 2.5px 0;
          vertical-align: top;
        }
        .meta-label {
          width: 190px;
          font-weight: bold;
          color: #1f2937;
        }
        table.data-table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 8px;
          font-size: 9.5pt;
        }
        table.data-table th, table.data-table td {
          border: 1px solid #374151;
          padding: 6px 8px;
        }
        table.data-table th {
          background-color: #e5e7eb;
          font-weight: bold;
          text-align: center;
          color: #111827;
        }
        table.data-table tbody tr:nth-child(even) {
          background-color: #f9fafb;
        }
        .status-badge {
          display: inline-block;
          font-weight: bold;
          padding: 2px 7px;
          border-radius: 4px;
          font-size: 8.5pt;
        }
        .footer-sign {
          margin-top: 32px;
          width: 100%;
          page-break-inside: avoid;
        }
        .sign-box {
          float: right;
          width: 260px;
          text-align: center;
          font-size: 10pt;
        }
        .sign-space {
          height: 62px;
        }
        .sign-name {
          font-weight: bold;
          text-decoration: underline;
        }
        @media print {
          body { padding: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="toolbar no-print">
        <button class="btn-print" onclick="window.print()">Cetak / Simpan sebagai PDF</button>
        <button class="btn-close" onclick="window.close()">Tutup</button>
      </div>

      <div class="header">
        <h3>KEMENTERIAN PENDIDIKAN TINGGI, SAINS, DAN TEKNOLOGI</h3>
        <h4>UNIVERSITAS ANDALAS</h4>
        <p>Unit Pelaksana Teknis (UPT) Asrama Mahasiswa · Kampus Limau Manis, Padang, Sumatera Barat</p>
      </div>

      <div class="doc-title">
        <h2>${escapeHtml(title)}</h2>
        <span>${escapeHtml(subtitle)}</span>
      </div>

      ${
        metaInfo.length > 0
          ? `
        <div class="meta-box">
          <table class="meta-table">
            ${metaInfo
              .map(
                (m) => `
              <tr>
                <td class="meta-label">${escapeHtml(m.label)}</td>
                <td style="width: 14px;">:</td>
                <td><strong>${escapeHtml(m.value)}</strong></td>
              </tr>`
              )
              .join("")}
          </table>
        </div>
      `
          : ""
      }

      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 34px;">No.</th>
            ${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (row, index) => `
            <tr>
              <td style="text-align: center;">${index + 1}</td>
              ${row
                .map((col, colIdx) => {
                  const statusStyle = getStatusCellStyle(col);
                  const align = isCenteredHeader(headers[colIdx]) ? "center" : "left";
                  if (statusStyle) {
                    return `<td style="text-align: center;"><span class="status-badge" style="background-color: ${statusStyle.bg}; color: ${statusStyle.color};">${escapeHtml(col)}</span></td>`;
                  }
                  return `<td style="text-align: ${align};">${escapeHtml(col)}</td>`;
                })
                .join("")}
            </tr>`
            )
            .join("")}
        </tbody>
        ${summaryHtml}
      </table>

      <div class="footer-sign">
        <div class="sign-box">
          <div>Padang, ${escapeHtml(dateStr)}</div>
          <div style="margin-top: 4px;">${escapeHtml(signerRole)},</div>
          <div class="sign-space"></div>
          <div class="sign-name">${escapeHtml(signerName)}</div>
        </div>
        <div style="clear: both;"></div>
      </div>

      <script>
        window.onload = function() {
          setTimeout(function() { window.print(); }, 250);
        };
      </script>
    </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
  return true;
}
