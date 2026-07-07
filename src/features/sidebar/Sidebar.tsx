import React, { useState, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Settings, Trash2, Plus, Edit2, Check, X, ChevronDown } from 'lucide-react';
import { useSessionStore } from '../../store/sessionStore';
import { useFavoriteStore } from '../../store/favoriteStore';
import ConfirmDialog from '../../components/ConfirmDialog';
import './Sidebar.css';

interface Props {
  onClose: () => void;
}

export default function Sidebar({ onClose }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const isFavoritesPage = location.pathname === '/favorites';
  const { sessions, currentSessionId, setCurrentSession, deleteSession } = useSessionStore();
  const favFolders = useFavoriteStore((s) => s.folders);
  const createFolder = useFavoriteStore((s) => s.createFolder);
  const renameFolder = useFavoriteStore((s) => s.renameFolder);
  const deleteFolder = useFavoriteStore((s) => s.deleteFolder);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string } | null>(null);

  const handleSelect = (id: string) => {
    setCurrentSession(id);
    onClose();
  };

  const handleDelete = (id: string, name: string) => {
    setDeleteConfirm({ id, name });
  };
  const confirmDelete = () => {
    if (deleteConfirm) {
      // Try folder delete first, then session delete
      const folder = favFolders.find((f) => f.id === deleteConfirm.id);
      if (folder) {
        deleteFolder(deleteConfirm.id);
      } else {
        deleteSession(deleteConfirm.id);
      }
      setDeleteConfirm(null);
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
        <span className="sidebar-subtitle">{isFavoritesPage ? '收藏夹列表' : '会话列表'}</span>
      </div>

      {/* Sessions (only on conversation page) */}
      {!isFavoritesPage && (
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
                  <span className="sidebar-item-name">{session.displayName.slice(0, 30)}</span>
                  <span className="sidebar-item-time">
                    {new Date(session.updatedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <button className="sidebar-delete-btn" onClick={(e) => { e.stopPropagation(); handleDelete(session.id, session.displayName); }} title="删除会话">
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Favorites (only on favorites page) */}
      {isFavoritesPage && (
      <div className="sidebar-section">
        <FolderListGroup
          title="对话收藏"
          folders={favFolders.filter((f) => f.type === 'conversation')}
          editingId={editingId} editName={editName}
          onEdit={(id, name) => { setEditingId(id); setEditName(name); }}
          onSave={() => { renameFolder(editingId!, editName); setEditingId(null); }}
          onCancel={() => setEditingId(null)}
          onDelete={(id, name) => setDeleteConfirm({ id, name })}
          onAdd={() => { const f = createFolder('conversation'); return f; }}
          onFolderClick={(folderId) => { onClose(); navigate(`/favorites?folder=${folderId}`); }}
        />
        <FolderListGroup
          title="图片收藏"
          folders={favFolders.filter((f) => f.type === 'image')}
          editingId={editingId} editName={editName}
          onEdit={(id, name) => { setEditingId(id); setEditName(name); }}
          onSave={() => { renameFolder(editingId!, editName); setEditingId(null); }}
          onCancel={() => setEditingId(null)}
          onDelete={(id, name) => setDeleteConfirm({ id, name })}
          onAdd={() => { const f = createFolder('image'); return f; }}
          onFolderClick={(folderId) => { onClose(); navigate(`/favorites?folder=${folderId}`); }}
        />
      </div>
      )}

      <div className="sidebar-footer">
        <button className="sidebar-settings-btn" onClick={handleSettings}>
          <Settings size={18} />
          <span>设置</span>
        </button>
      </div>

      {deleteConfirm && (
        <ConfirmDialog
          message={`确定删除"${deleteConfirm.name}"？\n此操作不可撤销。`}
          onConfirm={confirmDelete}
          onCancel={() => setDeleteConfirm(null)}
        />
      )}
    </aside>
  );
}

// Sub-component: collapsible folder list group
function FolderListGroup({ title, folders, editingId, editName, onEdit, onSave, onCancel, onDelete, onAdd, onFolderClick }: {
  title: string;
  folders: { id: string; name: string; isDefault: boolean }[];
  editingId: string | null; editName: string;
  onEdit: (id: string, name: string) => void; onSave: () => void; onCancel: () => void;
  onDelete: (id: string, name: string) => void; onAdd: () => { id: string; name: string } | null; onFolderClick: (folderId: string) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const handleAdd = () => {
    const folder = onAdd();
    if (folder) {
      setCollapsed(false);
      setTimeout(() => {
        onEdit(folder.id, folder.name);
        if (listRef.current) {
          listRef.current.scrollTop = listRef.current.scrollHeight;
        }
      }, 50);
    }
  };

  return (
    <div className="folder-list-group">
      <div className="folder-list-header" onClick={() => setCollapsed(!collapsed)}>
        <ChevronDown size={14} className={`folder-list-arrow ${collapsed ? 'collapsed' : ''}`} />
        <span className="folder-list-title">{title}</span>
        <div className="folder-list-spacer" />
        <button className="sidebar-add-btn" onClick={(e) => { e.stopPropagation(); handleAdd(); }}>
          <Plus size={14} />
        </button>
      </div>
      {!collapsed && (
        <div className="sidebar-list sidebar-list-sm" ref={listRef}>
          {folders.map((f) => (
            <SidebarFolderItem key={f.id} folder={f} editingId={editingId} editName={editName}
              onEdit={onEdit} onSave={onSave} onCancel={onCancel} onDelete={onDelete} onClick={() => onFolderClick(f.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// Sub-component: editable sidebar folder item
function SidebarFolderItem({ folder, editingId, editName, onEdit, onSave, onCancel, onDelete, onClick }: {
  folder: { id: string; name: string; isDefault: boolean };
  editingId: string | null; editName: string;
  onEdit: (id: string, name: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: (id: string, name: string) => void;
  onClick: () => void;
}) {
  const isEditing = editingId === folder.id;

  if (isEditing) {
    return (
      <div className="sidebar-item">
        <input
          className="sidebar-folder-input"
          value={editName}
          onChange={(e) => onEdit(folder.id, e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onSave()}
          autoFocus
        />
        <button className="sidebar-action-btn" onClick={onSave}><Check size={14} /></button>
        <button className="sidebar-action-btn" onClick={onCancel}><X size={14} /></button>
      </div>
    );
  }

  return (
    <div
      className="sidebar-item"
      onClick={onClick}
      onContextMenu={(e) => { e.preventDefault(); if (!folder.isDefault) onDelete(folder.id, folder.name); }}
    >
      <span className="sidebar-item-name">{folder.name}</span>
      {folder.isDefault && <span className="sidebar-default-tag">默认</span>}
      {!folder.isDefault && (
        <button className="sidebar-action-btn" onClick={(e) => { e.stopPropagation(); onEdit(folder.id, folder.name); }}>
          <Edit2 size={12} />
        </button>
      )}
    </div>
  );
}
