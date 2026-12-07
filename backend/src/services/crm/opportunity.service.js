import prisma from '../../config/prisma.js';
import { sendWhatsAppMessage, formatOpportunityWhatsAppMessage } from '../whatsapp.service.js';
import { auditService } from '../audit.service.js';
import { applyWorkflowUpdates, filterRecordsForEmployee } from '../../utils/crm-workflow.js';

function coreError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

const VALID_STAGES = ['DISCOVERY', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];

export const opportunityService = {
  async listOpportunities(companyId, options = {}, currentUser = {}) {
    const { search, stage, limit, offset } = options;
    const where = { companyId };
    if (currentUser?.role === 'EMPLOYEE') {
      where.finalSubmitted = false;
    }
    if (stage && stage !== 'ALL' && VALID_STAGES.includes(stage)) {
      where.stage = stage;
    }
    if (search && search.trim()) {
      where.OR = [
        { title: { contains: search.trim() } },
        { companyName: { contains: search.trim() } },
      ];
    }

    const queryOptions = {
      where,
      orderBy: { createdAt: 'desc' },
    };

    if (limit && Number(limit) > 0) {
      queryOptions.take = Math.min(Number(limit), 200);
      if (offset && Number(offset) >= 0) {
        queryOptions.skip = Number(offset);
      }
    }

    const rows = await prisma.crmOpportunity.findMany(queryOptions);
    return filterRecordsForEmployee(rows, currentUser);
  },

  async createOpportunity(companyId, data) {
    if (!data.title?.trim()) {
      throw coreError('Opportunity title is required.');
    }
    const cleanCompany = data.companyName?.trim() || 'General Opportunity';
    const existingOpp = await prisma.crmOpportunity.findFirst({
      where: {
        companyId,
        companyName: cleanCompany,
        stage: { not: 'LOST' },
      },
    });
    if (existingOpp) {
      throw coreError(`A deal opportunity already exists for "${cleanCompany}" in the pipeline.`, 400);
    }

    const val = data.value !== undefined && data.value !== null && String(data.value).trim() !== ''
      ? parseFloat(String(data.value).replace(/[^0-9.]/g, ''))
      : null;

    const requestedStage = data.stage?.trim().toUpperCase() || 'DISCOVERY';
    const stage = VALID_STAGES.includes(requestedStage) ? requestedStage : 'DISCOVERY';

    return prisma.crmOpportunity.create({
      data: {
        companyId,
        title: data.title.trim(),
        companyName: cleanCompany,
        stage,
        value: val !== null && !isNaN(val) ? val : null,
        requirements: data.requirements ? data.requirements.trim() : null,
        expectedCloseDate: data.expectedCloseDate ? new Date(data.expectedCloseDate) : null,
        probability: data.probability?.trim() || (stage === 'WON' ? '100%' : stage === 'LOST' ? '0%' : '50%'),
        assignedTo: data.assignedTo?.trim() || null,
      },
    });
  },

  async updateOpportunity(companyId, opportunityId, data, currentUser = {}) {
    const existing = await prisma.crmOpportunity.findFirst({
      where: { id: opportunityId, companyId },
    });
    if (!existing) throw coreError('Opportunity not found.', 404);

    if (existing.stage === 'WON' || existing.stage === 'LOST') {
      throw coreError(`This deal is already closed as ${existing.stage} and is read-only.`, 400);
    }

    const { updateFields: workflowUpdates } = applyWorkflowUpdates(existing, data, currentUser, 'opportunity');

    const updateData = { ...workflowUpdates };
    if (data.assignedTo !== undefined) {
      updateData.assignedTo = data.assignedTo ? String(data.assignedTo).trim() : null;
    }
    if (data.stage) {
      const targetStage = data.stage.trim().toUpperCase();
      if (!VALID_STAGES.includes(targetStage)) {
        throw coreError(`Invalid stage "${data.stage}". Valid stages: ${VALID_STAGES.join(', ')}`);
      }
      updateData.stage = targetStage;
      if (targetStage === 'WON' && !data.probability) updateData.probability = '100%';
      if (targetStage === 'LOST' && !data.probability) updateData.probability = '0%';
    }
    if (data.title) updateData.title = data.title.trim();
    if (data.requirements !== undefined) {
      updateData.requirements = data.requirements ? String(data.requirements).trim() : null;
    }
    if (data.probability) updateData.probability = data.probability.trim();
    if (data.expectedCloseDate) {
      updateData.expectedCloseDate = new Date(data.expectedCloseDate);
    }
    if (data.value !== undefined) {
      const val = parseFloat(String(data.value).replace(/[^0-9.]/g, ''));
      updateData.value = !isNaN(val) ? val : null;
    }

    return prisma.crmOpportunity.update({
      where: { id: opportunityId },
      data: updateData,
    });
  },

  async removeOpportunity(companyId, opportunityId) {
    const existing = await prisma.crmOpportunity.findFirst({
      where: { id: opportunityId, companyId },
    });
    if (!existing) throw coreError('Opportunity not found.', 404);
    await prisma.crmOpportunity.delete({ where: { id: opportunityId } });
    return true;
  },

  async sendOpportunityWhatsApp(companyId, opportunityId, data = {}, currentUser = {}) {
    const existing = await prisma.crmOpportunity.findFirst({
      where: { id: opportunityId, companyId },
      include: { clientAdmin: { select: { organizationName: true } } },
    });
    if (!existing) throw coreError('Opportunity not found.', 404);

    if (existing.stage === 'WON' || existing.stage === 'LOST') {
      throw coreError(`This deal is already closed as ${existing.stage}.`, 400);
    }

    let targetPhone = data.phone?.trim() || null;
    if (!targetPhone && existing.companyName) {
      const cust = await prisma.crmCustomer.findFirst({
        where: { companyId, companyName: existing.companyName },
        select: { phone: true },
      });
      if (cust?.phone) targetPhone = cust.phone;
    }
    if (!targetPhone && existing.companyName) {
      const contact = await prisma.crmContact.findFirst({
        where: { companyId, companyName: existing.companyName },
        select: { phone: true },
      });
      if (contact?.phone) targetPhone = contact.phone;
    }
    if (!targetPhone && existing.companyName) {
      const lead = await prisma.lead.findFirst({
        where: { companyId, OR: [{ company: existing.companyName }, { name: existing.companyName }] },
        orderBy: { createdAt: 'desc' },
        select: { phone: true },
      });
      if (lead?.phone) targetPhone = lead.phone;
    }

    if (!targetPhone) {
      throw coreError('Customer WhatsApp number is required to send message.', 400);
    }

    const companyName = existing.clientAdmin?.organizationName || 'AZZUNIQUE CRM';
    const opportunityPayload = {
      ...existing,
      title: data.title?.trim() || existing.title,
      stage: data.stage?.trim().toUpperCase() || existing.stage,
      value: data.value !== undefined && data.value !== '' ? data.value : existing.value,
      requirements: data.requirements !== undefined ? data.requirements : existing.requirements,
      expectedCloseDate: data.expectedCloseDate || existing.expectedCloseDate,
    };

    const message = formatOpportunityWhatsAppMessage(opportunityPayload, companyName);
    const whatsappResult = await sendWhatsAppMessage({ to: targetPhone, message });

    if (!whatsappResult.sent) {
      throw coreError(whatsappResult.reason || 'Failed to send WhatsApp message.', 400);
    }

    await auditService.logAction({
      companyId,
      actor: currentUser,
      action: 'SEND_OPPORTUNITY_WHATSAPP',
      entityType: 'CRM_OPPORTUNITY',
      entityId: existing.id,
      afterState: { title: opportunityPayload.title, stage: opportunityPayload.stage, phone: whatsappResult.phone },
      reason: `Sent ${opportunityPayload.stage} WhatsApp message for "${opportunityPayload.title}" to ${whatsappResult.phone}`,
    });

    return { opportunity: existing, whatsapp: whatsappResult };
  },
};

export default opportunityService;
