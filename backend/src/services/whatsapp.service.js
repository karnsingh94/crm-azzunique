import logger from '../utils/logger.js';

let cachedAuthToken = null;
let cachedTokenExpiresAt = 0;

/**
 * Normalize phone numbers for WhatsApp delivery (defaults 10-digit numbers to India +91).
 */
export function normalizeWhatsAppPhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

/**
 * Authenticate against aumsg.in if email & password are provided without a static API key.
 */
async function getAuthToken() {
  const staticKey = (
    process.env.WHATSAPP_API_KEY ||
    process.env.WHATSAPP_TOKEN ||
    process.env.WHATSAPP_ACCESS_TOKEN ||
    process.env.WHATSAPP_API_TOKEN
  )?.trim();
  if (staticKey) return staticKey;

  if (cachedAuthToken && Date.now() < cachedTokenExpiresAt) {
    return cachedAuthToken;
  }

  const baseUrl = (process.env.WHATSAPP_API_BASE_URL || 'https://aumsg.in').replace(/\/+$/, '');
  const email = (process.env.WHATSAPP_EMAIL || process.env.WHATSAPP_API_USERNAME)?.trim();
  const password = (process.env.WHATSAPP_PASSWORD || process.env.WHATSAPP_API_PASSWORD)?.trim();

  if (!email || !password) {
    return null;
  }

  const loginEndpoints = ['/api/auth/login', '/api/login', '/api/v1/auth/login'];
  for (const endpoint of loginEndpoints) {
    try {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const token =
        data?.token ||
        data?.access_token ||
        data?.api_key ||
        data?.data?.token ||
        data?.data?.access_token ||
        data?.data?.api_key;
      if (token) {
        cachedAuthToken = token;
        cachedTokenExpiresAt = Date.now() + 50 * 60 * 1000;
        return token;
      }
    } catch {
      // Try next candidate login route
    }
  }
  return null;
}

/**
 * Send a WhatsApp text or document (PDF) message via aumsg.in gateway.
 */
