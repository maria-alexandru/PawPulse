import { Component, ElementRef, inject, viewChild } from '@angular/core';
import { MapService } from '../../../core/services/map.service';
import { ButtonDirective } from 'primeng/button';

@Component({
  imports: [ButtonDirective],
  selector: 'app-map-view',
  templateUrl: './map-view.html',
})
export class MapView {
  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');
  private readonly mapService: MapService = inject(MapService);

  async ngAfterViewInit() {
    const container = this.mapContainer()?.nativeElement;
    if (container) {
      await this.mapService.initMap(container);
    }
  }

  ngOnDestroy() {
    this.mapService.destroyMap();
  }
}
