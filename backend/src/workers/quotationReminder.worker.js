import prisma from '../config/prisma.js';
import logger from '../utils/logger.js';
import { notificationService } from '../services/notification.service.js';
import {
  sendWhatsAppMessage,
  formatCustomerReminderMessage,
  formatCompanyReminderMessage,
} from '../services/whatsapp.service.js';

let reminderInterval = null;
let isProcessingReminders = false;

function getCalendarDayDiff(targetDate, now = new Date()) {
  const startOfTarget = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((startOfTarget.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));
}

async function resolveCustomerPhone(quote) {
  if (quote.customerPhone) return quote.customerPhone;
  if (quote.customerId) {
    const cust = await prisma.crmCustomer.findFirst({
      where: { id: quote.customerId, companyId: quote.companyId },
      select: { phone: true },
    });
    if (cust?.phone) return cust.phone;
  }
  const custByName = await prisma.crmCustomer.findFirst({
    where: { companyId: quote.companyId, companyName: quote.customer },
    select: { phone: true },
  });
  if (custByName?.phone) return custByName.phone;

  const lead = await prisma.lead.findFirst({
    where: {
      companyId: quote.companyId,
      OR: [{ company: quote.customer }, { name: quote.customer }],
    },
    orderBy: { createdAt: 'desc' },
    select: { phone: true },
  });
  return lead?.phone || null;
}

export async function processQuotationReminders() {
  if (isProcessingReminders) return;
  isProcessingReminders = true;

  try {
    const pendingQuotes = await prisma.salesQuotation.findMany({
      where: {
        followUpDate: { not: null },
        status: { in: ['DRAFT', 'SENT'] },
        OR: [
          { reminder2dSent: false },
          { reminder1dSent: false },
          { reminder0dSent: false },
        ],
      },
      include: {
        clientAdmin: {
          select: { id: true, organizationName: true, mobile: true },
        },
      },
    });

    if (pendingQuotes.length === 0) return;

    const now = new Date();
    for (const quote of pendingQuotes) {
      if (!quote.followUpDate) continue;
      const diffDays = getCalendarDayDiff(new Date(quote.followUpDate), now);

      // Ignore dates older than 2 days past due so ancient quotes don't spam
      if (diffDays < -2 || diffDays > 2) continue;

      const companyName = quote.clientAdmin?.organizationName || 'AZZUNIQUE CRM';
      const customerPhone = await resolveCustomerPhone(quote);

      // 1. 2 Days Before Reminder -> Customer
      if (diffDays === 2 && !quote.reminder2dSent) {
        if (customerPhone) {
          const msg = formatCustomerReminderMessage(quote, companyName, 2);
          await sendWhatsAppMessage({ to: customerPhone, message: msg });
        }
        await prisma.salesQuotation.update({
          where: { id: quote.id },
          data: { reminder2dSent: true },
        });
      }

      // 2. 1 Day Before Reminder -> Customer
      if (diffDays === 1 && !quote.reminder1dSent) {
        if (customerPhone) {
          const msg = formatCustomerReminderMessage(quote, companyName, 1);
          await sendWhatsAppMessage({ to: customerPhone, message: msg });
        }
        await prisma.salesQuotation.update({
          where: { id: quote.id },
          data: { reminder1dSent: true },
        });
      }

      // 3. Same Day Reminder (T-0) -> Customer AND Company / Team
      if (diffDays <= 0 && !quote.reminder0dSent) {
        if (customerPhone) {
          const custMsg = formatCustomerReminderMessage(quote, companyName, 0);
          await sendWhatsAppMessage({ to: customerPhone, message: custMsg });
        }

        // Notify Company / Rep in-app notification
        try {
          await notificationService.createNotification({
            companyId: quote.companyId,
            recipientId: quote.preparedById || quote.companyId,
            category: 'TASK',
            title: `Follow-up Today: ${quote.customer} (${quote.quoteNo})`,
            message: `Customer ${quote.customer} scheduled confirmation for today (₹${parseFloat(quote.amount || 0).toLocaleString('en-IN')}). Please call ${customerPhone || 'client'} to confirm.`,
            entityType: 'SALES_QUOTATION',
            entityId: quote.id,
          });
        } catch (err) {
          logger.warn(`[ReminderWorker] Notification error for ${quote.quoteNo}: ${err.message}`);
        }

        // Send WhatsApp reminder to Company phone (env or ClientAdmin.mobile)
        const companyPhone = process.env.WHATSAPP_COMPANY_PHONE?.trim() || quote.clientAdmin?.mobile;
        if (companyPhone) {
          const compMsg = formatCompanyReminderMessage({ ...quote, customerPhone });
          await sendWhatsAppMessage({ to: companyPhone, message: compMsg });
        }

        await prisma.salesQuotation.update({
          where: { id: quote.id },
          data: { reminder0dSent: true },
        });
      }
    }
  } catch (err) {
    logger.error('[ReminderWorker] Error processing quotation reminders:', err);
  } finally {
    isProcessingReminders = false;
  }
}

export function startQuotationReminderWorker(intervalMs = 15 * 60 * 1000) {
  if (reminderInterval) return;
  logger.info(`[ReminderWorker] Started automated quotation follow-up reminder worker (interval: ${intervalMs}ms)`);
  // Initial check 10 seconds after server boot
  setTimeout(() => {
    processQuotationReminders().catch(() => {});
  }, 10000).unref();

  reminderInterval = setInterval(() => {
    processQuotationReminders().catch(() => {});
  }, intervalMs);
  if (reminderInterval.unref) reminderInterval.unref();
}

export function stopQuotationReminderWorker() {
  if (reminderInterval) {
    clearInterval(reminderInterval);
    reminderInterval = null;
    logger.info('[ReminderWorker] Stopped quotation reminder worker.');
  }
}
