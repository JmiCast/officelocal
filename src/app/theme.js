// Light or dark, for the shell and the editor alike.
//
// Until the user picks one, both follow the system (prefers-color-scheme). The
// choice is kept in this browser and applied to the page as <html data-theme>.

const PREFERENCE_KEY = 'officelocal:theme';

// The editor keeps its interface theme in localStorage under this key, and it
// takes precedence over `customization.uiTheme` when an editor starts: we write
// it so that the next editor starts with the user's choice. An editor that is
// already open does not change (9.3.1 hears the change but ignores it), so the
// shell reopens the document (Workspace.reload). The editor also writes the key
// when the user picks a theme in its own menu, and the page follows it. Values
// are public `uiTheme` ids. tests/specs/theme.spec.js fails if this stops working.
const EDITOR_THEME_KEY = 'ui-theme-id';
const EDITOR_THEMES = { light: 'theme-white', dark: 'theme-night' };

const systemDark = matchMedia('(prefers-color-scheme: dark)');

function stored() {
  const value = localStorage.getItem(PREFERENCE_KEY);
  return value === 'light' || value === 'dark' ? value : null;
}

/** @returns {'light' | 'dark'} */
export function currentTheme() {
  return stored() ?? (systemDark.matches ? 'dark' : 'light');
}

/** The `uiTheme` to create the editor with, if the user chose one. */
export function editorTheme() {
  const theme = stored();
  return theme ? EDITOR_THEMES[theme] : undefined;
}

/** @param {'light' | 'dark'} theme */
export function setTheme(theme) {
  localStorage.setItem(PREFERENCE_KEY, theme);
  localStorage.setItem(EDITOR_THEME_KEY, EDITOR_THEMES[theme]);
  document.documentElement.dataset.theme = theme;
}

/**
 * Applies the stored choice and calls `onChange` whenever the theme changes
 * without us: the system's setting, another tab, or the editor's own
 * "Interface theme" menu.
 */
export function watchTheme(onChange) {
  const theme = stored();
  if (theme) document.documentElement.dataset.theme = theme;

  systemDark.addEventListener('change', () => stored() || onChange());
  addEventListener('storage', ({ key, newValue }) => {
    if (key === PREFERENCE_KEY && newValue) {
      document.documentElement.dataset.theme = newValue;
    } else if (key === EDITOR_THEME_KEY && newValue) {
      // Chosen in the editor: follow it. Its ids name light or dark themes.
      const theme = /dark|night/.test(newValue) ? 'dark' : 'light';
      localStorage.setItem(PREFERENCE_KEY, theme);
      document.documentElement.dataset.theme = theme;
    } else {
      return;
    }
    onChange();
  });
}
