import { inject, Injectable, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import Map from '@arcgis/core/Map';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import Circle from '@arcgis/core/geometry/Circle';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import SimpleFillSymbol from '@arcgis/core/symbols/SimpleFillSymbol';
import { GeoCoords } from '../../models/map-entry.model';

const INITIAL_POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 10000,
  maximumAge: 30000,
};

const WATCH_POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 15000,
  maximumAge: 10000,
};

const MAX_ACCURACY_RADIUS_METERS = 1500;
const ACCURACY_FILL_COLOR: [number, number, number, number] = [171, 82, 128, 0.12];
const ACCURACY_OUTLINE_COLOR: [number, number, number, number] = [171, 82, 128, 0.45];

@Injectable({ providedIn: 'root' })
export class UserLocationService {
  private readonly translate = inject(TranslateService);

  private readonly layer = new GraphicsLayer();
  private markerGraphic: Graphic | null = null;
  private accuracyGraphic: Graphic | null = null;
  private watchId: number | null = null;

  readonly currentCoords = signal<GeoCoords | null>(null);

  attachToMap(map: Map): void {
    if (!map.layers.includes(this.layer)) {
      map.add(this.layer);
    }
  }

  startWatching(): void {
    if (!navigator.geolocation) {
      console.warn('[Location] Geolocation is not supported by this browser.');
      return;
    }

    this.stopWatching();

    navigator.geolocation.getCurrentPosition(
      (pos) => this.updateMarker(pos),
      (err) => console.warn('[Location] Initial position error:', err.message),
      INITIAL_POSITION_OPTIONS,
    );

    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this.updateMarker(pos),
      (err) => console.warn('[Location] Watch position error:', err.message),
      WATCH_POSITION_OPTIONS,
    );
  }

  getCurrentPosition(): Promise<GeoCoords> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error(this.translate.instant('map.routing.geolocationNotSupported')));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords: GeoCoords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          };
          this.currentCoords.set(coords);
          resolve(coords);
        },
        (err) => {
          reject(
            new Error(err.message || this.translate.instant('map.routing.currentLocationFailed')),
          );
        },
        INITIAL_POSITION_OPTIONS,
      );
    });
  }

  destroy(): void {
    this.stopWatching();
    this.layer.removeAll();
    this.markerGraphic = null;
    this.accuracyGraphic = null;
    this.currentCoords.set(null);
  }

  private stopWatching(): void {
    if (this.watchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  private updateMarker(pos: GeolocationPosition): void {
    const { latitude, longitude, accuracy } = pos.coords;
    this.currentCoords.set({ latitude, longitude });

    const point = this.createPoint(latitude, longitude);
    this.upsertMarkerGraphic(point);
    this.syncAccuracyCircle(point, accuracy);
  }

  private createPoint(latitude: number, longitude: number): Point {
    return new Point({
      longitude,
      latitude,
      spatialReference: { wkid: 4326 },
    });
  }

  private upsertMarkerGraphic(point: Point): void {
    if (!this.markerGraphic) {
      const primaryColor = this.getThemeColor('--app-primary', '#AB5280');
      const outlineColor = this.getThemeColor('--app-border', '#AB5280');

      const markerSymbol = new SimpleMarkerSymbol({
        color: primaryColor,
        size: 14,
        outline: { color: outlineColor, width: 3 },
      });

      this.markerGraphic = new Graphic({ geometry: point, symbol: markerSymbol });
      this.layer.add(this.markerGraphic);
      return;
    }

    this.markerGraphic.geometry = point;
  }

  private syncAccuracyCircle(point: Point, accuracy: number | null | undefined): void {
    if (!accuracy || accuracy <= 0 || accuracy > MAX_ACCURACY_RADIUS_METERS) {
      this.clearAccuracyGraphic();
      return;
    }

    const circleGeom = new Circle({
      center: point,
      radius: accuracy,
      radiusUnit: 'meters',
    });

    if (!this.accuracyGraphic) {
      const accuracySymbol = new SimpleFillSymbol({
        color: ACCURACY_FILL_COLOR,
        outline: { color: ACCURACY_OUTLINE_COLOR, width: 1.5 },
      });

      this.accuracyGraphic = new Graphic({ geometry: circleGeom, symbol: accuracySymbol });
      this.layer.add(this.accuracyGraphic);
      return;
    }

    this.accuracyGraphic.geometry = circleGeom;
  }

  private clearAccuracyGraphic(): void {
    if (!this.accuracyGraphic) return;
    this.layer.remove(this.accuracyGraphic);
    this.accuracyGraphic = null;
  }

  private getThemeColor(cssVar: string, fallback: string): string {
    const value = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
    return value || fallback;
  }
}
