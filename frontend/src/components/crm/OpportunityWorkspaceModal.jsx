'use client';

import Link from 'next/link';
import Modal from '../ui/Modal';
import ClientUpdatesPanel from './ClientUpdatesPanel';
import { sanitizePhone10, isValidPhone10, sanitizeDecimal } from '../../lib/form-validation';

export default function OpportunityWorkspaceModal({
  isOpen,
  onClose,
  viewingOpportunity,
  manageOppForm,
  setManageOppForm,
  renderStageBadge,
  handleUpdateOpportunityDetails,
  isUpdatingOpportunity,
  canCreateQuotation = false,
  existingQuotation = null,
  existingProforma = null,
  isProcessingPiAction = false,
  onIssueProforma = null,
  onDownloadProformaPdf = null,
  onSendProformaWhatsApp = null,
  isSendingOppWhatsApp = false,
  onSendOpportunityWhatsApp = null,
  onAddClientUpdate = null,
  onFinalSubmit = null,
  isManagerRole = true,
}) {
  if (!viewingOpportunity) return null;

  const isFinalized = viewingOpportunity?.stage === 'WON' || viewingOpportunity?.stage === 'LOST' || Boolean(viewingOpportunity?.finalSubmitted);
  const currentStage = isFinalized ? viewingOpportunity.stage : (manageOppForm?.stage || viewingOpportunity?.stage);
  const hasProposal = Boolean(existingQuotation) || ['PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'].includes(viewingOpportunity?.stage);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Manage Deal Pipeline & Closing 💼"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Header info card */}
        <div
          style={{
            padding: '1rem',
            background: '#f8fafc',
            borderRadius: '10px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
              {viewingOpportunity.title}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span>🏢 Client: <strong style={{ color: '#0f172a' }}>{viewingOpportunity.companyName}</strong></span>
              <span>•</span>
              <span>📅 Opened: {viewingOpportunity.createdAt ? new Date(viewingOpportunity.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</span>
            </div>
          </div>
          <div>
            {renderStageBadge ? renderStageBadge(currentStage) : currentStage}
          </div>
        </div>

        {/* Read-only lock banner for WON / LOST */}
        {isFinalized && (
          <div
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              background: viewingOpportunity.stage === 'WON' ? '#ecfdf5' : '#fef2f2',
              border: `1px solid ${viewingOpportunity.stage === 'WON' ? '#a7f3d0' : '#fecaca'}`,
              color: viewingOpportunity.stage === 'WON' ? '#065f46' : '#991b1b',
              fontSize: '0.82rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>🔒</span>
            <span>
              This deal is finalized as <strong>{viewingOpportunity.stage}</strong>. It is now Read-Only and cannot be modified again.
            </span>
          </div>
        )}

        {/* Interactive Visual Pipeline Stage Stepper */}
        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {isFinalized ? 'Pipeline Final Stage (Locked)' : 'Pipeline Progress Stage (Click to Advance Deal)'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.5rem' }}>
            {[
              { stage: 'DISCOVERY', label: '1. Discovery', desc: 'Requirement Gathering', color: '#0284c7', prob: '25%' },
              { stage: 'PROPOSAL', label: '2. Proposal', desc: 'Quotation Sent', color: '#7c3aed', prob: '50%' },
              { stage: 'NEGOTIATION', label: '3. Negotiation', desc: 'Price / Terms Discussion', color: '#d97706', prob: '75%' },
              { stage: 'WON', label: '4. Closed Won', desc: 'PO / Advance Received', color: '#16a34a', prob: '100%' },
              { stage: 'LOST', label: '5. Closed Lost', desc: 'Deal Dropped', color: '#dc2626', prob: '0%' },
            ].map((st) => {
              const isActive = currentStage === st.stage;
              const isStageLocked = isFinalized || (hasProposal && st.stage === 'DISCOVERY');
              return (
                <button
                  key={st.stage}
                  type="button"
                  disabled={isStageLocked}
                  onClick={() => {
                    if (isStageLocked) return;
                    setManageOppForm((prev) => ({
                      ...prev,
                      stage: st.stage,
                      probability: st.prob,
                    }));
                  }}
                  style={{
                    padding: '0.75rem 0.5rem',
                    borderRadius: '8px',
                    border: isActive ? `2px solid ${st.color}` : '1px solid #e2e8f0',
                    background: isActive ? `${st.color}15` : isStageLocked ? '#f8fafc' : '#ffffff',
                    cursor: isStageLocked ? 'not-allowed' : 'pointer',
                    opacity: isStageLocked && !isActive ? 0.6 : 1,
                    textAlign: 'center',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: isActive ? st.color : '#334155' }}>
                    {st.label}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: isActive ? st.color : '#94a3b8', marginTop: '2px', lineHeight: 1.2 }}>
                    {st.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Stage Context Banner */}
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '8px',
            background:
              manageOppForm.stage === 'WON'
                ? '#f0fdf4'
                : manageOppForm.stage === 'LOST'
                  ? '#fef2f2'
                  : '#f8fafc',
            border: `1px solid ${manageOppForm.stage === 'WON'
                ? '#bbf7d0'
                : manageOppForm.stage === 'LOST'
                  ? '#fecaca'
                  : '#e2e8f0'
              }`,
          }}
        >
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1e293b' }}>
            💡 Stage Trigger & Ground Reality:
          </div>
          <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '4px', lineHeight: 1.5 }}>
            {manageOppForm.stage === 'DISCOVERY' &&
              'Requirement gathering phase. Sales representative interacts with client SPOC to understand specifications, quantity, and budget.'}
            {manageOppForm.stage === 'PROPOSAL' &&
              'Quotation phase. Representative has sent formal sales quote. Click "📄 Create / Open Quotation" below to view or generate QT document.'}
            {manageOppForm.stage === 'NEGOTIATION' &&
              'Commercial discussion phase. Client has received the quote and is discussing discounts, credit period, or scope modifications.'}
            {manageOppForm.stage === 'WON' &&
              'Deal successfully closed! Client has confirmed the Purchase Order (PO) or provided token advance payment. Ready for dispatch & billing.'}
            {manageOppForm.stage === 'LOST' &&
              'Deal dropped or lost to competitor. Reason can be tracked for future pipeline optimization.'}
          </div>
        </div>

        {/* Editable Deal Properties Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (isFinalized) return;
            handleUpdateOpportunityDetails();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
        >
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem', color: '#334155' }}>
              Deal / Opportunity Title
            </label>
            <input
              type="text"
              required
              disabled={isFinalized}
              value={manageOppForm.title}
              onChange={(e) => setManageOppForm({ ...manageOppForm, title: e.target.value })}
              style={{
                width: '100%',
                padding: '0.6rem 0.85rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '0.85rem',
                background: isFinalized ? '#f8fafc' : '#ffffff',
                color: isFinalized ? '#64748b' : '#0f172a',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem', color: '#334155' }}>
              Requirements &amp; Discovery Notes
            </label>
            <textarea
              rows={3}
              disabled={isFinalized}
              placeholder="Write client specifications, quantity, budget, timeline, and discussion details..."
              value={manageOppForm.requirements || ''}
              onChange={(e) => setManageOppForm({ ...manageOppForm, requirements: e.target.value })}
              style={{
                width: '100%',
                padding: '0.6rem 0.85rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '0.85rem',
                resize: 'vertical',
                background: isFinalized ? '#f8fafc' : '#ffffff',
                color: isFinalized ? '#64748b' : '#0f172a',
                fontFamily: 'inherit',
              }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem', color: '#334155' }}>
                Estimated Value
              </label>
              <input
                type="text"
                inputMode="decimal"
                disabled={isFinalized}
                placeholder="e.g. 850000"
                value={manageOppForm.value}
                onChange={(e) => setManageOppForm({ ...manageOppForm, value: sanitizeDecimal(e.target.value) })}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.85rem',
                  background: isFinalized ? '#f8fafc' : '#ffffff',
                  color: isFinalized ? '#64748b' : '#0f172a',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem', color: '#334155' }}>
                Win Probability
              </label>
              <select
                disabled={isFinalized}
                value={manageOppForm.probability}
                onChange={(e) => setManageOppForm({ ...manageOppForm, probability: e.target.value })}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: isFinalized ? '#f8fafc' : '#ffffff',
                  color: isFinalized ? '#64748b' : '#0f172a',
                  fontSize: '0.85rem',
                }}
              >
                <option value="25%">25% (Early Stage)</option>
                <option value="50%">50% (Proposal Active)</option>
                <option value="75%">75% (Shortlisted / Verbal)</option>
                <option value="90%">90% (Final Legal Review)</option>
                <option value="100%">100% (Signed)</option>
                <option value="0%">0% (Lost / Cancelled)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem', color: '#334155' }}>
                Target Closing Date
              </label>
              <input
                type="date"
                disabled={isFinalized}
                value={manageOppForm.expectedCloseDate}
                onChange={(e) => setManageOppForm({ ...manageOppForm, expectedCloseDate: e.target.value })}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.85rem',
                  background: isFinalized ? '#f8fafc' : '#ffffff',
                  color: isFinalized ? '#64748b' : '#0f172a',
                }}
              />
            </div>
          </div>

          {/* Existing Proposal / Quotation Status Box */}
          {canCreateQuotation && existingQuotation && (
            <div
              style={{
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                background: '#f5f3ff',
                border: '1px solid #ddd6fe',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#5b21b6' }}>
                  📄 Proposal Issued: {existingQuotation.quoteNo} ({existingQuotation.status})
                </div>
                <div style={{ fontSize: '0.75rem', color: '#6d28d9', marginTop: '2px' }}>
                  {existingQuotation.title} • Amount: ₹ {parseFloat(existingQuotation.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <Link
                href={`/sales/quotations?customer=${encodeURIComponent(viewingOpportunity.companyName)}&opportunityId=${encodeURIComponent(viewingOpportunity.id)}&quoteId=${encodeURIComponent(existingQuotation.id)}`}
                prefetch={false}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.45rem 0.85rem',
                  borderRadius: '6px',
                  background: '#7c3aed',
                  color: '#ffffff',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                <span>👁️</span> {isFinalized ? 'View Proposal ↗' : 'View / Update & Send ↗'}
              </Link>
            </div>
          )}

          {/* Proforma Invoice (PI) Section */}
          {canCreateQuotation && (existingProforma ? (
            <div
              style={{
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0369a1' }}>
                  🧾 Proforma Invoice (PI): {existingProforma.invoiceNo} ({existingProforma.status})
                </div>
                <div style={{ fontSize: '0.75rem', color: '#0284c7', marginTop: '2px' }}>
                  Amount: ₹ {parseFloat(existingProforma.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} • Advance Req: ₹ {parseFloat(existingProforma.advanceRequired || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={isProcessingPiAction}
                  onClick={() => onDownloadProformaPdf?.(existingProforma)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    padding: '0.45rem 0.8rem',
                    borderRadius: '6px',
                    background: '#0284c7',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <span>📥</span> Download PI PDF
                </button>
                <button
                  type="button"
                  disabled={isProcessingPiAction}
                  onClick={() => onSendProformaWhatsApp?.(existingProforma)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    padding: '0.45rem 0.8rem',
                    borderRadius: '6px',
                    background: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <span>💬</span> {isProcessingPiAction ? 'Sending...' : 'Send PI PDF (WhatsApp)'}
                </button>
              </div>
            </div>
          ) : (
            canCreateQuotation && !isFinalized && onIssueProforma && (
              <div
                style={{
                  padding: '0.65rem 1rem',
                  borderRadius: '8px',
                  background: '#f8fafc',
                  border: '1px dashed #cbd5e1',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <span style={{ fontSize: '0.78rem', color: '#475569', fontWeight: 600 }}>
                  Need a Proforma Invoice (PI) PDF to send on WhatsApp?
                </span>
                <button
                  type="button"
                  disabled={isProcessingPiAction}
                  onClick={onIssueProforma}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    padding: '0.42rem 0.85rem',
                    borderRadius: '6px',
                    background: '#0ea5e9',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <span>🧾</span> {isProcessingPiAction ? 'Generating PI...' : 'Generate Proforma Invoice (PI)'}
                </button>
              </div>
            )
          ))}

          {/* WhatsApp Message Box for Proposal & Negotiation Stages */}
          {!isFinalized && (currentStage === 'PROPOSAL' || currentStage === 'NEGOTIATION') && onSendOpportunityWhatsApp && (
            <div
              style={{
                padding: '0.9rem 1rem',
                borderRadius: '8px',
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
              }}
            >
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#166534', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span>💬</span>
                <span>
                  {currentStage === 'NEGOTIATION'
                    ? 'Send Negotiation Update on WhatsApp'
                    : 'Send Proposal / Quotation Summary on WhatsApp'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="Enter WhatsApp Number (e.g. 9876543210)"
                  value={manageOppForm.whatsappPhone || ''}
                  onChange={(e) => setManageOppForm({ ...manageOppForm, whatsappPhone: sanitizePhone10(e.target.value) })}
                  style={{
                    flex: '1 1 210px',
                    padding: '0.55rem 0.85rem',
                    borderRadius: '6px',
                    border: '1px solid #86efac',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: '0.84rem',
                  }}
                />
                <button
                  type="button"
                  disabled={isSendingOppWhatsApp}
                  onClick={onSendOpportunityWhatsApp}
                  style={{
                    padding: '0.55rem 1.05rem',
                    borderRadius: '6px',
                    background: isSendingOppWhatsApp ? '#86efac' : '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: isSendingOppWhatsApp ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>💬</span>
                  {isSendingOppWhatsApp
                    ? 'Sending...'
                    : currentStage === 'NEGOTIATION'
                      ? 'Send Negotiation on WhatsApp'
                      : 'Send Proposal on WhatsApp'}
                </button>
              </div>
            </div>
          )}

          {/* Client Updates & Final Submit */}
          <ClientUpdatesPanel
            updates={viewingOpportunity.clientUpdates || []}
            finalSubmitted={Boolean(viewingOpportunity.finalSubmitted)}
            finalSubmittedByName={viewingOpportunity.finalSubmittedByName || ''}
            finalSubmittedAt={viewingOpportunity.finalSubmittedAt || ''}
            isLocked={isFinalized}
            entityLabel="Opportunity"
            onAddUpdate={onAddClientUpdate ? (note) => onAddClientUpdate(viewingOpportunity.id, note) : null}
            onFinalSubmit={onFinalSubmit ? () => onFinalSubmit(viewingOpportunity.id) : null}
          />

          {/* Action buttons row */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: '0.5rem',
              flexWrap: 'wrap',
              gap: '0.75rem',
              paddingTop: '1rem',
              borderTop: '1px solid #e2e8f0',
            }}
          >
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {canCreateQuotation && !existingQuotation && !isFinalized && (
                <Link
                  href={`/sales/quotations?customer=${encodeURIComponent(viewingOpportunity.companyName)}&opportunityId=${encodeURIComponent(viewingOpportunity.id)}`}
                  prefetch={false}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.55rem 0.95rem',
                    borderRadius: '6px',
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    border: '1px solid #bfdbfe',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textDecoration: 'none',
                  }}
                >
                  <span>📄</span> Create Quotation ↗
                </Link>
              )}

              {!isFinalized && isManagerRole && (
                <>
                  <button
                    type="button"
                    disabled={isUpdatingOpportunity}
                    onClick={() => handleUpdateOpportunityDetails('WON')}
                    style={{
                      padding: '0.55rem 0.95rem',
                      borderRadius: '6px',
                      background: '#16a34a',
                      color: '#ffffff',
                      border: 'none',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    🏆 Mark WON
                  </button>

                  <button
                    type="button"
                    disabled={isUpdatingOpportunity}
                    onClick={() => handleUpdateOpportunityDetails('LOST')}
                    style={{
                      padding: '0.55rem 0.95rem',
                      borderRadius: '6px',
                      background: '#ffffff',
                      color: '#dc2626',
                      border: '1px solid #fca5a5',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    ❌ Mark LOST
                  </button>
                </>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '0.6rem 1.25rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
              {!isFinalized && (
                <button
                  type="submit"
                  disabled={isUpdatingOpportunity}
                  style={{
                    padding: '0.6rem 1.4rem',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#7f22fe',
                    color: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {isUpdatingOpportunity ? 'Saving...' : 'Save Deal Updates'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
}
