/**
 * Pure Node.js Zero-Dependency PDF 1.4 Generator for Proforma Invoices (PI)
 * Generates crisp, standards-compliant A4 PDF documents using Type1 Helvetica fonts.
 */

function escapePdfText(text) {
  return String(text || '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatInr(amount) {
  const num = parseFloat(amount || 0);
  if (Number.isNaN(num)) return 'Rs. 0.00';
  return `Rs. ${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function wrapText(text, maxChars = 75) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function buildProformaPdfBuffer(proforma, companyName = 'AZZUNIQUE CRM') {
  const ops = [];

  const drawText = (x, y, text, size = 10, bold = false, rgb = [0.06, 0.09, 0.16]) => {
    const font = bold ? '/F2' : '/F1';
    ops.push(
      `BT ${font} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x} ${y} Tm (${escapePdfText(text)}) Tj ET`
    );
  };

  const drawRect = (x, y, w, h, fillRgb = null, strokeRgb = null) => {
    if (fillRgb && strokeRgb) {
      ops.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG ${x} ${y} ${w} ${h} re B`);
    } else if (fillRgb) {
      ops.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${x} ${y} ${w} ${h} re f`);
    } else if (strokeRgb) {
      ops.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG ${x} ${y} ${w} ${h} re S`);
    }
  };

  const drawLine = (x1, y1, x2, y2, strokeRgb = [0.85, 0.88, 0.92]) => {
    ops.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG 0.8 w ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  // Header Banner (A4: 595 x 842 pt)
  drawRect(0, 745, 595, 97, [0.49, 0.13, 0.99]);
  drawText(40, 800, companyName.toUpperCase(), 18, true, [1, 1, 1]);
  drawText(40, 778, 'PROFORMA INVOICE (PI)', 12, true, [0.92, 0.88, 1]);
  drawText(410, 800, proforma.invoiceNo || 'PI-DRAFT', 14, true, [1, 1, 1]);
  drawText(410, 780, `Status: ${proforma.status || 'ISSUED'}`, 10, false, [0.92, 0.88, 1]);

  // Meta & Bill To Box
  drawRect(40, 645, 515, 82, [0.97, 0.98, 0.99], [0.88, 0.91, 0.94]);
  drawText(55, 706, 'BILL TO:', 9, true, [0.39, 0.45, 0.55]);
  drawText(55, 688, proforma.customer || 'Valued Client', 13, true, [0.06, 0.09, 0.16]);
  if (proforma.quotationNo) {
    drawText(55, 668, `Quote Ref: ${proforma.quotationNo}`, 9, false, [0.39, 0.45, 0.55]);
  }
  if (proforma.orderRef) {
    drawText(55, 654, `Order Ref: ${proforma.orderRef}`, 9, false, [0.39, 0.45, 0.55]);
  }

  const issueDate = proforma.date
    ? new Date(proforma.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const validDate = proforma.validityDate
    ? new Date(proforma.validityDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '15 Days from Issue';

  drawText(365, 706, 'INVOICE DETAILS:', 9, true, [0.39, 0.45, 0.55]);
  drawText(365, 688, `Date: ${issueDate}`, 10, false, [0.06, 0.09, 0.16]);
  drawText(365, 670, `Valid Until: ${validDate}`, 10, false, [0.06, 0.09, 0.16]);
  if (proforma.createdByName) {
    drawText(365, 654, `Prepared By: ${proforma.createdByName}`, 9, false, [0.39, 0.45, 0.55]);
  }

  // Table Header
  let y = 610;
  drawRect(40, y, 515, 24, [0.94, 0.95, 0.97], [0.85, 0.88, 0.92]);
  drawText(48, y + 8, '#', 9, true, [0.28, 0.33, 0.41]);
  drawText(72, y + 8, 'ITEM DESCRIPTION', 9, true, [0.28, 0.33, 0.41]);
  drawText(315, y + 8, 'QTY', 9, true, [0.28, 0.33, 0.41]);
  drawText(365, y + 8, 'RATE', 9, true, [0.28, 0.33, 0.41]);
  drawText(435, y + 8, 'GST %', 9, true, [0.28, 0.33, 0.41]);
  drawText(485, y + 8, 'TOTAL', 9, true, [0.28, 0.33, 0.41]);

  y -= 22;
  const items = Array.isArray(proforma.items) && proforma.items.length > 0
    ? proforma.items
    : [{ item: proforma.quotationNo ? `Against Quotation ${proforma.quotationNo}` : 'Supply of Goods / Services', qty: 1, rate: proforma.amount || 0, gst: 0, total: proforma.amount || 0 }];

  items.slice(0, 14).forEach((it, idx) => {
    const qty = parseInt(it.qty, 10) || 1;
    const rate = parseFloat(it.rate) || 0;
    const gst = parseFloat(it.gst) || 0;
    const rowTotal = it.total !== undefined ? parseFloat(it.total) : qty * rate * (1 + gst / 100);

    drawText(48, y + 5, String(idx + 1), 9, false);
    drawText(72, y + 5, String(it.item || 'Item').slice(0, 42), 9, true);
    drawText(318, y + 5, String(qty), 9, false);
    drawText(365, y + 5, formatInr(rate), 9, false);
    drawText(440, y + 5, `${gst}%`, 9, false);
    drawText(485, y + 5, formatInr(rowTotal), 9, true);
    drawLine(40, y - 4, 555, y - 4);
    y -= 24;
  });

  // Financial Summary Box
  y -= 16;
  drawRect(310, y - 76, 245, 92, [0.97, 0.96, 1], [0.85, 0.78, 0.99]);
  drawText(324, y - 4, 'Grand Total (Incl. GST):', 10, true, [0.36, 0.13, 0.66]);
  drawText(455, y - 4, formatInr(proforma.amount), 10, true, [0.36, 0.13, 0.66]);

  drawText(324, y - 24, 'Advance Required:', 9, false, [0.28, 0.33, 0.41]);
  drawText(455, y - 24, formatInr(proforma.advanceRequired), 9, true, [0.28, 0.33, 0.41]);

  drawText(324, y - 42, 'Advance Received:', 9, false, [0.02, 0.59, 0.41]);
  drawText(455, y - 42, formatInr(proforma.advanceReceived), 9, true, [0.02, 0.59, 0.41]);

  drawLine(322, y - 52, 543, y - 52, [0.76, 0.7, 0.96]);
  drawText(324, y - 66, 'Balance Payable:', 10, true, [0.06, 0.09, 0.16]);
  drawText(455, y - 66, formatInr(proforma.balancePayable), 10, true, [0.72, 0.11, 0.11]);

  // Terms & Conditions
  let termsY = y - 10;
  drawText(40, termsY, 'PAYMENT & DELIVERY TERMS:', 9, true, [0.28, 0.33, 0.41]);
  termsY -= 16;
  for (const line of wrapText(`Payment: ${proforma.paymentTerms || '30% Advance, 70% against Delivery'}`, 44)) {
    drawText(40, termsY, line, 9, false, [0.39, 0.45, 0.55]);
    termsY -= 14;
  }
  for (const line of wrapText(`Delivery: ${proforma.deliveryTerms || 'Ex-Works'}`, 44)) {
    drawText(40, termsY, line, 9, false, [0.39, 0.45, 0.55]);
    termsY -= 14;
  }

  // Footer
  drawLine(40, 62, 555, 62);
  drawText(40, 44, `Generated electronically by ${companyName} via AZZUNIQUE CRM.`, 8, false, [0.58, 0.64, 0.72]);
  drawText(420, 44, 'Authorized Signatory', 9, true, [0.28, 0.33, 0.41]);

  return finalizePdfDocument(ops);
}

function finalizePdfDocument(ops) {
  const contentStream = ops.join('\n');
  const objects = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  objects.push('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');
  objects.push(`6 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

export function buildSalesInvoicePdfBuffer(invoice, company = {}) {
  const ops = [];
  const companyName = typeof company === 'string'
    ? company
    : (company?.organizationName || company?.name || 'AZZUNIQUE CRM & ERP');
  const companyAddress = typeof company === 'object' && company?.address
    ? company.address
    : 'Corporate Headquarters - Industrial Area - Tech Park';
  const companyGstin = typeof company === 'object' && company?.gstin
    ? company.gstin
    : '07AABCU9603R1ZM';

  const drawText = (x, y, text, size = 10, bold = false, rgb = [0.06, 0.09, 0.16]) => {
    const font = bold ? '/F2' : '/F1';
    ops.push(
      `BT ${font} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x} ${y} Tm (${escapePdfText(text)}) Tj ET`
    );
  };

  const drawRect = (x, y, w, h, fillRgb = null, strokeRgb = null) => {
    if (fillRgb && strokeRgb) {
      ops.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG ${x} ${y} ${w} ${h} re B`);
    } else if (fillRgb) {
      ops.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg ${x} ${y} ${w} ${h} re f`);
    } else if (strokeRgb) {
      ops.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG ${x} ${y} ${w} ${h} re S`);
    }
  };

  const drawLine = (x1, y1, x2, y2, strokeRgb = [0.85, 0.88, 0.92]) => {
    ops.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG 0.8 w ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  // Header Banner
  drawRect(0, 742, 595, 100, [0.49, 0.13, 0.99]);
  drawText(40, 804, companyName.toUpperCase(), 17, true, [1, 1, 1]);
  drawText(40, 786, String(companyAddress).slice(0, 62), 8.5, false, [0.92, 0.88, 1]);
  drawText(40, 770, `GSTIN: ${companyGstin}`, 9, true, [1, 1, 1]);

  drawText(410, 804, 'TAX INVOICE / BILL', 12, true, [0.92, 0.88, 1]);
  drawText(410, 785, invoice.invoiceNo || 'INV-DRAFT', 13, true, [1, 1, 1]);
  const invDate = invoice.invoiceDate
    ? new Date(invoice.invoiceDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  drawText(410, 768, `Date: ${invDate}`, 9, false, [0.92, 0.88, 1]);
  if (invoice.salesOrder?.orderNo) {
    drawText(410, 754, `SO Ref: ${invoice.salesOrder.orderNo}`, 8.5, true, [1, 1, 1]);
  }

  // Billed To & Dispatch/Payment Box
  drawRect(40, 628, 515, 96, [0.97, 0.98, 0.99], [0.88, 0.91, 0.94]);
  drawText(55, 706, 'BILLED TO:', 8.5, true, [0.39, 0.45, 0.55]);
  drawText(55, 690, invoice.customerName || 'Valued Client', 12, true, [0.06, 0.09, 0.16]);
  let leftY = 674;
  if (invoice.customer?.contactPerson) {
    drawText(55, leftY, `Attn: ${invoice.customer.contactPerson}`, 8.5, false, [0.28, 0.33, 0.41]);
    leftY -= 13;
  }
  if (invoice.customer?.phone) {
    drawText(55, leftY, `Phone: ${invoice.customer.phone}`, 8.5, false, [0.39, 0.45, 0.55]);
    leftY -= 13;
  }
  if (invoice.customer?.email) {
    drawText(55, leftY, `Email: ${invoice.customer.email}`, 8.5, false, [0.39, 0.45, 0.55]);
    leftY -= 13;
  }
  drawText(55, 636, `GSTIN: ${invoice.customerGstin || invoice.customer?.gstin || 'Unregistered / Consumer'}`, 8.5, true, [0.06, 0.09, 0.16]);

  const dueDateStr = invoice.dueDate
    ? new Date(invoice.dueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'Immediate on Receipt';
  const paymentMode = invoice.metadata?.paymentMode || 'Bank Transfer';
  const status = invoice.status || 'UNPAID';

  drawText(335, 706, 'DISPATCH & PAYMENT DETAILS:', 8.5, true, [0.39, 0.45, 0.55]);
  drawText(335, 688, 'Place of Supply: India (Delhi NCR)', 9, false, [0.06, 0.09, 0.16]);
  drawText(335, 672, `Due Date: ${dueDateStr}`, 9, false, [0.06, 0.09, 0.16]);
  drawText(335, 656, `Payment Mode: ${paymentMode}`, 9, true, [0.49, 0.13, 0.99]);
  drawText(335, 640, `Payment Status: ${status}`, 9, true, status === 'PAID' ? [0.08, 0.5, 0.24] : [0.72, 0.11, 0.11]);

  // Line Items Table Header
  let y = 592;
  drawRect(40, y, 515, 24, [0.94, 0.95, 0.97], [0.85, 0.88, 0.92]);
  drawText(48, y + 8, '#', 8.5, true, [0.28, 0.33, 0.41]);
  drawText(68, y + 8, 'ITEM DESCRIPTION', 8.5, true, [0.28, 0.33, 0.41]);
  drawText(265, y + 8, 'QTY', 8.5, true, [0.28, 0.33, 0.41]);
  drawText(305, y + 8, 'UNIT RATE', 8.5, true, [0.28, 0.33, 0.41]);
  drawText(382, y + 8, 'GST %', 8.5, true, [0.28, 0.33, 0.41]);
  drawText(425, y + 8, 'TAX AMT', 8.5, true, [0.28, 0.33, 0.41]);
  drawText(490, y + 8, 'TOTAL', 8.5, true, [0.28, 0.33, 0.41]);

  y -= 22;
  const totalAmount = parseFloat(invoice.totalAmount) || 0;
  const paidAmount = parseFloat(invoice.paidAmount) || 0;
  const outstandingAmount = Math.max(0, totalAmount - paidAmount);
  const taxableAmount = parseFloat(invoice.taxableAmount) || (totalAmount / 1.18);
  const cgstAmount = parseFloat(invoice.cgstAmount) || ((totalAmount - taxableAmount) / 2);
  const sgstAmount = parseFloat(invoice.sgstAmount) || ((totalAmount - taxableAmount) / 2);

  const items = Array.isArray(invoice.items) && invoice.items.length > 0
    ? invoice.items
    : [{
        description: 'Commercial Order & Product Fulfillment',
        quantity: 1,
        unitPrice: taxableAmount,
        taxRate: 18,
        cgstAmount,
        sgstAmount,
        igstAmount: 0,
        totalAmount,
      }];

  items.slice(0, 12).forEach((it, idx) => {
    const qty = parseFloat(it.quantity) || 1;
    const rate = parseFloat(it.unitPrice) || 0;
    const taxAmt = (parseFloat(it.cgstAmount) || 0) + (parseFloat(it.sgstAmount) || 0) + (parseFloat(it.igstAmount) || 0);
    const lineTotal = parseFloat(it.totalAmount) || (qty * rate + taxAmt);

    drawText(48, y + 5, String(idx + 1), 8.5, false);
    drawText(68, y + 5, String(it.description || it.sku || 'Item').slice(0, 34), 8.5, true);
    drawText(268, y + 5, String(qty), 8.5, false);
    drawText(305, y + 5, formatInr(rate), 8.5, false);
    drawText(386, y + 5, `${it.taxRate ?? 18}%`, 8.5, false);
    drawText(425, y + 5, formatInr(taxAmt), 8.5, false);
    drawText(490, y + 5, formatInr(lineTotal), 8.5, true);
    drawLine(40, y - 4, 555, y - 4);
    y -= 23;
  });

  // Payment Summary (Left) & Totals Box (Right)
  y -= 18;
  drawRect(40, y - 76, 250, 92, [0.97, 0.98, 0.99], [0.88, 0.91, 0.94]);
  drawText(52, y - 4, 'PAYMENT SUMMARY:', 8.5, true, [0.28, 0.33, 0.41]);
  drawText(52, y - 22, `Status: ${status}`, 9, true, status === 'PAID' ? [0.08, 0.5, 0.24] : [0.72, 0.11, 0.11]);
  drawText(52, y - 38, `Method: ${paymentMode}`, 9, false, [0.06, 0.09, 0.16]);
  drawText(52, y - 54, `Paid Amount: ${formatInr(paidAmount)}`, 9, true, [0.08, 0.5, 0.24]);
  drawText(52, y - 70, `Balance Due: ${formatInr(outstandingAmount)}`, 9, true, outstandingAmount > 0 ? [0.72, 0.11, 0.11] : [0.08, 0.5, 0.24]);

  drawRect(310, y - 76, 245, 92, [0.97, 0.96, 1], [0.85, 0.78, 0.99]);
  drawText(324, y - 4, 'Taxable Subtotal:', 9, false, [0.28, 0.33, 0.41]);
  drawText(455, y - 4, formatInr(taxableAmount), 9, true, [0.06, 0.09, 0.16]);

  drawText(324, y - 22, 'CGST (9%):', 9, false, [0.28, 0.33, 0.41]);
  drawText(455, y - 22, formatInr(cgstAmount), 9, true, [0.06, 0.09, 0.16]);

  drawText(324, y - 40, 'SGST (9%):', 9, false, [0.28, 0.33, 0.41]);
  drawText(455, y - 40, formatInr(sgstAmount), 9, true, [0.06, 0.09, 0.16]);

  drawLine(322, y - 50, 543, y - 50, [0.76, 0.7, 0.96]);
  drawText(324, y - 66, 'TOTAL INVOICE VALUE:', 9.5, true, [0.36, 0.13, 0.66]);
  drawText(455, y - 66, formatInr(totalAmount), 10, true, [0.36, 0.13, 0.66]);

  // Terms & Conditions
  let termsY = y - 102;
  drawText(40, termsY, 'TERMS & CONDITIONS:', 8.5, true, [0.28, 0.33, 0.41]);
  drawText(40, termsY - 14, '1. Payment due within specified credit period.', 8, false, [0.39, 0.45, 0.55]);
  drawText(40, termsY - 27, '2. Standard warranty and return policies apply as per agreement.', 8, false, [0.39, 0.45, 0.55]);
  drawText(40, termsY - 40, '3. This is a computer-generated tax invoice.', 8, false, [0.39, 0.45, 0.55]);

  // Footer
  drawLine(40, 62, 555, 62);
  drawText(40, 44, `Generated electronically by ${companyName} via AZZUNIQUE CRM.`, 8, false, [0.58, 0.64, 0.72]);
  drawText(420, 44, 'Authorized Signatory', 9, true, [0.28, 0.33, 0.41]);

  return finalizePdfDocument(ops);
}
