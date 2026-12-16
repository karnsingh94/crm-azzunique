'use client';

import { useState, useMemo } from 'react';

const fmtINR = (val) =>
  `₹${(parseFloat(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const toDateStr = (raw) => {
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

export default function SalesReportView({
  activeCompany,
  orders = [],
  quotes = [],
  proformas = [],
  invoices = [],
}) {
  const [dateRange, setDateRange] = useState('ALL'); // ALL | MONTH | 30D | CUSTOM
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [repFilter, setRepFilter] = useState('ALL');
  const [searchText, setSearchText] = useState('');

  const inDateRange = (rawDate) => {
    if (dateRange === 'ALL') return true;
    const dStr = toDateStr(rawDate);
    if (!dStr) return false;
    const now = new Date();
    if (dateRange === 'MONTH') {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      return dStr >= monthStart;
    }
    if (dateRange === '30D') {
      const d30 = new Date(now);
      d30.setDate(d30.getDate() - 30);
      return dStr >= d30.toISOString().slice(0, 10);
    }
    if (dateRange === 'CUSTOM') {
      if (fromDate && dStr < fromDate) return false;
      if (toDate && dStr > toDate) return false;
      return true;
    }
    return true;
  };

  const uniqueReps = useMemo(() => {
    const set = new Set();
    orders.forEach((o) => {
      if (o.assignedTo?.trim()) set.add(o.assignedTo.trim());
    });
    return Array.from(set).sort();
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return orders.filter((o) => {
      if (!inDateRange(o.date || o.createdAt)) return false;
      if (repFilter !== 'ALL' && String(o.assignedTo || '').trim() !== repFilter) return false;
      if (
        q &&
        !String(o.orderNo || '').toLowerCase().includes(q) &&
        !String(o.customer || '').toLowerCase().includes(q) &&
        !String(o.assignedTo || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, dateRange, fromDate, toDate, repFilter, searchText]);

  const filteredQuotes = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return quotes.filter((qt) => {
      if (!inDateRange(qt.createdAt || qt.date)) return false;
      if (
        q &&
        !String(qt.quoteNo || '').toLowerCase().includes(q) &&
        !String(qt.customer || '').toLowerCase().includes(q) &&
        !String(qt.title || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [quotes, dateRange, fromDate, toDate, searchText]);

  const filteredProformas = useMemo(() => {
    return proformas.filter((pi) => inDateRange(pi.createdAt || pi.date));
  }, [proformas, dateRange, fromDate, toDate]);

  const filteredInvoices = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (!inDateRange(inv.createdAt || inv.invoiceDate)) return false;
      if (
        q &&
        !String(inv.invoiceNo || '').toLowerCase().includes(q) &&
        !String(inv.customerName || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [invoices, dateRange, fromDate, toDate, searchText]);

  const metrics = useMemo(() => {
    const totalOrderValue = filteredOrders.reduce((s, o) => s + (parseFloat(o.grandTotal ?? o.amount) || 0), 0);
    const totalDiscount = filteredOrders.reduce((s, o) => s + (parseFloat(o.totalDiscount) || 0), 0);
    const totalCgst = filteredOrders.reduce((s, o) => s + (parseFloat(o.cgst) || 0), 0);
    const totalSgst = filteredOrders.reduce((s, o) => s + (parseFloat(o.sgst) || 0), 0);
    const totalIgst = filteredOrders.reduce((s, o) => s + (parseFloat(o.igst) || 0), 0);
    const deliveredOrders = filteredOrders.filter((o) => o.status === 'DELIVERED').length;
    const approvedOrders = filteredOrders.filter((o) => o.status === 'APPROVED').length;
    const pendingOrders = filteredOrders.filter((o) => o.status === 'PENDING_APPROVAL').length;

    const totalQuoteValue = filteredQuotes.reduce((s, q) => s + (parseFloat(q.amount) || 0), 0);
    const acceptedQuotes = filteredQuotes.filter((q) => q.status === 'ACCEPTED' || q.status === 'CONVERTED').length;
    const conversionRate = filteredQuotes.length > 0 ? Math.round((acceptedQuotes / filteredQuotes.length) * 100) : 0;

    const totalBilled = filteredInvoices.reduce((s, inv) => s + (parseFloat(inv.totalAmount ?? inv.amount) || 0), 0);
    const totalPaid = filteredInvoices.reduce((s, inv) => s + (parseFloat(inv.paidAmount) || 0), 0);
    const totalDue = Math.max(0, totalBilled - totalPaid);

    return {
      totalOrderValue,
      totalDiscount,
      totalCgst,
      totalSgst,
      totalIgst,
      deliveredOrders,
      approvedOrders,
      pendingOrders,
      totalQuoteValue,
      acceptedQuotes,
      conversionRate,
      totalBilled,
      totalPaid,
      totalDue,
    };
  }, [filteredOrders, filteredQuotes, filteredInvoices]);

  const topCustomers = useMemo(() => {
    const map = {};
    filteredOrders.forEach((o) => {
      const name = o.customer || 'Walk-in / Unknown';
      if (!map[name]) map[name] = { name, orders: 0, orderValue: 0, billed: 0, paid: 0 };
      map[name].orders += 1;
      map[name].orderValue += parseFloat(o.grandTotal ?? o.amount) || 0;
    });
    filteredInvoices.forEach((inv) => {
      const name = inv.customerName || 'Walk-in / Unknown';
      if (!map[name]) map[name] = { name, orders: 0, orderValue: 0, billed: 0, paid: 0 };
      map[name].billed += parseFloat(inv.totalAmount ?? inv.amount) || 0;
      map[name].paid += parseFloat(inv.paidAmount) || 0;
    });
    return Object.values(map)
      .sort((a, b) => Math.max(b.orderValue, b.billed) - Math.max(a.orderValue, a.billed))
      .slice(0, 8);
  }, [filteredOrders, filteredInvoices]);

  const repPerformance = useMemo(() => {
    const map = {};
    filteredOrders.forEach((o) => {
      const rep = o.assignedTo?.trim() || 'Unassigned';
      if (!map[rep]) map[rep] = { rep, orders: 0, delivered: 0, value: 0 };
      map[rep].orders += 1;
      if (o.status === 'DELIVERED') map[rep].delivered += 1;
      map[rep].value += parseFloat(o.grandTotal ?? o.amount) || 0;
    });
    return Object.values(map).sort((a, b) => b.value - a.value);
  }, [filteredOrders]);

  const handleExportCsv = () => {
    const headers = ['Order No', 'Date', 'Customer', 'SO Type', 'Sales Rep', 'Subtotal', 'Discount', 'CGST', 'SGST', 'IGST', 'Grand Total', 'Order Status', 'Payment Status'];
    const rows = filteredOrders.map((o) => [
      o.orderNo || '',
      toDateStr(o.date || o.createdAt),
      `"${String(o.customer || '').replace(/"/g, '""')}"`,
      o.soType || 'STANDARD',
      `"${String(o.assignedTo || 'Unassigned').replace(/"/g, '""')}"`,
      parseFloat(o.subtotal || o.amount || 0).toFixed(2),
      parseFloat(o.totalDiscount || 0).toFixed(2),
      parseFloat(o.cgst || 0).toFixed(2),
      parseFloat(o.sgst || 0).toFixed(2),
      parseFloat(o.igst || 0).toFixed(2),
      parseFloat(o.grandTotal ?? o.amount ?? 0).toFixed(2),
      o.status || '',
      o.paymentStatus || '',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Sales-Report-${(activeCompany?.organizationName || 'Company').replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardStyle = {
    background: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    padding: '1rem 1.15rem',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {/* Filter & Export Bar */}
      <div
        style={{
          ...cardStyle,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.55rem' }}>
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            style={{ padding: '0.48rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#fff' }}
          >
            <option value="ALL">All Time</option>
            <option value="MONTH">This Month</option>
            <option value="30D">Last 30 Days</option>
            <option value="CUSTOM">Custom Range</option>
          </select>

          {dateRange === 'CUSTOM' && (
            <>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                style={{ padding: '0.45rem 0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
              />
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                style={{ padding: '0.45rem 0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
              />
            </>
          )}

          <select
            value={repFilter}
            onChange={(e) => setRepFilter(e.target.value)}
            style={{ padding: '0.48rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#fff' }}
          >
            <option value="ALL">All Sales Reps</option>
            {uniqueReps.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>

          <input
            type="text"
            placeholder="Search order #, customer, rep..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            style={{ padding: '0.48rem 0.8rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem', minWidth: '210px' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={handleExportCsv}
            style={{
              padding: '0.48rem 0.95rem',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            📥 Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            style={{
              padding: '0.48rem 0.95rem',
              borderRadius: '8px',
              border: 'none',
              background: '#7f22fe',
              color: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            🖨️ Print Report
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem' }}>
        <div style={cardStyle}>
          <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Sales Orders Value</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', marginTop: '0.25rem' }}>{fmtINR(metrics.totalOrderValue)}</div>
          <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '0.25rem' }}>
            {filteredOrders.length} orders · {metrics.deliveredOrders} delivered · {metrics.pendingOrders} pending
          </div>
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Quotations &amp; Conversion</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#7f22fe', marginTop: '0.25rem' }}>{fmtINR(metrics.totalQuoteValue)}</div>
          <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '0.25rem' }}>
            {filteredQuotes.length} quotes · {metrics.conversionRate}% accepted/converted
          </div>
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Invoiced &amp; Collected</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#059669', marginTop: '0.25rem' }}>{fmtINR(metrics.totalPaid)}</div>
          <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '0.25rem' }}>
            Billed: {fmtINR(metrics.totalBilled)} · Due: <strong style={{ color: '#dc2626' }}>{fmtINR(metrics.totalDue)}</strong>
          </div>
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>GST &amp; Discount Summary</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1d4ed8', marginTop: '0.25rem' }}>
            {fmtINR(metrics.totalCgst + metrics.totalSgst + metrics.totalIgst)}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '0.25rem' }}>
            CGST {fmtINR(metrics.totalCgst)} · SGST {fmtINR(metrics.totalSgst)} · IGST {fmtINR(metrics.totalIgst)}
          </div>
        </div>
      </div>

      {/* Top Customers & Executive Performance */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
        <div style={cardStyle}>
          <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
            🏢 Top Customers by Revenue
          </h3>
          {topCustomers.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>No customer sales data in selected period.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.81rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b', textAlign: 'left' }}>
                    <th style={{ padding: '0.45rem 0.4rem' }}>Customer</th>
                    <th style={{ padding: '0.45rem 0.4rem', textAlign: 'center' }}>Orders</th>
                    <th style={{ padding: '0.45rem 0.4rem', textAlign: 'right' }}>Order Value</th>
                    <th style={{ padding: '0.45rem 0.4rem', textAlign: 'right' }}>Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {topCustomers.map((c) => (
                    <tr key={c.name} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.5rem 0.4rem', fontWeight: 700, color: '#0f172a' }}>{c.name}</td>
                      <td style={{ padding: '0.5rem 0.4rem', textAlign: 'center' }}>{c.orders}</td>
                      <td style={{ padding: '0.5rem 0.4rem', textAlign: 'right', fontWeight: 600 }}>{fmtINR(c.orderValue)}</td>
                      <td style={{ padding: '0.5rem 0.4rem', textAlign: 'right', color: '#059669', fontWeight: 700 }}>{fmtINR(c.paid)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={cardStyle}>
          <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
            👤 Sales Executive Performance
          </h3>
          {repPerformance.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>No sales executive activity in selected period.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.81rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b', textAlign: 'left' }}>
                    <th style={{ padding: '0.45rem 0.4rem' }}>Executive</th>
                    <th style={{ padding: '0.45rem 0.4rem', textAlign: 'center' }}>Orders</th>
                    <th style={{ padding: '0.45rem 0.4rem', textAlign: 'center' }}>Delivered</th>
                    <th style={{ padding: '0.45rem 0.4rem', textAlign: 'right' }}>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {repPerformance.map((r) => (
                    <tr key={r.rep} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.5rem 0.4rem', fontWeight: 700, color: '#0f172a' }}>{r.rep}</td>
                      <td style={{ padding: '0.5rem 0.4rem', textAlign: 'center' }}>{r.orders}</td>
                      <td style={{ padding: '0.5rem 0.4rem', textAlign: 'center', color: '#059669', fontWeight: 700 }}>{r.delivered}</td>
                      <td style={{ padding: '0.5rem 0.4rem', textAlign: 'right', fontWeight: 700, color: '#7f22fe' }}>{fmtINR(r.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Detailed Sales Orders Ledger */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
            📑 Detailed Sales Order Ledger ({filteredOrders.length})
          </h3>
          <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
            Proformas: {filteredProformas.length} · Invoices: {filteredInvoices.length} · Total Discount: {fmtINR(metrics.totalDiscount)}
          </span>
        </div>

        {filteredOrders.length === 0 ? (
          <div style={{ fontSize: '0.84rem', color: '#94a3b8', padding: '1rem 0' }}>No sales orders match your current filters.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.81rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                  <th style={{ padding: '0.55rem 0.6rem' }}>Order #</th>
                  <th style={{ padding: '0.55rem 0.6rem' }}>Date</th>
                  <th style={{ padding: '0.55rem 0.6rem' }}>Customer</th>
                  <th style={{ padding: '0.55rem 0.6rem' }}>Type</th>
                  <th style={{ padding: '0.55rem 0.6rem' }}>Sales Rep</th>
                  <th style={{ padding: '0.55rem 0.6rem', textAlign: 'right' }}>Taxable</th>
                  <th style={{ padding: '0.55rem 0.6rem', textAlign: 'right' }}>GST</th>
                  <th style={{ padding: '0.55rem 0.6rem', textAlign: 'right' }}>Grand Total</th>
                  <th style={{ padding: '0.55rem 0.6rem' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((o) => {
                  const gstSum = (parseFloat(o.cgst) || 0) + (parseFloat(o.sgst) || 0) + (parseFloat(o.igst) || 0);
                  return (
                    <tr key={o.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: 700, color: '#7f22fe' }}>{o.orderNo}</td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#475569' }}>{toDateStr(o.date || o.createdAt)}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: 600, color: '#0f172a' }}>{o.customer}</td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#64748b' }}>{o.soType || 'STANDARD'}</td>
                      <td style={{ padding: '0.55rem 0.6rem', color: '#334155' }}>{o.assignedTo || 'Unassigned'}</td>
                      <td style={{ padding: '0.55rem 0.6rem', textAlign: 'right' }}>{fmtINR(o.taxableAmount || o.amount)}</td>
                      <td style={{ padding: '0.55rem 0.6rem', textAlign: 'right' }}>{fmtINR(gstSum)}</td>
                      <td style={{ padding: '0.55rem 0.6rem', textAlign: 'right', fontWeight: 800, color: '#0f172a' }}>
                        {fmtINR(o.grandTotal ?? o.amount)}
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem' }}>
                        <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700, background: '#f1f5f9', color: '#334155' }}>
                          {o.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
