import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { MapService } from '../../../core/services/map.service';
import { ButtonDirective } from 'primeng/button';
import { EventForm } from '../../alerts-events/event-form/event-form';
import { TranslatePipe } from '@ngx-translate/core';

export type AddOptionType = 'alert' | 'event';

@Component({
  imports: [ButtonDirective, EventForm, TranslatePipe],
  selector: 'app-map-view',
  templateUrl: './map-view.html',
})
export class MapView {
  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');
  private readonly mapService: MapService = inject(MapService);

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
  }

  ngOnDestroy() {
    this.mapService.destroyMap();
  }
}
