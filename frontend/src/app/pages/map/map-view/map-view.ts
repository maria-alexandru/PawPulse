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

import { CreatePinInput } from '../../../core/models/map-entry.model';
import { EventForm } from '../../../components/forms/event-form/event-form';
import { AlertForm } from '../../../components/forms/alert-form/alert-form';
import { PetFriendlyForm } from '../../../components/forms/pet-friendly-form/pet-friendly-form';
import { MapService } from '../../../core/services/map/map.service';
import { MapFilterService } from '../../../core/services/map/map-filter.service';
import { MapEntriesService } from '../../../core/services/map/map-entries.service';
import { RoutingService } from '../../../core/services/map/routing.service';
import { AuthPromptService } from '../../../core/services/auth/auth-prompt.service';

export type AddOptionType = 'alert' | 'event' | 'pet-friendly';

@Component({
  imports: [ButtonDirective, EventForm, TranslatePipe, AlertForm, PetFriendlyForm],
  selector: 'app-map-view',
  templateUrl: './map-view.html',
})
export class MapView implements AfterViewInit, OnDestroy {
  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');

  private readonly authPrompt = inject(AuthPromptService);

  protected readonly mapService = inject(MapService);
  protected readonly mapFilterService = inject(MapFilterService);
  protected readonly mapEntriesService = inject(MapEntriesService);
  protected readonly routingService = inject(RoutingService);

  protected readonly displayAddOptions = signal(false);
  protected readonly activeForm = signal<AddOptionType | null>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);

  protected readonly locating = signal(false);
  protected readonly locationError = signal<string | null>(null);

  async ngAfterViewInit(): Promise<void> {
    const mapEl = this.mapContainer()?.nativeElement;
    if (!mapEl) return;

    try {
      await this.mapService.initMap(mapEl);
    } catch (err) {
      console.error('Failed to initialize map:', err);
    }
  }

  ngOnDestroy(): void {
    this.mapService.destroyMap();
  }

  toggleDisplayAdd(): void {
    this.displayAddOptions.update((current) => !current);
  }

  openAddForm(type: AddOptionType): void {
    const action = 'create_pin';

    if (!this.authPrompt.requireAuth(action)) {
      return;
    }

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
