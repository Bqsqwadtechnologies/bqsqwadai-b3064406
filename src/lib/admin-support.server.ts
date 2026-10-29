import { adminGetDoc, adminQuery, adminAtomicDocuments } from './firebase-admin.server';
import { requirePermission, projectUser, auditLog, type AdminIdentity } from './admin-access.server';
import { supportFields, supportPermission, sanitizeSupportText, type SupportAccountView, type SupportAction, type SupportSearchRow } from './support-policy';

const profileKeys = ['uid','userId','customerId','accountId','email','fullName','accountStatus','subscriptionPlan','suspended','credits','subCredits','subExpiresAt','createdAt','lastLogin','lastSeen','onlineStatus','emailVerified'] as const;
async function scoped(collectionId: string, field: string, value: string) {
  return adminQuery({ from: [{ collectionId }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } }, limit: 100 });
}
export async function searchSupportUsers(identity: AdminIdentity, query: string): Promise<SupportSearchRow[]> {
  const matches = new Map<string, Record<string, unknown>>();
  if (/^[A-Za-z0-9_-]{1,128}$/.test(query)) {
    const direct = await adminGetDoc(`users/${query}`);
    if (direct) matches.set(query, { ...direct, uid: query });
  }
  for (const field of ['email','userId','customerId','accountId','uid']) {
    const rows = await scoped('users', field, field === 'email' ? query.toLowerCase() : query);
    for (const row of rows) matches.set(String(row.id), { ...row, uid: row.id });
  }
  await auditLog({ ...identity, actorUid: identity.uid, actorEmail: identity.email, action: 'support.search', target: 'users', summary: 'Exact account lookup', after: { count: matches.size } });
  return [...matches.values()].slice(0,20).map(row => ({ ...supportFields(projectUser(identity, row), profileKeys), uid: String(row.uid) }));
}
export async function supportAccount(identity: AdminIdentity, uid: string): Promise<SupportAccountView> {
  const profile = await adminGetDoc(`users/${uid}`);
  if (!profile) throw new Error('Account not found.');
  const unavailable: string[] = [];
  async function read<T>(name: string, fn: () => Promise<T>, fallback: T): Promise<T> {
    try { return await fn(); } catch { unavailable.push(name); return fallback; }
  }
  const billing = identity.permissions.includes('billing.read');
  const [ledger, purchases, play, issues, notes, replies, devices, history] = await Promise.all([
    billing ? read('Ledger', () => scoped('creditTransactions','uid',uid), []) : [],
    billing ? read('Purchases', () => scoped('purchases','uid',uid), []) : [],
    read('Play entitlement', () => adminGetDoc(`entitlements/${uid}`), null),
    read('Issues', () => scoped('supportIssues','uid',uid), []),
    read('Notes', () => scoped('supportNotes','uid',uid), []),
    read('Replies', () => scoped('supportReplies','uid',uid), []),
    read('Device metadata', () => adminGetDoc(`signInDevices/${uid}`), null),
    read('Audit history', () => scoped('adminAudit','target',uid), []),
  ]);
  await auditLog({ actorUid: identity.uid, actorEmail: identity.email, role: identity.role, action: 'support.account_read', target: uid, summary: 'Read scoped support account', ip: identity.ip });
  return { profile: supportFields(projectUser(identity, { ...profile, uid }), profileKeys),
    ledger: ledger.map(r => ({ ...supportFields(r,['id','type','feature','credits','balanceAfter','reason','createdAt']), id: String(r.id ?? '') })),
    purchases: purchases.map(r => ({ ...supportFields(r,['id','provider','planId','status','fulfilledAt','amount','currency','createdAt']), id: String(r.id ?? '') })),
    play: supportFields(play,['source','planId','productId','basePlanId','state','endDate','autoRenewEnabled']),
    issues: issues.map(r => ({ ...supportFields(r,['id','refCode','subject','description','category','status','assignedTo','createdAt']), id: String(r.id ?? '') })),
    notes: notes.map(r => ({ ...supportFields(r,['id','reason','actorUid','createdAt']), id: String(r.id ?? '') })),
    replies: replies.map(r => ({ ...supportFields(r,['id','message','actorUid','actorEmail','createdAt','read']), id: String(r.id ?? '') })),
    history: history.map(r => ({ ...supportFields(r,['id','action','summary','actorEmail','before','after','createdAt']), id: String(r.id ?? '') })),
    deviceCount: Array.isArray(devices?.devices) ? devices.devices.length : null,
    unavailable, billingAvailable: billing,
    connectorStatus: 'Unavailable: the connected service has no delegated support status endpoint. User authorization is required.',
    sessionStatus: 'Only last-login, last-seen and known-device counts are available; active user sessions are not exposed.',
  };
}
export async function performSupportAction(input: SupportAction, ip: string | null) {
  const identity = await requirePermission(input.idToken, supportPermission(input.action), ip);
  const account = `users/${input.uid}`;
  const operation = `supportOperations/${identity.uid}_${input.requestId}`;
  const audit = `adminAudit/support_${identity.uid}_${input.requestId}`;
  const note = `supportNotes/${identity.uid}_${input.requestId}`;
  const reply = `supportReplies/${input.uid}_${input.requestId}`;
  const ledger = `creditTransactions/support_${identity.uid}_${input.requestId}`;
  const signature = JSON.stringify({ uid: input.uid, action: input.action, credits: input.credits ?? null, reason: input.reason });
  const now = new Date().toISOString();
  return adminAtomicDocuments([account, operation, audit, note, reply, ledger, `adminAccounts/${input.uid}`], docs => {
    if (docs[operation]) {
      if (docs[operation].signature !== signature) throw new Error('Request ID already used for a different action.');
      return { patches: {}, result: { ok: true, replay: true } };
    }
    const current = docs[account];
    if (!current) throw new Error('Account not found.');
    if (input.action !== 'note' && (input.uid === identity.uid || docs[`adminAccounts/${input.uid}`] || current.isAdmin === true || current.role === 'super_admin'))
      throw new Error('Protected administrator accounts require owner review; support cannot modify them.');
    const reason = sanitizeSupportText(input.reason);
    const patches: Record<string, Record<string, unknown>> = {};
    const before = supportFields(current, ['credits','suspended','accountStatus']);
    let after: Record<string, unknown> = {};
    if (input.action === 'suspend' || input.action === 'reactivate') {
      after = { suspended: input.action === 'suspend', accountStatus: input.action === 'suspend' ? 'suspended' : 'active' };
      patches[account] = { ...after, updatedAt: now };
    } else if (input.action === 'grant' || input.action === 'remove') {
      const amount = input.credits ?? 0;
      const prior = Number(current.credits) || 0;
      const delta = input.action === 'grant' ? amount : -amount;
      if (prior + delta < 0) throw new Error('Correction exceeds permanent credits. Subscription and daily buckets cannot be modified here.');
      after = { credits: prior + delta };
      patches[account] = { ...after, updatedAt: now };
      patches[ledger] = { uid: input.uid, type: delta > 0 ? 'admin_grant' : 'admin_adjustment', feature: 'support-correction', credits: delta, balanceAfter: prior + delta, reason, adminUid: identity.uid, createdAt: now };
    } else if (input.action === "reply") {
      patches[reply] = { uid: input.uid, message: reason, actorUid: identity.uid, actorEmail: identity.email, visibleToUser: true, read: false, createdAt: now };
    } else patches[note] = { uid: input.uid, reason, actorUid: identity.uid, createdAt: now };
    patches[operation] = { signature, createdAt: now };
    patches[audit] = { actorUid: identity.uid, actorEmail: identity.email, role: identity.role, action: `support.${input.action}`, target: input.uid, summary: reason, before: JSON.stringify(before), after: JSON.stringify(after), severity: input.action === 'note' ? 'info' : 'sensitive', createdAt: now };
    return { patches, result: { ok: true, replay: false } };
  });
}
