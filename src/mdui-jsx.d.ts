import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type MduiElement<T = HTMLElement> = DetailedHTMLProps<HTMLAttributes<T>, T> & {
  [key: string]: unknown;
};

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'mdui-top-app-bar': MduiElement;
      'mdui-top-app-bar-title': MduiElement;
      'mdui-button': MduiElement;
      'mdui-button-icon': MduiElement;
      'mdui-card': MduiElement;
      'mdui-chip': MduiElement;
      'mdui-slider': MduiElement;
      'mdui-switch': MduiElement;
      'mdui-segmented-button-group': MduiElement;
      'mdui-segmented-button': MduiElement;
      'mdui-navigation-rail': MduiElement;
      'mdui-navigation-rail-item': MduiElement;
      'mdui-navigation-bar': MduiElement;
      'mdui-navigation-bar-item': MduiElement;
      'mdui-divider': MduiElement;
    }
  }
}
