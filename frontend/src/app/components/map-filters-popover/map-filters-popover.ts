import { Component, inject, output } from '@angular/core';
import { ButtonDirective } from 'primeng/button';
import { TranslatePipe } from '@ngx-translate/core';
import {
  DayOfWeek,
  MapFilterService,
  MapLayerCategory,
  MapStatusFilter,
} from '../../core/services/map/map-filter.service';

@Component({
  selector: 'app-map-filters-popover',
  imports: [ButtonDirective, TranslatePipe],
  host: { class: 'contents' },
  templateUrl: './map-filters-popover.html',
})
export class MapFiltersPopover {
  protected readonly mapFilterService = inject(MapFilterService);
  readonly closed = output<void>();

  protected readonly categoryOptions: ReadonlyArray<{ key: MapLayerCategory; label: string }> = [
    { key: 'vet', label: 'map.categories.vet' },
    { key: 'petFriendly', label: 'map.categories.petFriendly' },
    { key: 'alert', label: 'map.categories.alert' },
    { key: 'event', label: 'map.categories.event' },
  ];

  protected readonly statusOptions: ReadonlyArray<MapStatusFilter> = ['all', 'active', 'resolved'];

  protected readonly eventCategoryPills: ReadonlyArray<{ value: string; label: string }> = [
    { value: 'adoption', label: 'map.filters.eventCategories.adoption' },
    { value: 'contest', label: 'map.filters.eventCategories.contest' },
    { value: 'meetup', label: 'map.filters.eventCategories.meetup' },
    { value: 'workshop', label: 'map.filters.eventCategories.workshop' },
  ];

  protected readonly dayOptions: ReadonlyArray<{ value: DayOfWeek; label: string }> = [
    { value: 1, label: 'map.filters.days.mon' },
    { value: 2, label: 'map.filters.days.tue' },
    { value: 3, label: 'map.filters.days.wed' },
    { value: 4, label: 'map.filters.days.thu' },
    { value: 5, label: 'map.filters.days.fri' },
    { value: 6, label: 'map.filters.days.sat' },
    { value: 0, label: 'map.filters.days.sun' },
  ];

  protected readonly minRatingOptions: ReadonlyArray<number> = [0, 3, 4, 4.5];
  protected readonly minReviewsOptions: ReadonlyArray<number> = [0, 1, 5, 10];

  onEventDateChange(field: 'fromDate' | 'toDate', event: Event): void {
    const input = event.target as HTMLInputElement;
    this.mapFilterService.setEventFilter({ [field]: input.value });
  }

  onAlertFieldChange(field: 'species' | 'breed' | 'color', event: Event): void {
    const input = event.target as HTMLInputElement;
    this.mapFilterService.setAlertFilter({ [field]: input.value });
  }

  onVetOpeningHoursChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.mapFilterService.setVetFilter({ rawText: input.value });
  }

  onVetDayChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.mapFilterService.setVetFilter({
      day: select.value === '' ? undefined : (Number(select.value) as DayOfWeek),
    });
  }

  onVetMinRatingSelect(rating: number): void {
    this.mapFilterService.setVetFilter({ minRating: rating });
  }

  onVetMinReviewsSelect(count: number): void {
    this.mapFilterService.setVetFilter({ minReviews: count });
  }

  onPetFriendlyOpeningHoursChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.mapFilterService.setPetFriendlyFilter({ rawText: input.value });
  }

  onPetFriendlyDayChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.mapFilterService.setPetFriendlyFilter({
      day: select.value === '' ? undefined : (Number(select.value) as DayOfWeek),
    });
  }

  onPetFriendlyMinRatingSelect(rating: number): void {
    this.mapFilterService.setPetFriendlyFilter({ minRating: rating });
  }

  onPetFriendlyMinReviewsSelect(count: number): void {
    this.mapFilterService.setPetFriendlyFilter({ minReviews: count });
  }
}
