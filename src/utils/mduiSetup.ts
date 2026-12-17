import 'mdui/mdui.css';
import 'mdui/components/button.js';
import 'mdui/components/divider.js';
import 'mdui/components/slider.js';
import 'mdui/components/switch.js';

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
