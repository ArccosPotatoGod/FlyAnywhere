import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Settings, Trash2 } from 'lucide-react';
import { useSessionStore } from '../../store/sessionStore';
import './Sidebar.css';

interface Props {
  onClose: () => void;
}

export default function Sidebar({ onClose }: Props) {
  const navigate = useNavigate();
  const { sessions, currentSessionId, setCurrentSession, deleteSession } = useSessionStore();

  const handleSelect = (id: string) => {
    setCurrentSession(id);
    onClose();
  };

  const handleDelete = (id: string, name: string) => {
    if (confirm(`确定删除会话 "${name}" 及其所有对话记录？`)) {
      deleteSession(id);
    }
  };

  const handleSettings = () => {
    onClose();
    navigate('/settings');
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h2>Fly Anytime</h2>
        <span className="sidebar-subtitle">会话列表</span>
      </div>

      <div className="sidebar-list">
        {sessions.length === 0 ? (
          <div className="sidebar-empty">暂无会话</div>
        ) : (
          sessions.map((session) => (
            <div
              key={session.id}
              className={`sidebar-item ${session.id === currentSessionId ? 'active' : ''}`}
              onClick={() => handleSelect(session.id)}
            >
              <div className="sidebar-item-content">
                <span className="sidebar-item-name">
                  {session.displayName.slice(0, 30)}
                </span>
                <span className="sidebar-item-time">
                  {new Date(session.updatedAt).toLocaleString('zh-CN', {
                    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
                  })}
                </span>
              </div>
              <button
                className="sidebar-delete-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(session.id, session.displayName);
                }}
                title="删除会话"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="sidebar-footer">
        <button className="sidebar-settings-btn" onClick={handleSettings}>
          <Settings size={18} />
          <span>设置</span>
        </button>
      </div>
    </aside>
  );
}
