export interface GeoCoords {
  longitude: number;
  latitude: number;
}
export interface CreateEventPinInput {
  type: 'event';
  title: string;
  category: string;
  description?: string | null;
  eventDate: Date | string | number;
  status?: string;
  imageUrl?: string | null;
  creatorId?: string | null;
  longitude: number;
  latitude: number;
}

export interface CreateAlertPinInput {
  type: 'alert';
  title: string;
  category: string;
  species: string;
  breed?: string | null;
  color?: string | null;
  contactPhone?: string | null;
  description?: string | null;
  eventDate: Date | string | number;
  status?: string;
  imageUrl?: string | null;
  creatorId?: string | null;
  longitude: number;
  latitude: number;
}

export type CreatePinInput = CreateEventPinInput | CreateAlertPinInput;
