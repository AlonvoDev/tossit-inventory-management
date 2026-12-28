// The walkthrough lives on its own origin, outside the installed app's service worker.
export function demoOrigin(raw: unknown, appOrigin: string): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.origin === appOrigin || url.username || url.password
        || url.pathname !== '/' || url.search || url.hash) return;
    return url.origin;
  } catch {
    return;
  }
}
