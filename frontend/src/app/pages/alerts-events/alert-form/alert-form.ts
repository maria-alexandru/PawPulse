import {
  Component,
  computed,
  effect,
  inject,
  input,
  OnDestroy,
  output,
  signal,
} from '@angular/core';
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
import { CreateAlertPinInput, GeoCoords } from '../../../core/models/map-entry.model';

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
  selector: 'app-alert-form',
  templateUrl: './alert-form.html',
})
export class AlertForm implements OnDestroy {
  private readonly fb: FormBuilder = inject(FormBuilder);
  private readonly translate = inject(TranslateService);
  private readonly langChange = toSignal(this.translate.onLangChange);

  readonly coords = input<GeoCoords | null>(null);
  readonly close = output<void>();
  readonly save = output<CreateAlertPinInput>();

  protected readonly imagePreview = signal<string | null>(null);
  protected selectedFile: File | null = null;

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(120)]],
    category: ['lost', Validators.required],
    species: ['dog', Validators.required],
    breed: ['', Validators.maxLength(80)],
    color: ['', Validators.maxLength(80)],
    contact_phone: ['', [Validators.required, Validators.maxLength(25)]],
    event_date: [new Date(), Validators.required],
    description: [''],
    image_url: [''],
    status: ['active'],
    latitude: [null as number | null, [validCoordRange(-90, 90)]],
    longitude: [null as number | null, [validCoordRange(-180, 180)]],
  });

  protected readonly categories = computed(() => {
    this.langChange();

    return [
      { label: this.translate.instant('categories.alerts.lost'), value: 'lost' },
      { label: this.translate.instant('categories.alerts.found'), value: 'found' },
      { label: this.translate.instant('categories.alerts.danger'), value: 'danger' },
    ];
  });

  protected readonly speciesOptions = computed(() => {
    this.langChange();

    return [
      { label: this.translate.instant('species.dog'), value: 'dog' },
      { label: this.translate.instant('species.cat'), value: 'cat' },
      { label: this.translate.instant('species.bird'), value: 'bird' },
      { label: this.translate.instant('species.other'), value: 'other' },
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
    if (!file) return;

    this.revokePreviewUrl();
    this.selectedFile = file;
    this.imagePreview.set(URL.createObjectURL(file));
    this.form.patchValue({ image_url: file.name });

    input.value = '';
  }

  removeImage(event: Event): void {
    event.stopPropagation();
    this.revokePreviewUrl();
    this.selectedFile = null;
    this.imagePreview.set(null);
    this.form.patchValue({ image_url: '' });
  }

  onClose(): void {
    this.close.emit();
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const lat = Number(value.latitude);
    const lng = Number(value.longitude);

    if (Number.isNaN(lat) || Number.isNaN(lng)) return;

    this.save.emit({
      type: 'alert',
      title: value.title!,
      category: value.category!,
      species: value.species!,
      breed: value.breed,
      color: value.color,
      contactPhone: value.contact_phone,
      description: value.description,
      eventDate: value.event_date!,
      status: 'active',
      imageUrl: this.imagePreview(),
      longitude: lng,
      latitude: lat,
    });
    this.onClose();
  }

  ngOnDestroy(): void {
    this.revokePreviewUrl();
  }

  private revokePreviewUrl(): void {
    const currentUrl = this.imagePreview();
    if (currentUrl) {
      URL.revokeObjectURL(currentUrl);
    }
  }
}
