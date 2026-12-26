import { inject, Injectable, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import esriConfig from '@arcgis/core/config';
import Map from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import SimpleLineSymbol from '@arcgis/core/symbols/SimpleLineSymbol';
import * as route from '@arcgis/core/rest/route';
import RouteParameters from '@arcgis/core/rest/support/RouteParameters';
import FeatureSet from '@arcgis/core/rest/support/FeatureSet';
import { GeoCoords } from '../../models/map-entry.model';
import { environment } from '../../../environments/environment';
import { UserLocationService } from './user-location.service';

export interface RouteStep {
  text: string;
  lengthKm: number;
}

export interface RouteSummary {
  distanceKm: number;
  durationMinutes: number;
}

@Injectable({ providedIn: 'root' })
export class RoutingService {
  private readonly translate = inject(TranslateService);
  private readonly userLocationService = inject(UserLocationService);

  private view?: MapView;
  private readonly routeLayer = new GraphicsLayer();

  private lastDestination: GeoCoords | null = null;
  private langSub?: Subscription;
  private requestId = 0;

  private readonly routeUrl =
    environment.arcgis.routeServiceUrl ??
    'https://route-api.arcgis.com/arcgis/rest/services/World/Route/NAServer/Route_World';

  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly summary = signal<RouteSummary | null>(null);
  readonly steps = signal<RouteStep[]>([]);

  constructor() {
    this.listenToLanguageChange();
  }

  private listenToLanguageChange(): void {
    this.langSub?.unsubscribe();
    this.langSub = this.translate.onLangChange.subscribe((event) => {
      const hasActiveRoute = this.steps().length > 0 || this.summary() !== null;
      if (this.lastDestination && hasActiveRoute && !this.loading()) {
        void this.routeFromCurrentLocation(this.lastDestination, event.lang);
      }
    });
  }

  attachToMap(map: Map, view: MapView): void {
    this.view = view;

    if (environment.arcgis.apiKey) {
      esriConfig.apiKey = environment.arcgis.apiKey;
    }

    if (!map.layers.includes(this.routeLayer)) {
      map.add(this.routeLayer);
    }
  }

  clearRoute(): void {
    // Invalidate any in-flight route calculation before clearing state.
    this.requestId++;
    this.routeLayer.removeAll();
    this.summary.set(null);
    this.steps.set([]);
    this.error.set(null);
    this.lastDestination = null;
  }

  destroy(): void {
    this.clearRoute();
    this.view = undefined;
    this.langSub?.unsubscribe();
    this.langSub = undefined;
  }

  async routeFromCurrentLocation(destination: GeoCoords, langOverride?: string): Promise<void> {
    if (!this.view) {
      this.error.set(this.translate.instant('map.routing.mapNotInitialized'));
      return;
    }

    const currentRequestId = ++this.requestId;

    this.loading.set(true);
    this.error.set(null);
    this.lastDestination = destination;

    try {
      const currentCoords = await this.userLocationService.getCurrentPosition();
      if (currentRequestId !== this.requestId) return;

      const primaryColor = this.getPrimaryColor();

      const originGraphic = this.createStopGraphic(currentCoords, primaryColor, 11, 2);
      const destinationGraphic = this.createStopGraphic(destination, primaryColor, 13, 2.5);

      const currentLang = this.resolveRouteLanguage(langOverride);

      const routeParams = new RouteParameters({
        stops: new FeatureSet({ features: [originGraphic, destinationGraphic] }),
        returnDirections: true,
        directionsLanguage: currentLang,
        directionsLengthUnits: 'kilometers',
      });

      const result = await route.solve(this.routeUrl, routeParams);
      if (currentRequestId !== this.requestId) return;

      const routeResult = result.routeResults?.[0];
      const routeFeature = routeResult?.route;

      if (!routeFeature?.geometry) {
        throw new Error(this.translate.instant('map.routing.routeCalculationFailed'));
      }

      routeFeature.symbol = new SimpleLineSymbol({
        color: primaryColor,
        width: 4,
      });

      this.routeLayer.removeAll();
      this.routeLayer.addMany([originGraphic, destinationGraphic, routeFeature]);

      const directions = routeResult?.directions;
      const rawDistanceKm = Number(
        directions?.totalLength ?? routeFeature.attributes?.['Total_Kilometers'] ?? 0,
      );
      const totalMinutes = Number(
        directions?.totalTime ?? routeFeature.attributes?.['Total_Time'] ?? 0,
      );

      this.summary.set({
        distanceKm: Number(rawDistanceKm.toFixed(2)),
        durationMinutes: Math.max(1, Math.round(totalMinutes)),
      });

      const directionSteps: RouteStep[] = (directions?.features ?? [])
        .map((f) => ({
          text: String(f.attributes?.['text'] ?? '').trim(),
          lengthKm: Number(Number(f.attributes?.['length'] ?? 0).toFixed(2)),
        }))
        .filter((s) => s.text.length > 0);

      this.steps.set(directionSteps);

      if (routeFeature.geometry.extent) {
        await this.view.goTo(routeFeature.geometry.extent.expand(1.35));
      }
    } catch (err) {
      if (currentRequestId !== this.requestId) return;

      const message =
        err instanceof Error
          ? err.message
          : this.translate.instant('map.routing.routeCalculationError');
      this.error.set(message);
    } finally {
      if (currentRequestId === this.requestId) {
        this.loading.set(false);
      }
    }
  }

  private getPrimaryColor(): string {
    return (
      getComputedStyle(document.documentElement).getPropertyValue('--app-primary').trim() ||
      '#AB5280'
    );
  }

  private createStopGraphic(
    coords: GeoCoords,
    color: string,
    size: number,
    outlineWidth: number,
  ): Graphic {
    const point = new Point({
      longitude: coords.longitude,
      latitude: coords.latitude,
      spatialReference: { wkid: 4326 },
    });

    return new Graphic({
      geometry: point,
      symbol: new SimpleMarkerSymbol({
        color,
        size,
        outline: { color: '#ffffff', width: outlineWidth },
      }),
    });
  }

  private resolveRouteLanguage(langOverride?: string): 'ro' | 'en' {
    // Support both property and signal/getter shapes across ngx-translate versions.
    const currentLangProp = this.translate.currentLang as unknown;
    const resolvedCurrentLang =
      typeof currentLangProp === 'function'
        ? (currentLangProp as () => string | undefined)()
        : (currentLangProp as string | undefined);

    const rawLang = langOverride ?? resolvedCurrentLang ?? this.translate.currentLang() ?? 'en';

    return rawLang.toLowerCase().startsWith('ro') ? 'ro' : 'en';
  }
}
