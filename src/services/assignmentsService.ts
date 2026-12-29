import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type AssignmentStatus =
  | 'todo'
  | 'in_progress'
  | 'waiting_review'
  | 'done'
  | 'blocked';

export type AssignmentPriority = 'low' | 'normal' | 'high' | 'urgent';

export type AssignmentRoleGroup = 'assign_to' | 'report_to' | 'both';

export interface AssignmentPerson {
  id?: string;
  handle: string;
  display_name?: string | null;
  role_group: AssignmentRoleGroup;
  isDefault?: boolean;
  created_at?: string;
}

export interface AssignmentTask {
  id?: string;
  week_start: string; // YYYY-MM-DD (Monday)
  due_date?: string | null; // YYYY-MM-DD
  title: string;
  details: string;
  assign_to: string[];
  report_to: string[];
  status: AssignmentStatus;
  priority: AssignmentPriority;
  category?: string | null;
  note?: string | null;
  report_summary?: string | null;
  carried_from_week?: string | null;
  sort_order: number;
  created_by_email?: string | null;
  updated_by_email?: string | null;
  completed_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export const ASSIGNMENTS_SQL_MIGRATION = `-- Migration: Assignments (All of overall -> Assignments)
-- Weekly task assignment, tracking, and reporting workspace

CREATE TABLE IF NOT EXISTS public.assignment_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handle text NOT NULL,
  display_name text,
  role_group text NOT NULL CHECK (role_group IN ('assign_to', 'report_to', 'both')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT assignment_people_handle_role_unique UNIQUE (handle, role_group)
);

CREATE TABLE IF NOT EXISTS public.assignment_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL,
  due_date date,
  title text NOT NULL DEFAULT '',
  details text NOT NULL,
  assign_to text[] NOT NULL DEFAULT '{}'::text[],
  report_to text[] NOT NULL DEFAULT '{}'::text[],
  status text NOT NULL DEFAULT 'todo' CHECK (
    status IN ('todo', 'in_progress', 'waiting_review', 'done', 'blocked')
  ),
  priority text NOT NULL DEFAULT 'normal' CHECK (
    priority IN ('low', 'normal', 'high', 'urgent')
  ),
  category text,
  note text,
  report_summary text,
  carried_from_week date,
  sort_order integer NOT NULL DEFAULT 0,
  created_by_email text,
  updated_by_email text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_assignment_tasks_week_start
  ON public.assignment_tasks (week_start);

CREATE INDEX IF NOT EXISTS idx_assignment_tasks_due_date
  ON public.assignment_tasks (due_date);

CREATE INDEX IF NOT EXISTS idx_assignment_tasks_status
  ON public.assignment_tasks (status);

CREATE INDEX IF NOT EXISTS idx_assignment_tasks_assign_to
  ON public.assignment_tasks USING GIN (assign_to);

CREATE INDEX IF NOT EXISTS idx_assignment_tasks_report_to
  ON public.assignment_tasks USING GIN (report_to);

CREATE OR REPLACE FUNCTION public.update_assignment_tasks_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  IF NEW.status = 'done' AND (OLD.status IS DISTINCT FROM 'done') AND NEW.completed_at IS NULL THEN
    NEW.completed_at = timezone('utc'::text, now());
  ELSIF NEW.status IS DISTINCT FROM 'done' THEN
    NEW.completed_at = NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_assignment_tasks_updated_at ON public.assignment_tasks;
CREATE TRIGGER trg_assignment_tasks_updated_at
  BEFORE UPDATE ON public.assignment_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.update_assignment_tasks_updated_at();

ALTER TABLE public.assignment_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read assignment_people" ON public.assignment_people;
CREATE POLICY "Allow read assignment_people"
  ON public.assignment_people FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert assignment_people" ON public.assignment_people;
CREATE POLICY "Allow insert assignment_people"
  ON public.assignment_people FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update assignment_people" ON public.assignment_people;
CREATE POLICY "Allow update assignment_people"
  ON public.assignment_people FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete assignment_people" ON public.assignment_people;
CREATE POLICY "Allow delete assignment_people"
  ON public.assignment_people FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read assignment_tasks" ON public.assignment_tasks;
CREATE POLICY "Allow read assignment_tasks"
  ON public.assignment_tasks FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert assignment_tasks" ON public.assignment_tasks;
CREATE POLICY "Allow insert assignment_tasks"
  ON public.assignment_tasks FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update assignment_tasks" ON public.assignment_tasks;
CREATE POLICY "Allow update assignment_tasks"
  ON public.assignment_tasks FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete assignment_tasks" ON public.assignment_tasks;
CREATE POLICY "Allow delete assignment_tasks"
  ON public.assignment_tasks FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.assignment_people (handle, role_group)
VALUES
  ('ducndm5', 'assign_to'),
  ('hadtt61', 'assign_to'),
  ('landh4', 'report_to'),
  ('locnth4', 'report_to'),
  ('oanhvtk8', 'report_to'),
  ('tranlq', 'report_to')
ON CONFLICT (handle, role_group) DO NOTHING;

NOTIFY pgrst, 'reload schema';`;

const TASK_SELECT =
  'id, week_start, due_date, title, details, assign_to, report_to, status, priority, category, note, report_summary, carried_from_week, sort_order, created_by_email, updated_by_email, completed_at, created_at, updated_at';

function isMissingAssignmentTableError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || err?.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    ((msg.includes('assignment_tasks') || msg.includes('assignment_people')) &&
      (msg.includes('does not exist') || msg.includes('could not find')))
  );
}

