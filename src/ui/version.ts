/** The version shown in the header and on every output, e.g. "v0.5" (from package.json). */
export function displayVersion(v: string): string {
  const [major = '0', minor = '0', patch = '0'] = v.split('.');
  return `v${major}.${minor}${patch !== '0' ? `.${patch}` : ''}`;
}

export const APP_VERSION = displayVersion(__APP_VERSION__);
