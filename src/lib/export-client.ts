"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import Papa from "papaparse";
import { formatDateTimeID, formatRupiah } from "./format";

export interface ExportTableOptions {
  title: string;
  businessName?: string;
  subtitle?: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  summaryRows?: Array<[string, string]>;
  filename: string;
}

export function exportToPdf(opts: ExportTableOptions) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  // Header Navy Strip
  doc.setFillColor(15, 41, 66);
  doc.rect(0, 0, 210, 28, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(opts.businessName || "CulinaLedger UMKM", 14, 12);

  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.text(opts.title, 14, 19);

  if (opts.subtitle) {
    doc.setFontSize(8.5);
    doc.text(opts.subtitle, 14, 24.5);
  }

  let currentY = 35;

  if (opts.summaryRows && opts.summaryRows.length > 0) {
    autoTable(doc, {
      startY: currentY,
      head: [["Ringkasan Eksekutif", "Nilai"]],
      body: opts.summaryRows,
      theme: "grid",
      headStyles: { fillColor: [5, 150, 105], textColor: 255, fontStyle: "bold" },
      styles: { fontSize: 9, cellPadding: 2.5 },
      columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
    });
    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  autoTable(doc, {
    startY: currentY,
    head: [opts.columns],
    body: opts.rows.map((r) => r.map((c) => String(c))),
    theme: "striped",
    headStyles: { fillColor: [15, 41, 66], textColor: 255, fontStyle: "bold" },
    styles: { fontSize: 8.5, cellPadding: 2.2 },
  });

  const finalY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8);
  doc.text(
    `Dicetak otomatis oleh CulinaLedger pada ${formatDateTimeID(new Date())}`,
    14,
    Math.min(finalY, 288)
  );

  doc.save(`${opts.filename}.pdf`);
}

export function exportToExcel(opts: ExportTableOptions) {
  const headerBlock: Array<Array<string | number>> = [
    [opts.businessName || "CulinaLedger"],
    [opts.title],
    [opts.subtitle || ""],
    [],
  ];

  if (opts.summaryRows && opts.summaryRows.length > 0) {
    headerBlock.push(["RINGKASAN", "NILAI"]);
    for (const s of opts.summaryRows) {
      headerBlock.push([s[0], s[1]]);
    }
    headerBlock.push([]);
  }

  headerBlock.push(opts.columns);
  for (const r of opts.rows) {
    headerBlock.push(r);
  }

  const ws = XLSX.utils.aoa_to_sheet(headerBlock);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Laporan");
  XLSX.writeFile(wb, `${opts.filename}.xlsx`);
}

export function exportToCsv(opts: ExportTableOptions) {
  const csv = Papa.unparse({
    fields: opts.columns,
    data: opts.rows,
  });
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `${opts.filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadReceiptPdf(sale: {
  saleNumber: string;
  saleDate: string;
  customerName?: string | null;
  orderType: string;
  paymentMethod: string;
  subtotal: number | string;
  discountAmount: number | string;
  taxAmount: number | string;
  totalAmount: number | string;
  paidAmount: number | string;
  changeAmount: number | string;
  items: Array<{
    productName: string;
    quantity: number | string;
    unitPrice: number | string;
    subtotal: number | string;
  }>;
  businessName?: string;
  businessAddress?: string;
  receiptFooter?: string;
}) {
  const height = Math.max(130, 88 + sale.items.length * 8);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: [80, height] });

  let y = 8;
  doc.setFont("courier", "bold");
  doc.setFontSize(10);
  doc.text(sale.businessName || "DAPUR NUSANTARA", 40, y, { align: "center" });
  y += 4.5;

  doc.setFont("courier", "normal");
  doc.setFontSize(7.5);
  if (sale.businessAddress) {
    doc.text(sale.businessAddress.slice(0, 38), 40, y, { align: "center" });
    y += 4;
  }

  doc.text("--------------------------------------", 40, y, { align: "center" });
  y += 4;
  doc.text(`No   : ${sale.saleNumber}`, 4, y);
  y += 3.8;
  doc.text(`Tgl  : ${formatDateTimeID(sale.saleDate)}`, 4, y);
  y += 3.8;
  doc.text(`Plgn : ${sale.customerName || "Umum"} (${sale.orderType})`, 4, y);
  y += 4;
  doc.text("--------------------------------------", 40, y, { align: "center" });
  y += 4;

  for (const item of sale.items) {
    doc.setFont("courier", "bold");
    doc.text(item.productName.slice(0, 34), 4, y);
    y += 3.6;
    doc.setFont("courier", "normal");
    const qty = Number(item.quantity);
    doc.text(`${qty} x ${formatRupiah(item.unitPrice)}`, 4, y);
    doc.text(formatRupiah(item.subtotal), 76, y, { align: "right" });
    y += 4.2;
  }

  doc.text("--------------------------------------", 40, y, { align: "center" });
  y += 4;
  doc.text("Subtotal", 4, y);
  doc.text(formatRupiah(sale.subtotal), 76, y, { align: "right" });
  y += 3.8;

  if (Number(sale.discountAmount) > 0) {
    doc.text("Diskon", 4, y);
    doc.text(`-${formatRupiah(sale.discountAmount)}`, 76, y, { align: "right" });
    y += 3.8;
  }

  if (Number(sale.taxAmount) > 0) {
    doc.text("Pajak", 4, y);
    doc.text(formatRupiah(sale.taxAmount), 76, y, { align: "right" });
    y += 3.8;
  }

  doc.setFont("courier", "bold");
  doc.setFontSize(9);
  doc.text("TOTAL", 4, y);
  doc.text(formatRupiah(sale.totalAmount), 76, y, { align: "right" });
  y += 4.5;

  doc.setFont("courier", "normal");
  doc.setFontSize(7.5);
  doc.text(`Bayar (${sale.paymentMethod})`, 4, y);
  doc.text(formatRupiah(sale.paidAmount), 76, y, { align: "right" });
  y += 3.8;
  doc.text("Kembali", 4, y);
  doc.text(formatRupiah(sale.changeAmount), 76, y, { align: "right" });
  y += 5;

  doc.text("--------------------------------------", 40, y, { align: "center" });
  y += 4;
  doc.text(sale.receiptFooter?.split("\n")[0] || "Terima kasih atas kunjungan Anda!", 40, y, {
    align: "center",
  });

  doc.save(`Struk-${sale.saleNumber}.pdf`);
}
