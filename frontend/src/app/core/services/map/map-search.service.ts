import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import Point from '@arcgis/core/geometry/Point';
import Search from '@arcgis/core/widgets/Search';
import LocatorSearchSource from '@arcgis/core/widgets/Search/LocatorSearchSource';
import { RoutingService } from './routing.service';
import MapView from '@arcgis/core/views/MapView';
import { webMercatorToGeographic } from '@arcgis/core/geometry/support/webMercatorUtils';
import { GeoCoords } from '../../models/map-entry.model';
import { locationToAddress } from '@arcgis/core/rest/locator';

const GEOCODE_SERVICE_URL =
  'https://geocode-api.arcgis.com/arcgis/rest/services/World/GeocodeServer';

const DIRECTIONS_BTN_CLASSES =
  'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-0 text-xs font-semibold text-white cursor-pointer whitespace-nowrap transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] bg-(--app-accent)!';

const BADGE_CLASSES =
  'inline-flex items-center shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold text-white bg-(--app-primary)';

type SearchSelectResult = {
  name?: string;
  feature?: {
    geometry?: Point;
    attributes?: Record<string, unknown>;
  };
};

type ActivePopupState = {
  requestId: number;
  category: string;
  badgeSlot: HTMLElement;
  labelEl?: HTMLElement;
};

@Injectable({ providedIn: 'root' })
export class MapSearchService {
  private readonly translate = inject(TranslateService);
  private readonly routingService = inject(RoutingService);

  private widgetContainer?: HTMLDivElement;
  private searchWidget?: Search;
  private locatorSource?: LocatorSearchSource;
  private widgetLangSub?: Subscription;
  private popupLangSub?: Subscription;
  private reverseGeocodeRequestId = 0;
  private activePopup?: ActivePopupState;

  init(view: MapView, container: HTMLDivElement): void {
    this.destroy();

    const widgetContainer = document.createElement('div');
    widgetContainer.className = 'w-full';

    container.replaceChildren(widgetContainer);
    this.widgetContainer = widgetContainer;

    this.locatorSource = new LocatorSearchSource({
      url: GEOCODE_SERVICE_URL,
      name: this.translate.instant('map.search.globalSearch'),
      placeholder: this.translate.instant('map.search.placeholder'),
      popupEnabled: false,
      resultGraphicEnabled: false,
    });

    this.searchWidget = new Search({
      view,
      sources: [this.locatorSource],
      includeDefaultSources: false,
      popupEnabled: false,
    });

    this.searchWidget.container = widgetContainer;

    this.searchWidget.on('select-result', (event) => {
      this.handleSelectResult(view, event.result as SearchSelectResult);
    });

    this.widgetLangSub = this.translate.onLangChange.subscribe(() => {
      this.syncSearchWidgetTexts();
    });
  }

  destroy(): void {
    this.reverseGeocodeRequestId++;
    this.clearActivePopup();

    this.widgetLangSub?.unsubscribe();
    this.widgetLangSub = undefined;

    this.searchWidget?.destroy();
    this.searchWidget = undefined;
    this.locatorSource = undefined;

    this.widgetContainer?.remove();
    this.widgetContainer = undefined;
  }

  private syncSearchWidgetTexts(): void {
    if (!this.locatorSource) return;
    this.locatorSource.name = this.translate.instant('map.search.globalSearch');
    this.locatorSource.placeholder = this.translate.instant('map.search.placeholder');
  }

  private handleSelectResult(view: MapView, result: SearchSelectResult): void {
    const point = result.feature?.geometry;
    if (!point) {
      console.error('Destination geometry is missing.');
      return;
    }

    const converted = point.spatialReference?.isWebMercator
      ? webMercatorToGeographic(point)
      : point;

    if (
      !(converted instanceof Point) ||
      converted.latitude == null ||
      converted.longitude == null
    ) {
      console.error('Destination coordinates are invalid.');
      return;
    }

    const destination: GeoCoords = {
      latitude: converted.latitude,
      longitude: converted.longitude,
    };

    const requestId = ++this.reverseGeocodeRequestId;
    const { content, badgeSlot, labelEl, addressEl } = this.buildPopupContent(
      destination,
      requestId,
    );

    view.openPopup({
      title: result.name ?? ' ',
      location: point,
      content,
    });

    void this.populateReverseGeocode(converted, badgeSlot, addressEl, requestId);
  }

  private clearActivePopup(): void {
    this.popupLangSub?.unsubscribe();
    this.popupLangSub = undefined;
    this.activePopup = undefined;
  }