function cleanStr(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

function normalizeDate(v: unknown): string | null {
  const s = cleanStr(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function normalizeHandleArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of v) {
    const h = String(item || '').trim().toLowerCase();
    if (h && !seen.has(h)) {
      seen.add(h);
      out.push(h);
    }
  }
  return out;
}

function mapTaskRow(r: any): AssignmentTask {
  return {
    id: r.id ? String(r.id) : undefined,
    week_start: normalizeDate(r.week_start) || '',
    due_date: normalizeDate(r.due_date),
    title: String(r.title || '').trim(),
    details: String(r.details || '').trim(),
    assign_to: normalizeHandleArray(r.assign_to),
    report_to: normalizeHandleArray(r.report_to),
    status: (String(r.status || 'todo') as AssignmentStatus),
    priority: (String(r.priority || 'normal') as AssignmentPriority),
    category: cleanStr(r.category),
    note: cleanStr(r.note),
    report_summary: cleanStr(r.report_summary),
    carried_from_week: normalizeDate(r.carried_from_week),
    sort_order: Number.isFinite(Number(r.sort_order)) ? Number(r.sort_order) : 0,
    created_by_email: cleanStr(r.created_by_email),
    updated_by_email: cleanStr(r.updated_by_email),
    completed_at: r.completed_at ? String(r.completed_at) : null,
    created_at: r.created_at ? String(r.created_at) : undefined,
    updated_at: r.updated_at ? String(r.updated_at) : undefined,
  };
}

function mapPersonRow(r: any): AssignmentPerson {
  return {
    id: r.id ? String(r.id) : undefined,
    handle: String(r.handle || '').trim().toLowerCase(),
    display_name: cleanStr(r.display_name),
    role_group: (String(r.role_group || 'assign_to') as AssignmentRoleGroup),
    created_at: r.created_at ? String(r.created_at) : undefined,
  };
}

export async function loadAssignmentsData(): Promise<{
  tasks: AssignmentTask[];
  people: AssignmentPerson[];
  hasTable: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { tasks: [], people: [], hasTable: false };
  }

  const [tasksRes, peopleRes] = await Promise.all([
    supabase
      .from('assignment_tasks')
      .select(TASK_SELECT)
      .order('week_start', { ascending: false })
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
      .range(0, 4999),
    supabase
      .from('assignment_people')
      .select('id, handle, display_name, role_group, created_at')
      .order('handle', { ascending: true })
      .range(0, 499),
  ]);

  if (tasksRes.error) {
    if (isMissingAssignmentTableError(tasksRes.error)) {
      return { tasks: [], people: [], hasTable: false };
    }
    throw new Error(`Không thể tải danh sách công việc: ${tasksRes.error.message}`);
  }

  if (peopleRes.error) {
    if (isMissingAssignmentTableError(peopleRes.error)) {
      return { tasks: (tasksRes.data || []).map(mapTaskRow), people: [], hasTable: false };
    }
    throw new Error(`Không thể tải danh sách nhân sự: ${peopleRes.error.message}`);
  }

  return {
    tasks: (tasksRes.data || []).map(mapTaskRow),
    people: (peopleRes.data || []).map(mapPersonRow),
    hasTable: true,
  };
}

