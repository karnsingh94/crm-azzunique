import CompanyAdminPortal from '@/components/company-admin/CompanyAdminPortal';

export const metadata = {
  title: 'Sales Reports — AZZUNIQUE Company Admin',
  description: 'Comprehensive sales analytics, order ledger, GST summary, and customer/executive performance reports',
};

export default function SalesReportsPage() {
  return <CompanyAdminPortal initialTab="crm_sales:sales" initialSubTab="reports" />;
}