  private buildPopupContent(
    destination: GeoCoords,
    requestId: number,
  ): {
    content: HTMLDivElement;
    badgeSlot: HTMLElement;
    labelEl?: HTMLElement;
    addressEl: HTMLElement | null;
  } {
    this.clearActivePopup();

    const tpl = document.getElementById('pp-search-popup-template') as HTMLTemplateElement | null;
    const content = document.createElement('div');
    content.appendChild(tpl ? tpl.content.cloneNode(true) : this.buildFallbackContent());

    const addressEl = content.querySelector<HTMLElement>('[data-slot="address"]');
    addressEl?.remove();

    const badgeSlot =
      content.querySelector<HTMLElement>('[data-slot="badge"]') ?? document.createElement('span');

    const button = content.querySelector<HTMLButtonElement>('[data-slot="directions-btn"]');
    const labelEl =
      button?.querySelector<HTMLElement>('[data-slot="directions-label"]') ?? button ?? undefined;

    this.activePopup = { requestId, category: '', badgeSlot, labelEl };
    this.syncPopupTranslations(requestId);

    this.popupLangSub = this.translate.onLangChange.subscribe(() => {
      this.syncPopupTranslations(requestId);
    });

    button?.addEventListener('click', async () => {
      this.clearActivePopup();
      await this.routingService.routeFromCurrentLocation(destination);
    });

    return { content, badgeSlot, labelEl, addressEl };
  }

  private syncPopupTranslations(requestId: number): void {
    const popup = this.activePopup;
    if (!popup || popup.requestId !== requestId) return;

    if (popup.labelEl) {
      popup.labelEl.textContent = this.translate.instant('map.search.navigateFromMyLocation');
    }

    this.renderCategoryBadge(popup.badgeSlot, popup.category);
  }

  private buildFallbackContent(): HTMLDivElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'flex flex-col gap-2 text-[0.9rem] max-h-60 overflow-y-auto p-2';

    const actions = document.createElement('div');
    actions.className = 'mt-2.5 flex items-center justify-between gap-2';

    const button = document.createElement('button');
    button.type = 'button';
    button.dataset['action'] = 'get-directions';
    button.dataset['slot'] = 'directions-btn';
    button.className = DIRECTIONS_BTN_CLASSES;

    const icon = document.createElement('i');
    icon.dataset['slot'] = 'directions-icon';
    icon.className = 'pi pi-directions text-xs leading-none';
    icon.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.dataset['slot'] = 'directions-label';
    button.append(icon, label);

    const badge = document.createElement('span');
    badge.dataset['slot'] = 'badge';
    badge.className = BADGE_CLASSES;

    actions.append(button, badge);
    wrapper.appendChild(actions);

    return wrapper;
  }

  private async populateReverseGeocode(
    location: Point,
    badgeSlot: HTMLElement,
    addressEl: HTMLElement | null,
    requestId: number,
  ): Promise<void> {
    try {
      const candidate = await locationToAddress(GEOCODE_SERVICE_URL, { location });
      if (requestId !== this.reverseGeocodeRequestId || this.activePopup?.requestId !== requestId) {
        return;
      }

      const attrs = (candidate?.attributes ?? {}) as Record<string, unknown>;
      const category = this.readAttribute(attrs, ['Type', 'Addr_type']);
      const address = this.readAttribute(attrs, ['MatchLabel', 'Address', 'LongLabel']);

      this.activePopup.category = category;
      this.renderCategoryBadge(badgeSlot, category);

      if (addressEl && address) {
        addressEl.textContent = address;
        const actionsRow = badgeSlot.parentElement;
        if (actionsRow && !addressEl.isConnected) {
          actionsRow.before(addressEl);
        }
      }
    } catch {
      if (requestId !== this.reverseGeocodeRequestId || this.activePopup?.requestId !== requestId) {
        return;
      }

      this.activePopup.category = '';
      this.renderCategoryBadge(badgeSlot, '');
    }
  }

  private renderCategoryBadge(badgeSlot: HTMLElement, rawCategory: string): void {
    const trimmed = rawCategory.trim();
    if (!trimmed) {
      badgeSlot.textContent = '';
      badgeSlot.classList.add('hidden');
      return;
    }

    badgeSlot.classList.remove('hidden');
    badgeSlot.textContent = this.translateCategory(trimmed);
  }

  private translateCategory(rawCategory: string): string {
    const slug = rawCategory
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    if (!slug) return rawCategory;

    const key = `map.search.categories.${slug}`;
    const translated = this.translate.instant(key);

    return translated === key ? rawCategory : translated;
  }

  private readAttribute(attrs: Record<string, unknown>, keys: string[]): string {
    for (const key of keys) {
      const value = attrs[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim();
      }
    }
    return '';
  }
}
