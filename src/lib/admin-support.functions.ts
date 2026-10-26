import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requirePermission } from './admin-access.server';
import { callerIp } from './learning-guard.server';
import { adminQuery, adminAtomicDocuments, adminSetDoc, verifyIdToken } from './firebase-admin.server';
import { searchSupportUsers, supportAccount, performSupportAction } from './admin-support.server';
import { supportId, supportActionSchema, supportFields, issueSchema, sanitizeSupportText } from './support-policy';
const token = z.object({ idToken: z.string().min(20) });
export const supportSearch = createServerFn({ method: 'POST' }).inputValidator(token.extend({ query: z.string().trim().min(2).max(128) })).handler(async ({ data }) => searchSupportUsers(await requirePermission(data.idToken,'users.read',await callerIp()), data.query));
export const supportDetail = createServerFn({ method: 'POST' }).inputValidator(token.extend({ uid: supportId })).handler(async ({ data }) => supportAccount(await requirePermission(data.idToken,'users.read',await callerIp()), data.uid));
export const supportCapabilities = createServerFn({ method: 'POST' }).inputValidator(token).handler(async ({ data }) => {
 const identity = await requirePermission(data.idToken,'users.read',await callerIp());
 return { role: identity.role, permissions: identity.permissions };
});
export const supportMutate = createServerFn({ method: 'POST' }).inputValidator(supportActionSchema).handler(async ({ data }) => performSupportAction(data,await callerIp()));
export const supportFeed = createServerFn({ method: 'POST' }).inputValidator(token.extend({ reference: z.string().trim().max(100).default('') })).handler(async ({ data }) => {
 await requirePermission(data.idToken,'diagnostics.read',await callerIp());
 const rows = await adminQuery({ from: [{ collectionId: 'adminIssues' }], ...(data.reference ? { where: { fieldFilter: { field: { fieldPath: 'refCode' }, op: 'EQUAL', value: { stringValue: data.reference } } } } : {}), limit: 100 });
 const issues = await adminQuery({ from: [{ collectionId: 'supportIssues' }], ...(data.reference ? { where: { fieldFilter: { field: { fieldPath: 'refCode' }, op: 'EQUAL', value: { stringValue: data.reference } } } } : {}), limit: 100 });
 return [...rows,...issues].map(r => supportFields(r,['id','refCode','subject','description','status','assignedTo','route','step','safeCode','httpStatus','appVersion','androidVersion','createdAt']));
});
export const supportTriage = createServerFn({ method: 'POST' }).inputValidator(token.extend({ id: supportId, status: z.enum(['open','in-progress','resolved']), assignedTo: supportId.optional(), reason: z.string().trim().min(4).max(500), requestId: z.string().uuid() })).handler(async ({ data }) => {
 const identity = await requirePermission(data.idToken,'support.tickets',await callerIp());
 const path = `supportIssues/${data.id}`, op = `supportOperations/${identity.uid}_${data.requestId}`, audit = `adminAudit/triage_${identity.uid}_${data.requestId}`;
 const signature = JSON.stringify({ id: data.id, status: data.status, assignedTo: data.assignedTo ?? '', reason: data.reason });
 return adminAtomicDocuments([path,op,audit], docs => {
  if (docs[op]) { if (docs[op].signature !== signature) throw new Error('Request ID already used.'); return { patches: {}, result: { ok: true } }; }
  if (!docs[path]) throw new Error('Only authenticated support issues can be assigned here.');
  const after = { status: data.status, assignedTo: data.assignedTo ?? identity.uid, updatedAt: new Date().toISOString() };
  return { patches: { [path]: after, [op]: { signature }, [audit]: { actorUid: identity.uid, actorEmail: identity.email, role: identity.role, action: 'support.triage', target: String(docs[path]?.uid ?? ''), summary: sanitizeSupportText(data.reason), before: JSON.stringify(supportFields(docs[path],['status','assignedTo'])), after: JSON.stringify(after), createdAt: new Date().toISOString() } }, result: { ok: true } };
 });
});
export const submitSupportIssue = createServerFn({ method: 'POST' }).inputValidator(token.merge(issueSchema)).handler(async ({ data }) => {
 const user = await verifyIdToken(data.idToken);
 const { enforceRateLimit } = await import('./guard.server');
 await enforceRateLimit('support-intake', user.uid, 10, 60_000);
 return recordSupportIssue(user.uid,data);
});
export async function recordSupportIssue(uid: string, data: z.infer<typeof issueSchema>) {
 const path = `supportIssues/${uid}_${data.requestId}`, refCode = `BQ-${data.requestId}`;
 await adminAtomicDocuments([path], docs => ({ patches: docs[path] ? {} : { [path]: { uid, refCode, subject: sanitizeSupportText(data.subject), description: sanitizeSupportText(data.description), category: data.category, correlationCode: data.correlationCode, status: 'open', createdAt: new Date().toISOString() } }, result: null }));
 return { ok: true, refCode };
}

export const getMySupportReplies = createServerFn({ method: 'POST' }).inputValidator(token).handler(async ({ data }) => {
 const user = await verifyIdToken(data.idToken);
 const rows = await adminQuery({ from: [{ collectionId: 'supportReplies' }], where: { fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: { stringValue: user.uid } } }, limit: 50 });
 const visible = rows.filter(row => row.visibleToUser === true);
 await Promise.all(visible.filter(row => row.id).map(row => adminSetDoc(`supportReplies/${row.id}`, { read: true, readAt: new Date().toISOString() }, true).catch(() => undefined)));
 return visible.map(row => supportFields({ ...row, read: true }, ['id','message','createdAt','read'])).sort((a,b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
});
