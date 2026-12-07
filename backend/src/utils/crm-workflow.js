import crypto from 'node:crypto';

export function isManagerUser(currentUser = {}) {
  const role = currentUser?.role || currentUser?.accessRole || '';
  return ['SUPER_ADMIN', 'COMPANY_ADMIN', 'DEPARTMENT_HEAD', 'SERVICE_HEAD', 'TEAM_LEADER'].includes(role);
}

export function parseClientUpdates(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function buildClientUpdateEntry(note, currentUser = {}) {
  return {
    id: crypto.randomUUID(),
    note: String(note).trim(),
    authorName: currentUser.name || currentUser.organizationName || 'Representative',
    authorRole: currentUser.role || 'EMPLOYEE',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Shared handler for clientUpdates append + finalSubmit lock across CRM entities.
 */
export function applyWorkflowUpdates(existing, data = {}, currentUser = {}, entityLabel = 'record') {
  if (existing.finalSubmitted) {
    const err = new Error(`This ${entityLabel} is Final Submitted and locked. No further changes are allowed.`);
    err.statusCode = 400;
    throw err;
  }

  const updateFields = {};
  const hasClientUpdate = typeof data.addClientUpdate === 'string' && data.addClientUpdate.trim().length > 0;
  const isFinalSubmit = data.finalSubmit === true;

  if (hasClientUpdate) {
    const existingUpdates = parseClientUpdates(existing.clientUpdates);
    updateFields.clientUpdates = [...existingUpdates, buildClientUpdateEntry(data.addClientUpdate, currentUser)];
  }

  if (isFinalSubmit) {
    updateFields.finalSubmitted = true;
    updateFields.finalSubmittedAt = new Date();
    updateFields.finalSubmittedById =
      currentUser.userId || currentUser.id ? String(currentUser.userId || currentUser.id) : null;
    updateFields.finalSubmittedByName = currentUser.name || currentUser.organizationName || 'Representative';
  }

  return { updateFields, hasClientUpdate, isFinalSubmit };
}

/**
 * Employees only see records assigned to them that are not yet finalSubmitted.
 * Managers (Team Leader, Department Head, Company Admin) see all records.
 */
export function filterRecordsForEmployee(records = [], currentUser = {}) {
  if (currentUser?.role !== 'EMPLOYEE') {
    return records;
  }
  const empName = String(currentUser.name || '').trim().toLowerCase();
  const empEmail = String(currentUser.email || '').trim().toLowerCase();
  return records.filter((item) => {
    if (item.finalSubmitted) return false;
    const assignee = String(item.assignedTo || '').trim().toLowerCase();
    return Boolean(assignee && ((empName && assignee === empName) || (empEmail && assignee === empEmail)));
  });
}
