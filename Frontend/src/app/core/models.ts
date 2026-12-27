export type UserRole = 'TECH' | 'MANAGER' | 'CEO' | 'ADMIN' | null;

export interface UserProfile {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  is_staff: boolean;
  is_superuser: boolean;
  is_active: boolean;
  date_joined: string | null;
  role: UserRole;
  role_display: string;
  has_operateur_profile: boolean;
  telephone: string;
  chat_id_telegram: string;
  has_telegram_token: boolean;
}

export interface LoginResponse {
  token: string;
  user: UserProfile;
}

export interface DhtReading {
  id: number;
  temp: number | null;
  hum: number | null;
  dt: string;
}

export interface SystemConfig {
  id: number;
  seuil_min: number;
  seuil_max: number;
  intervalle_mesure_min: number;
  modifie_le: string;
}

export interface IncidentMessage {
  id: number;
  incident: number;
  auteur: number | null;
  auteur_nom: string;
  role: string;
  contenu: string;
  est_ack: boolean;
  cree_le: string;
}

export interface IncidentAlert {
  id: number;
  compteur: number;
  role: 'TECH' | 'MANAGER' | 'CEO';
  temperature: number;
  envoye_le: string;
}

export interface Incident {
  id: number;
  debut: string;
  fin: string | null;
  en_cours: boolean;
  temperature_min: number;
  temperature_max: number;
  compteur: number;
  niveau_alerte: number;
  roles_alertes: string[];
  est_grave: boolean;
  ack1: boolean;
  ack2: boolean;
  ack3: boolean;
  ack1_at: string | null;
  ack2_at: string | null;
  ack3_at: string | null;
  ack1_by: string;
  ack2_by: string;
  ack3_by: string;
  message1: string;
  message2: string;
  message3: string;
  duree: string | null;
  duree_secondes: number | null;
  duree_affichage: string;
  cloture_manuelle: boolean;
  messages_count: number;
  user_has_acked: boolean;
  user_can_ack: boolean;
  messages?: IncidentMessage[];
  alertes?: IncidentAlert[];
}

export interface PredictionPoint {
  dt: string;
  horizon_min: number;
  temp_pred: number;
  temp_min: number;
  temp_max: number;
  hors_plage: boolean;
}

export interface PredictionResponse {
  disponible: boolean;
  message?: string;
  modele?: string;
  nb_mesures_analysees?: number;
  horizon_minutes: number;
  intervalle_min: number;
  tendance: 'hausse' | 'baisse' | 'stable';
  pente_c_par_heure: number;
  risque_incident: boolean;
  temps_avant_alerte_min: number | null;
  fiabilite: number;
  seuil_min?: number;
  seuil_max?: number;
  predictions: PredictionPoint[];
}

export interface DashboardStats {
  temp_min: number | null;
  temp_max: number | null;
  temp_avg: number | null;
  hum_min: number | null;
  hum_max: number | null;
  hum_avg: number | null;
  count: number;
  total_readings: number;
  open_incidents: number;
  closed_incidents: number;
  total_incidents: number;
}

export interface DashboardResponse {
  period: string;
  used_fallback: boolean;
  latest: DhtReading | null;
  config: SystemConfig;
  stats: DashboardStats;
  active_incident: Incident | null;
  series: DhtReading[];
  prediction: PredictionResponse;
}

export interface IncidentsResponse {
  open_count: number;
  closed_count: number;
  total_count: number;
  role: string;
  role_display: string;
  incidents: Incident[];
}

export interface CreateUserPayload {
  username: string;
  password: string;
  first_name: string;
  last_name: string;
  email: string;
  is_staff: boolean;
  role: string;
  telephone: string;
  token_telegram: string;
  chat_id_telegram: string;
}
