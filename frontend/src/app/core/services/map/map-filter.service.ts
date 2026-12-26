import { computed, inject, Injectable, signal } from '@angular/core';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import FeatureLayerView from '@arcgis/core/views/layers/FeatureLayerView';
import FeatureFilter from '@arcgis/core/layers/support/FeatureFilter';
import { PlacesFilterService } from '../places/places-filter.service';

export type MapLayerCategory = 'alert' | 'event' | 'vet' | 'petFriendly';
export type MapStatusFilter = 'all' | 'active' | 'resolved';
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sun ... 6 = Sat

export interface EventSpecificFilters {
  fromDate: string; // 'YYYY-MM-DD'
  toDate: string; // 'YYYY-MM-DD'
  categories: string[]; // Empty means all categories
}

export interface AlertSpecificFilters {
  species: string;
  breed: string;
  color: string;
}

export interface PlaceSpecificFilters {
  rawText: string;
  openNow: boolean;
  day?: DayOfWeek;
  atTimeMinutes?: number;
  minRating: number; // 0 = any, 1..5
  minReviews: number; // 0 = any
}

export interface MapFilterState {
  categories: Record<MapLayerCategory, boolean>;
  status: MapStatusFilter; // Shared across alerts and events
  eventFilters: EventSpecificFilters;
  alertFilters: AlertSpecificFilters;
  vetFilters: PlaceSpecificFilters;
  petFriendlyFilters: PlaceSpecificFilters;
}

export interface MapFilterLayers {
  alerts?: FeatureLayer;
  events?: FeatureLayer;
  vets?: FeatureLayer;
  petFriendly?: FeatureLayer;
}

export interface MapFilterLayerViews {
  vets?: FeatureLayerView;
  petFriendly?: FeatureLayerView;
}

function createDefaultPlaceFilters(): PlaceSpecificFilters {
  return {
    rawText: '',
    openNow: false,
    day: undefined,
    atTimeMinutes: undefined,
    minRating: 0,
    minReviews: 0,
  };
}

const DEFAULT_FILTERS: MapFilterState = {
  categories: {
    alert: true,
    event: true,
    vet: true,
    petFriendly: true,
  },
  status: 'all',
  eventFilters: {
    fromDate: '',
    toDate: '',
    categories: [],
  },
  alertFilters: {
    species: '',
    breed: '',
    color: '',
  },
  vetFilters: createDefaultPlaceFilters(),
  petFriendlyFilters: createDefaultPlaceFilters(),
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cloneDefaultFilters(): MapFilterState {
  return {
    categories: { ...DEFAULT_FILTERS.categories },
    status: DEFAULT_FILTERS.status,
    eventFilters: {
      fromDate: DEFAULT_FILTERS.eventFilters.fromDate,
      toDate: DEFAULT_FILTERS.eventFilters.toDate,
      categories: [...DEFAULT_FILTERS.eventFilters.categories],
    },
    alertFilters: { ...DEFAULT_FILTERS.alertFilters },
    vetFilters: { ...DEFAULT_FILTERS.vetFilters },
    petFriendlyFilters: { ...DEFAULT_FILTERS.petFriendlyFilters },
  };
}

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed);
}

