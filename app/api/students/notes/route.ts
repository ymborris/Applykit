import { ApiError, apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { examPlanner } from '@/lib/students';

function clean(value: unknown, label: string, max: number) {
  if (typeof value !== 'string') throw new ApiError(`${label} must be text.`, 400);
  if (value.length > max) throw new ApiError(`${label} exceeds ${max} characters.`, 400);
  return value;
}

export async function GET(request: Request) {
  try {
    const user = await getRequestUser(request);
    const { data, error } = await getServerSupabase().from('student_notes').select('notes,exam_date,study_days,plan,updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    return Response.json({
      notes: data?.notes ?? { notes: '', cues: '', summary: '' },
      examDate: data?.exam_date ?? null,
      studyDays: data?.study_days ?? 7,
      plan: data?.plan ?? [],
    });
  } catch (caught) { return apiErrorResponse(caught); }
}

export async function PUT(request: Request) {
  try {
    const user = await getRequestUser(request);
    const body = await request.json().catch(() => null) as { notes?: unknown; examDate?: string | null; studyDays?: number; plan?: unknown } | null;
    if (!body) throw new ApiError('Invalid notes payload.', 400);
    const raw = body.notes as { notes?: string; cues?: string; summary?: string } | undefined;
    const notes = { notes: clean(raw?.notes, 'Notes', 100000), cues: clean(raw?.cues, 'Cues', 100000), summary: clean(raw?.summary, 'Summary', 100000) };
    if (body.examDate !== undefined && body.examDate !== null && typeof body.examDate !== 'string') {
      throw new ApiError('Use a valid ISO exam date.', 400);
    }
    const examDate = body.examDate || null;
    if (body.plan !== undefined && !Array.isArray(body.plan)) {
      throw new ApiError('The study plan must be an array.', 400);
    }
    const studyDays = Number(body.studyDays ?? 7);
    if (!Number.isInteger(studyDays) || studyDays < 1 || studyDays > 365) throw new ApiError('Study days must be between 1 and 365.', 400);
    let plan: ReturnType<typeof examPlanner>;
    try { plan = examDate ? examPlanner(examDate, studyDays) : []; }
    catch (caught) { throw new ApiError(caught instanceof Error ? caught.message : 'Use a valid ISO exam date.', 400); }
    if (examDate && JSON.stringify(plan) !== JSON.stringify(body.plan)) throw new ApiError('Planner was not recomputed on the server.', 400);
    if (!examDate && Array.isArray(body.plan) && body.plan.length) throw new ApiError('An exam date is required for a planner.', 400);
    const { error } = await getServerSupabase().from('student_notes').upsert({ user_id: user.id, notes, exam_date: examDate, study_days: studyDays, plan, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw error;
    return Response.json({ ok: true, notes, examDate, studyDays, plan });
  } catch (caught) { return apiErrorResponse(caught); }
}
