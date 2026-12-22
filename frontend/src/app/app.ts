import { Component, inject, OnDestroy, signal } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, Subscription } from 'rxjs';

import { LanguageSwitcher } from './shared/language-switcher/language-switcher';
import { LOGO_URL } from './constants';
import { AuthRequiredDialog } from './components/auth-required-dialog/auth-required-dialog';
import { BarMode, MapNavTarget, MapTopBar } from './components/map-top-bar/map-top-bar';
import { MapFiltersPopover } from './components/map-filters-popover/map-filters-popover';
import { MapFilterService } from './core/services/map/map-filter.service';
import { MapService } from './core/services/map/map.service';

const COLLAPSE_DURATION_MS = 400;

@Component({
  imports: [RouterOutlet, LanguageSwitcher, AuthRequiredDialog, MapTopBar, MapFiltersPopover],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements OnDestroy {
  private readonly router = inject(Router);
  private readonly mapService = inject(MapService);
  protected readonly mapFilterService = inject(MapFilterService);

  protected readonly LOGO_URL = LOGO_URL;

  protected readonly isMapPage = signal(this.router.url === '/map');
  protected readonly barMode = signal<BarMode>(this.router.url === '/map' ? 'search' : 'menu');
  protected readonly filterOpen = signal(false);

  private transitionTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly routerSub: Subscription = this.router.events
    .pipe(filter((event) => event instanceof NavigationEnd))
    .subscribe((event) => {
      const navigation = event as NavigationEnd;
      const isMap = navigation.urlAfterRedirects.split(/[?#]/)[0] === '/map';

      this.isMapPage.set(isMap);
      this.filterOpen.set(false);

      this.clearTransitionTimer();
      this.barMode.set(isMap ? 'search' : 'menu');
    });

  ngOnDestroy(): void {
    this.clearTransitionTimer();
    this.routerSub.unsubscribe();
  }

  toggleSearch(): void {
    this.transitionTo(this.barMode() === 'search' ? 'menu' : 'search');
  }

  openSearchFromMenu(): void {
    if (!this.isMapPage()) {
      void this.router.navigate(['/map']);
      return;
    }

    this.transitionTo('search');
  }

  toggleFilterPopover(): void {
    if (!this.isMapPage()) return;

    this.filterOpen.update((current) => !current);
  }

  closeFilterPopover(): void {
    this.filterOpen.set(false);
  }

  navigateTo(target: MapNavTarget): void {
    void this.router.navigate([target]);
  }

  protected onSearchHostReady(host: HTMLDivElement): void {
    this.mapService.initSearch(host);
  }

  private transitionTo(target: BarMode): void {
    const current = this.barMode();

    if (current === target) return;

    this.filterOpen.set(false);
    this.clearTransitionTimer();

    const needsCollapseStep =
      (current === 'search' && target === 'menu') || (current === 'menu' && target === 'search');

    if (!needsCollapseStep) {
      this.barMode.set(target);
      return;
    }

    this.barMode.set('collapsed');

    this.transitionTimer = setTimeout(() => {
      this.transitionTimer = null;
      this.barMode.set(target);
    }, COLLAPSE_DURATION_MS);
  }

  private clearTransitionTimer(): void {
    if (this.transitionTimer !== null) {
      clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
  }
}
