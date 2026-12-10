'use client';

import Modal from '../ui/Modal';
import {
  sanitizePhone10,
  sanitizePersonName,
  sanitizeGstin,
  sanitizePincode,
  sanitizeDecimal,
  sanitizeInteger,
} from '../../lib/form-validation';

const inputStyle = {
  width: '100%',
  padding: '0.5rem 0.75rem',
  borderRadius: '7px',
  border: '1px solid #cbd5e1',
  fontSize: '0.83rem',
  background: '#ffffff',
  color: '#0f172a',
};

const labelStyle = {
  display: 'block',
  fontSize: '0.76rem',
  fontWeight: 700,
  marginBottom: '0.28rem',
  color: '#334155',
};

const sectionBoxStyle = {
  background: '#f8fafc',
  padding: '0.95rem 1rem',
  borderRadius: '10px',
  border: '1px solid #e2e8f0',
};

const sectionTitleStyle = {
  fontSize: '0.85rem',
  fontWeight: 800,
  color: '#0f172a',
  marginBottom: '0.75rem',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '0.5rem',
  flexWrap: 'wrap',
};

function parseCustomerMetadata(rawRequirements) {
  if (!rawRequirements || typeof rawRequirements !== 'string') return {};
  const match = rawRequirements.match(/\[CUSTOMER_META_JSON\]([\s\S]*?)\[\/CUSTOMER_META_JSON\]/);
  if (!match) return {};
  try {
    return JSON.parse(match[1]);
  } catch {
    return {};
  }
}

