import { environment } from '../../environments/environment';

const API_ROOT = `${environment.apiBaseUrl}/api`;

export const API_ENDPOINTS = {
  health: {
    check: `${API_ROOT}/health`,
    dbCheck: `${API_ROOT}/db-check`,
  },
  media: {
    upload: `${API_ROOT}/media/upload`,
    photo: `${API_ROOT}/media/photo`,
  },
  mapEntries: {
    base: `${API_ROOT}/map-entries`,
    byId: (id: string) => `${API_ROOT}/map-entries/${id}`,
  },
  pets: {
    base: `${API_ROOT}/pets`,
    byId: (id: string) => `${API_ROOT}/pets/${id}`,
  },
} as const;
