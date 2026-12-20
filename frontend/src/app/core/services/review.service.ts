import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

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
}
