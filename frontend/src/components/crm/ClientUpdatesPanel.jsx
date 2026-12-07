'use client';

import { useState } from 'react';

export default function ClientUpdatesPanel({
  updates = [],
  finalSubmitted = false,
  finalSubmittedByName = '',
  finalSubmittedAt = '',
  isLocked = false,
  onAddUpdate,
  onFinalSubmit,
  entityLabel = 'Lead',
}) {
  const [showAddBox, setShowAddBox] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [isSubmittingFinal, setIsSubmittingFinal] = useState(false);

  const locked = Boolean(finalSubmitted || isLocked);
  const list = Array.isArray(updates)
    ? updates
    : typeof updates === 'string' && updates.trim()
      ? (() => {
          try {
            const parsed = JSON.parse(updates);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })()
      : [];

  const handleSaveDetail = async () => {
    const clean = noteText.trim();
    if (!clean || !onAddUpdate || locked) return;
    setIsSavingNote(true);
    try {
      await onAddUpdate(clean);
      setNoteText('');
      setShowAddBox(false);
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleFinalSubmitClick = async () => {
    if (!onFinalSubmit || locked) return;
    const ok = window.confirm(
      `Final Submit this ${entityLabel}? Once submitted, no further changes can be made and it will be sent to Team Leader / Department Head / Admin for next-step assignment.`
    );
    if (!ok) return;
    setIsSubmittingFinal(true);
    try {
      await onFinalSubmit();
    } finally {
      setIsSubmittingFinal(false);
    }
  };

  return (
    <div
      style={{
        padding: '0.95rem 1rem',
        borderRadius: '10px',
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <span>💬</span>
          <span>Client Updates &amp; Discussion History</span>
          <span
            style={{
              fontSize: '0.72rem',
              padding: '2px 8px',
              borderRadius: '999px',
              background: '#f1f5f9',
              color: '#475569',
              fontWeight: 700,
            }}
          >
            {list.length}
          </span>
        </div>

        {!locked && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {!showAddBox && onAddUpdate && (
              <button
                type="button"
                onClick={() => setShowAddBox(true)}
                style={{
                  padding: '0.42rem 0.85rem',
                  borderRadius: '6px',
                  border: '1px solid #7f22fe',
                  background: '#faf5ff',
                  color: '#7f22fe',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                + Add Detail
              </button>
            )}
            {onFinalSubmit && (
              <button
                type="button"
                disabled={isSubmittingFinal}
                onClick={handleFinalSubmitClick}
                style={{
                  padding: '0.42rem 0.9rem',
                  borderRadius: '6px',
                  border: 'none',
                  background: isSubmittingFinal ? '#94a3b8' : '#059669',
                  color: '#ffffff',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: isSubmittingFinal ? 'wait' : 'pointer',
                }}
              >
                {isSubmittingFinal ? 'Submitting...' : '✅ Final Submit'}
              </button>
            )}
          </div>
        )}
      </div>

      {finalSubmitted && (
        <div
          style={{
            padding: '0.6rem 0.85rem',
            borderRadius: '8px',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '0.79rem',
            fontWeight: 700,
          }}
        >
          🔒 Final Submitted{finalSubmittedByName ? ` by ${finalSubmittedByName}` : ''}
          {finalSubmittedAt ? ` on ${new Date(finalSubmittedAt).toLocaleString('en-IN')}` : ''} — Locked (No further changes allowed).
        </div>
      )}

      {/* Previous updates always visible above */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.55rem',
          maxHeight: '210px',
          overflowY: 'auto',
          paddingRight: '0.2rem',
        }}
      >
        {list.length === 0 ? (
          <div style={{ fontSize: '0.8rem', color: '#94a3b8', fontStyle: 'italic', padding: '0.4rem 0' }}>
            No client conversation updates logged yet. Click &ldquo;+ Add Detail&rdquo; to log a discussion.
          </div>
        ) : (
          list.map((entry, idx) => (
            <div
              key={entry.id || idx}
              style={{
                padding: '0.6rem 0.8rem',
                borderRadius: '8px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderLeft: '3px solid #7f22fe',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#334155' }}>
                  #{idx + 1} · 👤 {entry.authorName || 'Representative'}
                </span>
                <span style={{ fontSize: '0.71rem', color: '#64748b' }}>
                  {entry.createdAt ? new Date(entry.createdAt).toLocaleString('en-IN') : ''}
                </span>
              </div>
              <div style={{ fontSize: '0.83rem', color: '#0f172a', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                {entry.note}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add Detail Input Box */}
      {!locked && showAddBox && (
        <div
          style={{
            padding: '0.75rem',
            borderRadius: '8px',
            background: '#faf5ff',
            border: '1px solid #e9d5ff',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <textarea
            rows={3}
            placeholder={`Enter client update / conversation details for this ${entityLabel}...`}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            style={{
              width: '100%',
              padding: '0.55rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: '0.84rem',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => {
                setShowAddBox(false);
                setNoteText('');
              }}
              style={{
                padding: '0.42rem 0.85rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#475569',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSavingNote || !noteText.trim()}
              onClick={handleSaveDetail}
              style={{
                padding: '0.42rem 0.95rem',
                borderRadius: '6px',
                border: 'none',
                background: isSavingNote || !noteText.trim() ? '#cbd5e1' : '#7f22fe',
                color: '#ffffff',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: isSavingNote || !noteText.trim() ? 'not-allowed' : 'pointer',
              }}
            >
              {isSavingNote ? 'Saving...' : 'Save Detail'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