export default function SalesOrderModal({
  isOpen,
  onClose,
  orderForm,
  setOrderForm,
  handleCreateOrder,
  isSavingOrder,
  handleAddOrderItem,
  handleOrderItemChange,
  handleRemoveOrderItem,
  recalculateOrderTotals,
  crmCustomers = [],
  quotes = [],
  catalogProducts = [],
}) {
  const handleSelectCustomerName = (val) => {
    const matched = crmCustomers.find(
      (c) =>
        c.companyName?.toLowerCase() === val.trim().toLowerCase() ||
        c.customerCode?.toLowerCase() === val.trim().toLowerCase()
    );
    if (!matched) {
      setOrderForm((prev) => ({
        ...prev,
        customer: val,
        billingCompanyName: prev.billingCompanyName || val,
      }));
      return;
    }
    const meta = parseCustomerMetadata(matched.requirements);
    setOrderForm((prev) => ({
      ...prev,
      customer: matched.companyName || val,
      customerId: matched.id || '',
      customerCode: matched.customerCode || '',
      contactPerson: matched.contactPerson || '',
      mobileNumber: sanitizePhone10(matched.phone || ''),
      email: matched.email || '',
      billingCompanyName: matched.companyName || val,
      gstin: sanitizeGstin(matched.gstin || ''),
      billingAddress: matched.billingAddress || meta.billingAddress || '',
      country: meta.country || 'India',
      state: matched.state || meta.state || '',
      city: matched.city || meta.city || '',
      pincode: sanitizePincode(matched.pincode || meta.pincode || ''),
    }));
  };

  const handleSelectQuotationRef = (val) => {
    const matchedQuote = quotes.find((q) => q.quoteNo?.toLowerCase() === val.trim().toLowerCase());
    if (!matchedQuote) {
      setOrderForm((prev) => ({ ...prev, quotationRef: val }));
      return;
    }
    setOrderForm((prev) => {
      const nextItems =
        Array.isArray(matchedQuote.items) && matchedQuote.items.length > 0
          ? matchedQuote.items.map((it) => {
              const cat = catalogProducts.find(
                (p) => p.name?.toLowerCase() === String(it.item || '').toLowerCase()
              );
              return {
                productId: cat?.id || '',
                item: it.item || '',
                sku: it.sku || cat?.sku || '',
                description: it.description || cat?.description || '',
                hsnCode: it.hsnCode || cat?.hsnCode || '',
                category: it.category || cat?.category || '',
                qty: it.qty || 1,
                uom: it.uom || cat?.uom || 'PCS',
                rate: it.rate || cat?.sellingPrice || '',
                mrp: it.mrp || cat?.mrp || '',
                discount: it.discount ?? cat?.discount ?? '0',
                gst: String(it.gst ?? cat?.taxRate ?? '18'),
                taxAmount: 0,
                total: 0,
              };
            })
          : prev.items;
      const nextState = {
        ...prev,
        quotationRef: matchedQuote.quoteNo,
        customer: matchedQuote.customer || prev.customer,
        billingCompanyName: matchedQuote.customer || prev.billingCompanyName,
        mobileNumber: matchedQuote.customerPhone ? sanitizePhone10(matchedQuote.customerPhone) : prev.mobileNumber,
      };
      const totals = recalculateOrderTotals ? recalculateOrderTotals(nextItems, nextState) : {};
      return { ...nextState, ...totals };
    });
  };

  const handleSummaryFieldChange = (field, value) => {
    setOrderForm((prev) => {
      const next = { ...prev, [field]: value };
      if (!recalculateOrderTotals) return next;
      const totals = recalculateOrderTotals(next.items, next);
      return { ...next, ...totals };
    });
  };

  const fmt = (n) =>
    parseFloat(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Generate New Sales Order" maxWidth="1040px">
      <form onSubmit={handleCreateOrder} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* 1. BASIC INFORMATION */}
        <div style={sectionBoxStyle}>
          <div style={sectionTitleStyle}>
            <span>1. Basic Information</span>
          </div>
          <div className="resp-grid-3" style={{ gap: '0.75rem' }}>
            <div>
              <label style={labelStyle}>Sales Order Number *</label>
              <input
                type="text"
                required
                placeholder="e.g. SO-2026-1001"
                value={orderForm.orderNo || ''}
                onChange={(e) => setOrderForm({ ...orderForm, orderNo: e.target.value.toUpperCase() })}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Order Date *</label>
              <input
                type="date"
                required
                value={orderForm.date || ''}
                onChange={(e) => setOrderForm({ ...orderForm, date: e.target.value })}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>SO Type</label>
              <select
                value={orderForm.soType || 'STANDARD'}
                onChange={(e) => setOrderForm({ ...orderForm, soType: e.target.value })}
                style={inputStyle}
              >
                <option value="STANDARD">Standard Sales Order</option>
                <option value="URGENT">Urgent / Priority</option>
                <option value="BLANKET">Blanket / Scheduled</option>
                <option value="SERVICE">Service Order</option>
                <option value="EXPORT">Export Order</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Customer *</label>
              <input
                type="text"
                required
                list="so-customers-datalist"
                placeholder="Select or type customer name"
                value={orderForm.customer || ''}
                onChange={(e) => handleSelectCustomerName(e.target.value)}
                style={inputStyle}
              />
              <datalist id="so-customers-datalist">
                {crmCustomers.map((c) => (
                  <option key={c.id} value={c.companyName} />
                ))}
              </datalist>
            </div>

            <div>
              <label style={labelStyle}>Customer Code</label>
              <input
                type="text"
                placeholder="e.g. CUST-1042"
                value={orderForm.customerCode || ''}
                onChange={(e) => setOrderForm({ ...orderForm, customerCode: e.target.value.toUpperCase() })}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Quotation Reference</label>
              <input
                type="text"
                list="so-quotations-datalist"
                placeholder="e.g. QT-2026-1001"
                value={orderForm.quotationRef || ''}
                onChange={(e) => handleSelectQuotationRef(e.target.value)}
                style={inputStyle}
              />
              <datalist id="so-quotations-datalist">
                {quotes.map((q) => (
                  <option key={q.id} value={q.quoteNo} />
                ))}
              </datalist>
            </div>

            <div>
              <label style={labelStyle}>Contact Person</label>
              <input
                type="text"
                placeholder="e.g. Ramesh Kulkarni"
                value={orderForm.contactPerson || ''}
                onChange={(e) => setOrderForm({ ...orderForm, contactPerson: sanitizePersonName(e.target.value) })}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Mobile Number (10 digits)</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                placeholder="e.g. 9876543210"
                value={orderForm.mobileNumber || ''}
                onChange={(e) => setOrderForm({ ...orderForm, mobileNumber: sanitizePhone10(e.target.value) })}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Email</label>
              <input
                type="email"
                placeholder="client@company.com"
                value={orderForm.email || ''}
                onChange={(e) => setOrderForm({ ...orderForm, email: e.target.value })}
                style={inputStyle}
              />
            </div>
          </div>
        </div>

        {/* 2. CUSTOMER & BILLING */}
        <div style={sectionBoxStyle}>
          <div style={sectionTitleStyle}>
            <span>2. Customer &amp; Billing</span>
          </div>
          <div className="resp-grid-3" style={{ gap: '0.75rem' }}>
            <div>
              <label style={labelStyle}>Company Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Acme Corporation Pvt Ltd"
                value={orderForm.billingCompanyName || orderForm.customer || ''}
                onChange={(e) => setOrderForm({ ...orderForm, billingCompanyName: e.target.value })}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>GSTIN</label>
              <input
                type="text"
                maxLength={15}
                placeholder="e.g. 27AABCM1234F1Z9"
                value={orderForm.gstin || ''}
                onChange={(e) => setOrderForm({ ...orderForm, gstin: sanitizeGstin(e.target.value) })}
                style={{ ...inputStyle, fontFamily: 'monospace' }}
              />
            </div>

            <div>
              <label style={labelStyle}>Country</label>
              <input
                type="text"
                placeholder="India"
                value={orderForm.country || 'India'}
                onChange={(e) => setOrderForm({ ...orderForm, country: sanitizePersonName(e.target.value, 60) })}
                style={inputStyle}
              />
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label style={labelStyle}>Billing Address</label>
              <input
                type="text"
                placeholder="Plot / Building, Street, Industrial Area..."
                value={orderForm.billingAddress || ''}
                onChange={(e) => setOrderForm({ ...orderForm, billingAddress: e.target.value })}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>State</label>
              <input
                type="text"
                placeholder="e.g. Maharashtra"
                value={orderForm.state || ''}
                onChange={(e) => setOrderForm({ ...orderForm, state: sanitizePersonName(e.target.value, 80) })}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>City</label>
              <input
                type="text"
                placeholder="e.g. Mumbai"
                value={orderForm.city || ''}
                onChange={(e) => setOrderForm({ ...orderForm, city: sanitizePersonName(e.target.value, 80) })}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Pincode (6 digits)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="e.g. 400001"
                value={orderForm.pincode || ''}
                onChange={(e) => setOrderForm({ ...orderForm, pincode: sanitizePincode(e.target.value) })}
                style={inputStyle}
              />
            </div>
          </div>
        </div>

        {/* 3. PRODUCT DETAILS */}
        <div style={sectionBoxStyle}>
          <div style={sectionTitleStyle}>
            <div>
              <span>3. Product Details *</span>
              <div style={{ fontSize: '0.73rem', fontWeight: 500, color: '#64748b', marginTop: '0.15rem' }}>
                Select a product from catalog to auto-fill SKU, HSN, Category, UOM, Rate, MRP, Discount &amp; Tax Rate.
              </div>
            </div>
            <button
              type="button"
              onClick={handleAddOrderItem}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.42rem 0.9rem',
                borderRadius: '7px',
                background: 'linear-gradient(135deg, #7c3aed, #6d28d9)',
                color: '#ffffff',
                border: 'none',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <span>+</span> Add Product
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {orderForm.items.map((it, idx) => (
              <div
                key={idx}
                style={{
                  background: '#ffffff',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  padding: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#4338ca' }}>
                    Item #{idx + 1}
                  </span>
                  {orderForm.items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveOrderItem(idx)}
                      style={{
                        padding: '2px 8px',
                        borderRadius: '5px',
                        border: '1px solid #fecaca',
                        background: '#fff1f2',
                        color: '#e11d48',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="resp-grid-4" style={{ gap: '0.55rem' }}>
                  <div>
                    <label style={labelStyle}>Product *</label>
                    <input
                      type="text"
                      required
                      list="sales-catalog-products"
                      placeholder="Select or type product"
                      value={it.item || ''}
                      onChange={(e) => handleOrderItemChange(idx, 'item', e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>SKU</label>
                    <input
                      type="text"
                      placeholder="SKU-01"
                      value={it.sku || ''}
                      onChange={(e) => handleOrderItemChange(idx, 'sku', e.target.value.toUpperCase())}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>HSN Code</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      placeholder="e.g. 84713010"
                      value={it.hsnCode || ''}
                      onChange={(e) => handleOrderItemChange(idx, 'hsnCode', sanitizeInteger(e.target.value, 8))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Category</label>
                    <input
                      type="text"
                      placeholder="Category"
                      value={it.category || ''}
                      onChange={(e) => handleOrderItemChange(idx, 'category', e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div>
                  <label style={labelStyle}>Description</label>
                  <input
                    type="text"
                    placeholder="Product specifications / description..."
                    value={it.description || ''}
                    onChange={(e) => handleOrderItemChange(idx, 'description', e.target.value)}
                    style={inputStyle}
                  />
                </div>

                <div className="resp-grid-4" style={{ gap: '0.55rem' }}>
                  <div>
                    <label style={labelStyle}>Quantity *</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={it.qty}
                      onChange={(e) => handleOrderItemChange(idx, 'qty', e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>UOM</label>
                    <input
                      type="text"
                      placeholder="PCS"
                      value={it.uom || 'PCS'}
                      onChange={(e) => handleOrderItemChange(idx, 'uom', e.target.value.toUpperCase())}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Unit Price (₹) *</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      placeholder="0.00"
                      value={it.rate}
                      onChange={(e) => handleOrderItemChange(idx, 'rate', sanitizeDecimal(e.target.value))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>MRP (₹)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={it.mrp ?? ''}
                      onChange={(e) => handleOrderItemChange(idx, 'mrp', sanitizeDecimal(e.target.value))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Discount (%)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0"
                      value={it.discount ?? '0'}
                      onChange={(e) => handleOrderItemChange(idx, 'discount', sanitizeDecimal(e.target.value, 2, 3))}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Tax Rate (%)</label>
                    <select
                      value={it.gst ?? '18'}
                      onChange={(e) => handleOrderItemChange(idx, 'gst', e.target.value)}
                      style={inputStyle}
                    >
                      <option value="0">0%</option>
                      <option value="5">5%</option>
                      <option value="12">12%</option>
                      <option value="18">18%</option>
                      <option value="28">28%</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Tax Amount (₹)</label>
                    <input
                      type="text"
                      readOnly
                      value={fmt(it.taxAmount)}
                      style={{ ...inputStyle, background: '#f8fafc', fontWeight: 700, color: '#475569' }}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Line Total (₹)</label>
                    <input
                      type="text"
                      readOnly
                      value={fmt(it.total)}
                      style={{ ...inputStyle, background: '#ecfdf5', fontWeight: 800, color: '#047857', borderColor: '#a7f3d0' }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 4. PRICING & TAX SUMMARY */}
        <div style={sectionBoxStyle}>
          <div style={sectionTitleStyle}>
            <span>4. Pricing &amp; Tax Summary</span>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 600, color: '#475569' }}>GST Mode:</span>
              <select
                value={orderForm.taxMode || 'INTRA'}
                onChange={(e) => handleSummaryFieldChange('taxMode', e.target.value)}
                style={{ padding: '0.3rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.76rem', fontWeight: 700, background: '#fff' }}
              >
                <option value="INTRA">Intra-State (CGST + SGST)</option>
                <option value="INTER">Inter-State (IGST)</option>
              </select>
            </div>
          </div>

          <div className="resp-grid-3" style={{ gap: '0.75rem' }}>
            <div>
              <label style={labelStyle}>Subtotal (₹)</label>
              <input type="text" readOnly value={fmt(orderForm.subtotal)} style={{ ...inputStyle, background: '#ffffff', fontWeight: 700 }} />
            </div>
            <div>
              <label style={labelStyle}>Total Discount (₹)</label>
              <input type="text" readOnly value={fmt(orderForm.totalDiscount)} style={{ ...inputStyle, background: '#ffffff', fontWeight: 700, color: '#dc2626' }} />
            </div>
            <div>
              <label style={labelStyle}>Taxable Amount (₹)</label>
              <input type="text" readOnly value={fmt(orderForm.taxableAmount)} style={{ ...inputStyle, background: '#ffffff', fontWeight: 700 }} />
            </div>
            <div>
              <label style={labelStyle}>CGST (₹)</label>
              <input type="text" readOnly value={fmt(orderForm.cgst)} style={{ ...inputStyle, background: '#ffffff', fontWeight: 600 }} />
            </div>
            <div>
              <label style={labelStyle}>SGST (₹)</label>
              <input type="text" readOnly value={fmt(orderForm.sgst)} style={{ ...inputStyle, background: '#ffffff', fontWeight: 600 }} />
            </div>
            <div>
              <label style={labelStyle}>IGST (₹)</label>
              <input type="text" readOnly value={fmt(orderForm.igst)} style={{ ...inputStyle, background: '#ffffff', fontWeight: 600 }} />
            </div>
            <div>
              <label style={labelStyle}>Other Charges (₹)</label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={orderForm.otherCharges ?? 0}
                onChange={(e) => handleSummaryFieldChange('otherCharges', sanitizeDecimal(e.target.value))}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Round Off (₹)</label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={orderForm.roundOff ?? 0}
                onChange={(e) => handleSummaryFieldChange('roundOff', e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Grand Total (₹)</label>
              <input
                type="text"
                readOnly
                value={`₹ ${fmt(orderForm.grandTotal || orderForm.amount)}`}
                style={{ ...inputStyle, background: '#ecfdf5', borderColor: '#6ee7b7', color: '#047857', fontWeight: 800, fontSize: '0.95rem' }}
              />
            </div>
          </div>
        </div>

        {/* Notes, Sales Rep & Initial Status */}
        <div className="resp-grid-3" style={{ gap: '0.75rem' }}>
          <div>
            <label style={labelStyle}>Assigned Sales Rep / Executive</label>
            <input
              type="text"
              placeholder="e.g. Karan / Alok"
              value={orderForm.assignedTo || ''}
              onChange={(e) => setOrderForm({ ...orderForm, assignedTo: sanitizePersonName(e.target.value) })}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Initial Order Status</label>
            <select
              value={orderForm.status}
              onChange={(e) => setOrderForm({ ...orderForm, status: e.target.value })}
              style={inputStyle}
            >
              <option value="PENDING_APPROVAL">Pending Approval (Requires Sign-off)</option>
              <option value="APPROVED">Approved (Direct Confirmation)</option>
            </select>
          </div>
          <div>
            <label style={labelStyle}>Order Notes / Delivery Terms</label>
            <input
              type="text"
              placeholder="e.g. Deliver within 5 days"
              value={orderForm.notes || ''}
              onChange={(e) => setOrderForm({ ...orderForm, notes: e.target.value })}
              style={inputStyle}
            />
          </div>
        </div>

        <div className="resp-modal-footer" style={{ padding: '0.9rem 0 0', background: 'transparent' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '0.55rem 1.15rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', fontWeight: 600, cursor: 'pointer' }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSavingOrder}
            style={{
              padding: '0.55rem 1.4rem',
              borderRadius: '8px',
              border: 'none',
              background: '#7f22fe',
              color: '#ffffff',
              fontWeight: 700,
              cursor: isSavingOrder ? 'wait' : 'pointer',
              boxShadow: '0 2px 8px rgba(127, 34, 254, 0.25)',
            }}
          >
            {isSavingOrder ? 'Confirming...' : 'Confirm Sales Order'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
