import { API_ENDPOINTS } from '../../constants/api-endpoints';
import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export interface UploadPhotoResponse {
  status: string;
  path: string;
  url: string;
}

export interface PhotoUrlResponse {
  status: string;
  path?: string;
  url: string;
}

@Injectable({ providedIn: 'root' })
export class MediaService {
  private readonly http = inject(HttpClient);

  uploadPhoto(file: File, folder = 'alerts'): Observable<UploadPhotoResponse> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);

    return this.http.post<UploadPhotoResponse>(API_ENDPOINTS.media.upload, formData);
  }

  getPhotoUrl(params: { path?: string; url?: string }): Observable<PhotoUrlResponse> {
    let httpParams = new HttpParams();
    if (params.path) {
      httpParams = httpParams.set('path', params.path);
    }
    if (params.url) {
      httpParams = httpParams.set('url', params.url);
    }

    return this.http.get<PhotoUrlResponse>(API_ENDPOINTS.media.photo, { params: httpParams });
  }
}
