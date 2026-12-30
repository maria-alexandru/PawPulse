import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { RouterModule } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { take } from 'rxjs';
import { environment } from '../../environments/environment';
import { VeterinarianProfile, VetProfileService } from './vet-profile.service';

export interface VetProfileWithPhotos extends VeterinarianProfile {
  avatar_url?: string | null;
  clinic_photo_url?: string | null;
  clinic_address?: string | null;
}

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/webp', 'image/png']);

@Component({
  selector: 'app-vet-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslatePipe],
  templateUrl: './vet-dashboard.component.html',
  styleUrls: ['./vet-dashboard.component.css'],
})
export class VetDashboardComponent implements OnInit {
  manualToken = '';

  profile: VetProfileWithPhotos = {
    clinic_name: '',
    specialization: '',
    bio: '',
    license_number: '',
    is_online: false,
    last_seen_at: null,
    avatar_url: '',
    clinic_photo_url: '',
    clinic_address: '',
  };

  onlineVets: VetProfileWithPhotos[] = [];

  isLoading = false;
  isSaving = false;
  isTogglingStatus = false;
  uploadingTarget: 'avatar' | 'clinic' | null = null;
  statusMessage = '';
  errorMessage = '';

  constructor(
    private vetService: VetProfileService,
    private http: HttpClient,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadDashboardData();
  }

  getVetPhoto(vet?: VetProfileWithPhotos | null): string {
    if (!vet) return '';
    return (vet.avatar_url || vet.clinic_photo_url || '').trim();
  }

  onPhotoSelected(event: Event, target: 'avatar' | 'clinic'): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;

    this.errorMessage = '';
    this.statusMessage = '';

    if (!ALLOWED_PHOTO_TYPES.has(file.type.toLowerCase())) {
      this.errorMessage = 'Unsupported image format. Use JPG, WEBP, or PNG.';
      input.value = '';
      this.cdr.detectChanges();
      return;
    }

    if (file.size > MAX_PHOTO_BYTES) {
      this.errorMessage = 'Image must be 2 MB or smaller.';
      input.value = '';
      this.cdr.detectChanges();
      return;
    }

    this.uploadingTarget = target;
    this.cdr.detectChanges();

    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', target === 'avatar' ? 'vet-avatars' : 'vet-clinics');

    let headers = new HttpHeaders();
    const token = this.manualToken.trim();
    if (token) {
      headers = headers.set('Authorization', `Bearer ${token}`);
    }

