import { useState } from 'react';
import { X } from 'lucide-react';
import type { LatentSettings } from '../types';
import { defaultLatentSettings } from '../types';
import Overlay from './Overlay';
import './LatentPanel.css';

interface Props {
  initial: LatentSettings;
  onApply: (settings: LatentSettings) => void;
  onClose: () => void;
}

export default function LatentPanel({ initial, onApply, onClose }: Props) {
  const [width, setWidth] = useState(initial.width);
  const [height, setHeight] = useState(initial.height);
  const [batchSize, setBatchSize] = useState(initial.batch_size);

  const handleApply = () => {
    onApply({ width, height, batch_size: batchSize });
    onClose();
  };

  const handleReset = () => {
    setWidth(defaultLatentSettings.width);
    setHeight(defaultLatentSettings.height);
    setBatchSize(defaultLatentSettings.batch_size);
  };

  return (
    <>
      <Overlay onClick={onClose} zIndex={150} />
      <div className="latent-panel">
        <div className="latent-panel-header">
          <h3>Latent 参数</h3>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="latent-panel-body">
          <label className="latent-field">
            <span>宽度 (px)</span>
            <input
              type="number"
              className="latent-input"
              value={width}
              onChange={(e) => setWidth(Number(e.target.value))}
              min={64}
              max={8192}
              step={64}
            />
          </label>
          <label className="latent-field">
            <span>高度 (px)</span>
            <input
              type="number"
              className="latent-input"
              value={height}
              onChange={(e) => setHeight(Number(e.target.value))}
              min={64}
              max={8192}
              step={64}
            />
          </label>
          <label className="latent-field">
            <span>Batch Size</span>
            <input
              type="number"
              className="latent-input"
              value={batchSize}
              onChange={(e) => setBatchSize(Number(e.target.value))}
              min={1}
              max={16}
            />
          </label>
        </div>

        <div className="latent-panel-footer">
          <button className="latent-btn latent-btn-reset" onClick={handleReset}>重置</button>
          <button className="latent-btn latent-btn-apply" onClick={handleApply}>应用</button>
        </div>
      </div>
    </>
  );
}
