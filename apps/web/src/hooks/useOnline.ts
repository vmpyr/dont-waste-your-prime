// Online/offline tracking. navigator.onLine + periodic poll of a known
// fetch result so the outbox knows when it can flush.
import { useEffect, useState } from 'react';

function isOnLine(): boolean {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

export function useOnline(intervalMs = 5000): boolean {
  const [online, setOnline] = useState<boolean>(() => isOnLine());

  useEffect(() => {
    const setOn = () => setOnline(true);
    const setOff = () => setOnline(false);
    window.addEventListener('online', setOn);
    window.addEventListener('offline', setOff);
    const id = setInterval(() => setOnline(isOnLine()), intervalMs);
    return () => {
      window.removeEventListener('online', setOn);
      window.removeEventListener('offline', setOff);
      clearInterval(id);
    };
  }, [intervalMs]);

  return online;
}