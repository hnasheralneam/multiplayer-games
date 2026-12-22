import { useEffect, useState } from 'react';
import { fetchConfig } from './api';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export function isLocalHost(host: string): boolean {
  return LOCAL_HOSTS.has(host);
}

/** The origin other devices should use: the LAN address when this page is on localhost. */
export function useJoinOrigin(): string {
  const [lanHost, setLanHost] = useState<string | null>(null);
  const local = isLocalHost(window.location.hostname);

  useEffect(() => {
    if (!local) return;
    let cancelled = false;
    void fetchConfig().then((config) => {
      if (!cancelled) setLanHost(config.lanHost);
    });
    return () => {
      cancelled = true;
    };
  }, [local]);

  if (!local || !lanHost) return window.location.origin;
  const port = window.location.port ? `:${window.location.port}` : '';
  return `${window.location.protocol}//${lanHost}${port}`;
}
