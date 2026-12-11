import { Component, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  imports: [TranslatePipe],
  selector: 'app-event-form',
  templateUrl: './event-form.html',
})
export class EventForm {
  readonly close = output<void>();

  onClose() {
    this.close.emit();
  }
}
