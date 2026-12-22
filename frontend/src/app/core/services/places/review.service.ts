import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface ReviewItem {
  id: string;
  location_ref: string;
  rating: number;
  comment: string | null;
  created_at: string;
  author: {
    id: string;
    email: string;
  };
}

export interface ReviewsResponse {
  location_ref: string;
  count: number;
  average_rating: number;
  reviews: ReviewItem[];
}

export type ReviewLocationKind = 'vet' | 'petFriendly';

export interface ReviewFilterItem {
  location_ref: string;
  oid: number;
  average_rating: number;
  count: number;
}

export interface ReviewFilterResponse {
  items: ReviewFilterItem[];
}

@Injectable({ providedIn: 'root' })
export class ReviewsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/reviews`;

  getByLocation(locationRef: string): Promise<ReviewsResponse> {
    const params = new HttpParams().set('location_ref', locationRef);
    return firstValueFrom(this.http.get<ReviewsResponse>(this.baseUrl, { params }));
  }

  create(payload: {
    location_ref: string;
    rating: number;
    comment?: string | null;
  }): Promise<ReviewItem> {
    return firstValueFrom(this.http.post<ReviewItem>(this.baseUrl, payload));
  }

  async filterLocations(params: {
    kind: ReviewLocationKind;
    minRating: number;
    minReviews: number;
  }): Promise<ReviewFilterItem[]> {
    const query = new URLSearchParams({
      kind: params.kind,
      min_rating: String(Math.max(0, params.minRating)),
      min_reviews: String(Math.max(0, Math.floor(params.minReviews))),
    });

    const response = await firstValueFrom(
      this.http.get<ReviewFilterResponse>(`${this.baseUrl}/filter?${query.toString()}`),
    );

    return Array.isArray(response?.items) ? response.items : [];
  }
}
