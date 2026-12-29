import { describe, expect, it } from 'vitest';
import {
  applicationsToCsv,
  createApplication,
  parseApplications,
  updateApplication,
} from '@/lib/application-tracker';

describe('application tracker', () => {
  it('creates, updates, and exports a local application record', () => {
    const created = createApplication({ company: ' Example Co ', role: ' Engineer ', notes: ' Referral ' }, 'job-1', '2026-12-28T00:00:00.000Z');
    expect(created.company).toBe('Example Co');
    expect(created.status).toBe('saved');
    const updated = updateApplication(created, { status: 'interview', notes: 'Phone screen' }, '2026-12-29T00:00:00.000Z');
    expect(updated.status).toBe('interview');
    expect(applicationsToCsv([updated])).toContain('"Example Co","Engineer","interview"');
    expect(applicationsToCsv([{ ...updated, company: '=FORMULA' }])).toContain('"\'=FORMULA"');
  });

  it('rejects incomplete records and ignores malformed saved data', () => {
    expect(() => createApplication({ company: '', role: 'Engineer' }, 'job-1')).toThrow('company');
    expect(() => createApplication({ company: 'Co', role: 'Role', jobUrl: 'javascript:alert(1)' }, 'job-1')).toThrow('http');
    expect(parseApplications([{ id: 'bad' }, null, { id: 'ok', company: 'Co', role: 'Role', status: 'applied' }])).toHaveLength(1);
  });
});
