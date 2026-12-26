import { definePreset, palette } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

const AppTheme = definePreset(Aura, {
  semantic: {
    primary: palette('#AB5280'),

    colorScheme: {
      light: {
        primary: {
          color: '{primary.500}',
          contrastColor: '#FFFFFF',
          hoverColor: '{primary.600}',
          activeColor: '{primary.700}',
        },
        highlight: {
          background: '#F7D5E9',
          focusBackground: '#EFC0D9',
          color: '#783653',
          focusColor: '#54243C',
        },
      },

      dark: {
        primary: {
          color: '{primary.400}',
          contrastColor: '#FFFFFF',
          hoverColor: '{primary.300}',
          activeColor: '{primary.200}',
        },
        highlight: {
          background: 'rgba(171, 82, 128, 0.25)',
          focusBackground: 'rgba(171, 82, 128, 0.35)',
          color: '#F7D5E9',
          focusColor: '#FFFFFF',
        },
      },
    },
  },
});

export default AppTheme;
