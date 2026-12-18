import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import PopupTemplate from '@arcgis/core/PopupTemplate';
import ActionButton from '@arcgis/core/support/actions/ActionButton';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';

export type PopupPinKind = 'alert' | 'event' | 'vet' | 'petFriendly';

@Injectable({ providedIn: 'root' })
export class MapPopupService {
  private readonly translate = inject(TranslateService);

  updateLayerTemplates(layers: {
    alerts?: FeatureLayer;
    events?: FeatureLayer;
    vets?: FeatureLayer;
    petFriendly?: FeatureLayer;
  }): void {
    if (layers.alerts) {
      layers.alerts.popupTemplate = this.buildTemplate('alert');
    }

    if (layers.events) {
      layers.events.popupTemplate = this.buildTemplate('event');
    }

    if (layers.vets) {
      layers.vets.popupTemplate = this.buildTemplate('vet');
    }

    if (layers.petFriendly) {
      layers.petFriendly.popupTemplate = this.buildTemplate('petFriendly');
    }
  }

  buildTemplate(kind: PopupPinKind): PopupTemplate {
    return new PopupTemplate({
      overwriteActions: true,
      actions: [
        new ActionButton({
          title: this.translate.instant('map.search.navigateFromMyLocation'),
          id: 'get-directions',
          icon: 'compass',
        }),
      ],
      title: '{name}',
      outFields: ['*'],
      content: (feature) => {
        const attrs = (feature.graphic?.attributes ?? {}) as Record<string, unknown>;
        const tpl = document.getElementById('pp-popup-template') as HTMLTemplateElement | null;

        if (!tpl) {
          return this.buildFallbackContent(kind, attrs);
        }

        const fragment = tpl.content.cloneNode(true) as DocumentFragment;
        const host = document.createElement('div');
        host.appendChild(fragment);

        const badge = host.querySelector<HTMLElement>('[data-slot="badge"]');
        if (badge) {
          badge.textContent = this.getKindLabel(kind);
          badge.dataset['kind'] = kind;
          this.applyBadgeColor(badge, kind);
        }

        const category = host.querySelector<HTMLElement>('[data-slot="category"]');
        if (category) {
          if (attrs['category']) {
            category.textContent = String(attrs['category']);
          } else {
            category.remove();
          }
        }

        const dateEl = host.querySelector<HTMLElement>('[data-slot="date"]');
        if (dateEl) {
          if (attrs['event_date']) {
            dateEl.textContent = new Date(Number(attrs['event_date'])).toLocaleDateString();
          } else {
            dateEl.remove();
          }
        }

        const desc = host.querySelector<HTMLElement>('[data-slot="description"]');
        if (desc) {
          if (attrs['description']) {
            desc.textContent = String(attrs['description']);
          } else {
            desc.remove();
          }
        }

        const details = host.querySelector<HTMLElement>('[data-slot="details"]');
        if (details) {
          const rows = this.buildKindDetailRows(kind, attrs);
          if (rows.length) {
            details.replaceChildren(...rows);
          } else {
            details.remove();
          }
        }

        const btn = host.querySelector<HTMLButtonElement>('[data-slot="directions-btn"]');
        if (btn) {
          const label = btn.querySelector<HTMLElement>('[data-slot="directions-label"]');
          const text = this.translate.instant('map.search.navigateFromMyLocation');
          if (label) {
            label.textContent = text;
          } else {
            btn.textContent = text;
          }
        }

        return host;
      },
    });
  }

  private buildFallbackContent(kind: PopupPinKind, attrs: Record<string, unknown>): HTMLDivElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'flex flex-col gap-2 text-[0.9rem] max-h-60 overflow-y-auto p-2';

    const meta = document.createElement('div');
    meta.className = 'flex flex-wrap items-center gap-1.5';

    if (attrs['category']) {
      const category = document.createElement('span');
      category.className = 'text-xs';
      category.textContent = String(attrs['category']);
      meta.appendChild(category);
    }

    if (attrs['event_date']) {
      const dateEl = document.createElement('span');
      dateEl.className = 'text-xs';
      dateEl.textContent = new Date(Number(attrs['event_date'])).toLocaleDateString();
      meta.appendChild(dateEl);
    }

    if (meta.childElementCount > 0) {
      wrapper.appendChild(meta);
    }

    if (attrs['description']) {
      const desc = document.createElement('p');
      desc.className = 'm-0 leading-[1.4]';
      desc.textContent = String(attrs['description']);
      wrapper.appendChild(desc);
    }

    const detailRows = this.buildKindDetailRows(kind, attrs);
    if (detailRows.length) {
      const details = document.createElement('div');
      details.className = 'text-xs space-y-1';
      details.replaceChildren(...detailRows);
      wrapper.appendChild(details);
    }

    const actions = document.createElement('div');
    actions.className = 'mt-2.5 flex items-center justify-between gap-2';

    const button = document.createElement('button');
    button.type = 'button';
    button.dataset['action'] = 'get-directions';
    button.dataset['slot'] = 'directions-btn';
    button.className =
      'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-0 text-xs font-semibold text-white cursor-pointer whitespace-nowrap transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] bg-(--app-accent)!';

    const icon = document.createElement('i');
    icon.dataset['slot'] = 'directions-icon';
    icon.className = 'pi pi-directions text-xs leading-none';
    icon.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.dataset['slot'] = 'directions-label';
    label.textContent = this.translate.instant('map.search.navigateFromMyLocation');

    button.append(icon, label);

    const badge = document.createElement('span');
    badge.dataset['slot'] = 'badge';
    badge.dataset['kind'] = kind;
    badge.className =
      'inline-flex items-center shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold text-white';
    badge.textContent = this.getKindLabel(kind);
    this.applyBadgeColor(badge, kind);

    actions.append(button, badge);
    wrapper.appendChild(actions);

    return wrapper;
  }

  private getColor(name: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  private applyBadgeColor(badge: HTMLElement, kind: PopupPinKind): void {
    switch (kind) {
      case 'alert':
        badge.style.setProperty('background-color', '#dc2626', 'important');
        break;
      case 'event':
        badge.style.setProperty('background-color', '#d97706', 'important');
        break;
      case 'vet':
        badge.style.setProperty('background-color', '#059669', 'important');
        break;
      case 'petFriendly': {
        const primary = this.getColor('--app-primary') || '#2563eb';
        badge.style.setProperty('background-color', primary, 'important');
        break;
      }
    }
  }

  private buildKindDetailRows(kind: PopupPinKind, attrs: Record<string, unknown>): HTMLElement[] {
    if (kind !== 'alert') return [];

    const entries: Array<[string, unknown]> = [
      [this.translate.instant('map.popup.details.species'), attrs['species']],
      [this.translate.instant('map.popup.details.breed'), attrs['breed']],
      [this.translate.instant('map.popup.details.phone'), attrs['contact_phone']],
    ];

    return entries
      .filter(([, value]) => value != null && String(value).trim() !== '')
      .map(([label, value]) => {
        const row = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = `${label}: `;
        row.append(strong, String(value));
        return row;
      });
  }

  private getKindLabel(kind: PopupPinKind): string {
    switch (kind) {
      case 'alert':
        return this.translate.instant('map.popup.kinds.alert');
      case 'event':
        return this.translate.instant('map.popup.kinds.event');
      case 'vet':
        return this.translate.instant('map.popup.kinds.vet');
      case 'petFriendly':
        return this.translate.instant('map.popup.kinds.petFriendly');
    }
  }
}