export async function createAssignmentTask(
  task: Omit<AssignmentTask, 'id' | 'created_at' | 'updated_at'>,
  userEmail?: string
): Promise<AssignmentTask> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }

  const payload = {
    week_start: normalizeDate(task.week_start),
    due_date: normalizeDate(task.due_date),
    title: String(task.title || '').trim(),
    details: String(task.details || '').trim(),
    assign_to: normalizeHandleArray(task.assign_to),
    report_to: normalizeHandleArray(task.report_to),
    status: task.status || 'todo',
    priority: task.priority || 'normal',
    category: cleanStr(task.category),
    note: cleanStr(task.note),
    report_summary: cleanStr(task.report_summary),
    carried_from_week: normalizeDate(task.carried_from_week),
    sort_order: Number.isFinite(task.sort_order) ? task.sort_order : 0,
    created_by_email: cleanStr(userEmail) || cleanStr(task.created_by_email),
    updated_by_email: cleanStr(userEmail) || cleanStr(task.updated_by_email),
    completed_at: task.status === 'done' ? new Date().toISOString() : null,
  };

  if (!payload.week_start) throw new Error('Thiếu ngày đầu tuần (week_start).');
  if (!payload.details && !payload.title) throw new Error('Vui lòng nhập chi tiết công việc.');

  const { data, error } = await supabase
    .from('assignment_tasks')
    .insert(payload)
    .select(TASK_SELECT)
    .single();

  if (error) {
    if (isMissingAssignmentTableError(error)) {
      throw new Error(
        'Bảng assignment_tasks chưa được tạo trên Supabase. Hãy mở nút "SQL migration" để copy và chạy 1 lần.'
      );
    }
    throw new Error(`Không thể tạo công việc: ${error.message}`);
  }

  return mapTaskRow(data);
}

export async function updateAssignmentTask(
  id: string,
  patch: Partial<AssignmentTask>,
  userEmail?: string
): Promise<AssignmentTask> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }

  const payload: Record<string, unknown> = {
    updated_by_email: cleanStr(userEmail),
  };

  if (patch.week_start !== undefined) payload.week_start = normalizeDate(patch.week_start);
  if (patch.due_date !== undefined) payload.due_date = normalizeDate(patch.due_date);
  if (patch.title !== undefined) payload.title = String(patch.title || '').trim();
  if (patch.details !== undefined) payload.details = String(patch.details || '').trim();
  if (patch.assign_to !== undefined) payload.assign_to = normalizeHandleArray(patch.assign_to);
  if (patch.report_to !== undefined) payload.report_to = normalizeHandleArray(patch.report_to);
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.priority !== undefined) payload.priority = patch.priority;
  if (patch.category !== undefined) payload.category = cleanStr(patch.category);
  if (patch.note !== undefined) payload.note = cleanStr(patch.note);
  if (patch.report_summary !== undefined) payload.report_summary = cleanStr(patch.report_summary);
  if (patch.carried_from_week !== undefined) {
    payload.carried_from_week = normalizeDate(patch.carried_from_week);
  }
  if (patch.sort_order !== undefined) payload.sort_order = patch.sort_order;

  const { data, error } = await supabase
    .from('assignment_tasks')
    .update(payload)
    .eq('id', id)
    .select(TASK_SELECT)
    .single();

  if (error) {
    if (isMissingAssignmentTableError(error)) {
      throw new Error(
        'Bảng assignment_tasks chưa được tạo trên Supabase. Hãy mở nút "SQL migration" để copy và chạy 1 lần.'
      );
    }
    throw new Error(`Không thể cập nhật công việc: ${error.message}`);
  }

  return mapTaskRow(data);
}

