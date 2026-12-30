import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { take } from 'rxjs';
import { environment } from '../../environments/environment';
import { VetDashboardComponent } from './vet-dashboard.component';

@Component({
  selector: 'app-vet-entry',
  standalone: true,
  imports: [CommonModule, VetDashboardComponent],
  template: `
    <ng-container *ngIf="checked; else loading">
      <app-vet-dashboard *ngIf="isVet"></app-vet-dashboard>
    </ng-container>
    <ng-template #loading>
      <div style="padding: 32px; color: #fff;">Checking role...</div>
    </ng-template>
  `,
})
export class VetEntryComponent implements OnInit {
  checked = false;
  isVet = false;

  constructor(
    private http: HttpClient,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.http
      .get<any>(`${environment.apiBaseUrl}/api/me`)
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          const role = String(res?.user?.role || res?.role || '').trim().toLowerCase();
          this.isVet = ['vet', 'veterinarian', 'admin'].includes(role);
          this.checked = true;
          if (!this.isVet) {
            this.router.navigate(['/messages'], { replaceUrl: true });
          }
          this.cdr.detectChanges();
        },
        error: () => {
          this.isVet = false;
          this.checked = true;
          this.router.navigate(['/messages'], { replaceUrl: true });
          this.cdr.detectChanges();
        },
      });
  }
}
