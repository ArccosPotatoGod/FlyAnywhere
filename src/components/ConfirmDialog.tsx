import React from 'react';

interface Props {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({ message, onConfirm, onCancel }: Props) {
  return (
    <>
      <div className="overlay" onClick={onCancel} style={{ zIndex: 300 }} />
      <div style={{
        position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
        background: 'var(--bg)', padding: 'var(--spacing-lg)', borderRadius: 'var(--radius-lg)',
        zIndex: 310, textAlign: 'center', minWidth: 260,
        boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
      }}>
        <p style={{ marginBottom: 'var(--spacing-md)', fontSize: 14, lineHeight: 1.6 }}>{message}</p>
        <div style={{ display: 'flex', gap: 'var(--spacing-sm)', justifyContent: 'center' }}>
          <button
            onClick={onCancel}
            style={{
              padding: '8px 20px', border: '1px solid var(--divider)',
              borderRadius: 'var(--radius-full)', background: 'var(--surface)',
              color: 'var(--text)', cursor: 'pointer', fontSize: 14,
            }}
          >
            取消
          </button>
          <button
            onClick={onConfirm}
            style={{
              padding: '8px 20px', border: 'none',
              borderRadius: 'var(--radius-full)', background: 'var(--failed)',
              color: '#fff', cursor: 'pointer', fontSize: 14,
            }}
          >
            确定
          </button>
        </div>
      </div>
    </>
  );
}
