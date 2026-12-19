import { describe, expect, it } from 'vitest';
import { calendarIssues, can, checkContent, composeCaption, findPrivateData, transitionPermission, zonedToUtc } from '../src';

const base = { platform: 'facebook', policy: 'general' as const, facts: ['Founded in 2016', 'Open 24/7', 'Serves 1,200 clients'] };
describe('claim checks', () => {
  it('accepts verified numbers in another format and flags the rest', () => {
    const f = checkContent({ ...base, caption: 'We serve 1200 clients, open 24/7, with 99.2% accuracy from $49.' }).flags.map((x) => x.text);
    expect(f).toEqual(expect.arrayContaining(['99.2%']));
    expect(f.some((x) => x.startsWith('$49'))).toBe(true);
    expect(f).not.toContain('1200 clients');
    expect(f).not.toContain('24/7');
  });
  it('blocks placeholders, medical advice for healthcare, and text that is too long', () => {
    const r = checkContent({ ...base, platform: 'x', policy: 'healthcare', caption: `Stop taking your pills. Price [PRICE TO CONFIRM] ${'a'.repeat(300)}` });
    expect(r.flags.filter((f) => f.severity === 'block').map((f) => f.kind).sort()).toEqual(['length', 'medical', 'placeholder']);
  });
  it('marks every news post and Urdu political words as sensitive', () => {
    expect(checkContent({ ...base, policy: 'news', caption: 'Rain today' }).sensitive).toBe(true);
    expect(checkContent({ ...base, caption: 'وزیر اعظم کا اعلان' }).sensitive).toBe(true);
    expect(checkContent({ ...base, caption: 'Rain today' }).sensitive).toBe(false);
  });
  it('finds private data but not ordinary phone numbers or dates', () => {
    expect(findPrivateData('SSN 123-45-6789')).toHaveLength(1);
    expect(findPrivateData('CNIC 35202-1234567-1')).toHaveLength(1);
    expect(findPrivateData('Patient: Jane Doe, MRN: 8837261')).toHaveLength(2);
    expect(findPrivateData('Call (409) 340-0192 by 12/05/2026 about patient intake')).toEqual([]);
  });
  it('composes the text without repeating parts', () => {
    expect(composeCaption({ hook: 'Hi', caption: 'Hi there', cta: 'Call us', hashtags: ['a b', '#c'] })).toBe('Hi there\n\nCall us\n\n#ab #c');
  });
});
describe('states, roles and calendar', () => {
  it('only allows real moves', () => {
    expect(transitionPermission('draft', 'approved')).toBeNull();
    expect(transitionPermission('generated', 'published')).toBeNull();
    expect(transitionPermission('pending_approval', 'approved')).toBe('content.approve');
  });
  it('company-limited admins lose organisation-wide rights', () => {
    expect(can('admin', 'ai.configure')).toBe(true);
    expect(can('admin', 'ai.configure', true)).toBe(false);
    expect(can('client', 'content.write')).toBe(false);
  });
  it('handles daylight saving', () => {
    expect(zonedToUtc('2027-01-10', '09:00', 'America/Chicago').toISOString()).toBe('2027-01-10T15:00:00.000Z');
    expect(zonedToUtc('2027-07-10', '09:00', 'America/Chicago').toISOString()).toBe('2027-07-10T14:00:00.000Z');
    expect(zonedToUtc('2027-07-10', '09:00', 'Asia/Karachi').toISOString()).toBe('2027-07-10T04:00:00.000Z');
  });
  it('finds conflicts, duplicates and gaps inside one company only', () => {
    const p = (id: string, ws: string, at: string, caption = id) => ({ id, workspaceId: ws, platform: 'x', title: id, caption, scheduledAt: at, status: 'scheduled' });
    const same = 'Check patient eligibility before every single visit this week';
    const r = calendarIssues([p('a', '1', '2027-01-01T10:00:00Z', same), p('b', '1', '2027-01-01T10:30:00Z'), p('c', '2', '2027-01-01T10:10:00Z', same), p('d', '1', '2027-01-04T10:00:00Z', `${same}!`)], { from: '2027-01-01', to: '2027-01-31', tz: 'UTC' });
    expect(r.filter((i) => i.kind === 'conflict').map((i) => i.postIds)).toEqual([['a', 'b']]);
    expect(r.filter((i) => i.kind === 'duplicate').map((i) => i.postIds)).toEqual([['a', 'd']]);
    expect(r.filter((i) => i.kind === 'gap').map((i) => i.date)).toEqual(['2027-01-02', '2027-01-03']);
  });
});
