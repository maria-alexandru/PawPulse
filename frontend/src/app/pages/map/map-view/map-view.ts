import {
  AfterViewInit,
  Component,
  ElementRef,
  inject,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { ButtonDirective } from 'primeng/button';
import { TranslatePipe } from '@ngx-translate/core';
import { MapService } from '../../../core/services/map.service';
import { MapEntriesService } from '../../../core/services/map-entries.service';
import { RoutingService } from '../../../core/services/routing.service';
import { CreatePinInput } from '../../../core/models/map-entry.model';
import { EventForm } from '../../alerts-events/event-form/event-form';
import { AlertForm } from '../../alerts-events/alert-form/alert-form';
import { LOGO_URL } from '../../../constants';
import { Router } from '@angular/router';

export type AddOptionType = 'alert' | 'event';
export type BarMode = 'search' | 'menu' | 'collapsed';

const COLLAPSE_DURATION_MS = 400;

@Component({
  imports: [ButtonDirective, EventForm, TranslatePipe, AlertForm],
  selector: 'app-map-view',
  templateUrl: './map-view.html',
})
export class MapView implements AfterViewInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');
  private readonly searchContainer = viewChild<ElementRef<HTMLDivElement>>('searchContainer');

  protected readonly mapService = inject(MapService);
  protected readonly mapEntriesService = inject(MapEntriesService);
  protected readonly routingService = inject(RoutingService);

  protected readonly displayAddOptions = signal(false);
  protected readonly activeForm = signal<AddOptionType | null>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);

  protected readonly locating = signal(false);
  protected readonly locationError = signal<string | null>(null);

  protected readonly LOGO_URL = LOGO_URL;

  readonly barMode = signal<BarMode>('search');

  private transitionTimer: ReturnType<typeof setTimeout> | null = null;

  async ngAfterViewInit(): Promise<void> {
    const mapEl = this.mapContainer()?.nativeElement;
    if (mapEl) {
      await this.mapService.initMap(mapEl);
    }

    const searchEl = this.searchContainer()?.nativeElement;
    if (searchEl) {
      this.mapService.initSearch(searchEl);
    }
  }

  ngOnDestroy(): void {
    this.clearTransitionTimer();
    this.mapService.destroyMap();
  }

  toggleSearch(): void {
    this.transitionTo(this.barMode() === 'search' ? 'menu' : 'search');
  }

  openSearchFromMenu(): void {
    this.transitionTo('search');
  }

  openHome(): void {
    void this.router.navigate(['/']);
  }

  openProfile(): void {
    void this.router.navigate(['/profile']);
  }

  openVet(): void {
    void this.router.navigate(['/vet']);
  }

  toggleDisplayAdd(): void {
    this.displayAddOptions.update((current) => !current);
  }

  openAddForm(type: AddOptionType): void {
    this.saveError.set(null);
    this.activeForm.set(type);
    this.displayAddOptions.set(false);
    this.mapService.setPickingEnabled(true);
  }

  closeForm(): void {
    this.activeForm.set(null);
    this.saveError.set(null);
    this.mapService.clearPickedCoords();
    this.mapService.setPickingEnabled(false);
  }

  async onSavePin(payload: CreatePinInput): Promise<void> {
    if (this.saving()) return;

    this.saving.set(true);
    this.saveError.set(null);

    try {
      await this.mapEntriesService.addPin(payload);
      this.closeForm();
    } catch (err) {
      this.saveError.set(err instanceof Error ? err.message : 'Failed to save pin.');
      console.error('Failed to save pin:', err);
    } finally {
      this.saving.set(false);
    }
  }

  private transitionTo(target: BarMode): void {
    const current = this.barMode();
    if (current === target) return;

    this.clearTransitionTimer();

    const needsCollapseStep =
      (current === 'search' && target === 'menu') || (current === 'menu' && target === 'search');

    if (!needsCollapseStep) {
      this.barMode.set(target);
      return;
    }

    this.barMode.set('collapsed');
    this.transitionTimer = setTimeout(() => {
      this.transitionTimer = null;
      this.barMode.set(target);
    }, COLLAPSE_DURATION_MS);
  }

  private clearTransitionTimer(): void {
    if (this.transitionTimer !== null) {
      clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
  }

  async locateMe(): Promise<void> {
    if (this.locating()) return;

    this.locating.set(true);
    this.locationError.set(null);

    try {
      await this.mapService.centerOnUserLocation(15);
    } catch (err) {
      if (err instanceof GeolocationPositionError) {
        if (err.code === err.PERMISSION_DENIED) {
          this.locationError.set('Location permission denied.');
        } else if (err.code === err.TIMEOUT) {
          this.locationError.set('Location request timed out.');
        } else {
          this.locationError.set('Unable to determine your current location.');
        }
      } else {
        this.locationError.set(
          err instanceof Error ? err.message : 'Unable to determine your current location.',
        );
      }
    } finally {
      this.locating.set(false);
    }
  }
}
