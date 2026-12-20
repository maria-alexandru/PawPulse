import {
  AfterViewInit,
  Component,
  ElementRef,
  input,
  OnDestroy,
  output,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

export type BarMode = 'search' | 'menu' | 'collapsed';
export type MapNavTarget = '/' | '/vet' | '/profile';

@Component({
  selector: 'app-map-top-bar',
  imports: [TranslatePipe],
  host: { class: 'contents' },
  templateUrl: './map-top-bar.html',
})
export class MapTopBar implements AfterViewInit, OnDestroy {
  private readonly searchContainer = viewChild<ElementRef<HTMLDivElement>>('searchContainer');

  readonly barMode = input.required<BarMode>();
  readonly filterOpen = input.required<boolean>();
  readonly hasActiveFilters = input.required<boolean>();
  readonly logoUrl = input.required<string>();

  readonly searchHostReady = output<HTMLDivElement>();
  readonly toggleSearch = output<void>();
  readonly openSearchFromMenu = output<void>();
  readonly toggleFilter = output<void>();
  readonly navigate = output<MapNavTarget>();

  private emitted = false;

  ngAfterViewInit(): void {
    const el = this.searchContainer()?.nativeElement;
    if (el && !this.emitted) {
      this.emitted = true;
      this.searchHostReady.emit(el);
    }
  }

  ngOnDestroy(): void {
    this.emitted = false;
  }
}
