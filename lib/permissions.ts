/** What a staff role can do. The owner can always do everything, including Settings and Plan & billing (never grantable). */
export const PERMS = [
  { key: 'students', group: 'Classroom', label: 'See students' },
  { key: 'students.edit', group: 'Classroom', label: 'Add, edit and import students', needs: 'students' },
  { key: 'classes', group: 'Classroom', label: 'See classes and class times' },
  { key: 'classes.edit', group: 'Classroom', label: 'Add and edit classes, times and enrolments; send timetables', needs: 'classes' },
  { key: 'attendance', group: 'Classroom', label: 'Mark attendance' },
  { key: 'teachers', group: 'Classroom', label: 'See teachers and their timetables' },
  { key: 'teachers.edit', group: 'Classroom', label: 'Add and edit teachers, assign classes, give teachers a login', needs: 'teachers' },
  { key: 'fees', group: 'Money', label: 'See fees and receipts' },
  { key: 'fees.collect', group: 'Money', label: 'Record payments', needs: 'fees' },
  { key: 'fees.manage', group: 'Money', label: 'Create monthly fees', needs: 'fees' },
  { key: 'fees.void', group: 'Money', label: 'Void receipts', needs: 'fees' },
  { key: 'reminders', group: 'Money', label: 'See and retry messages to parents' },
  { key: 'expenses', group: 'Money', label: 'Record expenses and close the day' },
  { key: 'expenses.manage', group: 'Money', label: 'Void expenses; expense categories and monthly expenses', needs: 'expenses' },
  { key: 'profit', group: 'Overview', label: 'See profit and loss' },
  { key: 'reports', group: 'Overview', label: 'See reports and money totals' },
  { key: 'team', group: 'Admin', label: 'Manage staff and roles' },
] as const;
export type Perm = (typeof PERMS)[number]['key'];
export const ALL: Perm[] = PERMS.map((p) => p.key);
/** Staff added before roles existed keep what staff could do then: everything except voiding receipts, managing the team, and
 *  (added later) seeing profit or managing expenses. */
export const LEGACY: Perm[] = ALL.filter((p) => !['fees.void', 'team', 'profit', 'expenses.manage', 'teachers.edit'].includes(p));
export const TEMPLATES: { name: string; perms: Perm[] }[] = [
  { name: 'Teacher', perms: ['students', 'classes', 'attendance'] },
  { name: 'Cashier', perms: ['students', 'fees', 'fees.collect', 'reminders', 'expenses'] },
  { name: 'Office admin', perms: ['students', 'students.edit', 'classes', 'classes.edit', 'attendance', 'teachers', 'teachers.edit', 'fees', 'fees.collect', 'fees.manage', 'reminders', 'expenses'] },
  { name: 'Manager', perms: [...ALL] },
];
/** Keeps only known keys and adds what an action needs to be seen (e.g. "Record payments" needs "See fees"). */
export function normalize(input: string[]): Perm[] {
  const set = new Set(input.filter((p): p is Perm => (ALL as string[]).includes(p)));
  for (const p of PERMS) if (set.has(p.key) && 'needs' in p) set.add(p.needs as Perm);
  return ALL.filter((p) => set.has(p));
}