    this.http
      .post<any>(`${environment.apiBaseUrl}/api/media/upload`, formData, { headers })
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          const uploadedUrl = String(res?.url || res?.public_url || res?.path || '').trim();
          if (uploadedUrl) {
            this.applyPhotoUrl(target, uploadedUrl);
            this.uploadingTarget = null;
            this.statusMessage =
              target === 'avatar'
                ? 'Profile photo uploaded. Click Save Profile to persist.'
                : 'Clinic photo uploaded. Click Save Profile to persist.';
            this.cdr.detectChanges();
          } else {
            this.readFileAsDataUrl(file, target);
          }
          if (input) input.value = '';
        },
        error: () => {
          this.readFileAsDataUrl(file, target);
          if (input) input.value = '';
        },
      });
  }

  clearPhoto(target: 'avatar' | 'clinic'): void {
    this.applyPhotoUrl(target, '');
    this.cdr.detectChanges();
  }

  private applyPhotoUrl(target: 'avatar' | 'clinic', url: string): void {
    if (target === 'avatar') {
      this.profile = { ...this.profile, avatar_url: url };
    } else {
      this.profile = { ...this.profile, clinic_photo_url: url };
    }
  }

  private readFileAsDataUrl(file: File, target: 'avatar' | 'clinic'): void {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      this.applyPhotoUrl(target, dataUrl);
      this.uploadingTarget = null;
      this.statusMessage = 'Photo selected locally. Click Save Profile to save.';
      this.cdr.detectChanges();
    };
    reader.onerror = () => {
      this.uploadingTarget = null;
      this.errorMessage = 'Could not read the selected image.';
      this.cdr.detectChanges();
    };
    reader.readAsDataURL(file);
  }

  loadDashboardData(): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.statusMessage = '';
    this.cdr.markForCheck();

    this.vetService.getMyProfile(this.manualToken).subscribe({
      next: (res) => {
        if (res?.veterinarian) {
          this.profile = {
            ...this.profile,
            ...res.veterinarian,
            is_online: Boolean(res.veterinarian.is_online),
          };
        }
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage =
          err?.error?.error || this.translate.instant('VET_DASHBOARD.ERR_LOAD_PROFILE');
        this.cdr.detectChanges();
      },
    });

    this.refreshOnlineList();
  }

  saveProfile(): void {
    this.isSaving = true;
    this.errorMessage = '';
    this.statusMessage = '';
    this.cdr.markForCheck();

    const payload: Record<string, string> = {
      clinic_name: (this.profile.clinic_name || '').trim(),
      specialization: (this.profile.specialization || '').trim(),
      bio: (this.profile.bio || '').trim(),
      license_number: (this.profile.license_number || '').trim(),
      avatar_url: (this.profile.avatar_url || '').trim(),
      clinic_photo_url: (this.profile.clinic_photo_url || '').trim(),
      clinic_address: (this.profile.clinic_address || '').trim(),
    };

    this.vetService.updateMyProfile(payload as any, this.manualToken).subscribe({
      next: (res) => {
        if (res?.veterinarian) {
          this.profile = {
            ...this.profile,
            ...res.veterinarian,
            is_online: Boolean(res.veterinarian.is_online),
          };
        }
        this.isSaving = false;
        this.statusMessage = this.translate.instant('VET_DASHBOARD.MSG_PROFILE_SAVED');
        this.cdr.detectChanges();
        this.refreshOnlineList();
      },
      error: (err) => {
        this.isSaving = false;
        this.errorMessage =
          err?.error?.error || this.translate.instant('VET_DASHBOARD.ERR_SAVE_PROFILE');
        this.cdr.detectChanges();
      },
    });
  }

  toggleOnlineStatus(): void {
    const previousState = Boolean(this.profile.is_online);
    const nextState = !previousState;

    this.isTogglingStatus = true;
    this.errorMessage = '';
    this.statusMessage = '';
    this.profile = { ...this.profile, is_online: nextState };
    this.cdr.detectChanges();

    this.vetService.updateOnlineStatus(nextState, this.manualToken).subscribe({
      next: (res) => {
        const confirmedOnline =
          res?.veterinarian !== undefined
            ? Boolean(res.veterinarian.is_online)
            : nextState;

        this.profile = {
          ...this.profile,
          ...(res?.veterinarian || {}),
          is_online: confirmedOnline,
        };
        this.isTogglingStatus = false;
        this.statusMessage = confirmedOnline
          ? this.translate.instant('VET_DASHBOARD.MSG_NOW_ONLINE')
          : this.translate.instant('VET_DASHBOARD.MSG_NOW_OFFLINE');
        this.cdr.detectChanges();
        this.refreshOnlineList();
      },
      error: (err) => {
        this.profile = { ...this.profile, is_online: previousState };
        this.isTogglingStatus = false;
        this.errorMessage =
          err?.error?.error || this.translate.instant('VET_DASHBOARD.ERR_STATUS');
        this.cdr.detectChanges();
      },
    });
  }

  refreshOnlineList(): void {
    this.vetService.getOnlineVeterinarians().subscribe({
      next: (res) => {
        this.onlineVets = [...((res?.veterinarians as VetProfileWithPhotos[]) || [])];
        this.cdr.detectChanges();
      },
      error: () => {
        this.onlineVets = [];
        this.cdr.detectChanges();
      },
    });
  }
}
