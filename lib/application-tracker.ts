export const APPLICATION_STATUSES = ['saved', 'applied', 'interview', 'offer', 'rejected', 'archived'] as const;

export type ApplicationStatus = typeof APPLICATION_STATUSES[number];

export type ApplicationRecord = {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  jobUrl: string;
  appliedAt: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type ApplicationInput = {
  company: string;
  role: string;
  status?: ApplicationStatus;
  jobUrl?: string;
  appliedAt?: string;
  notes?: string;
};

export function isApplicationStatus(value: unknown): value is ApplicationStatus {
  return typeof value === 'string' && APPLICATION_STATUSES.includes(value as ApplicationStatus);
}

function normalizeJobUrl(value: string | undefined) {
  const url = value?.trim() ?? '';
  if (url && !/^https?:\/\//i.test(url)) throw new Error('Job URL must start with http:// or https://.');
  return url;
}

export function createApplication(input: ApplicationInput, id: string, now = new Date().toISOString()): ApplicationRecord {
  const company = input.company.trim();
  const role = input.role.trim();
  if (!company || !role) throw new Error('Enter both a company and a role.');
  const status = input.status ?? 'saved';
  if (!isApplicationStatus(status)) throw new Error('Choose a valid application status.');
  return {
    id,
    company,
    role,
    status,
    jobUrl: normalizeJobUrl(input.jobUrl),
    appliedAt: input.appliedAt ?? '',
    notes: input.notes?.trim() ?? '',
    createdAt: now,
    updatedAt: now,
  };
}

export function updateApplication(record: ApplicationRecord, patch: Partial<ApplicationInput>, now = new Date().toISOString()): ApplicationRecord {
  const next = { ...record, ...patch };
  if (!next.company.trim() || !next.role.trim()) throw new Error('Company and role cannot be empty.');
  if (patch.status !== undefined && !isApplicationStatus(patch.status)) throw new Error('Choose a valid application status.');
  const jobUrl = normalizeJobUrl(next.jobUrl);
  return {
    ...next,
    company: next.company.trim(),
    role: next.role.trim(),
    jobUrl,
    notes: next.notes.trim(),
    updatedAt: now,
  };
}

export function parseApplications(value: unknown): ApplicationRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const candidate = item as Partial<ApplicationRecord>;
    if (typeof candidate.id !== 'string' || typeof candidate.company !== 'string' || typeof candidate.role !== 'string' || !isApplicationStatus(candidate.status)) return [];
    return [{
      id: candidate.id,
      company: candidate.company,
      role: candidate.role,
      status: candidate.status,
      jobUrl: typeof candidate.jobUrl === 'string' && /^https?:\/\//i.test(candidate.jobUrl) ? candidate.jobUrl : '',
      appliedAt: typeof candidate.appliedAt === 'string' ? candidate.appliedAt : '',
      notes: typeof candidate.notes === 'string' ? candidate.notes : '',
      createdAt: typeof candidate.createdAt === 'string' ? candidate.createdAt : '',
      updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : '',
    }];
  });
}

function csvCell(value: string) {
  // Prevent spreadsheet programs from interpreting user text as a formula.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function applicationsToCsv(records: ApplicationRecord[]): string {
  const header = ['Company', 'Role', 'Status', 'Job URL', 'Applied date', 'Notes', 'Updated'];
  const rows = records.map((record) => [record.company, record.role, record.status, record.jobUrl, record.appliedAt, record.notes, record.updatedAt]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}
