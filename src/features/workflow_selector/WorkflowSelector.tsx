import React, { useEffect, useRef, useState } from 'react';
import { X, Upload, FileJson, Wrench } from 'lucide-react';
import { fetchWorkflows, fetchWorkflowContent } from '../../services/comfyui';
import type { WorkflowInfo } from '../../types';
import './WorkflowSelector.css';

interface Props {
  onSelect: (workflow: WorkflowInfo) => void;
  onClose: () => void;
}

export default function WorkflowSelector({ onSelect, onClose }: Props) {
  const [workflows, setWorkflows] = useState<WorkflowInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<WorkflowInfo | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const mounted = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mounted.current = true;
    fetchWorkflows()
      .then((list) => { if (mounted.current) setWorkflows(list); })
      .catch(() => { if (mounted.current) setError('无法获取工作流'); })
      .finally(() => { if (mounted.current) setLoading(false); });
    return () => { mounted.current = false; };
  }, []);

  const handleFileImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const json = JSON.parse(reader.result as string);
          // ComfyUI workflow format: either { ...nodes } directly, or wrapped
          const workflow: WorkflowInfo = {
            id: `imported_${Date.now()}`,
            name: file.name.replace('.json', ''),
            nodeCount: Object.keys(json).length,
            rawJson: { workflow: json },
          };
          handleSelect(workflow);
        } catch {
          if (mounted.current) setError('JSON 格式无效');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const handlePasteImport = () => {
    try {
      const json = JSON.parse(importText);
      const workflow: WorkflowInfo = {
        id: `pasted_${Date.now()}`,
        name: '导入的工作流',
        nodeCount: Object.keys(json).length,
        rawJson: { workflow: json },
      };
      handleSelect(workflow);
      setShowImport(false);
      setImportText('');
    } catch {
      setError('JSON 格式无效');
    }
  };

  const handleSelect = async (w: WorkflowInfo) => {
    // If no rawJson yet, fetch the full content
    if (!w.rawJson) {
      setLoading(true);
      try {
        const content = await fetchWorkflowContent(w.id);
        const enriched: WorkflowInfo = {
          ...w,
          nodeCount: (content.nodeCount as number) ?? 0,
          rawJson: content,
        };
        setConfirming(enriched);
      } catch {
        if (mounted.current) setError('无法加载工作流内容');
      } finally {
        if (mounted.current) setLoading(false);
      }
    } else {
      setConfirming(w);
    }
  };
  const handleConfirm = () => {
    if (confirming) onSelect(confirming);
    setConfirming(null);
  };

  return (
    <>
      <div className="workflow-overlay" onClick={onClose} />
      <div className="workflow-sheet">
        <div className="workflow-handle" />
        <div className="workflow-header">
          <h3>选择工作流</h3>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="workflow-list">
          {/* Import buttons */}
          <div className="import-buttons">
            <button className="import-btn" onClick={handleFileImport}>
              <Upload size={16} /> 导入工作流文件
            </button>
            <button className="import-btn" onClick={() => setShowImport(!showImport)}>
              <FileJson size={16} /> 粘贴工作流 JSON
            </button>
          </div>

          {showImport && (
            <div className="paste-area">
              <textarea
                className="paste-textarea"
                placeholder="在此粘贴 ComfyUI 工作流 JSON..."
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={6}
              />
              <button className="btn-primary" onClick={handlePasteImport} disabled={!importText.trim()}>
                导入
              </button>
            </div>
          )}

          <div className="workflow-divider">
            <span>可用工作流</span>
          </div>

          {loading ? (
            <div className="workflow-loading">加载中...</div>
          ) : error ? (
            <div className="workflow-error">
              <p>{error}</p>
              <button className="btn-primary" onClick={() => {
                setLoading(true); setError(null);
                fetchWorkflows().then(setWorkflows).catch(() => setError('无法获取工作流')).finally(() => setLoading(false));
              }}>重试</button>
            </div>
          ) : workflows.length === 0 ? (
            <div className="workflow-empty">
              <p>暂无可用工作流</p>
              <p className="sub">从 ComfyUI Web 界面导出工作流 JSON，然后通过上方按钮导入</p>
            </div>
          ) : (
            workflows.map((w) => (
              <div key={w.id} className="workflow-item" onClick={() => handleSelect(w)}>
                <Wrench size={24} className="workflow-icon" />
                <div className="workflow-info">
                  <span className="workflow-name">{w.name}</span>
                  <span className="workflow-nodes">
                    {w.nodeCount > 0
                      ? `${w.nodeCount} 个节点`
                      : w.size
                        ? `${(w.size / 1024).toFixed(1)} KB`
                        : ''}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Confirmation dialog */}
      {confirming && (
        <>
          <div className="overlay" onClick={() => setConfirming(null)} />
          <div className="confirm-dialog">
            <p>将会话绑定到工作流 "{confirming.name}"？</p>
            <p className="sub">绑定后不可更改</p>
            <div className="confirm-actions">
              <button className="btn-secondary" onClick={() => setConfirming(null)}>取消</button>
              <button className="btn-primary" onClick={handleConfirm}>确定</button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
