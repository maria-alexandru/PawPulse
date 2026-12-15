import { Injectable, signal } from '@angular/core';
import Map from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import { GeoCoords } from '../models/map-entry.model';
import { environment } from '../../environments/environment';
import {
  EVENT_MARKER_URL,
  LOST_ANIMAL_MARKER_URL,
  MAP_MARKER_HEIGHT,
  MAP_MARKER_WIDTH,
  PET_FRIENDLY_MARKER_URL,
  VET_MARKER_URL,
} from '../../constants';
import PictureMarkerSymbol from '@arcgis/core/symbols/PictureMarkerSymbol';
import SimpleRenderer from '@arcgis/core/renderers/SimpleRenderer';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';

@Injectable({ providedIn: 'root' })
export class MapService {
  private map?: Map;
  private view?: MapView;
  private alertsLayer?: FeatureLayer;
  private eventsLayer?: FeatureLayer;
  private vetClinicsLayer?: FeatureLayer;
  private petFriendlyLayer?: FeatureLayer;

  private readonly draftLayer = new GraphicsLayer();
  private draftGraphic: Graphic | null = null;

  readonly pickedCoords = signal<GeoCoords | null>(null);

  getAlertsLayer(): FeatureLayer | undefined {
    return this.alertsLayer;
  }

  getEventsLayer(): FeatureLayer | undefined {
    return this.eventsLayer;
  }

  async initMap(container: HTMLDivElement) {
    if (this.view) {
      this.view.destroy();
    }

    this.alertsLayer = new FeatureLayer({
      url: environment.arcgis.alertsLayerUrl,
      outFields: ['*'],
      renderer: new SimpleRenderer({
        symbol: new PictureMarkerSymbol({
          url: LOST_ANIMAL_MARKER_URL,
          width: MAP_MARKER_WIDTH,
          height: MAP_MARKER_HEIGHT,
        }),
      }),
    });

    this.eventsLayer = new FeatureLayer({
      url: environment.arcgis.eventsLayerUrl,
      outFields: ['*'],
      renderer: new SimpleRenderer({
        symbol: new PictureMarkerSymbol({
          url: EVENT_MARKER_URL,
          width: MAP_MARKER_WIDTH,
          height: MAP_MARKER_HEIGHT,
        }),
      }),
    });

    this.vetClinicsLayer = new FeatureLayer({
      url: environment.arcgis.vetClinicsLayerUrl,
      outFields: ['*'],
      renderer: new SimpleRenderer({
        symbol: new PictureMarkerSymbol({
          url: VET_MARKER_URL,
          width: MAP_MARKER_WIDTH,
          height: MAP_MARKER_HEIGHT,
        }),
      }),
    });

    this.petFriendlyLayer = new FeatureLayer({
      url: environment.arcgis.petFriendlyLayerUrl,
      outFields: ['*'],
      renderer: new SimpleRenderer({
        symbol: new PictureMarkerSymbol({
          url: PET_FRIENDLY_MARKER_URL,
          width: MAP_MARKER_WIDTH,
          height: MAP_MARKER_HEIGHT,
        }),
      }),
    });

    this.map = new Map({
      basemap: 'streets-navigation-vector',
      layers: [this.alertsLayer, this.eventsLayer, this.vetClinicsLayer, this.petFriendlyLayer],
    });

    this.view = new MapView({
      container,
      map: this.map,
      center: environment.arcgis.defaultCenter,
      zoom: environment.arcgis.defaultZoom,
    });

    this.map.add(this.draftLayer);

    await this.view.when();

    try {
      await Promise.all([this.alertsLayer.when(), this.eventsLayer.when()]);
    } catch (err) {
      console.error('Error when loading test layers:', err);
    }

    this.bindMapClick();
  }

  async focusPoint(point: Point, minZoom = 14): Promise<void> {
    if (!this.view) return;
    await this.view.goTo({
      target: point,
      zoom: Math.max(this.view.zoom ?? 12, minZoom),
    });
  }

  clearPickedCoords(): void {
    this.pickedCoords.set(null);
    this.draftLayer.removeAll();
    this.draftGraphic = null;
  }

  destroyMap() {
    this.view?.destroy();
    this.view = undefined;
    this.map = undefined;
    this.draftLayer.removeAll();
  }

  private bindMapClick(): void {
    if (!this.view) return;

    this.view.on('click', (event) => {
      const mp = event.mapPoint;
      if (!mp || mp.latitude == null || mp.longitude == null) return;

      const lat = Number(mp.latitude.toFixed(6));
      const lng = Number(mp.longitude.toFixed(6));
      this.pickedCoords.set({ latitude: lat, longitude: lng });

      const point = new Point({
        longitude: lng,
        latitude: lat,
        spatialReference: { wkid: 4326 },
      });

      if (!this.draftGraphic) {
        this.draftGraphic = new Graphic({
          geometry: point,
          symbol: new SimpleMarkerSymbol({
            color: '#ec4899',
            size: 12,
            outline: { color: '#ffffff', width: 2 },
          }),
        });
        this.draftLayer.add(this.draftGraphic);
      } else {
        this.draftGraphic.geometry = point;
      }
    });
  }
}
