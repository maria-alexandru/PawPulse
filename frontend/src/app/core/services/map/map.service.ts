import { inject, Injectable, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import Map from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import { webMercatorToGeographic } from '@arcgis/core/geometry/support/webMercatorUtils';
import PictureMarkerSymbol from '@arcgis/core/symbols/PictureMarkerSymbol';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import SimpleRenderer from '@arcgis/core/renderers/SimpleRenderer';
import Popup from '@arcgis/core/widgets/Popup';
import * as reactiveUtils from '@arcgis/core/core/reactiveUtils';
import { GeoCoords } from '../../models/map-entry.model';
import { environment } from '../../../environments/environment';
import {
  EVENT_MARKER_URL,
  LOST_ANIMAL_MARKER_URL,
  MAP_MARKER_HEIGHT,
  MAP_MARKER_WIDTH,
  PET_FRIENDLY_MARKER_URL,
  VET_MARKER_URL,
} from '../../../constants';
import { MapPopupService, PopupPinKind } from './map-pop-up.service';
import { RoutingService } from './routing.service';
import { UserLocationService } from './user-location.service';
import { MapSearchService } from './map-search.service';
import { MapFilterService } from './map-filter.service';

@Injectable({ providedIn: 'root' })
export class MapService {
  private readonly popupService = inject(MapPopupService);
  private readonly routingService = inject(RoutingService);
  private readonly userLocationService = inject(UserLocationService);
  private readonly mapSearchService = inject(MapSearchService);
  private readonly filterService = inject(MapFilterService);
  private readonly translate = inject(TranslateService);

  readonly pickedCoords = signal<GeoCoords | null>(null);
  readonly pickingEnabled = signal<boolean>(false);

  private map?: Map;
  private view?: MapView;
  private searchContainer?: HTMLDivElement;

  private searchInitializedView?: MapView;
  private searchInitializedContainer?: HTMLDivElement;

  private alertsLayer?: FeatureLayer;
  private eventsLayer?: FeatureLayer;
  private vetClinicsLayer?: FeatureLayer;
  private petFriendlyLayer?: FeatureLayer;

  private readonly draftLayer = new GraphicsLayer();
  private draftGraphic: Graphic | null = null;
  private lastTriggeredActionAt = 0;

  private arcgisLangSub?: Subscription;
  private popupLangSub?: Subscription;
  private popupAbortController?: AbortController;

  private mapViewReady = false;

  getAlertsLayer(): FeatureLayer | undefined {
    return this.alertsLayer;
  }

  getEventsLayer(): FeatureLayer | undefined {
    return this.eventsLayer;
  }

  getPetFriendlyLayer(): FeatureLayer | undefined {
    return this.petFriendlyLayer;
  }

  async initMap(container: HTMLDivElement): Promise<void> {
    this.mapViewReady = false;

    this.mapSearchService.destroy();
    this.searchInitializedView = undefined;
    this.searchInitializedContainer = undefined;

    this.view?.destroy();

    this.view = undefined;
    this.map = undefined;

    this.syncArcGisLanguage();

    this.alertsLayer = this.createFeatureLayer(
      environment.arcgis.alertsLayerUrl,
      LOST_ANIMAL_MARKER_URL,
      'alert',
    );

    this.eventsLayer = this.createFeatureLayer(
      environment.arcgis.eventsLayerUrl,
      EVENT_MARKER_URL,
      'event',
    );

    this.vetClinicsLayer = this.createFeatureLayer(
      environment.arcgis.vetClinicsLayerUrl,
      VET_MARKER_URL,
      'vet',
    );

    this.petFriendlyLayer = this.createFeatureLayer(
      environment.arcgis.petFriendlyLayerUrl,
      PET_FRIENDLY_MARKER_URL,
      'petFriendly',
    );

    this.map = new Map({
      basemap: 'streets-navigation-vector',
      layers: [this.alertsLayer, this.eventsLayer, this.vetClinicsLayer, this.petFriendlyLayer],
    });

    const popup = new Popup({
      dockEnabled: false,
      visibleElements: {
        closeButton: true,
        heading: true,
        featureNavigation: false,
        actionBar: false,
        collapseButton: false,
      },
    });

    this.view = new MapView({
      container,
      map: this.map,
      center: environment.arcgis.defaultCenter,
      zoom: environment.arcgis.defaultZoom,
      popup,
    });

    this.view.ui.components = [];
    this.view.attributionVisible = false;

    this.popupLangSub?.unsubscribe();

    this.popupLangSub = this.translate.onLangChange.subscribe(() => {
      this.popupService.updateLayerTemplates({
        alerts: this.alertsLayer,
        events: this.eventsLayer,
        vets: this.vetClinicsLayer,
        petFriendly: this.petFriendlyLayer,
      });
    });

    const view = this.view;

    if (!view) return;

    await view.when();

    // Make sure this is still the active view after awaiting
    if (this.view !== view) return;

    this.mapViewReady = true;

    this.initializeSearchIfReady();

    this.userLocationService.attachToMap(this.map);
    this.routingService.attachToMap(this.map, this.view);

    this.map.add(this.draftLayer);

    this.bindPopupActions();
    this.userLocationService.startWatching();
    this.bindMapClick();

    try {
      await Promise.all([
        this.alertsLayer.when(),
        this.eventsLayer.when(),
        this.petFriendlyLayer.when(),
        this.vetClinicsLayer.when(),
      ]);

      if (this.view !== view) return;

      this.filterService.attachLayers({
        alerts: this.alertsLayer,
        events: this.eventsLayer,
        vets: this.vetClinicsLayer,
        petFriendly: this.petFriendlyLayer,
      });

      const [vetView, petView] = await Promise.all([
        view.whenLayerView(this.vetClinicsLayer),
        view.whenLayerView(this.petFriendlyLayer),
      ]);

      if (this.view !== view) return;

      this.filterService.attachLayerViews({
        vets: vetView,
        petFriendly: petView,
      });
    } catch (err) {
      console.error('Error when loading feature layers:', err);
    }
  }

  initSearch(container: HTMLDivElement): void {
    this.searchContainer = container;
    this.initializeSearchIfReady();
  }

  private initializeSearchIfReady(): void {
    const view = this.view;
    const container = this.searchContainer;

    if (!this.mapViewReady || !view || !container || !container.isConnected) {
      return;
    }

    const rect = container.getBoundingClientRect();

    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    // Avoid creating the same Search widget repeatedly
    // when ResizeObserver emits multiple notifications
    if (this.searchInitializedView === view && this.searchInitializedContainer === container) {
      return;
    }

    this.mapSearchService.destroy();
    container.replaceChildren();

    this.mapSearchService.init(view, container);

    this.searchInitializedView = view;
    this.searchInitializedContainer = container;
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

  setPickingEnabled(enabled: boolean, clearDraftOnDisable = true): void {
    this.pickingEnabled.set(enabled);

    if (!enabled && clearDraftOnDisable) {
      this.clearPickedCoords();
    }
  }

  destroyMap(): void {
    this.mapViewReady = false;

    this.mapSearchService.destroy();

    this.searchInitializedView = undefined;
    this.searchInitializedContainer = undefined;

    this.popupAbortController?.abort();
    this.popupAbortController = undefined;

    this.filterService.detachLayers();

    this.view?.destroy();

    this.view = undefined;
    this.map = undefined;

    this.draftLayer.removeAll();
    this.draftGraphic = null;

    this.userLocationService.destroy();
    this.routingService.destroy();

    this.arcgisLangSub?.unsubscribe();
    this.arcgisLangSub = undefined;

    this.popupLangSub?.unsubscribe();
    this.popupLangSub = undefined;
  }

  private createFeatureLayer(url: string, markerUrl: string, kind: PopupPinKind): FeatureLayer {
    return new FeatureLayer({
      url,
      outFields: ['*'],
      renderer: new SimpleRenderer({
        symbol: new PictureMarkerSymbol({
          url: markerUrl,
          width: MAP_MARKER_WIDTH,
          height: MAP_MARKER_HEIGHT,
        }),
      }),
      popupEnabled: true,
      popupTemplate: this.popupService.buildTemplate(kind),
    });
  }

  private syncArcGisLanguage(): void {
    const updateLocale = (lang: string) => {
      document.documentElement.lang = lang.toLowerCase().startsWith('ro') ? 'ro' : 'en';
    };

    updateLocale(this.translate.currentLang() ?? 'en');

    this.arcgisLangSub?.unsubscribe();

    this.arcgisLangSub = this.translate.onLangChange.subscribe((event) => {
      updateLocale(event.lang);
    });
  }

  private bindMapClick(): void {
    if (!this.view) return;

    this.view.on('click', (event) => {
      if (!this.pickingEnabled()) return;

      const mp = event.mapPoint;

      if (!mp || mp.latitude == null || mp.longitude == null) return;

      const lat = Number(mp.latitude.toFixed(6));
      const lng = Number(mp.longitude.toFixed(6));

      this.pickedCoords.set({
        latitude: lat,
        longitude: lng,
      });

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
            outline: {
              color: '#ffffff',
              width: 2,
            },
          }),
        });

        this.draftLayer.add(this.draftGraphic);
      } else {
        this.draftGraphic.geometry = point;
      }
    });
  }

  private bindPopupActions(): void {
    const container = this.view?.container;
    const popup = this.view?.popup;

    if (!container || !popup) return;

    this.popupAbortController?.abort();
    this.popupAbortController = new AbortController();

    container.addEventListener(
      'click',
      async (event: Event) => {
        const target = event.target as HTMLElement | null;
        const btn = target?.closest('[data-action="get-directions"]');

        if (!btn) return;

        event.preventDefault();
        event.stopPropagation();

        await this.handleDirectionsForGraphic(this.view?.popup?.selectedFeature);
      },
      { signal: this.popupAbortController.signal },
    );

    reactiveUtils.on(
      () => popup,
      'trigger-action',
      async (event) => {
        if (event.action.id !== 'get-directions') return;

        await this.handleDirectionsForGraphic(popup.selectedFeature);
      },
    );
  }

  private async handleDirectionsForGraphic(feature: Graphic | null | undefined): Promise<void> {
    const now = Date.now();

    if (now - this.lastTriggeredActionAt < 300) return;

    this.lastTriggeredActionAt = now;

    const coords = this.extractCoordsFromFeature(feature);

    if (!coords) {
      this.routingService.clearRoute();
      return;
    }

    this.view?.popup?.close();

    await this.routingService.routeFromCurrentLocation(coords);
  }

  private extractCoordsFromFeature(feature: Graphic | null | undefined): GeoCoords | null {
    if (!feature) return null;

    if (feature.geometry?.type === 'point') {
      const geom = feature.geometry.spatialReference?.isWebMercator
        ? (webMercatorToGeographic(feature.geometry) as Point)
        : (feature.geometry as Point);

      if (geom.latitude != null && geom.longitude != null) {
        return {
          latitude: geom.latitude,
          longitude: geom.longitude,
        };
      }
    }

    const lat = Number(feature.attributes?.latitude ?? feature.attributes?.LATITUDE);

    const lng = Number(feature.attributes?.longitude ?? feature.attributes?.LONGITUDE);

    if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
      return {
        latitude: lat,
        longitude: lng,
      };
    }

    return null;
  }

  async centerOnUserLocation(minZoom = 15): Promise<void> {
    if (!this.view) return;

    const serviceWithCoords = this.userLocationService as unknown as {
      coords?: () => GeoCoords | null;
      getCurrentCoords?: () => Promise<GeoCoords | null>;
    };

    let coords: GeoCoords | null = serviceWithCoords.coords?.() ?? null;

    if (!coords && serviceWithCoords.getCurrentCoords) {
      coords = await serviceWithCoords.getCurrentCoords();
    }

    if (!coords) {
      if (!('geolocation' in navigator)) {
        throw new Error(this.translate.instant('map.routing.geolocationNotSupported'));
      }

      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10_000,
          maximumAge: 30_000,
        });
      });

      coords = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
    }

    const point = new Point({
      longitude: coords.longitude,
      latitude: coords.latitude,
      spatialReference: { wkid: 4326 },
    });

    await this.focusPoint(point, minZoom);
  }
}
