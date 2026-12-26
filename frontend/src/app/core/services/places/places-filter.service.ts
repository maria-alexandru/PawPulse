import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export type PlaceKind = 'vet' | 'petFriendly';

export interface PlaceCandidateDto {
  oid: number;
  opening_hours: string;
}

export interface PlaceFilterRequestDto {
  kind: PlaceKind;
  places: PlaceCandidateDto[];
  raw_text: string;
  open_now: boolean;
  day?: number;
  at_time_minutes?: number;
  min_rating: number;
  min_reviews: number;
}

interface PlaceFilterResponseDto {
  oids: number[];
}

@Injectable({ providedIn: 'root' })
export class PlacesFilterService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  async filterPlaces(payload: PlaceFilterRequestDto): Promise<number[]> {
    const res = await firstValueFrom(
      this.http.post<PlaceFilterResponseDto>(`${this.baseUrl}/api/places/filter`, payload),
    );
    const oids = Array.isArray(res?.oids) ? res.oids : [];
    return oids.map(Number).filter((oid) => Number.isInteger(oid) && oid > 0);
  }
}
