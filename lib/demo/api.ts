/**
 * Browser-side stand-ins for the app's server routes.
 *
 * The production app uses Next.js API routes for payroll submission (plus an
 * email summary), Claude-vision receipt categorization, a Google Drive receipt
 * import and an admin password check. The public demo has no server secrets,
 * so `demoFetch` answers those same requests locally — with the same request
 * and response shapes — against the in-browser demo database.
 */

import { supabase } from '../supabase';

export const DEMO_ADMIN_PASSWORD = 'demo';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

const SAMPLE_EXTRACTIONS = [
  { vendor: 'The Home Depot', location: 'Orlando, FL', expense_type: 'Equipment', notes: 'Ratchet straps, gaff tape', total: [28, 140] },
  { vendor: 'Shell', location: 'Kissimmee, FL', expense_type: 'Fuel', notes: 'Diesel', total: [45, 95] },
  { vendor: 'Publix', location: 'Winter Park, FL', expense_type: 'Food', notes: 'Crew lunch', total: [22, 80] },
  { vendor: 'Staples', location: 'Orlando, FL', expense_type: 'Office', notes: 'Label tape, clipboards', total: [12, 48] },
  { vendor: 'Hampton Inn', location: 'Tampa, FL', expense_type: 'Lodging', notes: '1 night', total: [129, 219] },
];

async function payrollSubmit(body: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!body.employee_name?.trim() || !body.employee_role || !body.pay_period_start || !body.pay_period_end) {
    return json({ error: 'Missing required fields' }, 400);
  }
  const { reimbursements = [], ...rest } = body;
  const { data: sub, error } = await supabase
    .from('payroll_submissions')
    .insert({ ...rest, employee_name: rest.employee_name.trim(), status: 'submitted' })
    .select()
    .single();
  if (error || !sub) return json({ error: error?.message ?? 'Submission failed' }, 500);
  if (reimbursements.length) {
    await supabase.from('payroll_reimbursements').insert(
      reimbursements.map((r: Record<string, unknown>) => ({ ...r, submission_id: sub.id })),
    );
  }
  // Production also emails a formatted summary to the office here.
  return json({ ok: true, id: sub.id });
}

async function categorize() {
  // Production sends the image to Claude (vision) and gets structured fields
  // back. The demo simulates a short processing delay and a plausible result.
  await wait(1400 + Math.random() * 1200);
  const s = SAMPLE_EXTRACTIONS[Math.floor(Math.random() * SAMPLE_EXTRACTIONS.length)];
  const total = Math.round((s.total[0] + Math.random() * (s.total[1] - s.total[0])) * 100) / 100;
  const d = new Date();
  const receipt_date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return json({
    is_receipt: true,
    vendor: s.vendor,
    location: s.location,
    receipt_date,
    total_amount: total,
    expense_type: s.expense_type,
    notes: `${s.notes} (demo: simulated AI extraction)`,
    confidence: 'high',
    raw_text: null,
  });
}

/** Drop-in replacement for `fetch` on the app's `/api/*` routes. */
export async function demoFetch(path: string, init?: RequestInit): Promise<Response> {
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  switch (path) {
    case '/api/payroll/submit':
      await wait(600);
      return payrollSubmit(body);
    case '/api/receipts/categorize':
      return categorize();
    case '/api/receipts/import-drive':
      await wait(500);
      return json({ ok: false, error: 'Google Drive import is disabled in the demo — try uploading a photo instead.' }, 400);
    case '/api/payroll/admin/auth':
      await wait(300);
      return body.password === DEMO_ADMIN_PASSWORD
        ? json({ ok: true })
        : json({ ok: false, error: `Incorrect password — the demo password is “${DEMO_ADMIN_PASSWORD}”.` }, 401);
    default:
      return json({ error: 'Not found' }, 404);
  }
}
