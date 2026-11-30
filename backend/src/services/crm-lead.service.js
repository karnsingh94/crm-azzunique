import prisma from '../config/prisma.js';
import { isUuid } from '../utils/uuid.js';
import { notificationService } from './notification.service.js';
import { auditService } from './audit.service.js';

const LEAD_STATUSES = new Set(['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'WON', 'LOST']);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function leadError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function normalizeValue(value) {
  if (value === undefined) return undefined;
  if (value === null || String(value).trim() === '') return null;

  const normalized = String(value).trim().replace(/[,\s₹$]/g, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw leadError('Deal value must be a valid non-negative amount.', 400);
  }
  return normalized;
}

function normalizeLeadInput(data, { partial = false } = {}) {
  const result = {};
  const fields = [
    'name',
    'company',
    'email',
    'phone',
    'source',
    'status',
    'value',
    'requirements',
    'assignedTo',
    'priority',
    'nextFollowUpDate',
    'followUpRemarks',
  ];

  for (const field of fields) {
    if (data[field] === undefined) continue;
    if (field === 'value') {
      result.value = normalizeValue(data.value);
      continue;
    }
    if (field === 'status') {
      const status = String(data.status).trim().toUpperCase();
      if (!LEAD_STATUSES.has(status)) throw leadError('Choose a valid lead status.', 400);
      result.status = status;
      continue;
    }
    if (field === 'priority') {
      result.priority = String(data.priority || 'MEDIUM').trim().toUpperCase();
      continue;
    }
    if (field === 'nextFollowUpDate') {
      result.nextFollowUpDate = data.nextFollowUpDate ? new Date(data.nextFollowUpDate) : null;
      continue;
    }
    if (data[field] !== null && typeof data[field] !== 'string') {
      throw leadError(`${field} must be text.`, 400);
    }
    const value = typeof data[field] === 'string' ? data[field].trim() : '';
    if (
      field === 'company' ||
      field === 'phone' ||
      field === 'requirements' ||
      field === 'assignedTo' ||
      field === 'followUpRemarks'
    ) {
      result[field] = value || null;
    } else if (field === 'source') {
      result.source = value || 'Manual';
    } else {
      result[field] = value;
    }
  }

  if (!partial || result.name !== undefined) {
    if (!result.name || result.name.length > 150) {
      throw leadError('Lead contact name is required and must be at most 150 characters.', 400);
    }
  }
  if (!partial || result.email !== undefined) {
    if (!result.email || result.email.length > 180 || !EMAIL_PATTERN.test(result.email)) {
      throw leadError('A valid email address is required.', 400);
    }
    result.email = result.email.toLowerCase();
  }
  if (result.company?.length > 180) throw leadError('Organization must be at most 180 characters.', 400);
  if (result.phone) {
    let cleanPhone = result.phone.replace(/[\s\-\(\)]/g, '');
    if (cleanPhone.startsWith('+91')) cleanPhone = cleanPhone.slice(3);
    else if (cleanPhone.startsWith('91') && cleanPhone.length === 12) cleanPhone = cleanPhone.slice(2);
    else if (cleanPhone.startsWith('0') && cleanPhone.length === 11) cleanPhone = cleanPhone.slice(1);

    if (cleanPhone.length > 10) {
      throw leadError('Phone number cannot exceed 10 digits.', 400);
    }
    result.phone = cleanPhone;
  }
  if (result.source !== undefined && result.source.length > 100) {
    throw leadError('Lead source must be at most 100 characters.', 400);
  }

  return result;
}

function formatLead(lead) {
  return {
    id: lead.id,
    name: lead.name,
    company: lead.company || '',
    email: lead.email,
    phone: lead.phone || '',
    source: lead.source,
    externalId: lead.externalId || null,
    value: lead.value?.toString() || '',
    requirements: lead.requirements || '',
    assignedTo: lead.assignedTo || '',
    priority: lead.priority || 'MEDIUM',
    nextFollowUpDate: lead.nextFollowUpDate ? lead.nextFollowUpDate.toISOString().slice(0, 10) : null,
    followUpRemarks: lead.followUpRemarks || '',
    convertedAt: lead.convertedAt ? lead.convertedAt.toISOString() : null,
    convertedById: lead.convertedById || null,
    convertedByName: lead.convertedByName || null,
    convertedCustomerId: lead.convertedCustomerId || null,
    status: lead.status,
    date: lead.createdAt.toISOString().slice(0, 10),
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
  };
}

function parseLeadId(id) {
  if (!isUuid(String(id ?? ''))) throw leadError('Lead ID must be a valid identifier.', 400);
  return String(id).toLowerCase();
}

export const crmLeadService = {
  /**
   * Duplicate lead detection (Phone, Email, Company, GSTIN)
   */
  async checkDuplicates(companyId, { phone, email, companyName, gstin }) {
    const conditions = [];

    if (phone && String(phone).trim()) {
      let cleanPhone = String(phone).replace(/[\s\-\(\)]/g, '');
      if (cleanPhone.startsWith('+91')) cleanPhone = cleanPhone.slice(3);
      else if (cleanPhone.startsWith('91') && cleanPhone.length === 12) cleanPhone = cleanPhone.slice(2);
      else if (cleanPhone.startsWith('0') && cleanPhone.length === 11) cleanPhone = cleanPhone.slice(1);
      if (cleanPhone.length >= 7) {
        conditions.push({ phone: { contains: cleanPhone } });
      }
    }

    if (email && String(email).trim() && EMAIL_PATTERN.test(String(email).trim())) {
      conditions.push({ email: { equals: String(email).trim().toLowerCase() } });
    }

    if (companyName && String(companyName).trim().length >= 3) {
      conditions.push({ company: { contains: String(companyName).trim() } });
    }

    if (conditions.length === 0) {
      return { hasDuplicate: false, matchingLeads: [], matchingCustomers: [] };
    }

    const [matchingLeads, matchingCustomers] = await Promise.all([
      prisma.lead.findMany({
        where: {
          companyId,
          OR: conditions,
        },
        take: 5,
      }),
      prisma.crmCustomer.findMany({
        where: {
          companyId,
          OR: [
            ...(email ? [{ email: { equals: String(email).trim().toLowerCase() } }] : []),
            ...(companyName ? [{ companyName: { contains: String(companyName).trim() } }] : []),
            ...(gstin ? [{ gstin: { equals: String(gstin).trim().toUpperCase() } }] : []),
          ],
        },
        take: 5,
      }),
    ]);

    return {
      hasDuplicate: matchingLeads.length > 0 || matchingCustomers.length > 0,
      matchingLeads: matchingLeads.map(formatLead),
      matchingCustomers,
    };
  },

  async list(companyId) {
    const leads = await prisma.lead.findMany({
      where: { companyId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return leads.map(formatLead);
  },

  async create(companyId, data, currentUser = {}) {
    const leadData = normalizeLeadInput(data);

    // Check Subscription Lead Quota
    const company = await prisma.clientAdmin.findUnique({
      where: { id: companyId },
      include: { subscriptionPlan: true },
    });
    if (company?.subscriptionPlan?.maxLeads) {
      const currentLeadsCount = await prisma.lead.count({ where: { companyId } });
      if (currentLeadsCount >= company.subscriptionPlan.maxLeads) {
        throw leadError(
          `Subscription Quota Reached: Your current plan "${company.subscriptionPlan.name}" allows up to ${company.subscriptionPlan.maxLeads} leads. Contact Super Admin to upgrade your plan.`,
          403
        );
      }
    }

    const lead = await prisma.lead.create({
      data: { ...leadData, companyId },
    });

    // Notify assigned salesperson if assigned
    if (lead.assignedTo) {
      await notificationService.createNotification({
        companyId,
        recipientId: lead.assignedTo,
        category: 'TASK',
        title: `New Lead Assigned: ${lead.name}`,
        message: `${lead.company || lead.name} from ${lead.source} was assigned to you.`,
        entityType: 'LEAD',
        entityId: lead.id,
      });
    }

    // Phase 1 Audit Log
    await auditService.logAction({
      companyId,
      actor: currentUser,
      action: 'CREATE_LEAD',
      entityType: 'LEAD',
      entityId: lead.id,
      afterState: { id: lead.id, name: lead.name, email: lead.email, source: lead.source },
      reason: 'Captured new CRM lead',
    });

    return formatLead(lead);
  },

  async update(companyId, id, data, currentUser = {}) {
    const leadId = parseLeadId(id);
    const leadData = normalizeLeadInput(data, { partial: true });
    if (Object.keys(leadData).length === 0) throw leadError('Provide at least one lead field to update.', 400);

    const existing = await prisma.lead.findFirst({ where: { id: leadId, companyId } });
    if (!existing) throw leadError('Lead not found for this company.', 404);

    if (existing.status === 'WON' || existing.status === 'LOST') {
      throw leadError(`This lead is already finalized as ${existing.status} and cannot be modified.`, 400);
    }

    const lead = await prisma.lead.update({
      where: { id: leadId },
      data: leadData,
    });

    let synchronizedOpportunity = null;
    if (leadData.status === 'WON') {
      const companyLookup = existing.company || existing.name;
      const existingOpp = await prisma.crmOpportunity.findFirst({
        where: {
          companyId,
          companyName: companyLookup,
        },
        orderBy: { createdAt: 'desc' },
      });

      if (existingOpp) {
        synchronizedOpportunity = await prisma.crmOpportunity.update({
          where: { id: existingOpp.id },
          data: {
            stage: 'WON',
            probability: '100%',
            value: existing.value !== null ? existing.value : existingOpp.value,
          },
        });
      } else {
        synchronizedOpportunity = await prisma.crmOpportunity.create({
          data: {
            companyId,
            title: `${companyLookup} - Won Deal`,
            companyName: companyLookup,
            stage: 'WON',
            probability: '100%',
            value: existing.value !== null ? existing.value : 0,
            expectedCloseDate: new Date(),
          },
        });
      }
    }

    // If assignedTo changed, notify the new assignee
    if (leadData.assignedTo && leadData.assignedTo !== existing.assignedTo) {
      await notificationService.createNotification({
        companyId,
        recipientId: leadData.assignedTo,
        category: 'TASK',
        title: `Lead Reassigned: ${lead.name}`,
        message: `Lead ${lead.name} (${lead.company || 'Direct'}) was reassigned to you from ${existing.assignedTo || 'Unassigned'}.`,
        entityType: 'LEAD',
        entityId: lead.id,
      });

      await auditService.logAction({
        companyId,
        actor: currentUser,
        action: 'REASSIGN_LEAD',
        entityType: 'LEAD',
        entityId: lead.id,
        beforeState: { assignedTo: existing.assignedTo },
        afterState: { assignedTo: leadData.assignedTo },
        reason: 'Lead ownership transferred',
      });
    }

    const formatted = formatLead(lead);
    if (synchronizedOpportunity) {
      formatted.opportunity = synchronizedOpportunity;
    }
    return formatted;
  },

  async remove(companyId, id) {
    const leadId = parseLeadId(id);
    const existing = await prisma.lead.findFirst({ where: { id: leadId, companyId } });
    if (!existing) throw leadError('Lead not found for this company.', 404);

    await prisma.$transaction(async (tx) => {
      const candidateNames = new Set(
        [existing.company, existing.name].map((v) => v?.trim()).filter(Boolean)
      );
      const candidateEmails = new Set(
        [existing.email].map((v) => v?.trim()).filter(Boolean)
      );
      const candidatePhones = new Set(
        [existing.phone].map((v) => v?.trim()).filter(Boolean)
      );

      // Find ALL customers linked by convertedCustomerId, companyName, contactPerson, email, or phone
      const customerOrClauses = [];
      if (existing.convertedCustomerId) customerOrClauses.push({ id: existing.convertedCustomerId });
      if (candidateNames.size > 0) {
        customerOrClauses.push({ companyName: { in: Array.from(candidateNames) } });
        customerOrClauses.push({ contactPerson: { in: Array.from(candidateNames) } });
      }
      if (candidateEmails.size > 0) customerOrClauses.push({ email: { in: Array.from(candidateEmails) } });
      if (candidatePhones.size > 0) customerOrClauses.push({ phone: { in: Array.from(candidatePhones) } });

      const matchedCustomers = customerOrClauses.length > 0
        ? await tx.crmCustomer.findMany({ where: { companyId, OR: customerOrClauses } })
        : [];

      const customerIds = matchedCustomers.map((c) => c.id);
      for (const c of matchedCustomers) {
        if (c.companyName?.trim()) candidateNames.add(c.companyName.trim());
        if (c.contactPerson?.trim()) candidateNames.add(c.contactPerson.trim());
        if (c.email?.trim()) candidateEmails.add(c.email.trim());
        if (c.phone?.trim()) candidatePhones.add(c.phone.trim());
      }

      const uniqueNames = Array.from(candidateNames);
      const uniqueEmails = Array.from(candidateEmails);
      const uniquePhones = Array.from(candidatePhones);

      // 1. Delete Sales Invoices & Items first (Customer has onDelete: Restrict on SalesInvoice!)
      if (customerIds.length > 0) {
        const invoices = await tx.salesInvoice.findMany({
          where: { companyId, customerId: { in: customerIds } },
          select: { id: true },
        });
        const invoiceIds = invoices.map((inv) => inv.id);
        if (invoiceIds.length > 0) {
          await tx.salesInvoiceItem.deleteMany({ where: { companyId, invoiceId: { in: invoiceIds } } });
          await tx.salesInvoice.deleteMany({ where: { companyId, id: { in: invoiceIds } } });
        }

        // Delete Customer Advances, Sales Orders, Proformas, and Quotations linked to this lead's customers/names
        await tx.customerAdvance.deleteMany({ where: { companyId, customerId: { in: customerIds } } });
      }

      const salesOrClauses = [];
      if (customerIds.length > 0) salesOrClauses.push({ customerId: { in: customerIds } });
      if (uniqueNames.length > 0) salesOrClauses.push({ customer: { in: uniqueNames } });
      if (salesOrClauses.length > 0) {
        await tx.salesOrder.deleteMany({ where: { companyId, OR: salesOrClauses } });
        await tx.salesProforma.deleteMany({ where: { companyId, OR: salesOrClauses } });
        await tx.salesQuotation.deleteMany({ where: { companyId, OR: salesOrClauses } });
      }

      // 2. Delete ALL linked Contacts (by customerId, companyName, name, email, or phone)
      const contactOrClauses = [];
      if (customerIds.length > 0) contactOrClauses.push({ customerId: { in: customerIds } });
      if (uniqueNames.length > 0) {
        contactOrClauses.push({ companyName: { in: uniqueNames } });
        contactOrClauses.push({ name: { in: uniqueNames } });
      }
      if (uniqueEmails.length > 0) contactOrClauses.push({ email: { in: uniqueEmails } });
      if (uniquePhones.length > 0) contactOrClauses.push({ phone: { in: uniquePhones } });
      if (contactOrClauses.length > 0) {
        await tx.crmContact.deleteMany({ where: { companyId, OR: contactOrClauses } });
      }

      // 3. Delete ALL linked Communications
      const commOrClauses = [{ leadId }];
      if (customerIds.length > 0) commOrClauses.push({ customerId: { in: customerIds } });
      await tx.crmCommunication.deleteMany({ where: { companyId, OR: commOrClauses } });

      // 4. Delete ALL linked Opportunities
      if (uniqueNames.length > 0) {
        await tx.crmOpportunity.deleteMany({
          where: {
            companyId,
            OR: [
              { companyName: { in: uniqueNames } },
              ...uniqueNames.map((n) => ({ title: { startsWith: `${n} - ` } })),
            ],
          },
        });
      }

      // 5. Delete Work Items & Notifications linked to this lead/customers
      const entityIds = [leadId, ...customerIds];
      await tx.serviceWorkItem.deleteMany({ where: { companyId, entityId: { in: entityIds } } });
      await tx.notification.deleteMany({ where: { companyId, entityId: { in: entityIds } } });

      // 6. Delete ALL matched Customers
      if (customerIds.length > 0) {
        await tx.crmCustomer.deleteMany({ where: { id: { in: customerIds }, companyId } });
      }

      // 7. Finally delete the Lead itself
      await tx.lead.deleteMany({ where: { id: leadId, companyId } });
    });
  },

  async convert(companyId, id, data, currentUser = {}) {
    const leadId = parseLeadId(id);
    const existing = await prisma.lead.findFirst({ where: { id: leadId, companyId } });
    if (!existing) throw leadError('Lead not found for this company.', 404);

    if (existing.status === 'WON' || existing.status === 'LOST') {
      throw leadError(`This lead is already finalized as ${existing.status} and cannot be modified.`, 400);
    }

    const markAsWon = Boolean(data?.markAsWon);
    if (!markAsWon && existing.convertedCustomerId) {
      throw leadError('This lead has already been converted to Customer & Pipeline.', 400);
    }

    const convertingUserId = String(currentUser.userId || currentUser.id || 'system');
    const convertingUserName = currentUser.name || currentUser.organizationName || 'Sales Representative';

    let customer;
    if (data?.existingCustomerId) {
      customer = await prisma.crmCustomer.findFirst({
        where: { id: String(data.existingCustomerId), companyId },
      });
      if (!customer) throw leadError('Selected customer not found.', 404);
    } else if (existing.convertedCustomerId) {
      customer = await prisma.crmCustomer.findFirst({
        where: { id: existing.convertedCustomerId, companyId },
      });
    }

    if (!customer) {
      const companyName = String(data.companyName || existing.company || existing.name || '').trim();
      if (!companyName) throw leadError('Company / Account name is required to convert lead to customer.', 400);

      const contactPerson = data.contactPerson !== undefined ? String(data.contactPerson).trim() : existing.name;
      const email = data.email !== undefined ? String(data.email).trim() : existing.email;
      const phone = data.phone !== undefined ? String(data.phone).trim() : (existing.phone || null);
      const gstin = data.gstin ? String(data.gstin).trim().toUpperCase() : null;
      const industry = data.industry ? String(data.industry).trim() : 'Technology & IT';
      const requirements = data.requirements !== undefined ? String(data.requirements).trim() : (existing.requirements || null);
      const assignedTo = data.assignedTo !== undefined ? String(data.assignedTo).trim() : (existing.assignedTo || null);
      const customerCode = data.customerCode?.trim() || `CUST-${Math.floor(1000 + Math.random() * 9000)}`;

      // Check for an existing Customer before creating a duplicate
      const existingCust = await prisma.crmCustomer.findFirst({
        where: {
          companyId,
          OR: [
            { companyName },
            ...(email ? [{ email }] : []),
            ...(phone ? [{ phone }] : []),
          ],
        },
      });

      if (existingCust) {
        customer = existingCust;
      } else {
        // 1. Create Customer
        customer = await prisma.crmCustomer.create({
          data: {
            companyId,
            companyName,
            customerCode,
            contactPerson: contactPerson || null,
            email: email || '',
            phone: phone || null,
            gstin: gstin || null,
            industry: industry || 'Technology & IT',
            requirements: requirements || null,
            assignedTo: assignedTo || null,
            status: 'ACTIVE',
          },
        });
      }

      // 2. Ensure primary contact exists (avoid duplicates)
      if (contactPerson) {
        const existingContact = await prisma.crmContact.findFirst({
          where: {
            companyId,
            OR: [
              { customerId: customer.id },
              ...(email ? [{ email }] : []),
              ...(phone ? [{ phone }] : []),
            ],
          },
        });
        if (!existingContact) {
          await prisma.crmContact.create({
            data: {
              companyId,
              customerId: customer.id,
              name: contactPerson,
              companyName: customer.companyName,
              role: 'Primary Contact',
              designation: 'Key Stakeholder',
              email: email || null,
              phone: phone || null,
              isPrimary: true,
              isDecisionMaker: true,
              communicationPreference: 'EMAIL',
            },
          });
        }
      }
    }
    const targetLeadStatus = markAsWon ? 'WON' : 'QUALIFIED';
    const targetOppStage = markAsWon ? 'WON' : 'DISCOVERY';
    const targetOppProb = markAsWon ? '100%' : '25%';

    // 3. Update lead status and record conversion audit data
    const updatedLead = await prisma.lead.update({
      where: { id: leadId },
      data: {
        status: targetLeadStatus,
        convertedAt: new Date(),
        convertedById: convertingUserId,
        convertedByName: convertingUserName,
        convertedCustomerId: customer.id,
      },
    });

    // 4. Log initial communication record preserving qualification and conversion note
    await prisma.crmCommunication.create({
      data: {
        companyId,
        customerId: customer.id,
        leadId: updatedLead.id,
        communicationType: 'OTHER',
        subject: `Lead Converted: ${existing.name}`,
        notes: `Converted from Lead #${existing.id} (Source: ${existing.source}) by ${convertingUserName}. ${existing.requirements ? `Requirements: ${existing.requirements}` : ''}`,
        outcome: targetLeadStatus,
        employeeId: convertingUserId,
        employeeName: convertingUserName,
      },
    });

    // 5. Synchronize or create Opportunity Deal
    let opportunity = null;
    if (data.opportunityId) {
      opportunity = await prisma.crmOpportunity.update({
        where: { id: String(data.opportunityId) },
        data: {
          companyName: customer.companyName,
          stage: targetOppStage,
          probability: targetOppProb,
          value: existing.value !== null ? existing.value : undefined,
        },
      });
    } else {
      const existingOpp = await prisma.crmOpportunity.findFirst({
        where: {
          companyId,
          OR: [
            { companyName: customer.companyName },
            { companyName: existing.company || existing.name },
          ],
        },
        orderBy: { createdAt: 'desc' },
      });

      if (existingOpp) {
        opportunity = await prisma.crmOpportunity.update({
          where: { id: existingOpp.id },
          data: {
            companyName: customer.companyName,
            stage: markAsWon ? 'WON' : existingOpp.stage,
            probability: markAsWon ? '100%' : existingOpp.probability,
            value: existing.value !== null ? existing.value : existingOpp.value,
          },
        });
      } else {
        opportunity = await prisma.crmOpportunity.create({
          data: {
            companyId,
            title: `${customer.companyName || existing.name} - ${markAsWon ? 'Won Deal' : 'Deal Opportunity'}`,
            companyName: customer.companyName,
            stage: targetOppStage,
            probability: targetOppProb,
            requirements: existing.requirements || null,
            value: existing.value !== null ? existing.value : 0,
            expectedCloseDate: new Date(),
          },
        });
      }
    }

    // 6. Phase 1 Audit Log
    await auditService.logAction({
      companyId,
      actor: currentUser,
      action: 'CONVERT_LEAD',
      entityType: 'LEAD',
      entityId: updatedLead.id,
      afterState: { leadId: updatedLead.id, customerId: customer.id, status: 'WON' },
      reason: `Converted lead into customer ${customer.companyName} and marked Deal as WON`,
    });

    return {
      lead: formatLead(updatedLead),
      customer: {
        id: customer.id,
        companyName: customer.companyName,
        customerCode: customer.customerCode || '',
        contactPerson: customer.contactPerson || '',
        email: customer.email || '',
        phone: customer.phone || '',
        gstin: customer.gstin || '',
        industry: customer.industry || 'Technology & IT',
        requirements: customer.requirements || '',
        assignedTo: customer.assignedTo || '',
        status: customer.status,
        date: customer.createdAt.toISOString().slice(0, 10),
      },
      opportunity,
    };
  },

  /**
   * Get list of sales executives / employees available for assignment
   * Filtered by caller role:
   * - Company Admin: all employees in company + admin
   * - Department Head: employees in their department/service + head
   * - Team Leader: employees in their team + leader
   */
  async getSalesExecutives(companyId, actor = {}) {
    const cid = String(companyId);
    const company = await prisma.clientAdmin.findUnique({
      where: { id: cid },
      select: { id: true, name: true, email: true, organizationName: true },
    });
    if (!company) throw leadError('Company not found.', 404);

    const list = [];

    // Add company admin option if admin or super admin
    if (actor?.role === 'COMPANY_ADMIN' || actor?.role === 'SUPER_ADMIN') {
      list.push({
        id: company.id,
        name: company.name || 'Company Admin',
        email: company.email,
        role: 'COMPANY_ADMIN',
        roleLabel: 'Company Admin',
        designation: 'Owner / Administrator',
      });
    }

    const where = { companyId: cid, status: 'ACTIVE' };

    if (actor?.role === 'DEPARTMENT_HEAD' || actor?.role === 'SERVICE_HEAD') {
      const employeeId = String(actor?.userId || '');
      const head = await prisma.companyEmployee.findFirst({
        where: { id: employeeId, companyId: cid, status: 'ACTIVE' },
        include: { department: true, team: true },
      });
      if (head) {
        list.push({
          id: head.id,
          name: head.name,
          email: head.email,
          role: head.accessRole || 'DEPARTMENT_HEAD',
          roleLabel: 'Department Head',
          designation: head.role || 'Department Head',
        });
        const serviceId = head?.department?.serviceId || head?.team?.serviceId;
        if (serviceId) {
          where.OR = [
            { department: { serviceId } },
            { team: { serviceId } },
          ];
        }
      }
    } else if (actor?.role === 'TEAM_LEADER') {
      const employeeId = String(actor?.userId || '');
      const leader = await prisma.companyEmployee.findUnique({ where: { id: employeeId } });
      const team = await prisma.companyServiceTeam.findFirst({
        where: { companyId: cid, headEmployeeId: employeeId },
        select: { id: true },
      });
      if (leader) {
        list.push({
          id: leader.id,
          name: leader.name,
          email: leader.email,
          role: leader.accessRole || 'TEAM_LEADER',
          roleLabel: 'Team Leader',
          designation: leader.role || 'Team Leader',
        });
      }
      if (team) {
        where.teamId = team.id;
      }
    }

    const employees = await prisma.companyEmployee.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        accessRole: true,
        phone: true,
        department: { select: { name: true } },
        team: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });

    for (const emp of employees) {
      if (!list.some((item) => item.id === emp.id || item.email.toLowerCase() === emp.email.toLowerCase())) {
        list.push({
          id: emp.id,
          name: emp.name,
          email: emp.email,
          role: emp.accessRole,
          roleLabel: emp.accessRole === 'DEPARTMENT_HEAD' ? 'Department Head' : emp.accessRole === 'TEAM_LEADER' ? 'Team Leader' : 'Sales Executive',
          designation: emp.role || emp.team?.name || emp.department?.name || 'Sales Representative',
        });
      }
    }

    return list;
  },

  /**
   * Bulk import leads
   */
  async bulkImport(companyId, rawLeads = [], currentUser = {}) {
    if (!Array.isArray(rawLeads) || rawLeads.length === 0) {
      throw leadError('Provide a non-empty array of leads to import.', 400);
    }

    const cid = String(companyId);
    const company = await prisma.clientAdmin.findUnique({
      where: { id: cid },
      include: { subscriptionPlan: true },
    });
    if (!company) throw leadError('Company not found.', 404);

    const validLeads = [];
    const errors = [];

    // Check Subscription Lead Quota
    const currentLeadsCount = await prisma.lead.count({ where: { companyId: cid } });
    const maxLeads = company?.subscriptionPlan?.maxLeads;

    for (let i = 0; i < rawLeads.length; i++) {
      const raw = rawLeads[i];
      try {
        const normalized = normalizeLeadInput({
          name: raw.name || raw['Contact Full Name'] || raw['contact_name'] || raw['Name'],
          company: raw.company || raw['Company / Organization'] || raw['organization'] || raw['Company'],
          email: raw.email || raw['Email Address'] || raw['email_address'] || raw['Email'],
          phone: raw.phone || raw['Phone Number'] || raw['phone_number'] || raw['Phone'] || raw['Mobile'],
          value: raw.value || raw['Estimated Deal Value'] || raw['deal_value'] || raw['Value'],
          source: raw.source || raw['Lead Source'] || raw['source'] || 'Bulk Import',
          requirements: raw.requirements || raw['Customer Requirement'] || raw['Requirements'] || raw['Notes'],
          assignedTo: raw.assignedTo || raw['Assigned Sales Executive'] || raw['handled_by'] || raw['Executive'],
          status: raw.status || raw['Status'] || 'NEW',
          priority: raw.priority || 'MEDIUM',
        });

        if (maxLeads && (currentLeadsCount + validLeads.length + 1) > maxLeads) {
          errors.push({
            row: i + 1,
            name: raw.name || `Row ${i + 1}`,
            error: `Plan limit of ${maxLeads} leads reached. Upgrade plan to import more.`,
          });
          break;
        }

        validLeads.push({
          ...normalized,
          companyId: cid,
        });
      } catch (err) {
        errors.push({
          row: i + 1,
          name: raw.name || raw['Contact Full Name'] || `Row ${i + 1}`,
          error: err.message,
        });
      }
    }

    if (validLeads.length === 0) {
      throw leadError(`No valid leads found to import. ${errors.length} rows had errors: ${errors.map(e => `Row ${e.row}: ${e.error}`).join('; ')}`, 400);
    }

    // Insert valid leads
    const createdLeads = [];
    for (const leadData of validLeads) {
      const lead = await prisma.lead.create({
        data: leadData,
      });
      createdLeads.push(lead);
    }

    // Audit Log
    await auditService.logAction({
      companyId: cid,
      actor: currentUser,
      action: 'BULK_IMPORT_LEADS',
      entityType: 'LEAD',
      entityId: cid,
      afterState: { count: createdLeads.length, skipped: errors.length },
      reason: `Bulk imported ${createdLeads.length} leads into pipeline`,
    });

    return {
      count: createdLeads.length,
      imported: createdLeads.map(formatLead),
      errors,
    };
  },
};

export default crmLeadService;
