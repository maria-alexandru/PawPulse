export interface GeoCoords {
  longitude: number;
  latitude: number;
}

export interface PetAlertPayload {
  title: string;
  description: string;
  status: string;
  category: string;
  event_date: Date | number;
  image_url?: string;
  creator_id?: string;
  coords: GeoCoords;
}

export interface PetEventPayload {
  title: string;
  description: string;
  status: string;
  category: string;
  event_date: Date | number;
  image_url?: string;
  creator_id?: string;
  coords: GeoCoords;
}
