import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import PopupTemplate from '@arcgis/core/PopupTemplate';
import ActionButton from '@arcgis/core/support/actions/ActionButton';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer';
import { ReviewsResponse, ReviewsService } from '../places/review.service';

export type PopupPinKind = 'alert' | 'event' | 'vet' | 'petFriendly';

export interface MapLayerSet {
  alerts?: FeatureLayer;
  events?: FeatureLayer;
  vets?: FeatureLayer;
  petFriendly?: FeatureLayer;
}

@Injectable({ providedIn: 'root' })
export class MapPopupService {
  private readonly translate = inject(TranslateService);
  private readonly reviewsApi = inject(ReviewsService);

  updateLayerTemplates(layers: MapLayerSet): void {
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
      title: (feature) => {
        const attrs = (feature?.graphic?.attributes ?? {}) as Record<string, unknown>;
        const rawTitle = this.getAttr(attrs, 'name', 'title');
        return rawTitle ? String(rawTitle) : this.getKindLabel(kind);
      },
      outFields: ['*'],
      content: (feature) => {
        const attrs = (feature.graphic?.attributes ?? {}) as Record<string, unknown>;
        const tpl = document.getElementById('pp-popup-template') as HTMLTemplateElement | null;

        const host = tpl
          ? this.hydrateFromTemplate(tpl, kind, attrs)
          : this.buildFallbackContent(kind, attrs);

        const reviewsSlot = host.querySelector<HTMLElement>('[data-slot="reviews"]');
        const locationRef = this.getLocationRef(kind, attrs);
        if (reviewsSlot && locationRef) {
          void this.mountReviewsSection(reviewsSlot, locationRef);
        } else if (reviewsSlot) {
          reviewsSlot.remove();
        }

        return host;
      },
    });
  }

  private hydrateFromTemplate(
    tpl: HTMLTemplateElement,
    kind: PopupPinKind,
    attrs: Record<string, unknown>,
  ): HTMLDivElement {
    const fragment = tpl.content.cloneNode(true) as DocumentFragment;
    const host = document.createElement('div');
    host.className = 'h-full min-h-0 flex flex-col';
    host.appendChild(fragment);

    const badge = host.querySelector<HTMLElement>('[data-slot="badge"]');
    if (badge) {
      badge.textContent = this.getKindLabel(kind);
      badge.dataset['kind'] = kind;
      this.applyBadgeColor(badge, kind);
    }

    const category = host.querySelector<HTMLElement>('[data-slot="category"]');
    const categoryVal = this.getAttr(attrs, 'category');
    if (category) {
      if (categoryVal) {
        category.textContent = String(categoryVal);
      } else {
        category.remove();
      }
    }

    const dateEl = host.querySelector<HTMLElement>('[data-slot="date"]');
    const formattedDate = this.formatDateValue(this.getAttr(attrs, 'event_date'));
    if (dateEl) {
      if (formattedDate) {
        dateEl.textContent = formattedDate;
      } else {
        dateEl.remove();
      }
    }

    const imageEl = host.querySelector<HTMLImageElement>('[data-slot="image"]');
    const imageUrl = this.getAttr(attrs, 'image_url');
    if (imageEl) {
      if (imageUrl) {
        imageEl.src = String(imageUrl);
        imageEl.alt = String(this.getAttr(attrs, 'name', 'title') ?? this.getKindLabel(kind));
        imageEl.addEventListener('error', () => imageEl.remove(), { once: true });
      } else {
        imageEl.remove();
      }
    }

    const desc = host.querySelector<HTMLElement>('[data-slot="description"]');
    const descVal = this.getAttr(attrs, 'description');
    if (desc) {
      if (descVal) {
        desc.textContent = String(descVal);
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
  }

  private getLocationRef(kind: PopupPinKind, attrs: Record<string, unknown>): string | null {
    if (kind !== 'vet' && kind !== 'petFriendly') return null;
    const oid = this.getAttr(attrs, 'OBJECTID', 'ObjectId', 'objectid');
    if (!oid) return null;
    return `${kind}:${String(oid)}`;
  }

  private async mountReviewsSection(container: HTMLElement, locationRef: string): Promise<void> {
    container.replaceChildren();
    const loading = document.createElement('div');
    loading.className = 'text-xs opacity-70';
    loading.textContent = this.translate.instant('map.popup.reviews.loading');
    container.appendChild(loading);

    try {
      const data = await this.reviewsApi.getByLocation(locationRef);
      this.renderReviews(container, locationRef, data);
    } catch {
      container.replaceChildren();
      const err = document.createElement('div');
      err.className = 'text-xs text-red-600';
      err.textContent = this.translate.instant('map.popup.reviews.loadError');
      container.appendChild(err);
    }
  }

  private renderReviews(container: HTMLElement, locationRef: string, data: ReviewsResponse): void {
    container.replaceChildren();

    // Overall rating header
    const header = document.createElement('div');
    header.className = 'flex items-center justify-between text-xs font-semibold';

    const title = document.createElement('span');
    title.textContent = this.translate.instant('map.popup.reviews.title');

    const scoreWrap = document.createElement('span');
    scoreWrap.className = 'inline-flex items-center gap-1';

    const avgStar = document.createElement('i');
    avgStar.className =
      data.count > 0
        ? 'pi pi-star-fill text-amber-500 text-sm leading-none'
        : 'pi pi-star text-gray-400 text-sm leading-none';
    avgStar.setAttribute('aria-hidden', 'true');

    const scoreText = document.createElement('span');
    scoreText.textContent =
      data.count > 0
        ? `${data.average_rating.toFixed(1)} / 5 (${data.count})`
        : this.translate.instant('map.popup.reviews.empty');

    scoreWrap.append(avgStar, scoreText);
    header.append(title, scoreWrap);
    container.appendChild(header);

    // Reviews list: only 2 visible items with internal scroll
    if (data.reviews.length > 0) {
      const list = document.createElement('div');
      list.className = 'flex flex-col gap-1.5 pr-1 overflow-y-auto overscroll-contain';
      list.style.setProperty('max-height', '5.75rem');

      for (const rev of data.reviews) {
        const row = document.createElement('div');
        row.className = 'rounded bg-black/5 px-2 py-1.5 text-xs space-y-0.5 shrink-0';

        const top = document.createElement('div');
        top.className = 'flex items-center justify-between gap-2 font-medium';

        const stars = this.createReadonlyStars(rev.rating);
        const author = document.createElement('span');
        author.className = 'truncate opacity-75';
        author.textContent = rev.author.email;

        top.append(stars, author);

        const body = document.createElement('div');
        body.className = 'break-words';
        body.textContent = rev.comment || '';

        row.append(top, body);
        list.appendChild(row);
      }

      container.appendChild(list);
    }

    // Add review form
    let selectedRating = 3;

    const form = document.createElement('form');
    form.className = 'flex flex-col gap-2 pt-0.5';

    const starsRow = document.createElement('div');
    starsRow.className = 'flex items-center gap-0.5';

    const starButtons: HTMLButtonElement[] = [];
    const syncStars = () => {
      starButtons.forEach((btn, idx) => {
        const active = idx < selectedRating;
        const icon = btn.querySelector('i');
        if (icon) {
          icon.className = active
            ? 'pi pi-star-fill text-amber-500 leading-none'
            : 'pi pi-star text-gray-400 leading-none';
          icon.style.setProperty('font-size', '2rem', 'important');
        }
        btn.setAttribute('aria-pressed', String(active));
      });
    };

    for (let i = 1; i <= 5; i++) {
      const starBtn = document.createElement('button');
      starBtn.type = 'button';
      starBtn.className =
        'inline-flex items-center justify-center p-0.5 rounded bg-transparent border-0 cursor-pointer transition-transform hover:scale-105 active:scale-95';
      starBtn.setAttribute(
        'aria-label',
        this.translate.instant('map.popup.reviews.starAria', { count: i }),
      );

      const icon = document.createElement('i');
      icon.setAttribute('aria-hidden', 'true');
      starBtn.appendChild(icon);

      starBtn.addEventListener('click', () => {
        selectedRating = i;
        syncStars();
      });

      starButtons.push(starBtn);
      starsRow.appendChild(starBtn);
    }
    syncStars();

    const commentPlaceholder = this.translate.instant('map.popup.reviews.commentPlaceholder');

    const inputRow = document.createElement('div');
    inputRow.className = 'flex items-end gap-2';

    const commentInput = document.createElement('input');
    commentInput.type = 'text';
    commentInput.placeholder = commentPlaceholder;
    commentInput.className =
      'flex-1 min-w-0 bg-transparent border-0 border-b border-black/25 focus:border-(--app-primary) focus:outline-none px-0 py-1.5 text-xs transition-colors';
    commentInput.setAttribute('aria-label', commentPlaceholder);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className =
      'shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-white bg-(--app-primary) cursor-pointer border-0 disabled:opacity-50 transition-opacity hover:opacity-90 whitespace-nowrap';

    const sendIcon = document.createElement('i');
    sendIcon.className = 'pi pi-send text-xs leading-none';
    sendIcon.setAttribute('aria-hidden', 'true');

    const submitLabel = document.createElement('span');
    submitLabel.textContent = this.translate.instant('map.popup.reviews.submit');

    submitBtn.append(sendIcon, submitLabel);
    inputRow.append(commentInput, submitBtn);

    const feedback = document.createElement('div');
    feedback.className = 'text-[11px] text-red-600';

    form.append(starsRow, inputRow, feedback);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      submitBtn.disabled = true;
      feedback.textContent = '';

      try {
        await this.reviewsApi.create({
          location_ref: locationRef,
          rating: selectedRating,
          comment: commentInput.value.trim() || null,
        });
        const updated = await this.reviewsApi.getByLocation(locationRef);
        this.renderReviews(container, locationRef, updated);
      } catch {
        feedback.textContent = this.translate.instant('map.popup.reviews.saveError');
        submitBtn.disabled = false;
      }
    });

    container.appendChild(form);
  }

  private createReadonlyStars(rating: number): HTMLElement {
    const clamped = Math.max(0, Math.min(5, Math.round(rating)));
    const wrap = document.createElement('span');
    wrap.className = 'inline-flex items-center gap-0.5';

    for (let i = 1; i <= 5; i++) {
      const icon = document.createElement('i');
      icon.className =
        i <= clamped
          ? 'pi pi-star-fill text-amber-500 text-[11px] leading-none'
          : 'pi pi-star text-gray-400 text-[11px] leading-none';
      icon.setAttribute('aria-hidden', 'true');
      wrap.appendChild(icon);
    }

    return wrap;
  }

  private buildFallbackContent(kind: PopupPinKind, attrs: Record<string, unknown>): HTMLDivElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'pp-popup-card flex flex-col h-full min-h-0 text-[0.9rem] overflow-hidden';

    const scrollBody = document.createElement('div');
    scrollBody.className = 'flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 px-3.5 pt-2 pb-3';

    const meta = document.createElement('div');
    meta.className = 'flex flex-wrap items-center gap-1.5';

    const categoryVal = this.getAttr(attrs, 'category');
    if (categoryVal) {
      const category = document.createElement('span');
      category.className = 'text-xs';
      category.textContent = String(categoryVal);
      meta.appendChild(category);
    }

    const formattedDate = this.formatDateValue(this.getAttr(attrs, 'event_date'));
    if (formattedDate) {
      const dateEl = document.createElement('span');
      dateEl.className = 'text-xs';
      dateEl.textContent = formattedDate;
      meta.appendChild(dateEl);
    }

    if (meta.childElementCount > 0) scrollBody.appendChild(meta);

    const imageUrl = this.getAttr(attrs, 'image_url');
    if (imageUrl) {
      const img = document.createElement('img');
      img.src = String(imageUrl);
      img.alt = String(this.getAttr(attrs, 'name', 'title') ?? this.getKindLabel(kind));
      img.className = 'w-full h-32 object-cover rounded-lg';
      img.loading = 'lazy';
      img.addEventListener('error', () => img.remove(), { once: true });
      scrollBody.appendChild(img);
    }

    const descVal = this.getAttr(attrs, 'description');
    if (descVal) {
      const desc = document.createElement('p');
      desc.className = 'm-0 leading-[1.4]';
      desc.textContent = String(descVal);
      scrollBody.appendChild(desc);
    }

    const detailRows = this.buildKindDetailRows(kind, attrs);
    if (detailRows.length) {
      const details = document.createElement('div');
      details.className = 'text-xs space-y-1';
      details.replaceChildren(...detailRows);
      scrollBody.appendChild(details);
    }

    const reviewsSlot = document.createElement('div');
    reviewsSlot.dataset['slot'] = 'reviews';
    reviewsSlot.className = 'mt-2 space-y-1.5';
    scrollBody.appendChild(reviewsSlot);

    wrapper.appendChild(scrollBody);

    const actions = document.createElement('div');
    actions.className =
      'shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-t border-black/10 bg-white';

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

  private getAttr(attrs: Record<string, unknown>, ...keys: string[]): unknown {
    for (const key of keys) {
      const val = attrs[key];
      if (val != null && String(val).trim() !== '') {
        return val;
      }
    }
    return null;
  }

  private formatDateValue(value: unknown): string | null {
    if (value == null || String(value).trim() === '') return null;
    const timestamp = typeof value === 'number' ? value : Date.parse(String(value));
    if (Number.isNaN(timestamp)) return String(value);
    return new Date(timestamp).toLocaleDateString();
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
    if (kind === 'petFriendly') {
      const entries: Array<[string, unknown]> = [
        [this.translate.instant('form.address'), this.getAttr(attrs, 'address')],
        [this.translate.instant('form.openingHours'), this.getAttr(attrs, 'opening_hours')],
        [this.translate.instant('form.phone'), this.getAttr(attrs, 'phone')],
        [this.translate.instant('form.website'), this.getAttr(attrs, 'website')],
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

    if (kind !== 'alert' && kind !== 'event') return [];

    const entries: Array<[string, unknown]> =
      kind === 'alert'
        ? [
            [this.translate.instant('map.popup.details.status'), this.getAttr(attrs, 'status')],
            [this.translate.instant('map.popup.details.category'), this.getAttr(attrs, 'category')],
            [
              this.translate.instant('map.popup.details.date'),
              this.formatDateValue(this.getAttr(attrs, 'event_date')),
            ],
            [this.translate.instant('map.popup.details.species'), this.getAttr(attrs, 'species')],
            [this.translate.instant('map.popup.details.breed'), this.getAttr(attrs, 'breed')],
            [this.translate.instant('map.popup.details.color'), this.getAttr(attrs, 'color')],
            [
              this.translate.instant('map.popup.details.phone'),
              this.getAttr(attrs, 'contact_phone'),
            ],
          ]
        : [
            [this.translate.instant('map.popup.details.status'), this.getAttr(attrs, 'status')],
            [this.translate.instant('map.popup.details.category'), this.getAttr(attrs, 'category')],
            [
              this.translate.instant('map.popup.details.date'),
              this.formatDateValue(this.getAttr(attrs, 'event_date')),
            ],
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
