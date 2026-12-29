-- Migration: Assignments (All of overall -> Assignments)
-- Weekly task assignment, tracking, and reporting workspace
-- Default Assign to: ducndm5, hadtt61 (+ custom via assignment_people)
-- Default Report to: landh4, locnth4, oanhvtk8, tranlq (+ custom via assignment_people)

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

-- Seed default team handles (safe to re-run)
INSERT INTO public.assignment_people (handle, role_group)
VALUES
  ('ducndm5', 'assign_to'),
  ('hadtt61', 'assign_to'),
  ('landh4', 'report_to'),
  ('locnth4', 'report_to'),
  ('oanhvtk8', 'report_to'),
  ('tranlq', 'report_to')
ON CONFLICT (handle, role_group) DO NOTHING;

NOTIFY pgrst, 'reload schema';
