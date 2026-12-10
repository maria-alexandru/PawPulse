import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import Map from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import { GeoCoords, PetAlertPayload, PetEventPayload } from '../models/map-entry.model';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class MapService {
  private map?: Map;
  private view?: MapView;
  private alertsLayer?: FeatureLayer;
  private eventsLayer?: FeatureLayer;
  private tempMarker?: Graphic;

  async initMap(container: HTMLDivElement) {
    if (this.view) {
      this.view.destroy();
    }

    this.alertsLayer = new FeatureLayer({
      url: environment.arcgis.alertsLayerUrl,
      outFields: ['*'],
    });

    this.eventsLayer = new FeatureLayer({
      url: environment.arcgis.eventsLayerUrl,
      outFields: ['*'],
    });

    this.map = new Map({
      basemap: 'streets-navigation-vector',
      layers: [this.alertsLayer, this.eventsLayer],
    });

    this.view = new MapView({
      container,
      map: this.map,
      center: environment.arcgis.defaultCenter,
      zoom: environment.arcgis.defaultZoom,
    });

    this.view.on('click', (event) => {
      if (!event.mapPoint) {
        return;
      }

      const coords: GeoCoords = {
        longitude: event.mapPoint.longitude!,
        latitude: event.mapPoint.latitude!,
      };

      this.setTempMarker(coords);
    });
    await this.seedTestEntries();
  }

  private setTempMarker(coords: GeoCoords) {
    if (!this.view) return;
    this.clearTempMarker();

    const point = new Point({
      longitude: coords.longitude,
      latitude: coords.latitude,
    });

    this.tempMarker = new Graphic({
      geometry: point,
      symbol: {
        type: 'simple-marker',
        color: [220, 38, 38, 0.9],
        size: 12,
        outline: { color: [255, 255, 255], width: 2 },
      },
    });

    this.view.graphics.add(this.tempMarker);
  }

  private clearTempMarker(): void {
    if (this.view && this.tempMarker) {
      this.view.graphics.remove(this.tempMarker);
      this.tempMarker = undefined;
    }
  }

  async addAlert(payload: PetAlertPayload) {
    if (!this.alertsLayer) throw new Error('Alerts layer is not initialized.');

    const graphic = new Graphic({
      geometry: new Point({
        longitude: payload.coords.longitude,
        latitude: payload.coords.latitude,
      }),
      attributes: {
        title: payload.title,
        description: payload.description,
        status: payload.status,
        category: payload.category,
        event_date:
          payload.event_date instanceof Date ? payload.event_date.getTime() : payload.event_date,
        image_url: payload.image_url ?? null,
        creator_id: payload.creator_id ?? null,
      },
    });

    await this.alertsLayer.applyEdits({ addFeatures: [graphic] });
  }

  async addEvent(payload: PetEventPayload) {
    if (!this.eventsLayer) throw new Error('Events layer is not initialized.');

    const graphic = new Graphic({
      geometry: new Point({
        longitude: payload.coords.longitude,
        latitude: payload.coords.latitude,
      }),
      attributes: {
        title: payload.title,
        description: payload.description,
        status: payload.status,
        category: payload.category,
        event_date:
          payload.event_date instanceof Date ? payload.event_date.getTime() : payload.event_date,
        image_url: payload.image_url ?? null,
        creator_id: payload.creator_id ?? null,
      },
    });

    await this.eventsLayer.applyEdits({ addFeatures: [graphic] });
  }

  async seedTestEntries() {
    const sampleCoords: GeoCoords = {
      longitude: 26.1025,
      latitude: 44.4268,
    };

    await this.addAlert({
      coords: sampleCoords,
      title: 'Test Alert - Dog found in the park',
      description: 'Test record added from MapService.',
      status: 'active',
      category: 'found',
      event_date: new Date(),
      image_url: undefined,
      creator_id: 'test-user',
    });

    await this.addEvent({
      coords: {
        longitude: 26.115,
        latitude: 44.432,
      },
      title: 'Test Event - Community pet meetup',
      description: 'Test event added from MapService.',
      status: 'upcoming',
      category: 'meetup',
      event_date: new Date(),
      image_url: undefined,
      creator_id: 'test-user',
    });
  }

  destroyMap() {
    this.clearTempMarker();
    this.view?.destroy();
    this.view = undefined;
    this.map = undefined;
  }
}
