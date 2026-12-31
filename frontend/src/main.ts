import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { startTheme } from './app/core/theme';

startTheme();

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