function escapeSqlString(value: string): string {
  return value.trim().replace(/'/g, "''");
}

function escapeSqlLike(value: string): string {
  return escapeSqlString(value).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function isPlaceFilterActive(filter: PlaceSpecificFilters): boolean {
  return Boolean(
    filter.rawText.trim() ||
    filter.openNow ||
    filter.day !== undefined ||
    filter.atTimeMinutes !== undefined ||
    filter.minRating > 0 ||
    filter.minReviews > 0,
  );
}

@Injectable({ providedIn: 'root' })
export class MapFilterService {
  private readonly placesFilterApi = inject(PlacesFilterService);

  private layers: MapFilterLayers = {};
  private layerViews: MapFilterLayerViews = {};
  private applyVersion = 0;

  readonly filters = signal<MapFilterState>(cloneDefaultFilters());

  readonly showAlertsAndEventsFilters = computed(() => {
    const c = this.filters().categories;
    return c.alert || c.event;
  });

  readonly showAlertSpecificFilters = computed(() => this.filters().categories.alert);
  readonly showEventSpecificFilters = computed(() => this.filters().categories.event);
  readonly showVetSpecificFilters = computed(() => this.filters().categories.vet);
  readonly showPetFriendlySpecificFilters = computed(() => this.filters().categories.petFriendly);

  readonly hasInvalidEventDateRange = computed(() => {
    const { fromDate, toDate } = this.filters().eventFilters;
    return isValidIsoDate(fromDate) && isValidIsoDate(toDate) && fromDate > toDate;
  });

  readonly hasActiveFilters = computed(() => {
    const f = this.filters();
    const allCategoriesOn =
      f.categories.alert && f.categories.event && f.categories.vet && f.categories.petFriendly;

    const hasStatus = (f.categories.alert || f.categories.event) && f.status !== 'all';

    const hasEventFilters =
      f.categories.event &&
      Boolean(
        f.eventFilters.fromDate || f.eventFilters.toDate || f.eventFilters.categories.length > 0,
      );

    const hasAlertSpecific =
      f.categories.alert &&
      Boolean(
        f.alertFilters.species.trim() || f.alertFilters.breed.trim() || f.alertFilters.color.trim(),
      );

    const hasVetFilters = f.categories.vet && isPlaceFilterActive(f.vetFilters);
    const hasPetFriendlyFilters =
      f.categories.petFriendly && isPlaceFilterActive(f.petFriendlyFilters);

    return (
      !allCategoriesOn ||
      hasStatus ||
      hasEventFilters ||
      hasAlertSpecific ||
      hasVetFilters ||
      hasPetFriendlyFilters
    );
  });

  attachLayers(layers: MapFilterLayers): void {
    this.layers = layers;
    this.apply();
  }

  attachLayerViews(views: MapFilterLayerViews): void {
    this.layerViews = {
      vets: views.vets,
      petFriendly: views.petFriendly,
    };
    void this.applyPlaceFilters(++this.applyVersion);
  }

  detachLayers(): void {
    this.applyVersion++;
    this.layers = {};
    this.layerViews = {};
    this.filters.set(cloneDefaultFilters());
  }

  toggleCategory(category: MapLayerCategory): void {
    const current = this.filters();
    this.filters.set({
      ...current,
      categories: {
        ...current.categories,
        [category]: !current.categories[category],
      },
    });
    this.apply();
  }

  setStatus(status: MapStatusFilter): void {
    this.filters.set({ ...this.filters(), status });
    this.apply();
  }

  setEventFilter(patch: Partial<EventSpecificFilters>): void {
    const current = this.filters();
    this.filters.set({
      ...current,
      eventFilters: { ...current.eventFilters, ...patch },
    });
    this.apply();
  }

  toggleEventCategory(category: string): void {
    const current = this.filters().eventFilters.categories;
    const exists = current.includes(category);
    const next = exists ? current.filter((item) => item !== category) : [...current, category];
    this.setEventFilter({ categories: next });
  }

  setAlertFilter(patch: Partial<AlertSpecificFilters>): void {
    const current = this.filters();
    this.filters.set({
      ...current,
      alertFilters: { ...current.alertFilters, ...patch },
    });
    this.apply();
  }

  setVetFilter(patch: Partial<PlaceSpecificFilters>): void {
    const current = this.filters();
    this.filters.set({
      ...current,
      vetFilters: { ...current.vetFilters, ...patch },
    });
    this.apply();
  }

  toggleVetOpenNow(): void {
    this.setVetFilter({ openNow: !this.filters().vetFilters.openNow });
  }

  toggleVetDay(day: DayOfWeek): void {
    const current = this.filters().vetFilters.day;
    this.setVetFilter({ day: current === day ? undefined : day });
  }

  setPetFriendlyFilter(patch: Partial<PlaceSpecificFilters>): void {
    const current = this.filters();
    this.filters.set({
      ...current,
      petFriendlyFilters: { ...current.petFriendlyFilters, ...patch },
    });
    this.apply();
  }

  togglePetFriendlyOpenNow(): void {
    this.setPetFriendlyFilter({ openNow: !this.filters().petFriendlyFilters.openNow });
  }

  togglePetFriendlyDay(day: DayOfWeek): void {
    const current = this.filters().petFriendlyFilters.day;
    this.setPetFriendlyFilter({ day: current === day ? undefined : day });
  }

  reset(): void {
    this.filters.set(cloneDefaultFilters());
    this.apply();
  }

  apply(): void {
    const version = ++this.applyVersion;
    const { categories, status, eventFilters, alertFilters } = this.filters();

    if (this.layers.alerts) {
      const enabled = categories.alert;
      this.layers.alerts.visible = enabled;

      if (!enabled) {
        this.layers.alerts.definitionExpression = '1=0';
      } else {
        const clauses: string[] = [];

        if (status !== 'all') {
          clauses.push(status === 'active' ? "status = 'active'" : "status <> 'active'");
        }

        const species = escapeSqlLike(alertFilters.species).toLowerCase();
        if (species) clauses.push(`LOWER(species) LIKE '%${species}%' ESCAPE '\\'`);

        const breed = escapeSqlLike(alertFilters.breed).toLowerCase();
        if (breed) clauses.push(`LOWER(breed) LIKE '%${breed}%' ESCAPE '\\'`);

        const color = escapeSqlLike(alertFilters.color).toLowerCase();
        if (color) clauses.push(`LOWER(color) LIKE '%${color}%' ESCAPE '\\'`);

        this.layers.alerts.definitionExpression = clauses.length > 0 ? clauses.join(' AND ') : '';
      }
    }

    if (this.layers.events) {
      const enabled = categories.event;
      this.layers.events.visible = enabled;

      if (!enabled) {
        this.layers.events.definitionExpression = '1=0';
      } else {
        const clauses: string[] = [];

        if (status !== 'all') {
          clauses.push(status === 'active' ? "status = 'active'" : "status <> 'active'");
        }

        const fromDate = isValidIsoDate(eventFilters.fromDate) ? eventFilters.fromDate : '';
        const toDate = isValidIsoDate(eventFilters.toDate) ? eventFilters.toDate : '';

        if (fromDate && toDate) {
          if (fromDate <= toDate) {
            clauses.push(`event_date >= DATE '${fromDate}' AND event_date <= DATE '${toDate}'`);
          } else {
            clauses.push('1=0');
          }
        } else if (fromDate) {
          clauses.push(`event_date >= DATE '${fromDate}'`);
        } else if (toDate) {
          clauses.push(`event_date <= DATE '${toDate}'`);
        }

        const selectedCategories = eventFilters.categories
          .map((cat) => escapeSqlString(cat).toLowerCase())
          .filter((cat) => cat.length > 0);

        if (selectedCategories.length > 0) {
          const quoted = selectedCategories.map((cat) => `'${cat}'`).join(', ');
          clauses.push(`LOWER(category) IN (${quoted})`);
        }

        this.layers.events.definitionExpression = clauses.length > 0 ? clauses.join(' AND ') : '';
      }
    }

    for (const [key, layer] of [
      ['vet', this.layers.vets],
      ['petFriendly', this.layers.petFriendly],
    ] as const) {
      if (!layer) continue;
      const enabled = categories[key];
      layer.visible = enabled;
      layer.definitionExpression = enabled ? '' : '1=0';
    }

    void this.applyPlaceFilters(version);
  }

  private async applyPlaceFilters(version: number): Promise<void> {
    const { categories, vetFilters, petFriendlyFilters } = this.filters();

    const entries: Array<{
      key: 'vet' | 'petFriendly';
      enabled: boolean;
      placeFilters: PlaceSpecificFilters;
      layer?: FeatureLayer;
      view?: FeatureLayerView;
    }> = [
      {
        key: 'vet',
        enabled: categories.vet,
        placeFilters: vetFilters,
        layer: this.layers.vets,
        view: this.layerViews.vets,
      },
      {
        key: 'petFriendly',
        enabled: categories.petFriendly,
        placeFilters: petFriendlyFilters,
        layer: this.layers.petFriendly,
        view: this.layerViews.petFriendly,
      },
    ];

    for (const { key, enabled, placeFilters, layer, view } of entries) {
      if (!layer) continue;

      if (!enabled) {
        if (view) view.filter = new FeatureFilter({ where: '1=0' });
        continue;
      }

      if (!isPlaceFilterActive(placeFilters)) {
        if (view) view.filter = null as unknown as FeatureFilter;
        continue;
      }

      try {
        const oidField = layer.objectIdField || 'ObjectId';
        const result = await layer.queryFeatures({
          where: '1=1',
          outFields: [oidField, 'opening_hours'],
          returnGeometry: false,
        });

        if (version !== this.applyVersion) return;

        const candidates = result.features
          .map((graphic) => {
            const attrs = graphic.attributes as Record<string, unknown>;
            const oid = Number(attrs[oidField] ?? attrs['OBJECTID'] ?? attrs['ObjectId']);
            const hours = typeof attrs['opening_hours'] === 'string' ? attrs['opening_hours'] : '';
            return Number.isInteger(oid) && oid > 0 ? { oid, opening_hours: hours } : null;
          })
          .filter((item): item is { oid: number; opening_hours: string } => item !== null);

        const matchingIds = await this.placesFilterApi.filterPlaces({
          kind: key,
          places: candidates,
          raw_text: placeFilters.rawText,
          open_now: placeFilters.openNow,
          day: placeFilters.day,
          at_time_minutes: placeFilters.atTimeMinutes,
          min_rating: placeFilters.minRating,
          min_reviews: placeFilters.minReviews,
        });

        if (version !== this.applyVersion) return;

        const where = matchingIds.length > 0 ? `${oidField} IN (${matchingIds.join(',')})` : '1=0';

        if (view) {
          view.filter = new FeatureFilter({ where });
        } else {
          layer.definitionExpression = where;
        }
      } catch {
        if (version !== this.applyVersion) return;
      }
    }
  }
}
