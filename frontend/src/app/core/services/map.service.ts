import { Injectable } from '@angular/core';
import Map from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import { GeoCoords, PetAlertPayload, PetEventPayload } from '../models/map-entry.model';
import { environment } from '../../environments/environment';
import { EVENT_MARKER_URL, LOST_ANIMAL_MARKER_URL, MAP_MARKER_SIZE } from '../../constants';
import PictureMarkerSymbol from '@arcgis/core/symbols/PictureMarkerSymbol';
import SimpleRenderer from '@arcgis/core/renderers/SimpleRenderer';

@Injectable({ providedIn: 'root' })
export class MapService {
  private map?: Map;
  private view?: MapView;
  private alertsLayer?: FeatureLayer;
  private eventsLayer?: FeatureLayer;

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
          width: MAP_MARKER_SIZE,
          height: MAP_MARKER_SIZE,
        }),
      }),
    });

    this.eventsLayer = new FeatureLayer({
      url: environment.arcgis.eventsLayerUrl,
      outFields: ['*'],
      renderer: new SimpleRenderer({
        symbol: new PictureMarkerSymbol({
          url: EVENT_MARKER_URL,
          width: MAP_MARKER_SIZE,
          height: MAP_MARKER_SIZE,
        }),
      }),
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

    await this.view.when();

    try {
      await Promise.all([this.alertsLayer.when(), this.eventsLayer.when()]);
      await this.seedTestEntries();
    } catch (err) {
      console.error('Error when loading test layers:', err);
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
    this.view?.destroy();
    this.view = undefined;
    this.map = undefined;
  }
}
