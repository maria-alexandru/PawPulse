import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { VeterinarianProfile, VetProfileService } from './vet-profile.service';

@Component({
  selector: 'app-vet-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslatePipe],
  templateUrl: './vet-dashboard.component.html',
  styleUrls: ['./vet-dashboard.component.css']
})
export class VetDashboardComponent implements OnInit {
  manualToken = '';

  profile: VeterinarianProfile = {
    clinic_name: '',
    specialization: '',
    bio: '',
    license_number: '',
    is_online: false,
    last_seen_at: null
  };

  onlineVets: VeterinarianProfile[] = [];

  isLoading = false;
  isSaving = false;
  isTogglingStatus = false;
  statusMessage = '';
  errorMessage = '';

  constructor(
    private vetService: VetProfileService,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadDashboardData();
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
            is_online: Boolean(res.veterinarian.is_online)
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
      }
    });

    this.refreshOnlineList();
  }

  saveProfile(): void {
    this.isSaving = true;
    this.errorMessage = '';
    this.statusMessage = '';
    this.cdr.markForCheck();

    const payload = {
      clinic_name: this.profile.clinic_name.trim(),
      specialization: this.profile.specialization.trim(),
      bio: this.profile.bio.trim(),
      license_number: this.profile.license_number.trim()
    };

    this.vetService.updateMyProfile(payload, this.manualToken).subscribe({
      next: (res) => {
        if (res?.veterinarian) {
          this.profile = {
            ...this.profile,
            ...res.veterinarian,
            is_online: Boolean(res.veterinarian.is_online)
          };
        }
        this.isSaving = false;
        this.statusMessage = this.translate.instant('VET_DASHBOARD.MSG_PROFILE_SAVED');
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isSaving = false;
        this.errorMessage =
          err?.error?.error || this.translate.instant('VET_DASHBOARD.ERR_SAVE_PROFILE');
        this.cdr.detectChanges();
      }
    });
  }

  toggleOnlineStatus(): void {
    const previousState = Boolean(this.profile.is_online);
    const nextState = !previousState;

    this.isTogglingStatus = true;
    this.errorMessage = '';
    this.statusMessage = '';
    // Actualizare imediata in UI; se revine la starea anterioara doar daca PATCH esueaza.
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
          is_online: confirmedOnline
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
      }
    });
  }

  refreshOnlineList(): void {
    this.vetService.getOnlineVeterinarians().subscribe({
      next: (res) => {
        this.onlineVets = [...(res?.veterinarians || [])];
        this.cdr.detectChanges();
      },
      error: () => {
        this.onlineVets = [];
        this.cdr.detectChanges();
      }
    });
  }
}
