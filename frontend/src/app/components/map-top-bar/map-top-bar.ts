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
export type MapNavTarget = '/map' | '/' | '/vet' | '/profile';

@Component({
  selector: 'app-map-top-bar',
  imports: [TranslatePipe],
  host: { class: 'contents' },
  templateUrl: './map-top-bar.html',
})
export class MapTopBar implements AfterViewInit, OnDestroy {
  private readonly searchContainer = viewChild<ElementRef<HTMLDivElement>>('searchContainer');

  private resizeObserver?: ResizeObserver;

  readonly barMode = input.required<BarMode>();
  readonly filterOpen = input.required<boolean>();
  readonly hasActiveFilters = input.required<boolean>();
  readonly logoUrl = input.required<string>();

  readonly searchHostReady = output<HTMLDivElement>();
  readonly toggleSearch = output<void>();
  readonly openSearchFromMenu = output<void>();
  readonly toggleFilter = output<void>();
  readonly navigate = output<MapNavTarget>();

  readonly isMapPage = input.required<boolean>();

  ngAfterViewInit(): void {
    const host = this.searchContainer()?.nativeElement;

    if (!host) {
      return;
    }

    const parent = host.parentElement;

    if (!parent) return;

    let lastEmittedWidth = 0;
    let lastEmittedHeight = 0;

    const emitWhenVisible = (): void => {
      if (!host.isConnected) return;

      const rect = host.getBoundingClientRect();

      if (rect.width <= 0 || rect.height <= 0) return;

      if (rect.width === lastEmittedWidth && rect.height === lastEmittedHeight) {
        return;
      }

      lastEmittedWidth = rect.width;
      lastEmittedHeight = rect.height;

      this.searchHostReady.emit(host);
    };

    this.resizeObserver = new ResizeObserver(() => {
      emitWhenVisible();
    });

    this.resizeObserver.observe(parent);
    this.resizeObserver.observe(host);

    requestAnimationFrame(emitWhenVisible);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }
}
