// Keeps only browser family, major version and system from the User-Agent:
// enough to reproduce a problem, not enough to tell people apart.

const BROWSERS = [
  ['Edge', /Edg\/(\d+)/],
  ['Opera', /OPR\/(\d+)/],
  ['Firefox', /Firefox\/(\d+)/],
  ['Chrome', /Chrome\/(\d+)/],
  ['Safari', /Version\/(\d+)[.\d]* .*Safari\//],
];

const SYSTEMS = [
  ['iOS', /iPhone|iPad/],
  ['Android', /Android/],
  ['ChromeOS', /CrOS/],
  ['Windows', /Windows/],
  ['macOS', /Mac OS X/],
  ['Linux', /Linux/],
];

export function coarseBrowser(userAgent = '') {
  const browser = BROWSERS.find(([, pattern]) => pattern.test(userAgent));
  const system = SYSTEMS.find(([, pattern]) => pattern.test(userAgent));
  const name = browser ? `${browser[0]} ${browser[1].exec(userAgent)[1]}` : 'Otro';
  return system ? `${name} · ${system[0]}` : name;
}
