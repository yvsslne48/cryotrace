import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import localeFr from '@angular/common/locales/fr';
import {
  ApplicationConfig,
  LOCALE_ID,
  provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter, withComponentInputBinding, withViewTransitions } from '@angular/router';
import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth.interceptor';

registerLocaleData(localeFr);

const surface = {
  0: '#ffffff',
  50: '#f7f7f7',
  100: '#efefef',
  200: '#dedede',
  300: '#c4c4c4',
  400: '#ababab',
  500: '#777777',
  600: '#555555',
  700: '#363636',
  800: '#242424',
  900: '#171717',
  950: '#090909',
};
const CryoPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#eff4ff',
      100: '#dfe9ff',
      200: '#c5d7ff',
      300: '#9abaff',
      400: '#739dff',
      500: '#3469ff',
      600: '#063ff0',
      700: '#0634ca',
      800: '#102fa3',
      900: '#122a80',
      950: '#0d1840',
    },
    colorScheme: {
      light: {
        surface,
        primary: {
          color: '#063ff0',
          contrastColor: '#fff',
          hoverColor: '#0634ca',
          activeColor: '#102fa3',
        },
        highlight: {
          background: '#eaf0ff',
          focusBackground: '#dfe9ff',
          color: '#0634ca',
          focusColor: '#102fa3',
        },
      },
      dark: {
        surface,
        primary: {
          color: '#91afff',
          contrastColor: '#090909',
          hoverColor: '#b3c9ff',
          activeColor: '#dfe9ff',
        },
        highlight: {
          background: '#182958',
          focusBackground: '#213779',
          color: '#ccd9ff',
          focusColor: '#fff',
        },
      },
    },
  },
});

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding(), withViewTransitions()),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideAnimationsAsync(),
    providePrimeNG({
      translation: {
        firstDayOfWeek: 1,
        dayNames: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
        dayNamesShort: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
        dayNamesMin: ['D', 'L', 'M', 'M', 'J', 'V', 'S'],
        monthNames: [
          'Janvier',
          'Février',
          'Mars',
          'Avril',
          'Mai',
          'Juin',
          'Juillet',
          'Août',
          'Septembre',
          'Octobre',
          'Novembre',
          'Décembre',
        ],
        monthNamesShort: [
          'Janv.',
          'Févr.',
          'Mars',
          'Avr.',
          'Mai',
          'Juin',
          'Juil.',
          'Août',
          'Sept.',
          'Oct.',
          'Nov.',
          'Déc.',
        ],
        today: 'Aujourd’hui',
        clear: 'Effacer',
        chooseDate: 'Choisir une date',
        chooseMonth: 'Choisir un mois',
        chooseYear: 'Choisir une année',
        prevMonth: 'Mois précédent',
        nextMonth: 'Mois suivant',
        prevYear: 'Année précédente',
        nextYear: 'Année suivante',
        prevDecade: 'Décennie précédente',
        nextDecade: 'Décennie suivante',
      },
      theme: {
        preset: CryoPreset,
        options: {
          darkModeSelector: '.app-dark',
        },
      },
    }),
    MessageService,
    ConfirmationService,
    { provide: LOCALE_ID, useValue: 'fr-FR' },
  ],
};
