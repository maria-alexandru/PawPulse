import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { MapService } from '../../../core/services/map.service';
import { ButtonDirective } from 'primeng/button';
import { EventForm } from '../../alerts-events/event-form/event-form';
import { TranslatePipe } from '@ngx-translate/core';
import { MapEntriesService } from '../../../core/services/map-entries.service';
import { AlertForm } from '../../alerts-events/alert-form/alert-form';
import { CreatePinInput } from '../../../core/models/map-entry.model';

export type AddOptionType = 'alert' | 'event';

@Component({
  imports: [ButtonDirective, EventForm, TranslatePipe, AlertForm],
  selector: 'app-map-view',
  templateUrl: './map-view.html',
})
export class MapView {
  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');
  protected readonly mapService: MapService = inject(MapService);
  protected readonly mapEntriesService: MapEntriesService = inject(MapEntriesService);

  protected displayAddOptions = signal<boolean>(false);
  protected readonly activeForm = signal<AddOptionType | null>(null);

  async ngAfterViewInit() {
    const container = this.mapContainer()?.nativeElement;
    if (container) {
      await this.mapService.initMap(container);
    }
  }

  toggleDisplayAdd() {
    const displayAddOptions = this.displayAddOptions();
    this.displayAddOptions.set(!displayAddOptions);
  }

  openAddForm(type: AddOptionType) {
    this.activeForm.set(type);
    this.displayAddOptions.set(false);
  }

  closeForm() {
    this.activeForm.set(null);
    this.mapService.clearPickedCoords();
  }

  async onSavePin(payload: CreatePinInput): Promise<void> {
    try {
      await this.mapEntriesService.addPin(payload);
      this.mapService.clearPickedCoords();
      this.closeForm();
    } catch (err) {
      console.error('Failed to save pin:', err);
    }
  }

  ngOnDestroy() {
    this.mapService.destroyMap();
  }
}
