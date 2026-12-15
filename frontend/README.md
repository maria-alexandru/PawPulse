# Frontend

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.3.0.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.

## Features

- Responsive user interface
- English and Romanian language support
- Runtime language switching
- PrimeNG components
- Custom Aura theme and color palette
- Tailwind CSS utility-based styling
- Map-based interface

## Tech Stack

- Angular 22
- TypeScript
- PrimeNG 22
- PrimeUI Aura theme
- Tailwind CSS
- PrimeIcons
- ngx-translate

## Project Structure

````
src/
├── app/
│   ├── core/                     # Core constants, models, and singleton services
│   │   ├── constants/            # API endpoint constants (media, map entries, pets)
│   │   ├── models/               # Data models and interfaces (map entries, payloads)
│   │   └── services/             # ArcGIS map/layer management and backend media/API services
│   ├── environments/             # Environment configuration (backend API base URL, portal, layer URLs)
│   │   └── environment.ts
│   ├── features/                 # Feature modules
│   │   ├── alerts-events/        # Pet alert and event creation forms
│   │   └── map/                  # Interactive ArcGIS map view
│   ├── shared/                   # Reusable UI components (language switcher)
│   ├── theme/                    # PrimeNG custom theme configuration
│   └── app.config.ts             # Application configuration
├── public/
│   └── i18n/                     # Translation JSON files (en, ro)
└── styles.css                    # Global styles and theme variables
````

## Theme

The application uses the PrimeNG Aura preset with a custom color palette.

| Color           | Variable              | Hex       |
|-----------------|-----------------------|-----------|
| Raspberry       | `--app-primary`       | `#AB5280` |
| Raspberry hover | `--app-primary-hover` | `#8F4169` |
| Teal            | `--app-accent`        | `#1F6E7A` |
| Pastel pink     | `--app-background`    | `#F7D5E9` |
| White           | `--app-card`          | `#FFFFFF` |
| Navy            | `--app-header`        | `#2B2C43` |
| Border          | `--app-border`        | `#E8C2D6` |

## Internationalization

The application uses ngx-translate for runtime language switching.

Translation files are stored in:

- `public/i18n/en.json` — English
- `public/i18n/ro.json` — Romanian

To add or update translations, edit the corresponding JSON files.



