import dotenv from 'dotenv';
dotenv.config();

import prisma from '../src/config/prisma.js';

/**
 * Cleans up duplicate & orphaned CRM records (Customers, Contacts, Opportunities)
 * left over before cascade-delete & deduplication guards were enabled.
 *
 * Usage:
 *   node scripts/cleanup-crm-orphans.js                # Remove duplicates only
 *   node scripts/cleanup-crm-orphans.js --purge-orphans # Also remove records with no matching Lead
 */
async function main() {
  const purgeOrphans = process.argv.includes('--purge-orphans');
  const companies = await prisma.clientAdmin.findMany({ select: { id: true, organizationName: true } });

  for (const company of companies) {
    const companyId = company.id;
    const leads = await prisma.lead.findMany({ where: { companyId } });
    const leadCustomerIds = new Set(leads.map((l) => l.convertedCustomerId).filter(Boolean));
    const leadNames = new Set(
      leads.flatMap((l) => [l.company, l.name].map((v) => v?.trim().toLowerCase()).filter(Boolean))
    );
    const leadEmails = new Set(leads.map((l) => l.email?.trim().toLowerCase()).filter(Boolean));
    const leadPhones = new Set(leads.map((l) => l.phone?.trim()).filter(Boolean));

    // 1. Deduplicate Customers (and purge orphans if requested)
    const customers = await prisma.crmCustomer.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    });
    const seenCustomerKeys = new Set();
    let deletedCustomers = 0;

    for (const c of customers) {
      const key = `${(c.companyName || '').trim().toLowerCase()}|${(c.email || '').trim().toLowerCase()}`;
      const matchesLead =
        leadCustomerIds.has(c.id) ||
        leadNames.has((c.companyName || '').trim().toLowerCase()) ||
        leadNames.has((c.contactPerson || '').trim().toLowerCase()) ||
        leadEmails.has((c.email || '').trim().toLowerCase()) ||
        leadPhones.has((c.phone || '').trim());

      const isDup = seenCustomerKeys.has(key);
      if (isDup || (purgeOrphans && !matchesLead)) {
        await prisma.crmContact.deleteMany({ where: { companyId, customerId: c.id } });
        await prisma.crmCommunication.deleteMany({ where: { companyId, customerId: c.id } });
        await prisma.customerAdvance.deleteMany({ where: { companyId, customerId: c.id } });
        await prisma.crmCustomer.delete({ where: { id: c.id } });
        deletedCustomers++;
      } else {
        seenCustomerKeys.add(key);
      }
    }

    // 2. Deduplicate Contacts (and purge orphans if requested)
    const contacts = await prisma.crmContact.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    });
    const seenContactKeys = new Set();
    let deletedContacts = 0;

    for (const cnt of contacts) {
      const key = `${(cnt.companyName || '').trim().toLowerCase()}|${(cnt.name || '').trim().toLowerCase()}|${(cnt.email || '').trim().toLowerCase()}`;
      const matchesLead =
        leadNames.has((cnt.companyName || '').trim().toLowerCase()) ||
        leadNames.has((cnt.name || '').trim().toLowerCase()) ||
        leadEmails.has((cnt.email || '').trim().toLowerCase()) ||
        leadPhones.has((cnt.phone || '').trim());

      const isDup = seenContactKeys.has(key);
      if (isDup || (purgeOrphans && !matchesLead)) {
        await prisma.crmContact.delete({ where: { id: cnt.id } });
        deletedContacts++;
      } else {
        seenContactKeys.add(key);
      }
    }

    // 3. Deduplicate Opportunities (and purge orphans if requested)
    const opportunities = await prisma.crmOpportunity.findMany({
      where: { companyId },
      orderBy: { updatedAt: 'desc' },
    });
    const seenOppKeys = new Set();
    let deletedOpps = 0;

    for (const opp of opportunities) {
      const key = (opp.companyName || '').trim().toLowerCase();
      const matchesLead = leadNames.has(key);

      const isDup = seenOppKeys.has(key);
      if (isDup || (purgeOrphans && !matchesLead)) {
        await prisma.crmOpportunity.delete({ where: { id: opp.id } });
        deletedOpps++;
      } else {
        seenOppKeys.add(key);
      }
    }

    if (deletedCustomers || deletedContacts || deletedOpps) {
      console.log(
        `[${company.organizationName}] Cleaned: ${deletedCustomers} customers, ${deletedContacts} contacts, ${deletedOpps} opportunities.`
      );
    }
  }
}

main()
  .catch((err) => {
    console.error('Cleanup failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