export async function deleteAssignmentTask(id: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { error } = await supabase.from('assignment_tasks').delete().eq('id', id);
  if (error) {
    throw new Error(`Không thể xóa công việc: ${error.message}`);
  }
}

export async function createAssignmentTasksBatch(
  tasks: Array<Omit<AssignmentTask, 'id' | 'created_at' | 'updated_at'>>,
  userEmail?: string
): Promise<AssignmentTask[]> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }
  if (tasks.length === 0) return [];

  const payload = tasks.map((t) => ({
    week_start: normalizeDate(t.week_start),
    due_date: normalizeDate(t.due_date),
    title: String(t.title || '').trim(),
    details: String(t.details || '').trim(),
    assign_to: normalizeHandleArray(t.assign_to),
    report_to: normalizeHandleArray(t.report_to),
    status: t.status || 'todo',
    priority: t.priority || 'normal',
    category: cleanStr(t.category),
    note: cleanStr(t.note),
    report_summary: cleanStr(t.report_summary),
    carried_from_week: normalizeDate(t.carried_from_week),
    sort_order: Number.isFinite(t.sort_order) ? t.sort_order : 0,
    created_by_email: cleanStr(userEmail) || cleanStr(t.created_by_email),
    updated_by_email: cleanStr(userEmail) || cleanStr(t.updated_by_email),
    completed_at: t.status === 'done' ? new Date().toISOString() : null,
  }));

  const { data, error } = await supabase
    .from('assignment_tasks')
    .insert(payload)
    .select(TASK_SELECT);

  if (error) {
    if (isMissingAssignmentTableError(error)) {
      throw new Error(
        'Bảng assignment_tasks chưa được tạo trên Supabase. Hãy mở nút "SQL migration" để copy và chạy 1 lần.'
      );
    }
    throw new Error(`Không thể tạo hàng loạt công việc: ${error.message}`);
  }

  return (data || []).map(mapTaskRow);
}

export async function addAssignmentPerson(
  handle: string,
  roleGroup: AssignmentRoleGroup,
  displayName?: string | null
): Promise<AssignmentPerson> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }
  const cleanHandle = handle.trim().toLowerCase().replace(/\s+/g, '');
  if (!cleanHandle) throw new Error('Vui lòng nhập tài khoản / mã nhân sự.');

  const { data, error } = await supabase
    .from('assignment_people')
    .upsert(
      {
        handle: cleanHandle,
        role_group: roleGroup,
        display_name: cleanStr(displayName),
      },
      { onConflict: 'handle,role_group' }
    )
    .select('id, handle, display_name, role_group, created_at')
    .single();

  if (error) {
    if (isMissingAssignmentTableError(error)) {
      throw new Error(
        'Bảng assignment_people chưa được tạo trên Supabase. Hãy mở nút "SQL migration" để copy và chạy 1 lần.'
      );
    }
    throw new Error(`Không thể thêm nhân sự: ${error.message}`);
  }

  return mapPersonRow(data);
}

export async function deleteAssignmentPerson(id: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { error } = await supabase.from('assignment_people').delete().eq('id', id);
  if (error) {
    throw new Error(`Không thể xóa nhân sự: ${error.message}`);
  }
}
