'use client';

import { useState } from 'react';
import Modal from '../ui/Modal';
import { authenticatedFetch, getApiBaseUrl } from '../../lib/api';

function numberToWords(amount) {
  const num = Math.floor(Math.abs(Number(amount) || 0));
  if (num === 0) return 'Zero Rupees Only';

  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function inWords(n) {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : '');
    if (n < 1000) return a[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' and ' + inWords(n % 100) : '');
    if (n < 100000) return inWords(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 !== 0 ? ' ' + inWords(n % 1000) : '');
    if (n < 10000000) return inWords(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 !== 0 ? ' ' + inWords(n % 100000) : '');
    return inWords(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 !== 0 ? ' ' + inWords(n % 10000000) : '');
  }

  return inWords(num) + ' Rupees Only';
}

export default function SalesBillModal({
  isOpen,
  onClose,
  invoice,
  activeCompany,
  onUpdatePayment,
  isUpdatingPayment,
}) {
  const [isEditingPayment, setIsEditingPayment] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    paidStatus: invoice?.status || 'PAID',
    paymentMode: invoice?.metadata?.paymentMode || 'Bank Transfer',
    paidAmount: invoice?.paidAmount !== undefined ? String(invoice.paidAmount) : '',
    bankReference: invoice?.metadata?.bankReference || '',
    notes: invoice?.metadata?.notes || '',
  });

  if (!isOpen || !invoice) return null;

  const totalAmount = parseFloat(invoice.totalAmount) || 0;
  const paidAmount = parseFloat(invoice.paidAmount) || 0;
  const outstandingAmount = Math.max(0, totalAmount - paidAmount);
  const status = invoice.status || 'UNPAID';
  const paymentMode = invoice.metadata?.paymentMode || 'Bank Transfer';

  const handleSavePayment = async (e) => {
    e.preventDefault();
    if (onUpdatePayment) {
      await onUpdatePayment(invoice.id, {
        paidStatus: paymentForm.paidStatus,
        paymentMode: paymentForm.paymentMode,
        paidAmount: paymentForm.paidStatus === 'PAID' ? totalAmount : (parseFloat(paymentForm.paidAmount) || 0),
        bankReference: paymentForm.bankReference,
        notes: paymentForm.notes,
      });
      setIsEditingPayment(false);
    }
  };

