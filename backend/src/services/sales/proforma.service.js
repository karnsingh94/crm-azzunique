import fs from 'fs';
import path from 'path';
import prisma from '../../config/prisma.js';
import versionService from '../version.service.js';
import approvalService from '../approval.service.js';
import { auditService } from '../audit.service.js';
import { computeFinancialTotals } from './quotation.service.js';
import { buildProformaPdfBuffer } from '../../utils/pdfGenerator.js';
import { sendWhatsAppMessage, formatProformaWhatsAppMessage } from '../whatsapp.service.js';

function coreError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export const proformaService = {
  async listProformas(companyId, options = {}) {
    const { search, status, customerId, limit, offset } = options;
    const where = { companyId };
    if (status && status !== 'ALL') where.status = status;
    if (customerId) where.customerId = String(customerId);
    if (search && search.trim()) {
      where.OR = [
        { invoiceNo: { contains: search.trim() } },
        { customer: { contains: search.trim() } },
        { orderRef: { contains: search.trim() } },
        { quotationNo: { contains: search.trim() } },
      ];
    }

    const queryOptions = {
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        advances: {
          orderBy: { createdAt: 'desc' },
        },
      },
    };

    if (limit && Number(limit) > 0) {
      queryOptions.take = Math.min(Number(limit), 200);
      if (offset && Number(offset) >= 0) {
        queryOptions.skip = Number(offset);
      }
    }

    return prisma.salesProforma.findMany(queryOptions);
  },

  async createProforma(companyId, data, currentUser = {}) {
    const customer = (data.customer || data.customerName)?.trim();
    if (!customer) {
      throw coreError('Customer name is required.');
    }
    const invoiceNo = data.invoiceNo?.trim() || `PI-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const items = Array.isArray(data.items) && data.items.length > 0 ? data.items : null;
    const { totalAmount } = computeFinancialTotals(items, data.amount);

    const advanceRequired = data.advanceRequired !== undefined && data.advanceRequired !== ''
      ? parseFloat(data.advanceRequired)
      : (totalAmount * 0.3); // default 30% advance if not specified

    const advanceReceived = data.advanceReceived !== undefined && data.advanceReceived !== ''
      ? parseFloat(data.advanceReceived)
      : 0;

    const balancePayable = Math.max(0, totalAmount - advanceReceived);

    const createdById = String(currentUser.userId || currentUser.id || 'user');
    const createdByName = currentUser.name || currentUser.organizationName || 'Sales Representative';

    const proforma = await prisma.salesProforma.create({
      data: {
        companyId,
        invoiceNo,
        customerId: data.customerId ? String(data.customerId) : null,
        quotationId: data.quotationId ? String(data.quotationId) : null,
        quotationNo: data.quotationNo ? String(data.quotationNo).trim() : null,
        customer,
        orderRef: data.orderRef?.trim() || null,
        items,
        subtotal: parseFloat(data.subtotal) || totalAmount,
        taxAmount: parseFloat(data.taxAmount) || 0,
        discountAmount: parseFloat(data.discountAmount) || 0,
        amount: totalAmount,
        advanceRequired,
        advanceReceived,
        balancePayable,
        paymentTerms: data.paymentTerms?.trim() || '30% Advance, 70% against BL/Delivery',
        deliveryTerms: data.deliveryTerms?.trim() || 'Ex-Works / FOB Port',
        validityDate: data.validityDate ? new Date(data.validityDate) : null,
        date: data.date ? new Date(data.date) : new Date(),
        status: data.status?.trim() || 'ISSUED',
        versionNumber: 1,
        isLocked: false,
        createdById,
        createdByName,
      },
    });

    // Phase 1 Document Versioning: Initial V1 snapshot
    try {
      await versionService.createInitialVersion({
        companyId,
        entityType: 'SALES_PROFORMA',
        entityId: proforma.id,
        snapshotData: {
          id: proforma.id,
          invoiceNo: proforma.invoiceNo,
          customer: proforma.customer,
          amount: totalAmount,
          advanceRequired,
          items,
          paymentTerms: proforma.paymentTerms,
          deliveryTerms: proforma.deliveryTerms,
        },
        createdById,
        createdByName,
      });
    } catch (err) {
      console.error('Failed to create PI V1 snapshot:', err.message);
    }

    await auditService.logAction({
      companyId,
      actor: currentUser,
      action: 'CREATE_PROFORMA',
      entityType: 'SALES_PROFORMA',
      entityId: proforma.id,
      afterState: { id: proforma.id, invoiceNo: proforma.invoiceNo, amount: totalAmount },
      reason: 'Issued new Proforma Invoice V1',
    });

    return proforma;
  },

  /**
   * Submit Proforma Invoice for approval via Phase 1 Approval Engine
   */
  async submitForApproval(companyId, proformaId, currentUser = {}) {
    const proforma = await prisma.salesProforma.findFirst({
      where: { id: proformaId, companyId },
    });
    if (!proforma) throw coreError('Proforma invoice not found.', 404);

    if (proforma.status === 'APPROVED') {
      throw coreError(`Proforma Invoice #${proforma.invoiceNo} is already approved.`, 400);
    }

    const request = await approvalService.createRequest({
      companyId,
      entityType: 'SALES_PROFORMA',
      entityId: proforma.id,
      title: `Proforma Invoice Approval: ${proforma.invoiceNo} — ₹${proforma.amount}`,
      summary: `Proforma for ${proforma.customer} totaling ₹${proforma.amount} (Required Advance: ₹${proforma.advanceRequired})`,
      amount: Number(proforma.amount),
      totalLevels: 1,
      creatorId: currentUser.userId || currentUser.id || proforma.createdById,
      creatorName: currentUser.name || currentUser.organizationName || proforma.createdByName,
    });

    await prisma.salesProforma.update({
      where: { id: proformaId },
      data: { status: 'PENDING_APPROVAL' },
    });

    return { success: true, approvalRequest: request };
  },

  /**
   * Revise Proforma Invoice: Phase 1 branching workflow preserving previous version history
   */
  async reviseProforma(companyId, proformaId, data, currentUser = {}) {
    const proforma = await prisma.salesProforma.findFirst({
      where: { id: proformaId, companyId },
    });
    if (!proforma) throw coreError('Proforma invoice not found.', 404);

    if (!data.revisionReason?.trim()) {
      throw coreError('A mandatory revision reason must be provided to create a revised Proforma Invoice.', 400);
    }

    const items = Array.isArray(data.items) && data.items.length > 0 ? data.items : proforma.items;
    const { totalAmount } = computeFinancialTotals(items, data.amount || proforma.amount);
    const revisionReason = data.revisionReason.trim();

    const advanceRequired = data.advanceRequired !== undefined && data.advanceRequired !== ''
      ? parseFloat(data.advanceRequired)
      : parseFloat(proforma.advanceRequired);

    const balancePayable = Math.max(0, totalAmount - parseFloat(proforma.advanceReceived));

    const branched = await versionService.branchNewVersion({
      companyId,
      entityType: 'SALES_PROFORMA',
      entityId: proforma.id,
      newSnapshotData: {
        id: proforma.id,
        invoiceNo: proforma.invoiceNo,
        customer: proforma.customer,
        amount: totalAmount,
        advanceRequired,
        items,
        paymentTerms: data.paymentTerms?.trim() || proforma.paymentTerms,
        deliveryTerms: data.deliveryTerms?.trim() || proforma.deliveryTerms,
        revisionReason,
      },
      revisionReason,
      createdById: currentUser.userId || currentUser.id || proforma.createdById,
      createdByName: currentUser.name || currentUser.organizationName || proforma.createdByName,
    });

    const updated = await prisma.salesProforma.update({
      where: { id: proformaId },
      data: {
        amount: totalAmount,
        items,
        advanceRequired,
        balancePayable,
        paymentTerms: data.paymentTerms?.trim() || proforma.paymentTerms,
        deliveryTerms: data.deliveryTerms?.trim() || proforma.deliveryTerms,
        versionNumber: branched.versionNumber,
        status: 'ISSUED',
        isLocked: false,
      },
    });

    await auditService.logAction({
      companyId,
      actor: currentUser,
      action: 'REVISE_PROFORMA',
      entityType: 'SALES_PROFORMA',
      entityId: proforma.id,
      beforeState: { versionNumber: proforma.versionNumber, amount: proforma.amount },
      afterState: { versionNumber: updated.versionNumber, amount: updated.amount, revisionReason },
      reason: `Branched PI revision V${branched.versionNumber}: ${revisionReason}`,
    });

    return updated;
  },

  async updateProformaStatus(companyId, proformaId, status, currentUser = {}) {
    const existing = await prisma.salesProforma.findFirst({
      where: { id: proformaId, companyId },
    });
    if (!existing) throw coreError('Proforma invoice not found.', 404);

    const isLocked = status === 'APPROVED';
    const updated = await prisma.salesProforma.update({
      where: { id: proformaId },
      data: { status, isLocked: isLocked ? true : existing.isLocked },
    });

    if (isLocked) {
      try {
        await versionService.lockVersion(companyId, 'SALES_PROFORMA', proformaId, updated.versionNumber, currentUser);
      } catch (err) {
        console.error('Non-blocking version lock note:', err.message);
      }
    }

    return updated;
  },

  async convertProformaToOrder(companyId, proformaId, currentUser = {}) {
    const proforma = await prisma.salesProforma.findFirst({
      where: { id: proformaId, companyId },
    });
    if (!proforma) throw coreError('Proforma invoice not found.', 404);

    return prisma.$transaction(async (tx) => {
      const orderNo = `SO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const { itemsCount, totalAmount } = computeFinancialTotals(proforma.items, proforma.amount);
      const advanceReceived = parseFloat(proforma.advanceReceived) || 0;
      const balancePayable = Math.max(0, totalAmount - advanceReceived);
      const paymentStatus = advanceReceived >= totalAmount && totalAmount > 0 ? 'PAID' : advanceReceived > 0 ? 'PARTIAL' : 'PENDING';

      const order = await tx.salesOrder.create({
        data: {
          companyId,
          orderNo,
          customerId: proforma.customerId || null,
          proformaId: proforma.id,
          proformaNo: proforma.invoiceNo,
          customer: proforma.customer,
          date: new Date(),
          itemsCount,
          amount: totalAmount,
          advanceReceived,
          balancePayable,
          deliveryTerms: proforma.deliveryTerms || 'Ex-Works / FOB Port',
          items: proforma.items,
          notes: `Converted from Proforma Invoice ${proforma.invoiceNo}`,
          status: 'APPROVED',
          paymentStatus,
          isReleased: true,
          releasedAt: new Date(),
          releasedById: currentUser.userId || currentUser.id || null,
        },
      });

      await tx.salesProforma.update({
        where: { id: proformaId },
        data: { status: 'APPROVED', isLocked: true },
      });

      // Synchronize associated Opportunity to WON
      const opp = await tx.crmOpportunity.findFirst({
        where: {
          companyId,
          companyName: proforma.customer,
          stage: { in: ['DISCOVERY', 'PROPOSAL', 'NEGOTIATION'] },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (opp) {
        await tx.crmOpportunity.update({
          where: { id: opp.id },
          data: { stage: 'WON', probability: '100%' },
        });
      }

      return order;
    });
  },

  async removeProforma(companyId, proformaId) {
    const existing = await prisma.salesProforma.findFirst({
      where: { id: proformaId, companyId },
    });
    if (!existing) throw coreError('Proforma invoice not found.', 404);
    await prisma.salesProforma.delete({ where: { id: proformaId } });
    return true;
  },

  async generateProformaPdf(companyId, proformaId) {
    const proforma = await prisma.salesProforma.findFirst({
      where: { id: proformaId, companyId },
      include: { clientAdmin: { select: { organizationName: true } } },
    });
    if (!proforma) throw coreError('Proforma invoice not found.', 404);

    const companyName = proforma.clientAdmin?.organizationName || 'AZZUNIQUE CRM';
    const buffer = buildProformaPdfBuffer(proforma, companyName);
    const safeNo = String(proforma.invoiceNo || proforma.id).replace(/[^a-zA-Z0-9-_]/g, '_');
    const filename = `${safeNo}.pdf`;

    return { buffer, filename, proforma, companyName };
  },

  async sendProformaWhatsApp(companyId, proformaId, phoneOverride = null, currentUser = {}) {
    const { buffer, filename, proforma, companyName } = await this.generateProformaPdf(companyId, proformaId);

    // Save PDF to public uploads directory so WhatsApp gateway can fetch & attach it
    const uploadDir = path.resolve(process.cwd(), 'uploads', 'proformas');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    const filePath = path.join(uploadDir, filename);
    fs.writeFileSync(filePath, buffer);

    const baseClientUrl = (process.env.CLIENT_URL || 'https://crm.azzunique.in').replace(/\/+$/, '');
    const pdfUrl = `${baseClientUrl}/api/uploads/proformas/${filename}`;

    // Resolve customer phone
    let targetPhone = phoneOverride?.trim() || null;
    if (!targetPhone && proforma.quotationId) {
      const quote = await prisma.salesQuotation.findFirst({
        where: { id: proforma.quotationId, companyId },
        select: { customerPhone: true },
      });
      if (quote?.customerPhone) targetPhone = quote.customerPhone;
    }
    if (!targetPhone && proforma.customerId) {
      const cust = await prisma.crmCustomer.findFirst({
        where: { id: proforma.customerId, companyId },
        select: { phone: true },
      });
      if (cust?.phone) targetPhone = cust.phone;
    }
    if (!targetPhone) {
      const custByName = await prisma.crmCustomer.findFirst({
        where: { companyId, companyName: proforma.customer },
        select: { phone: true },
      });
      if (custByName?.phone) targetPhone = custByName.phone;
    }
    if (!targetPhone) {
      const lead = await prisma.lead.findFirst({
        where: { companyId, OR: [{ company: proforma.customer }, { name: proforma.customer }] },
        orderBy: { createdAt: 'desc' },
        select: { phone: true },
      });
      if (lead?.phone) targetPhone = lead.phone;
    }

    if (!targetPhone) {
      throw coreError('Customer WhatsApp phone number is required to send Proforma Invoice PDF.', 400);
    }

    const message = formatProformaWhatsAppMessage(proforma, companyName, pdfUrl);
    const whatsappResult = await sendWhatsAppMessage({
      to: targetPhone,
      message,
      documentUrl: pdfUrl,
      filename,
    });

    if (!whatsappResult.sent) {
      throw coreError(whatsappResult.reason || 'Failed to send Proforma Invoice PDF on WhatsApp.', 400);
    }

    await auditService.logAction({
      companyId,
      actor: currentUser,
      action: 'SEND_PROFORMA_WHATSAPP',
      entityType: 'SALES_PROFORMA',
      entityId: proforma.id,
      afterState: { invoiceNo: proforma.invoiceNo, phone: whatsappResult.phone, pdfUrl },
      reason: `Sent Proforma Invoice ${proforma.invoiceNo} PDF via WhatsApp to ${whatsappResult.phone}`,
    });

    return { proforma, pdfUrl, whatsapp: whatsappResult };
  },
};

export default proformaService;
