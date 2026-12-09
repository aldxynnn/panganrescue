import { formatEsgPdfFilename, type EsgCertificatePayload } from "@/lib/domain/esg-certificate";

const COLOR_BRAND_EMERALD: [number, number, number] = [15, 81, 50];
const COLOR_BRAND_MINT: [number, number, number] = [236, 253, 245];
const COLOR_CANVAS: [number, number, number] = [250, 250, 247];
const COLOR_SUBTLE: [number, number, number] = [243, 244, 240];
const COLOR_BORDER: [number, number, number] = [229, 231, 235];
const COLOR_INK_PRIMARY: [number, number, number] = [17, 24, 39];
const COLOR_INK_SECONDARY: [number, number, number] = [75, 85, 99];

function formatDateShort(iso: string, locale: "id" | "en"): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    return iso.slice(0, 10);
  }
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
}

function sanitizePdfText(value: string): string {
  // jsPDF built-in Helvetica/Courier covers Latin-1 safely; replace CO₂ subscript for clean rendering
  return value.replace(/₂/g, "2").replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function truncateText(value: string, maxChars: number): string {
  const clean = sanitizePdfText(value).trim();
  if (clean.length <= maxChars) {
    return clean;
  }
  return `${clean.slice(0, Math.max(1, maxChars - 3))}...`;
}

/**
 * Generates an editorial, print-ready A4 ESG / CSR Impact Certificate PDF as raw bytes
 * using jsPDF (zero Chromium/Puppeteer dependency, deterministic in Node and browser).
 */
export async function buildEsgCertificatePdfBytes(
  payload: EsgCertificatePayload,
): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const isEn = payload.locale === "en";

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Warm alabaster subtle page backdrop
  doc.setFillColor(...COLOR_CANVAS);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  // Top emerald identity banner
  doc.setFillColor(...COLOR_BRAND_EMERALD);
  doc.rect(0, 0, pageWidth, 34, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("PanganRescue", margin, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(
    isEn
      ? "VERIFIED FOOD RESCUE ESG & CSR IMPACT CERTIFICATE"
      : "SERTIFIKAT DAMPAK ESG & CSR PENYELAMATAN PANGAN TERVERIFIKASI",
    margin,
    22,
  );

  doc.setFont("courier", "bold");
  doc.setFontSize(9);
  doc.text(`ID: ${payload.certificateId}`, pageWidth - margin, 15, { align: "right" });
  doc.setFont("courier", "normal");
  doc.setFontSize(8.5);
  doc.text(
    `${isEn ? "Issued" : "Diterbitkan"}: ${formatDateShort(payload.issuedAt, payload.locale)}`,
    pageWidth - margin,
    22,
    { align: "right" },
  );

  // Donor organization card
  let cursorY = 42;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...COLOR_BORDER);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, cursorY, contentWidth, 26, 2.5, 2.5, "FD");

  doc.setTextColor(...COLOR_INK_SECONDARY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(
    isEn ? "AWARDED TO VERIFIED DONOR PARTNER" : "DITERBITKAN UNTUK MITRA DONATUR TERVERIFIKASI",
    margin + 6,
    cursorY + 7,
  );

  doc.setTextColor(...COLOR_INK_PRIMARY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(truncateText(payload.donorOrganization, 58), margin + 6, cursorY + 15);

  doc.setTextColor(...COLOR_INK_SECONDARY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const subtitleLine = payload.donorCoordinator
    ? `${isEn ? "Coordinator" : "Koordinator"}: ${truncateText(payload.donorCoordinator, 42)}  |  ${
        payload.scope === "single"
          ? isEn
            ? "Single Delivery Audit Record"
            : "Rekam Audit Pengantaran Tunggal"
          : isEn
            ? `Consolidated ESG Summary (${payload.totalRescues} verified deliveries)`
            : `Laporan Ringkasan ESG (${payload.totalRescues} pengantaran terverifikasi)`
      }`
    : payload.scope === "single"
      ? isEn
        ? "Single Delivery Audit Record"
        : "Rekam Audit Pengantaran Tunggal"
      : isEn
        ? `Consolidated ESG Summary (${payload.totalRescues} verified deliveries)`
        : `Laporan Ringkasan ESG (${payload.totalRescues} pengantaran terverifikasi)`;
  doc.text(subtitleLine, margin + 6, cursorY + 21.5);

  // 3 KPI boxes matching /impact methodology
  cursorY += 33;
  const kpiGap = 4;
  const kpiWidth = (contentWidth - kpiGap * 2) / 3;
  const kpis = [
    {
      label: isEn ? "SURPLUS WEIGHT RESCUED" : "BERAT PANGAN DISELAMATKAN",
      value: `${payload.totalWeightKg.toFixed(2)} kg`,
      accent: false,
    },
    {
      label: isEn ? "MEAL PORTIONS DELIVERED" : "PORSI TERSALURKAN",
      value: `${payload.totalPortions.toLocaleString("en-US")} ${isEn ? "portions" : "porsi"}`,
      accent: false,
    },
    {
      label: isEn ? "ESTIMATED CO2e PREVENTED" : "ESTIMASI CO2e DICEGAH",
      value: `${payload.totalCo2SavedKg.toFixed(2)} kg CO2e`,
      accent: true,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (kpiWidth + kpiGap);
    if (kpi.accent) {
      doc.setFillColor(...COLOR_BRAND_MINT);
      doc.setDrawColor(...COLOR_BRAND_EMERALD);
    } else {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...COLOR_BORDER);
    }
    doc.roundedRect(x, cursorY, kpiWidth, 24, 2.5, 2.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...(kpi.accent ? COLOR_BRAND_EMERALD : COLOR_INK_SECONDARY));
    doc.text(kpi.label, x + 5, cursorY + 8);

    doc.setFont("courier", "bold");
    doc.setFontSize(13.5);
    doc.setTextColor(...(kpi.accent ? COLOR_BRAND_EMERALD : COLOR_INK_PRIMARY));
    doc.text(kpi.value, x + 5, cursorY + 18);
  });

  // Methodology note aligned with /impact
  cursorY += 30;
  doc.setFillColor(...COLOR_SUBTLE);
  doc.setDrawColor(...COLOR_BORDER);
  doc.roundedRect(margin, cursorY, contentWidth, 14, 2, 2, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLOR_INK_SECONDARY);
  const methodologyText = isEn
    ? "Methodology: Avoided emissions align with PanganRescue /impact ledger category factors (Prepared Meal 2.8, Protein 4.2, Dairy 3.1, Packaged 2.0, Bakery 1.7, Produce 1.4 kg CO2e/kg)."
    : "Metodologi: Estimasi emisi mengacu pada buku besar /impact PanganRescue per kategori (Siap Saji 2.8, Protein 4.2, Susu 3.1, Kemasan 2.0, Roti 1.7, Sayur/Buah 1.4 kg CO2e/kg).";
  doc.text(doc.splitTextToSize(methodologyText, contentWidth - 10), margin + 5, cursorY + 5.5);

  // Verified Transactions Table
  cursorY += 22;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...COLOR_INK_PRIMARY);
  doc.text(
    isEn
      ? `Verified Handover Ledger (${payload.transactions.length})`
      : `Daftar Transaksi Serah Terima Terverifikasi (${payload.transactions.length})`,
    margin,
    cursorY,
  );
  cursorY += 4;

  const drawTableHeader = (y: number) => {
    doc.setFillColor(...COLOR_BRAND_EMERALD);
    doc.rect(margin, y, contentWidth, 8, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text(isEn ? "CODE" : "KODE", margin + 3, y + 5.2);
    doc.text(isEn ? "SURPLUS ITEM" : "ITEM SURPLUS", margin + 27, y + 5.2);
    doc.text(isEn ? "PORTIONS" : "PORSI", margin + 104, y + 5.2, { align: "right" });
    doc.text(isEn ? "WEIGHT" : "BERAT", margin + 125, y + 5.2, { align: "right" });
    doc.text("CO2e", margin + 148, y + 5.2, { align: "right" });
    doc.text(isEn ? "DATE" : "TANGGAL", pageWidth - margin - 3, y + 5.2, { align: "right" });
  };

  drawTableHeader(cursorY);
  cursorY += 8;

  if (payload.transactions.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...COLOR_BORDER);
    doc.rect(margin, cursorY, contentWidth, 12, "FD");
    doc.setTextColor(...COLOR_INK_SECONDARY);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8.5);
    doc.text(
      isEn
        ? "No verified delivered transactions recorded yet."
        : "Belum ada transaksi terkirim terverifikasi yang tercatat.",
      margin + 4,
      cursorY + 7.5,
    );
    cursorY += 14;
  } else {
    payload.transactions.forEach((tx, index) => {
      if (cursorY > pageHeight - 36) {
        doc.addPage();
        doc.setFillColor(...COLOR_CANVAS);
        doc.rect(0, 0, pageWidth, pageHeight, "F");
        cursorY = 18;
        drawTableHeader(cursorY);
        cursorY += 8;
      }

      if (index % 2 === 0) {
        doc.setFillColor(255, 255, 255);
      } else {
        doc.setFillColor(...COLOR_SUBTLE);
      }
      doc.setDrawColor(...COLOR_BORDER);
      doc.rect(margin, cursorY, contentWidth, 8.5, "FD");

      doc.setFont("courier", "bold");
      doc.setFontSize(8);
      doc.setTextColor(...COLOR_BRAND_EMERALD);
      doc.text(truncateText(tx.handoverCode, 12), margin + 3, cursorY + 5.5);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...COLOR_INK_PRIMARY);
      doc.text(truncateText(tx.title, 36), margin + 27, cursorY + 5.5);

      doc.setFont("courier", "normal");
      doc.text(String(tx.portions), margin + 104, cursorY + 5.5, { align: "right" });
      doc.text(`${tx.weightKg.toFixed(1)} kg`, margin + 125, cursorY + 5.5, { align: "right" });
      doc.text(`${tx.co2SavedKg.toFixed(1)} kg`, margin + 148, cursorY + 5.5, { align: "right" });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...COLOR_INK_SECONDARY);
      doc.text(
        formatDateShort(tx.deliveredAt, payload.locale),
        pageWidth - margin - 3,
        cursorY + 5.5,
        {
          align: "right",
        },
      );

      cursorY += 8.5;
    });
  }

  // Footer signature / audit stamp on last page
  const footerY = pageHeight - 24;
  doc.setDrawColor(...COLOR_BORDER);
  doc.setLineWidth(0.35);
  doc.line(margin, footerY, pageWidth - margin, footerY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_BRAND_EMERALD);
  doc.text(
    isEn
      ? "PanganRescue Civic-Tech Food Rescue Network"
      : "Jaringan Penyelamatan Pangan Civic-Tech PanganRescue",
    margin,
    footerY + 6,
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_INK_SECONDARY);
  doc.text(
    isEn
      ? "Generated automatically from verified handover ledger records. Zero personal contact PII exposed."
      : "Diterbitkan otomatis dari buku besar serah terima terverifikasi. Tanpa ekspos data kontak pribadi.",
    margin,
    footerY + 11,
  );

  doc.setFont("courier", "normal");
  doc.setFontSize(7.5);
  doc.text(payload.certificateId, pageWidth - margin, footerY + 6, { align: "right" });
  doc.text("https://panganrescue.vercel.app/impact", pageWidth - margin, footerY + 11, {
    align: "right",
  });

  const arrayBuffer = doc.output("arraybuffer");
  return new Uint8Array(arrayBuffer);
}

/**
 * Generates and triggers browser file download of the ESG / CSR PDF certificate.
 */
export async function downloadEsgCertificatePdf(
  payload: EsgCertificatePayload,
): Promise<{ filename: string; certificateId: string }> {
  const bytes = await buildEsgCertificatePdfBytes(payload);
  const filename = formatEsgPdfFilename(payload);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }

  return { filename, certificateId: payload.certificateId };
}
