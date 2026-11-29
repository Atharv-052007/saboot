import { describe, expect, it } from 'vitest';
import { canVerify, computeVerdict, AUTHORITY_TRANSITIONS } from '../src/services/verification/verdict';
import type { Complaint, EvidenceCheck, User, Verification } from '../src/types';

const pass: EvidenceCheck[] = [{ code: 'E1', label: 'Exact duplicate', result: 'PASS', detail: '' }];
const warn: EvidenceCheck[] = [...pass, { code: 'E3', label: 'Capture date', result: 'WARN', detail: '' }];
const fail: EvidenceCheck[] = [{ code: 'E2', label: 'Visual similarity', result: 'FAIL', detail: '' }];
const v = (userId: string, vote: 'FIXED' | 'NOT_FIXED'): Verification => ({ id: userId, complaintId: 'C', evidenceId: 'E', userId, vote, comment: '', at: '' });

describe('computeVerdict', () => {
  it('0 votes stays pending', () => expect(computeVerdict(pass, []).status).toBe('PENDING_VERIFICATION'));
  it('1 fixed vote stays pending', () => expect(computeVerdict(pass, [v('a', 'FIXED')]).status).toBe('PENDING_VERIFICATION'));
  it('2 fixed votes verify', () => expect(computeVerdict(pass, [v('a', 'FIXED'), v('b', 'FIXED')]).status).toBe('VERIFIED_FIXED'));
  it('2 fixed with a WARN still verify', () => expect(computeVerdict(warn, [v('a', 'FIXED'), v('b', 'FIXED')]).status).toBe('VERIFIED_FIXED'));
  it('2 not fixed is not verified', () => expect(computeVerdict(pass, [v('a', 'NOT_FIXED'), v('b', 'NOT_FIXED')]).status).toBe('NOT_VERIFIED'));
  it('conflicting votes are disputed', () => expect(computeVerdict(pass, [v('a', 'FIXED'), v('b', 'NOT_FIXED')]).status).toBe('DISPUTED'));
  it('flagged evidence + 2 fixed is disputed, never verified', () => expect(computeVerdict(fail, [v('a', 'FIXED'), v('b', 'FIXED')]).status).toBe('DISPUTED'));
  it('flagged evidence alone does not auto-reject', () => expect(computeVerdict(fail, []).status).toBe('PENDING_VERIFICATION'));
  it('flagged evidence + 2 not fixed is not verified', () => expect(computeVerdict(fail, [v('a', 'NOT_FIXED'), v('b', 'NOT_FIXED')]).status).toBe('NOT_VERIFIED'));
});

const user = (id: string, role: User['role'] = 'community'): User => ({ id, name: id, role, affiliation: '', email: '' });
const complaint: Complaint = {
  id: 'C', title: 't', category: 'Streetlight', description: '', area: 'Kothrud', landmark: '', observedAt: '', createdAt: '',
  reporterId: 'rep', anonymous: false, status: 'PENDING_VERIFICATION', department: 'PMC Electrical', assigneeId: 'auth', assignedAt: '', slaHours: 72,
  beforePhotoId: null, evidence: [{ id: 'E', photoId: 'p', notes: '', submittedBy: 'auth', submittedAt: '', checks: pass }], timeline: [], escalations: [], verifiedAt: null, demo: false,
};

describe('canVerify', () => {
  it('allows an independent member', () => expect(canVerify(complaint, user('x'), []).ok).toBe(true));
  it('rejects the reporter', () => expect(canVerify(complaint, user('rep'), []).ok).toBe(false));
  it('rejects a second vote by the same user', () => expect(canVerify(complaint, user('x'), [v('x', 'FIXED')]).ok).toBe(false));
  it('rejects the authority role', () => expect(canVerify(complaint, user('auth', 'authority'), []).ok).toBe(false));
  it('rejects admin', () => expect(canVerify(complaint, user('ad', 'admin'), []).ok).toBe(false));
  it('rejects a third vote', () => expect(canVerify(complaint, user('z'), [v('x', 'FIXED'), v('y', 'FIXED')]).ok).toBe(false));
  it('rejects before evidence exists', () => expect(canVerify({ ...complaint, status: 'IN_PROGRESS' }, user('x'), []).ok).toBe(false));
});

describe('authority transitions', () => {
  it('never include a verdict status', () => {
    const all = Object.values(AUTHORITY_TRANSITIONS).flat();
    expect(all).not.toContain('VERIFIED_FIXED');
    expect(all).not.toContain('PENDING_VERIFICATION');
  });
});
