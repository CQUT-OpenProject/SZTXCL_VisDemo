import 'mdui/mdui.css';
import 'mdui/components/button.js';
import 'mdui/components/button-icon.js';
import 'mdui/components/card.js';
import 'mdui/components/chip.js';
import 'mdui/components/divider.js';
import 'mdui/components/navigation-bar.js';
import 'mdui/components/navigation-bar-item.js';
import 'mdui/components/navigation-rail.js';
import 'mdui/components/navigation-rail-item.js';
import 'mdui/components/segmented-button-group.js';
import 'mdui/components/segmented-button.js';
import 'mdui/components/slider.js';
import 'mdui/components/switch.js';
import 'mdui/components/top-app-bar.js';
import 'mdui/components/top-app-bar-title.js';

import { setColorScheme, setTheme, snackbar } from 'mdui';

export function applyMduiColor(hex: string): void {
  setColorScheme(hex);
}

export function applyMduiTheme(isDark: boolean): void {
  setTheme(isDark ? 'dark' : 'light');
}

export function showToast(message: string): void {
  snackbar({
    message,
    autoCloseDelay: 2200,
    placement: 'top',
  });
}