export async function sendWhatsAppMessage({ to, message, documentUrl = null, filename = null }) {
  const normalizedPhone = normalizeWhatsAppPhone(to);
  if (!normalizedPhone) {
    return {
      sent: false,
      reason: 'Customer WhatsApp phone number is missing or invalid.',
    };
  }

  const baseUrl = (process.env.WHATSAPP_API_BASE_URL || 'https://aumsg.in').replace(/\/+$/, '');
  const sendUrl = process.env.WHATSAPP_SEND_URL?.trim() || `${baseUrl}/api/whatsapp/send`;
  const instanceId = process.env.WHATSAPP_INSTANCE_ID?.trim() || undefined;
  const apiKey = await getAuthToken();

  if (!apiKey && !(process.env.WHATSAPP_PASSWORD || process.env.WHATSAPP_API_PASSWORD)?.trim()) {
    return {
      sent: false,
      reason: 'WhatsApp credentials not configured. Please set WHATSAPP_API_KEY / WHATSAPP_TOKEN in backend/.env.',
    };
  }

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  // Clean payload matching aumsg.in (/api/whatsapp/send): token, number, message (+ optional media_url/filename)
  const payload = {
    token: apiKey,
    number: normalizedPhone,
    message,
    ...(documentUrl
      ? {
          media_url: documentUrl,
          filename: filename || 'document.pdf',
        }
      : {}),
    ...(instanceId ? { instance_id: instanceId } : {}),
  };

  try {
    let response = await fetch(sendUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    let data = await response.json().catch(() => null);

    // Fallback to GET URL if POST fails on text-only messages (aumsg.in supports simple GET URL)
    if ((!response.ok || data?.ok === false) && !documentUrl && apiKey) {
      const candidateQueries = [
        new URLSearchParams({ token: apiKey, number: normalizedPhone, message }),
        new URLSearchParams({ token: apiKey, number: normalizedPhone, text: message }),
      ];
      for (const qs of candidateQueries) {
        const getResponse = await fetch(`${sendUrl}?${qs.toString()}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        const getData = await getResponse.json().catch(() => null);
        if (getResponse.ok && getData?.ok !== false) {
          response = getResponse;
          data = getData;
          break;
        }
      }
    }

    if (!response.ok || data?.ok === false) {
      const errMsg = data?.message || data?.error || `HTTP ${response.status}`;
      logger.warn(`[WhatsApp] Failed to send to ${normalizedPhone}: ${errMsg} | body=${JSON.stringify(data)}`);
      const hint =
        String(errMsg).toLowerCase() === 'bad-request'
          ? ' (Check that your WhatsApp QR session on aumsg.in is connected and the recipient number is a valid WhatsApp number.)'
          : '';
      return { sent: false, reason: `WhatsApp gateway error: ${errMsg}${hint}` };
    }

    logger.info(`[WhatsApp] Sent message to ${normalizedPhone} via ${sendUrl}`);
    return {
      sent: true,
      phone: normalizedPhone,
      response: data,
    };
  } catch (err) {
    logger.error(`[WhatsApp] Network error sending to ${normalizedPhone}: ${err.message}`);
    return {
      sent: false,
      reason: `WhatsApp connection failed: ${err.message}`,
    };
  }
}

export function formatQuotationWhatsAppMessage(quotation, companyName = 'Our Company') {
  const formatInr = (val) =>
    parseFloat(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const amountFormatted = formatInr(quotation.amount);

  const itemsLines = Array.isArray(quotation.items) && quotation.items.length > 0
    ? quotation.items
        .map((it, idx) => {
          const qty = parseFloat(it.qty) || 1;
          const rate = parseFloat(it.rate) || 0;
          const gst = parseFloat(it.gst) || 0;
          const lineTotal = it.total !== undefined && it.total !== '' ? parseFloat(it.total) : qty * rate * (1 + gst / 100);
          return `${idx + 1}. *${it.item || 'Item'}* — Qty: ${qty} × ₹${formatInr(rate)} (GST ${gst}%) = *₹${formatInr(lineTotal)}*`;
        })
        .join('\n')
    : '• As per agreed specifications';

  const validDate = quotation.validUntil
    ? new Date(quotation.validUntil).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;

  const followUp = quotation.followUpDate
    ? new Date(quotation.followUpDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;

  return [
    `Hello *${quotation.customer}*,`,
    ``,
    `Greetings from *${companyName}*!`,
    `Please find your formal Quotation details below:`,
    ``,
    `📄 *Quote No:* ${quotation.quoteNo}`,
    `📝 *Subject:* ${quotation.title}`,
    validDate ? `📅 *Valid Until:* ${validDate}` : null,
    followUp ? `🗓️ *Confirmation Date:* ${followUp}` : null,
    ``,
    `📦 *Quoted Items:*`,
    itemsLines,
    ``,
    `💰 *Grand Total (Incl. GST):* ₹${amountFormatted}`,
    quotation.notes ? `📌 *Terms & Notes:* ${quotation.notes}` : null,
    quotation.preparedByName ? `👤 *Prepared By:* ${quotation.preparedByName}` : null,
    ``,
    `Kindly review and confirm at your convenience. Feel free to reply if you have any questions!`,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

export function formatOpportunityWhatsAppMessage(opportunity, companyName = 'Our Company') {
  const stage = String(opportunity.stage || 'PROPOSAL').toUpperCase();
  const isNegotiation = stage === 'NEGOTIATION';
  const amountNum = parseFloat(String(opportunity.value || 0).replace(/[^0-9.]/g, '')) || 0;
  const amountFormatted = amountNum > 0
    ? amountNum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : null;
  const closeDate = opportunity.expectedCloseDate
    ? new Date(opportunity.expectedCloseDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;

  const headerLine = isNegotiation
    ? `Following up on our *Negotiation & Commercial Discussion* for:`
    : `Please find your *Proposal / Quotation Summary* below:`;

  const footerLine = isNegotiation
    ? `Kindly share your confirmation or any final feedback on pricing/terms so we can proceed.`
    : `Kindly review this proposal and let us know if you need any updates or would like to proceed.`;

  return [
    `Hello *${opportunity.companyName}*,`,
    ``,
    `Greetings from *${companyName}*!`,
    headerLine,
    ``,
    `💼 *Deal / Proposal:* ${opportunity.title}`,
    `📊 *Stage:* ${isNegotiation ? 'Negotiation (Price / Terms)' : 'Proposal (Quotation Sent)'}`,
    amountFormatted ? `💰 *Estimated Value:* ₹${amountFormatted}` : null,
    closeDate ? `📅 *Target Closing Date:* ${closeDate}` : null,
    opportunity.requirements ? `\n📝 *Details / Requirements:*\n${opportunity.requirements}` : null,
    ``,
    footerLine,
  ]
    .filter((line) => line !== null)
    .join('\n');
}

export function formatCustomerReminderMessage(quotation, companyName = 'Our Company', daysRemaining = 0) {
  const amountFormatted = parseFloat(quotation.amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const followUpStr = quotation.followUpDate
    ? new Date(quotation.followUpDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'Today';

  const timingText =
    daysRemaining === 2
      ? `Your confirmation date is in *2 days* (${followUpStr}).`
      : daysRemaining === 1
      ? `Your confirmation date is *tomorrow* (${followUpStr}).`
      : `Today (${followUpStr}) is your scheduled confirmation date.`;

  return [
    `Hello *${quotation.customer}*,`,
    ``,
    `Friendly reminder from *${companyName}* regarding Quotation *${quotation.quoteNo}* (${quotation.title}).`,
    `💰 *Quoted Value:* ₹${amountFormatted}`,
    `🗓️ ${timingText}`,
    ``,
    `Please let us know your confirmation or if you need any updates on pricing/delivery. We are happy to assist!`,
  ].join('\n');
}

export function formatCompanyReminderMessage(quotation) {
  const amountFormatted = parseFloat(quotation.amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return [
    `🔔 *Team Follow-Up Reminder (Today)*`,
    `Client *${quotation.customer}* scheduled confirmation for *TODAY*!`,
    ``,
    `📄 *Quote No:* ${quotation.quoteNo}`,
    `📝 *Title:* ${quotation.title}`,
    `💰 *Amount:* ₹${amountFormatted}`,
    quotation.customerPhone ? `📞 *Phone:* ${quotation.customerPhone}` : null,
    quotation.preparedByName ? `👤 *Assigned Rep:* ${quotation.preparedByName}` : null,
    ``,
    `Please call the customer today to close the deal!`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatProformaWhatsAppMessage(proforma, companyName = 'Our Company', pdfUrl = null) {
  const totalFormatted = parseFloat(proforma.amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const advanceFormatted = parseFloat(proforma.advanceRequired || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return [
    `Hello *${proforma.customer}*,`,
    ``,
    `Greetings from *${companyName}*!`,
    `Please find attached your *Proforma Invoice (PI)* details:`,
    ``,
    `🧾 *PI Number:* ${proforma.invoiceNo}`,
    proforma.quotationNo ? `📄 *Quote Ref:* ${proforma.quotationNo}` : null,
    `💰 *Total Amount (Incl. GST):* ₹${totalFormatted}`,
    `💳 *Advance Required:* ₹${advanceFormatted}`,
    proforma.paymentTerms ? `📌 *Payment Terms:* ${proforma.paymentTerms}` : null,
    pdfUrl ? `\n📥 *Download PI PDF:* ${pdfUrl}` : null,
    ``,
    `Kindly proceed with the advance payment to confirm your order.`,
  ]
    .filter((line) => line !== null)
    .join('\n');
}