function buildClientInvoicePdfBlob(invoice, activeCompany) {
  const esc = (t) =>
    String(t || '')
      .replace(/₹/g, 'Rs. ')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  const inr = (v) => {
    const n = parseFloat(v || 0);
    return `Rs. ${(Number.isNaN(n) ? 0 : n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const ops = [];
  const txt = (x, y, s, sz = 10, b = false, c = [0.06, 0.09, 0.16]) =>
    ops.push(`BT ${b ? '/F2' : '/F1'} ${sz} Tf ${c[0]} ${c[1]} ${c[2]} rg 1 0 0 1 ${x} ${y} Tm (${esc(s)}) Tj ET`);
  const rect = (x, y, w, h, f, st) => {
    if (f && st) ops.push(`${f[0]} ${f[1]} ${f[2]} rg ${st[0]} ${st[1]} ${st[2]} RG ${x} ${y} ${w} ${h} re B`);
    else if (f) ops.push(`${f[0]} ${f[1]} ${f[2]} rg ${x} ${y} ${w} ${h} re f`);
    else if (st) ops.push(`${st[0]} ${st[1]} ${st[2]} RG ${x} ${y} ${w} ${h} re S`);
  };
  const line = (x1, y1, x2, y2, c = [0.85, 0.88, 0.92]) =>
    ops.push(`${c[0]} ${c[1]} ${c[2]} RG 0.8 w ${x1} ${y1} m ${x2} ${y2} l S`);

  const compName = activeCompany?.organizationName || activeCompany?.name || 'AZZUNIQUE CRM & ERP';
  const compAddr = activeCompany?.address || 'Corporate Headquarters - Industrial Area - Tech Park';
  const compGstin = activeCompany?.gstin || '07AABCU9603R1ZM';
  const totalAmount = parseFloat(invoice.totalAmount) || 0;
  const paidAmount = parseFloat(invoice.paidAmount) || 0;
  const outstandingAmount = Math.max(0, totalAmount - paidAmount);
  const taxableAmount = parseFloat(invoice.taxableAmount) || (totalAmount / 1.18);
  const cgstAmount = parseFloat(invoice.cgstAmount) || ((totalAmount - taxableAmount) / 2);
  const sgstAmount = parseFloat(invoice.sgstAmount) || ((totalAmount - taxableAmount) / 2);
  const status = invoice.status || 'UNPAID';
  const paymentMode = invoice.metadata?.paymentMode || 'Bank Transfer';
  const invDate = invoice.invoiceDate ? new Date(invoice.invoiceDate).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN');
  const dueDate = invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString('en-IN') : 'Immediate on Receipt';

  rect(0, 742, 595, 100, [0.49, 0.13, 0.99]);
  txt(40, 804, compName.toUpperCase(), 17, true, [1, 1, 1]);
  txt(40, 786, compAddr.slice(0, 62), 8.5, false, [0.92, 0.88, 1]);
  txt(40, 770, `GSTIN: ${compGstin}`, 9, true, [1, 1, 1]);
  txt(410, 804, 'TAX INVOICE / BILL', 12, true, [0.92, 0.88, 1]);
  txt(410, 785, invoice.invoiceNo || 'INV-DRAFT', 13, true, [1, 1, 1]);
  txt(410, 768, `Date: ${invDate}`, 9, false, [0.92, 0.88, 1]);
  if (invoice.salesOrder?.orderNo) txt(410, 754, `SO Ref: ${invoice.salesOrder.orderNo}`, 8.5, true, [1, 1, 1]);

  rect(40, 628, 515, 96, [0.97, 0.98, 0.99], [0.88, 0.91, 0.94]);
  txt(55, 706, 'BILLED TO:', 8.5, true, [0.39, 0.45, 0.55]);
  txt(55, 690, invoice.customerName || 'Valued Client', 12, true);
  let ly = 674;
  if (invoice.customer?.contactPerson) { txt(55, ly, `Attn: ${invoice.customer.contactPerson}`, 8.5, false, [0.28, 0.33, 0.41]); ly -= 13; }
  if (invoice.customer?.phone) { txt(55, ly, `Phone: ${invoice.customer.phone}`, 8.5, false, [0.39, 0.45, 0.55]); ly -= 13; }
  if (invoice.customer?.email) { txt(55, ly, `Email: ${invoice.customer.email}`, 8.5, false, [0.39, 0.45, 0.55]); }
  txt(55, 636, `GSTIN: ${invoice.customerGstin || invoice.customer?.gstin || 'Unregistered / Consumer'}`, 8.5, true);

  txt(335, 706, 'DISPATCH & PAYMENT DETAILS:', 8.5, true, [0.39, 0.45, 0.55]);
  txt(335, 688, 'Place of Supply: India (Delhi NCR)', 9);
  txt(335, 672, `Due Date: ${dueDate}`, 9);
  txt(335, 656, `Payment Mode: ${paymentMode}`, 9, true, [0.49, 0.13, 0.99]);
  txt(335, 640, `Payment Status: ${status}`, 9, true, status === 'PAID' ? [0.08, 0.5, 0.24] : [0.72, 0.11, 0.11]);

  let y = 592;
  rect(40, y, 515, 24, [0.94, 0.95, 0.97], [0.85, 0.88, 0.92]);
  txt(48, y + 8, '#', 8.5, true, [0.28, 0.33, 0.41]);
  txt(68, y + 8, 'ITEM DESCRIPTION', 8.5, true, [0.28, 0.33, 0.41]);
  txt(265, y + 8, 'QTY', 8.5, true, [0.28, 0.33, 0.41]);
  txt(305, y + 8, 'UNIT RATE', 8.5, true, [0.28, 0.33, 0.41]);
  txt(382, y + 8, 'GST %', 8.5, true, [0.28, 0.33, 0.41]);
  txt(425, y + 8, 'TAX AMT', 8.5, true, [0.28, 0.33, 0.41]);
  txt(490, y + 8, 'TOTAL', 8.5, true, [0.28, 0.33, 0.41]);

  y -= 22;
  const items = Array.isArray(invoice.items) && invoice.items.length > 0
    ? invoice.items
    : [{ description: 'Commercial Order & Product Fulfillment', quantity: 1, unitPrice: taxableAmount, taxRate: 18, cgstAmount, sgstAmount, igstAmount: 0, totalAmount }];

  items.slice(0, 12).forEach((it, idx) => {
    const qty = parseFloat(it.quantity) || 1;
    const rate = parseFloat(it.unitPrice) || 0;
    const taxAmt = (parseFloat(it.cgstAmount) || 0) + (parseFloat(it.sgstAmount) || 0) + (parseFloat(it.igstAmount) || 0);
    const rowTotal = parseFloat(it.totalAmount) || (qty * rate + taxAmt);
    txt(48, y + 5, String(idx + 1), 8.5);
    txt(68, y + 5, String(it.description || it.sku || 'Item').slice(0, 34), 8.5, true);
    txt(268, y + 5, String(qty), 8.5);
    txt(305, y + 5, inr(rate), 8.5);
    txt(386, y + 5, `${it.taxRate ?? 18}%`, 8.5);
    txt(425, y + 5, inr(taxAmt), 8.5);
    txt(490, y + 5, inr(rowTotal), 8.5, true);
    line(40, y - 4, 555, y - 4);
    y -= 23;
  });

  y -= 18;
  rect(40, y - 76, 250, 92, [0.97, 0.98, 0.99], [0.88, 0.91, 0.94]);
  txt(52, y - 4, 'PAYMENT SUMMARY:', 8.5, true, [0.28, 0.33, 0.41]);
  txt(52, y - 22, `Status: ${status}`, 9, true, status === 'PAID' ? [0.08, 0.5, 0.24] : [0.72, 0.11, 0.11]);
  txt(52, y - 38, `Method: ${paymentMode}`, 9);
  txt(52, y - 54, `Paid Amount: ${inr(paidAmount)}`, 9, true, [0.08, 0.5, 0.24]);
  txt(52, y - 70, `Balance Due: ${inr(outstandingAmount)}`, 9, true, outstandingAmount > 0 ? [0.72, 0.11, 0.11] : [0.08, 0.5, 0.24]);

  rect(310, y - 76, 245, 92, [0.97, 0.96, 1], [0.85, 0.78, 0.99]);
  txt(324, y - 4, 'Taxable Subtotal:', 9, false, [0.28, 0.33, 0.41]);
  txt(455, y - 4, inr(taxableAmount), 9, true);
  txt(324, y - 22, 'CGST (9%):', 9, false, [0.28, 0.33, 0.41]);
  txt(455, y - 22, inr(cgstAmount), 9, true);
  txt(324, y - 40, 'SGST (9%):', 9, false, [0.28, 0.33, 0.41]);
  txt(455, y - 40, inr(sgstAmount), 9, true);
  line(322, y - 50, 543, y - 50, [0.76, 0.7, 0.96]);
  txt(324, y - 66, 'TOTAL INVOICE VALUE:', 9.5, true, [0.36, 0.13, 0.66]);
  txt(455, y - 66, inr(totalAmount), 10, true, [0.36, 0.13, 0.66]);

  const termsY = y - 102;
  txt(40, termsY, 'TERMS & CONDITIONS:', 8.5, true, [0.28, 0.33, 0.41]);
  txt(40, termsY - 14, '1. Payment due within specified credit period.', 8, false, [0.39, 0.45, 0.55]);
  txt(40, termsY - 27, '2. Standard warranty and return policies apply as per agreement.', 8, false, [0.39, 0.45, 0.55]);
  txt(40, termsY - 40, '3. This is a computer-generated tax invoice.', 8, false, [0.39, 0.45, 0.55]);

  line(40, 62, 555, 62);
  txt(40, 44, `Generated electronically by ${compName} via AZZUNIQUE CRM.`, 8, false, [0.58, 0.64, 0.72]);
  txt(420, 44, 'Authorized Signatory', 9, true, [0.28, 0.33, 0.41]);

  const stream = ops.join('\n');
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const o of objs) {
    offsets.push(pdf.length);
    pdf += o;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([pdf], { type: 'application/pdf' });
}

  const handleDownloadPdf = async () => {
    if (!invoice?.id || !activeCompany?.id) return;
    setIsDownloadingPdf(true);
    try {
      let blob;
      try {
        const response = await authenticatedFetch(
          `${getApiBaseUrl()}/companies/${activeCompany.id}/sales/invoices/${invoice.id}/pdf`,
          { method: 'GET' }
        );
        if (response.ok) {
          blob = await response.blob();
        }
      } catch {
        // Fallback to client-side PDF generation below
      }

      if (!blob) {
        blob = buildClientInvoicePdfBlob(invoice, activeCompany);
      }

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${invoice.invoiceNo || 'Tax-Invoice'}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err?.message || 'Failed to download PDF.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    const printableEl = document.getElementById('printable-invoice');
    if (!printableEl) {
      window.print();
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!doc) {
      iframe.remove();
      window.print();
      return;
    }

    doc.open();
    doc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Tax Invoice - ${invoice.invoiceNo || 'Invoice'}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #1e293b;
      font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    }
    #printable-invoice {
      width: 100% !important;
      margin: 0 !important;
      padding: 8px !important;
      border: none !important;
      box-shadow: none !important;
      border-radius: 0 !important;
    }
    .resp-grid-2 {
      display: grid !important;
      grid-template-columns: 1fr 1fr !important;
      gap: 1.25rem !important;
    }
    .resp-grid-split-bill {
      display: grid !important;
      grid-template-columns: 1.15fr 1fr !important;
      gap: 1.25rem !important;
    }
    .resp-table-scroll {
      overflow: visible !important;
    }
    table {
      width: 100% !important;
      min-width: 0 !important;
      border-collapse: collapse !important;
      page-break-inside: auto;
    }
    tr {
      page-break-inside: avoid;
      page-break-after: auto;
    }
  </style>
</head>
<body>
  ${printableEl.outerHTML}
</body>
</html>`);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          iframe.remove();
        }, 1500);
      }
    }, 150);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Tax Invoice: ${invoice.invoiceNo}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Print Styles (fallback for Ctrl+P / Cmd+P) */}
        <style dangerouslySetInnerHTML={{ __html: `
          @media print {
            body * {
              visibility: hidden;
            }
            #printable-invoice, #printable-invoice * {
              visibility: visible;
            }
            #printable-invoice {
              position: static !important;
              width: 100% !important;
              margin: 0 !important;
              padding: 16px !important;
              background: #ffffff !important;
              color: #000000 !important;
              font-size: 11pt !important;
              box-shadow: none !important;
              border: none !important;
            }
            .no-print {
              display: none !important;
            }
          }
        `}} />

        {/* Action Header / Toolbar */}
        <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', padding: '0.75rem 1rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            {/* Status Badge */}
            <span style={{
              padding: '0.35rem 0.85rem',
              borderRadius: '9999px',
              fontSize: '0.8rem',
              fontWeight: 800,
              background: status === 'PAID' ? '#dcfce7' : status === 'PARTIAL' ? '#fef3c7' : '#fee2e2',
              color: status === 'PAID' ? '#15803d' : status === 'PARTIAL' ? '#b45309' : '#b91c1c',
              border: `1px solid ${status === 'PAID' ? '#86efac' : status === 'PARTIAL' ? '#fde68a' : '#fca5a5'}`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}>
              <span>{status === 'PAID' ? '✅' : status === 'PARTIAL' ? '⏳' : '⚠️'}</span>
              <span>{status === 'PAID' ? 'FULLY PAID' : status === 'PARTIAL' ? 'PARTIALLY PAID' : 'PAYMENT PENDING'}</span>
            </span>

            {/* Payment Mode Badge */}
            <span style={{
              padding: '0.35rem 0.85rem',
              borderRadius: '9999px',
              fontSize: '0.78rem',
              fontWeight: 700,
              background: '#eff6ff',
              color: '#1d4ed8',
              border: '1px solid #bfdbfe',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}>
              <span>💳 Mode:</span>
              <span>{paymentMode}</span>
            </span>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setIsEditingPayment(!isEditingPayment)}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ✏️ {isEditingPayment ? 'Cancel Edit' : 'Update Payment'}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <span>🖨️</span> Print
            </button>

            <button
              type="button"
              disabled={isDownloadingPdf}
              onClick={handleDownloadPdf}
              style={{
                padding: '0.45rem 1rem',
                borderRadius: '6px',
                border: 'none',
                background: isDownloadingPdf ? '#a78bfa' : '#7f22fe',
                color: '#ffffff',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: isDownloadingPdf ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                boxShadow: '0 2px 6px rgba(127, 34, 254, 0.25)',
              }}
            >
              <span>📥</span> {isDownloadingPdf ? 'Downloading...' : 'Download PDF'}
            </button>
          </div>
        </div>

        {/* Payment Edit Drawer */}
        {isEditingPayment && (
          <form onSubmit={handleSavePayment} className="no-print" style={{ padding: '1rem', background: '#f0fdf4', borderRadius: '8px', border: '1px solid #bbf7d0', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ fontWeight: 700, color: '#166534', fontSize: '0.88rem' }}>
              💳 Update Bill Payment Status &amp; Mode
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#374151', marginBottom: '0.25rem' }}>
                  Paid Status *
                </label>
                <select
                  value={paymentForm.paidStatus}
                  onChange={(e) => setPaymentForm({ ...paymentForm, paidStatus: e.target.value })}
                  style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', background: '#fff' }}
                >
                  <option value="PAID">✅ Fully Paid (100%)</option>
                  <option value="PARTIAL">⏳ Partially Paid</option>
                  <option value="UNPAID">⚠️ Unpaid / Pending</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#374151', marginBottom: '0.25rem' }}>
                  Payment Mode *
                </label>
                <select
                  value={paymentForm.paymentMode}
                  onChange={(e) => setPaymentForm({ ...paymentForm, paymentMode: e.target.value })}
                  style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', background: '#fff' }}
                >
                  <option value="Bank Transfer">🏦 Bank Transfer (NEFT / RTGS / IMPS)</option>
                  <option value="UPI">📱 UPI (Google Pay, PhonePe, Paytm)</option>
                  <option value="Cash">💵 Cash</option>
                  <option value="Cheque">📑 Cheque / Demand Draft</option>
                  <option value="Credit Card">💳 Credit / Debit Card</option>
                  <option value="Net Banking">🌐 Online Net Banking</option>
                </select>
              </div>

              {paymentForm.paidStatus === 'PARTIAL' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#374151', marginBottom: '0.25rem' }}>
                    Amount Paid (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={totalAmount}
                    step="0.01"
                    value={paymentForm.paidAmount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, paidAmount: e.target.value })}
                    placeholder={`e.g. ${Math.round(totalAmount / 2)}`}
                    style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', background: '#fff' }}
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#374151', marginBottom: '0.25rem' }}>
                  Bank Reference / UTR No
                </label>
                <input
                  type="text"
                  placeholder="e.g. UTR-9823482103"
                  value={paymentForm.bankReference}
                  onChange={(e) => setPaymentForm({ ...paymentForm, bankReference: e.target.value })}
                  style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', background: '#fff' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
              <button
                type="submit"
                disabled={isUpdatingPayment}
                style={{
                  padding: '0.45rem 1rem',
                  borderRadius: '6px',
                  border: 'none',
                  background: '#16a34a',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {isUpdatingPayment ? 'Saving...' : 'Save Payment Changes'}
              </button>
            </div>
          </form>
        )}

        {/* PRINTABLE BILL DOCUMENT CONTAINER */}
        <div
          id="printable-invoice"
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '2rem',
            fontFamily: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
            color: '#1e293b',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.05)',
          }}
        >
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', borderBottom: '2px solid #7f22fe', paddingBottom: '1.25rem', marginBottom: '1.5rem', gap: '1rem' }}>
            <div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.5px' }}>
                {activeCompany?.organizationName || activeCompany?.name || 'AZZUNIQUE CRM & ERP'}
              </div>
              <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.25rem', maxWidth: '320px', lineHeight: '1.35' }}>
                {activeCompany?.address || 'Corporate Headquarters · Industrial Area · Tech Park'}
              </div>
              <div style={{ fontSize: '0.82rem', color: '#334155', fontWeight: 600, marginTop: '0.35rem' }}>
                GSTIN: <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{activeCompany?.gstin || '07AABCU9603R1ZM'}</span>
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ display: 'inline-block', background: '#7f22fe', color: '#ffffff', padding: '0.3rem 0.85rem', borderRadius: '4px', fontSize: '0.88rem', fontWeight: 800, letterSpacing: '0.5px' }}>
                TAX INVOICE / BILL
              </div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0f172a', marginTop: '0.5rem', fontFamily: 'monospace' }}>
                {invoice.invoiceNo}
              </div>
              <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.2rem' }}>
                Date: <strong>{invoice.invoiceDate ? new Date(invoice.invoiceDate).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN')}</strong>
              </div>
              {invoice.salesOrder?.orderNo && (
                <div style={{ fontSize: '0.8rem', color: '#7f22fe', fontWeight: 700, marginTop: '0.2rem' }}>
                  SO Ref: {invoice.salesOrder.orderNo}
                </div>
              )}
            </div>
          </div>

          {/* Customer / Billing Info */}
          <div className="resp-grid-2" style={{ gap: '1.25rem', background: '#f8fafc', padding: '1rem', borderRadius: '8px', border: '1px solid #f1f5f9', marginBottom: '1.5rem', fontSize: '0.82rem' }}>
            <div>
              <div style={{ fontWeight: 800, color: '#475569', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', marginBottom: '0.35rem' }}>
                BILLED TO:
              </div>
              <div style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                {invoice.customerName}
              </div>
              {invoice.customer?.contactPerson && (
                <div style={{ color: '#475569', marginTop: '0.2rem' }}>
                  Attn: {invoice.customer.contactPerson}
                </div>
              )}
              {invoice.customer?.phone && (
                <div style={{ color: '#64748b', marginTop: '0.15rem' }}>
                  Phone: {invoice.customer.phone}
                </div>
              )}
              {invoice.customer?.email && (
                <div style={{ color: '#64748b', marginTop: '0.15rem' }}>
                  Email: {invoice.customer.email}
                </div>
              )}
              <div style={{ marginTop: '0.35rem', fontWeight: 700, color: '#0f172a' }}>
                GSTIN: {invoice.customerGstin || invoice.customer?.gstin || 'Unregistered / Consumer'}
              </div>
            </div>

            <div>
              <div style={{ fontWeight: 800, color: '#475569', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.5px', marginBottom: '0.35rem' }}>
                DISPATCH &amp; PAYMENT DETAILS:
              </div>
              <div><strong>Place of Supply:</strong> India (State: Delhi NCR)</div>
              <div><strong>Due Date:</strong> {invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString('en-IN') : 'Immediate on Receipt'}</div>
              <div style={{ marginTop: '0.35rem' }}>
                <strong>Payment Mode:</strong> <span style={{ color: '#7f22fe', fontWeight: 700 }}>{paymentMode}</span>
              </div>
              <div style={{ marginTop: '0.15rem' }}>
                <strong>Payment Status:</strong> <span style={{ color: status === 'PAID' ? '#15803d' : status === 'PARTIAL' ? '#b45309' : '#b91c1c', fontWeight: 800 }}>{status}</span>
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="resp-table-scroll" style={{ marginBottom: '1.5rem' }}>
          <table style={{ width: '100%', minWidth: '580px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
            <thead>
              <tr style={{ background: '#f1f5f9', borderTop: '1px solid #cbd5e1', borderBottom: '1px solid #cbd5e1', color: '#334155', fontWeight: 800 }}>
                <th style={{ padding: '0.65rem 0.75rem', width: '35px' }}>#</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Item Description</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Qty</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Unit Rate</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>GST %</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Tax Amount</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Line Total</th>
              </tr>
            </thead>
            <tbody>
              {Array.isArray(invoice.items) && invoice.items.length > 0 ? (
                invoice.items.map((it, idx) => {
                  const qty = parseFloat(it.quantity) || 1;
                  const rate = parseFloat(it.unitPrice) || 0;
                  const taxAmt = (parseFloat(it.cgstAmount) || 0) + (parseFloat(it.sgstAmount) || 0) + (parseFloat(it.igstAmount) || 0);
                  const lineTotal = parseFloat(it.totalAmount) || (qty * rate);

                  return (
                    <tr key={it.id || idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.65rem 0.75rem', color: '#64748b' }}>{idx + 1}</td>
                      <td style={{ padding: '0.65rem 0.75rem', fontWeight: 700, color: '#0f172a' }}>
                        {it.description || it.sku}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>{qty}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>₹{rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>{it.taxRate ? `${it.taxRate}%` : '18%'}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>₹{taxAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 700 }}>₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    </tr>
                  );
                })
              ) : (
                <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '0.65rem 0.75rem', color: '#64748b' }}>1</td>
                  <td style={{ padding: '0.65rem 0.75rem', fontWeight: 700 }}>Commercial Order &amp; Product Fulfillment</td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>1</td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>₹{(totalAmount / 1.18).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>18%</td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>₹{(totalAmount - totalAmount / 1.18).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 700 }}>₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                </tr>
              )}
            </tbody>
          </table>
          </div>

          {/* Totals & Payment Summary */}
          <div className="resp-grid-split-bill" style={{ gap: '1.25rem', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
            <div style={{ fontSize: '0.82rem' }}>
              <div style={{ padding: '0.75rem', background: '#f8fafc', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                <div style={{ fontWeight: 700, color: '#475569', marginBottom: '0.2rem' }}>
                  Amount in Words:
                </div>
                <div style={{ color: '#0f172a', fontWeight: 700, fontStyle: 'italic' }}>
                  {numberToWords(totalAmount)}
                </div>
              </div>

              {/* Payment Summary Box */}
              <div style={{ marginTop: '0.75rem', padding: '0.75rem', background: status === 'PAID' ? '#f0fdf4' : '#fffbeb', borderRadius: '6px', border: `1px solid ${status === 'PAID' ? '#bbf7d0' : '#fde68a'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                  <span><strong>Payment Status:</strong></span>
                  <span style={{ fontWeight: 800, color: status === 'PAID' ? '#15803d' : '#b45309' }}>{status}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                  <span><strong>Payment Method:</strong></span>
                  <span style={{ fontWeight: 700, color: '#1e40af' }}>{paymentMode}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                  <span>Paid Amount:</span>
                  <span style={{ fontWeight: 700, color: '#15803d' }}>₹{paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Balance Outstanding:</span>
                  <span style={{ fontWeight: 800, color: outstandingAmount > 0 ? '#b91c1c' : '#15803d' }}>₹{outstandingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              </div>
            </div>

            <div style={{ fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.35rem 0', color: '#64748b' }}>
                <span>Taxable Subtotal:</span>
                <span style={{ fontWeight: 700, color: '#0f172a' }}>
                  ₹{(parseFloat(invoice.taxableAmount) || (totalAmount / 1.18)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.35rem 0', color: '#64748b' }}>
                <span>CGST (9%):</span>
                <span style={{ fontWeight: 700, color: '#0f172a' }}>
                  ₹{(parseFloat(invoice.cgstAmount) || ((totalAmount - totalAmount / 1.18) / 2)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.35rem 0', color: '#64748b' }}>
                <span>SGST (9%):</span>
                <span style={{ fontWeight: 700, color: '#0f172a' }}>
                  ₹{(parseFloat(invoice.sgstAmount) || ((totalAmount - totalAmount / 1.18) / 2)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.75rem 0', borderTop: '2px solid #0f172a', borderBottom: '2px solid #0f172a', marginTop: '0.35rem', fontSize: '1.05rem', fontWeight: 900, color: '#0f172a' }}>
                <span>TOTAL INVOICE VALUE:</span>
                <span style={{ color: '#7f22fe' }}>
                  ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          {/* Footer & Signatory */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem', paddingTop: '1.5rem', borderTop: '1px solid #e2e8f0', fontSize: '0.78rem', color: '#64748b' }}>
            <div>
              <div style={{ fontWeight: 700, color: '#334155', marginBottom: '0.2rem' }}>Terms &amp; Conditions:</div>
              <div>1. Payment due within specified credit period.</div>
              <div>2. Standard warranty and return policies apply as per commercial agreement.</div>
              <div>3. This is a computer-generated tax invoice.</div>
            </div>

            <div style={{ textAlign: 'center', minWidth: '180px' }}>
              <div style={{ height: '40px', borderBottom: '1px dashed #94a3b8', marginBottom: '0.35rem' }}></div>
              <div style={{ fontWeight: 700, color: '#0f172a' }}>Authorized Signatory</div>
              <div style={{ fontSize: '0.72rem' }}>{activeCompany?.organizationName || 'AZZUNIQUE'}</div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

