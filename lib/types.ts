export type Stage = 'invoice' | 'charging' | 'prepped' | 'loaded';
export type Shop = 'Orlando' | 'Dallas';

export interface InventoryCase {
  id: string;
  type: string;
  letter: string;
  sort_order: number;
  shop: Shop;
  standard_light_count: number;
  actual_light_count: number;
  has_issue: boolean;
  issue_note?: string;
  last_updated_by?: string;
  last_updated_at?: string;
  created_at: string;
  // v5 editable fields
  dimensions?: string;
  case_notes?: string;
  links?: { label: string; url: string }[];
  serial_numbers?: { label: string; serial: string }[];
  price_per_light?: number;
  // v11 repair tracking
  in_repair_count?: number;
  repair_note?: string;
}

export interface InventoryChangeLog {
  id: string;
  inventory_case_id: string | null;
  case_snapshot: { type: string; letter: string; shop: Shop } | null;
  action: 'create' | 'update' | 'delete' | 'transfer' | 'repair_start' | 'repair_end';
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  note: string | null;
  actor: string;
  created_at: string;
}

export interface Event {
  id: string;
  name: string;
  location?: string;
  load_by_date?: string;
  event_start_date?: string;
  event_end_date?: string;
  notes?: string;
  primary_shop?: Shop;
  google_doc_url?: string;
  archived_at?: string;
  team_members?: string[];
  last_updated_by?: string;
  last_updated_at?: string;
  created_at: string;
  // Sign-off fields (Change 5)
  shop_signoff_name?: string;
  shop_signoff_typed?: string;
  leadtech_signoff_name?: string;
  leadtech_signoff_typed?: string;
  signoff_complete?: boolean;
  // Vehicle assignment fields (Change 6)
  is_driving?: boolean;
  dropoff_driver?: string;
  pickup_driver?: string;
  // v12 lifecycle
  processed_at?: string | null;
  processed_by?: string | null;
}

export interface EventCard {
  id: string;
  event_id: string;
  inventory_case_id?: string;
  is_custom: boolean;
  custom_name?: string;
  custom_color?: string;
  stage?: Stage | null;
  notes?: string;
  approved_by?: string;
  prepped_by?: string;
  checklist_state?: Record<string, boolean>;
  checklist_packed?: boolean;
  has_tools_warning?: boolean;
  last_updated_by?: string;
  last_updated_at?: string;
  created_at: string;
  updated_at: string;
  inventory_case?: InventoryCase;
  images?: EventCardImage[];
}

export interface EventCardImage {
  id: string;
  event_card_id: string;
  url: string;
  storage_path: string;
  created_at: string;
}

// Unified display card for rendering
export interface DisplayCard {
  displayId: string;
  inventoryCaseId?: string;
  eventCardId?: string;
  type: string;
  letter: string;
  displayName: string;
  isCustom: boolean;
  customColor?: string;
  stage?: Stage | null;
  notes?: string;
  approved_by?: string;
  prepped_by?: string;
  images?: EventCardImage[];
  // Shop of the underlying inventory case
  caseShop?: Shop;
  // Light counts
  standardLightCount?: number;
  actualLightCount?: number;
  // Tools checklist
  checklist_state?: Record<string, boolean>;
  checklist_packed?: boolean;
  has_tools_warning?: boolean;
  // Last updated
  last_updated_by?: string;
  last_updated_at?: string;
}

export interface Booking {
  id: string;
  status: 'inquiry' | 'quoted' | 'confirmed' | 'cancelled';
  client_name: string;
  client_contact?: string;
  event_name: string;
  event_start_date?: string;
  event_end_date?: string;
  venue?: string;
  event_type?: string;
  budget?: number;
  notes?: string;
  primary_shop: Shop;
  equipment_selection?: Record<string, { lightCount: number; cases: string[]; pricePerLight: number }>;
  total_price?: number;
  event_id?: string;
  created_at: string;
  last_updated_at: string;
}

export interface ReturnIncident {
  id: string;
  // v12: both nullable — an incident logged manually via /incidents doesn't
  // have to attach to a specific event or a specific case.
  event_id: string | null;
  inventory_case_id: string | null;
  type: 'ok' | 'missing' | 'note';
  missing_count?: number;
  note?: string;
  // v12: light type ("Pinspots") + short title. Present on manually-logged
  // incidents; null on event-return-created rows.
  case_type?: string | null;
  title?: string | null;
  resolved: boolean;
  resolved_at?: string;
  resolved_by?: string;
  created_at: string;
  last_updated_by?: string;
  last_updated_at?: string;
  // Joined
  inventory_case?: InventoryCase;
  event?: Event;
}

// v12: Threaded conversation on an incident or a flagged case.
export interface IncidentComment {
  id: string;
  return_incident_id: string | null;
  inventory_case_id: string | null;
  content: string;
  author: string | null;
  created_at: string;
}

export const STAGES: Stage[] = ['invoice', 'charging', 'prepped', 'loaded'];
export const SHOPS: Shop[] = ['Orlando', 'Dallas'];

export const STAGE_META: Record<Stage, { label: string; weight: number }> = {
  invoice:  { label: 'Invoice',  weight: 0   },
  charging: { label: 'Charging', weight: 33  },
  prepped:  { label: 'Prepped',  weight: 66  },
  loaded:   { label: 'Loaded',   weight: 100 },
};

/** Readiness score: avg weight of all assigned (non-pool) cards */
export function calcReadiness(cards: DisplayCard[]): number {
  const assigned = cards.filter(c => c.stage !== null && c.stage !== undefined);
  if (assigned.length === 0) return 0;
  const total = assigned.reduce((sum, c) => sum + (STAGE_META[c.stage!]?.weight ?? 0), 0);
  return Math.round(total / assigned.length);
}

/** Standard light counts by case type */
export const STANDARD_COUNTS: Record<string, number> = {
  'Dacore': 24,
  'Pinspot': 36,
  'Dual Beam': 12,
  'Gobo': 8,
  'Super Spot': 6,
  'Pixel Brick': 18,
  'Pixel Tube': 24,
  'AX2': 12,
  'AX5': 8,
  'Plutos': 4,
  'Chandelier': 1,
  'Dome Lights': 6,
};
