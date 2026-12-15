import { inject, Injectable } from '@angular/core';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import { MapService } from './map.service';
import { CreatePinInput } from '../models/map-entry.model';

@Injectable({ providedIn: 'root' })
export class MapEntriesService {
  private readonly mapService = inject(MapService);

  async addPin(input: CreatePinInput): Promise<void> {
    const isAlert = input.type === 'alert';
    const layer = isAlert ? this.mapService.getAlertsLayer() : this.mapService.getEventsLayer();

    if (!layer) {
      throw new Error(`${isAlert ? 'alertsLayer' : 'eventsLayer'} is not initialized`);
    }

    if (!Number.isFinite(input.longitude) || !Number.isFinite(input.latitude)) {
      throw new Error('Invalid coordinates');
    }

    const timestamp =
      input.eventDate instanceof Date
        ? input.eventDate.getTime()
        : new Date(input.eventDate).getTime();

    const point = new Point({
      longitude: input.longitude,
      latitude: input.latitude,
      spatialReference: { wkid: 4326 },
    });

    const safeImageUrl =
      input.imageUrl && !input.imageUrl.startsWith('blob:') ? input.imageUrl : null;

    const graphic = new Graphic({
      geometry: point,
      attributes: {
        title: input.title,
        category: input.category,
        description: input.description?.trim() || '',
        event_date: Number.isNaN(timestamp) ? Date.now() : timestamp,
        status: input.status ?? (isAlert ? 'active' : 'upcoming'),
        image_url: safeImageUrl,
        creator_id: input.creatorId ?? null,
        ...(isAlert
          ? {
              species: input.species,
              breed: input.breed?.trim() || null,
              color: input.color?.trim() || null,
              contact_phone: input.contactPhone?.trim() || null,
            }
          : {}),
      },
    });

    const result = await layer.applyEdits({
      addFeatures: [graphic],
    });

    const addError = result.addFeatureResults?.[0]?.error;
    if (addError) {
      throw new Error(addError.message || 'Failed to add feature to layer');
    }

    await layer.refresh();
    await this.mapService.focusPoint(point);
  }
}
