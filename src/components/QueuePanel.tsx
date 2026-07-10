import { X, Loader2 } from 'lucide-react';
import { useTaskStore, useSessionStore } from '../store/sessionStore';
import Overlay from './Overlay';
import './QueuePanel.css';

interface Props {
  onClose: () => void;
}

export default function QueuePanel({ onClose }: Props) {
  const queue = useTaskStore((s) => s.queue);
  const pendingCancel = useTaskStore((s) => s.pendingCancel);
  const getGroup = useTaskStore((s) => s.getGroup);
  const markForCancel = useTaskStore((s) => s.markForCancel);
  const sessions = useSessionStore((s) => s.sessions);

  const handleCancel = (comfyuiTaskId: string, groupId: string) => {
    markForCancel(comfyuiTaskId, groupId);
  };

  // Build a set of task IDs already marked for cancellation
  const pendingIds = new Set(pendingCancel.map((e) => e.comfyuiTaskId));

  const total = queue.length + pendingCancel.length;

  const renderItem = (entry: { comfyuiTaskId: string; groupId: string }, isPending: boolean) => {
    const group = getGroup(entry.groupId);
    const session = sessions.find((s) => s.id === group?.sessionId);
    const latent = session?.latentSettings;

    return (
      <div key={entry.comfyuiTaskId} className={`queue-item ${isPending ? 'queue-item-pending' : ''}`}>
        <div className="queue-item-body">
          <span className="queue-item-prompt">
            {group?.promptText?.slice(0, 40) ?? '(无提示词)'}
          </span>
          <div className="queue-item-meta">
            {latent && <span>{latent.width}×{latent.height}</span>}
            {latent && <span>batch: {latent.batch_size}</span>}
            {session && <span>种子: {session.lastSeed}</span>}
          </div>
        </div>
        {isPending ? (
          <span className="queue-item-cancelling" title="取消中...">
            <Loader2 size={14} className="spin-animation" />
          </span>
        ) : (
          <button
            className="queue-item-cancel"
            onClick={() => handleCancel(entry.comfyuiTaskId, entry.groupId)}
            title="取消任务"
          >
            <X size={16} />
          </button>
        )}
      </div>
    );
  };

  return (
    <>
      <Overlay onClick={onClose} zIndex={150} />
      <div className="queue-panel">
        <div className="queue-panel-header">
          <h3>任务队列 ({total})</h3>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="queue-panel-body">
          {total === 0 ? (
            <div className="queue-empty">队列为空</div>
          ) : (
            <>
              {pendingCancel.map((e) => renderItem(e, true))}
              {queue.map((e) => renderItem(e, false))}
            </>
          )}
        </div>
      </div>
    </>
  );
}
