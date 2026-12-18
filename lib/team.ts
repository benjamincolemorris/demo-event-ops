// Central team roster + role definitions for the demo workspace.
// Every person here is fictional. First names are used throughout the app
// (receipts uploader, payroll submitter, team selectors, drivers), so every
// page-level list derives from this file.

export interface TeamProfile {
  first: string;
  name: string;
  titles: string[];
  color: string;
  admin?: boolean;
  leadTech?: boolean;
  driver?: boolean;
  approver?: boolean;
}

export const TEAM: TeamProfile[] = [
  { first: 'Morgan', name: 'Morgan Hale',   titles: ['Chief Executive Officer', 'Founder'], color: '#5B9BD5', admin: true, leadTech: true, driver: true },
  { first: 'Priya',  name: 'Priya Shah',    titles: ['Chief Operations Officer'],           color: '#B07FD8', admin: true, leadTech: true, driver: true },
  { first: 'Elena',  name: 'Elena Brooks',  titles: ['Chief Financial Officer'],            color: '#D8A65B', admin: true },
  { first: 'Marcus', name: 'Marcus Reed',   titles: ['Lead Technician', 'Shop Supervisor'], color: '#6BBE6B', leadTech: true, driver: true, approver: true },
  { first: 'Diego',  name: 'Diego Alvarez', titles: ['Lead Technician'],                    color: '#8BC5D8', leadTech: true, driver: true },
  { first: 'Sam',    name: 'Sam Carter',    titles: ['Lead Technician'],                    color: '#56C1A8', leadTech: true, driver: true },
  { first: 'Jordan', name: 'Jordan Lee',    titles: ['Shop Manager', 'Assistant Technician'], color: '#6A8FC8', admin: true, driver: true, approver: true },
  { first: 'Riley',  name: 'Riley Park',    titles: ['Assistant Technician'],               color: '#C8A06A', leadTech: true },
  { first: 'Nora',   name: 'Nora Bell',     titles: ['Management Assistant'],               color: '#E8A884' },
  { first: 'Owen',   name: 'Owen Price',    titles: ['Assistant Technician'],               color: '#A3B86C' },
  { first: 'Ava',    name: 'Ava Torres',    titles: ['Assistant Technician'],               color: '#7BC8B2', driver: true },
  { first: 'Theo',   name: 'Theo Grant',    titles: ['Assistant Technician'],               color: '#E07B8A' },
];

export const TEAM_MEMBERS = TEAM.map(t => t.first) as readonly string[];
export type TeamMember = string;

/** Who can drive a load-in (flying events use these as airport drop-off / pick-up). */
export const DRIVERS = TEAM.filter(t => t.driver).map(t => t.first);
/** Who can lead an event on site and sign off on the review. */
export const LEAD_TECHS = TEAM.filter(t => t.leadTech).map(t => t.first);
/** Who can approve a prepped case. */
export const APPROVERS = TEAM.filter(t => t.approver).map(t => t.first);
/** Signed-in name used by the one-click "Explore the demo" entry. */
export const DEMO_USER = 'Jordan';

export const TEAM_COLORS: Record<string, string> = Object.fromEntries(TEAM.map(t => [t.first, t.color]));

// Names that get admin views (payroll admin, booking, etc.).
const ADMIN_NAMES = new Set<string>(TEAM.filter(t => t.admin).map(t => t.first));

export function isAdminName(name: string | null | undefined): boolean {
  if (!name) return false;
  return ADMIN_NAMES.has(name.trim());
}

export function isTeamMember(name: string | null | undefined): name is TeamMember {
  if (!name) return false;
  return TEAM_MEMBERS.includes(name);
}
