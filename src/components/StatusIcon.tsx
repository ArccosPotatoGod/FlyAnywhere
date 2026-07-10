import React from 'react';
import { Clock, Loader2, CheckCircle2, TimerOff, XCircle, Ban } from 'lucide-react';
import type { TaskStatus } from '../types';

interface Props {
  status: TaskStatus;
  size?: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const iconMap: Record<TaskStatus, React.ComponentType<any>> = {
  queued: Clock,
  loading: Loader2,
  success: CheckCircle2,
  timeout: TimerOff,
  failed: XCircle,
  cancelled: Ban,
};

const colorMap: Record<TaskStatus, string> = {
  queued: 'var(--queued)',
  loading: 'var(--loading)',
  success: 'var(--success)',
  timeout: 'var(--timeout)',
  failed: 'var(--failed)',
  cancelled: 'var(--failed)',
};

export default function StatusIcon({ status, size = 22 }: Props) {
  const Icon = iconMap[status];
  return (
    <span
      title={status}
      style={{
        color: colorMap[status],
        display: 'inline-flex',
        alignItems: 'center',
        flexShrink: 0,
      }}
    >
      <Icon
        size={size}
        className={status === 'loading' ? 'spin-animation' : ''}
      />
    </span>
  );
}
