import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LanguageSwitcher } from './shared/language-switcher/language-switcher';
import { LOGO_URL } from './constants';
import { AuthRequiredDialog } from './components/auth-required-dialog/auth-required-dialog';

@Component({
  imports: [RouterOutlet, LanguageSwitcher, AuthRequiredDialog],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('frontend');
  protected readonly LOGO_URL = LOGO_URL;
}
