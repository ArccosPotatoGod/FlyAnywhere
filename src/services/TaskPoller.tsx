import { useEffect } from 'react';
import { useSessionStore } from '../store/sessionStore';
import { pollHeadTask } from './pollQueue';

/// Renders nothing — just runs the polling setInterval for the global task queue
export default function TaskPoller() {
  const timeoutMinutes = useSessionStore((s) => s.config.timeoutMinutes);

  useEffect(() => {
    let cycle = 0;

    const timer = setInterval(async () => {
      cycle++;
      await pollHeadTask(timeoutMinutes, cycle);
    }, 2000);

    return () => clearInterval(timer);
  }, [timeoutMinutes]);

  return null;
}
