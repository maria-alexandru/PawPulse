import { Component, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Select } from 'primeng/select';
import { FormsModule } from '@angular/forms';

interface Language {
  name: string;
  code: string;
  flag: string;
}

@Component({
  imports: [Select, FormsModule],
  selector: 'app-language-switcher',
  templateUrl: './language-switcher.html',
})
export class LanguageSwitcher {
  private translate = inject(TranslateService);

  languages: Language[] = [
    { name: 'English', code: 'en', flag: '🇬🇧' },
    { name: 'Română', code: 'ro', flag: '🇷🇴' },
  ];

  selectedLanguage = this.translate.getCurrentLang() || 'en';

  changeLanguage(language: string) {
    this.translate.use(language);
    localStorage.setItem('language', language);
  }
}
