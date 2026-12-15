import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { InputText } from 'primeng/inputtext';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Select } from 'primeng/select';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePicker } from 'primeng/datepicker';
import { ButtonDirective } from 'primeng/button';
import { CreateEventPinInput, GeoCoords } from '../../../core/models/map-entry.model';

function validCoordRange(min: number, max: number) {
  return (control: AbstractControl<number | null>): ValidationErrors | null => {
    const val = control.value;
    if (val === null || val === undefined || val === ('' as unknown as number)) {
      return { required: true };
    }
    const num = Number(val);
    if (Number.isNaN(num) || !Number.isFinite(num) || num < min || num > max) {
      return { invalidCoord: true };
    }
    return null;
  };
}

@Component({
  imports: [TranslatePipe, InputText, Select, ReactiveFormsModule, DatePicker, ButtonDirective],
  selector: 'app-event-form',
  templateUrl: './event-form.html',
})
export class EventForm {
  private readonly fb: FormBuilder = inject(FormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly langChange = toSignal(this.translate.onLangChange);

  readonly coords = input<GeoCoords | null>(null);
  readonly close = output<void>();
  readonly save = output<CreateEventPinInput>();

  protected readonly imagePreview = signal<string | null>(null);
  protected selectedFile: File | null = null;

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(120)]],
    category: ['meetup', Validators.required],
    event_date: [new Date(), Validators.required],
    description: [''],
    image_url: [''],
    status: ['upcoming'],
    latitude: [null as number | null, [validCoordRange(-90, 90)]],
    longitude: [null as number | null, [validCoordRange(-180, 180)]],
  });

  protected readonly categories = computed(() => {
    this.langChange();

    return [
      {
        label: this.translate.instant('categories.events.meetup'),
        value: 'meetup',
      },
      {
        label: this.translate.instant('categories.events.adoption'),
        value: 'adoption',
      },
      {
        label: this.translate.instant('categories.events.workshop'),
        value: 'workshop',
      },
      {
        label: this.translate.instant('categories.events.fundraiser'),
        value: 'fundraiser',
      },
    ];
  });

  constructor() {
    effect(() => {
      const c = this.coords();
      if (c) {
        this.form.patchValue({
          latitude: c.latitude,
          longitude: c.longitude,
        });
        this.form.controls.latitude.markAsTouched();
        this.form.controls.longitude.markAsTouched();
      }
    });
  }

  protected get hasValidCoords(): boolean {
    return this.form.controls.latitude.valid && this.form.controls.longitude.valid;
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    const previousUrl = this.imagePreview();
    if (previousUrl) {
      URL.revokeObjectURL(previousUrl);
    }

    this.selectedFile = file;
    this.imagePreview.set(URL.createObjectURL(file));

    this.form.patchValue({ image_url: file.name });

    input.value = '';
  }

  removeImage(event: Event): void {
    event.stopPropagation();

    const currentUrl = this.imagePreview();
    if (currentUrl) {
      URL.revokeObjectURL(currentUrl);
    }

    this.selectedFile = null;
    this.imagePreview.set(null);
    this.form.patchValue({ image_url: '' });
  }

  onClose() {
    this.close.emit();
  }

  onSubmit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();

    const lat = Number(value.latitude);
    const lng = Number(value.longitude);

    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return;
    }

    this.save.emit({
      type: 'event',
      title: value.title!,
      category: value.category!,
      description: value.description,
      eventDate: value.event_date!,
      status: 'upcoming',
      imageUrl: this.imagePreview(),
      longitude: lng,
      latitude: lat,
    });
    this.onClose();
  }
}
