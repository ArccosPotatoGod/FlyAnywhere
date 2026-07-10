import { useState } from 'react';
import type { ReactNode } from 'react';
import './FloatingActionButton.css';

export interface FabItem {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}

interface Props {
  icon: ReactNode;
  items: FabItem[];
}

export default function FloatingActionButton({ icon, items }: Props) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="fab-container">
      {/* Sub-buttons — slide out above the main button */}
      <div className={`fab-sub-list ${expanded ? 'fab-sub-expanded' : ''}`}>
        {items.map((item, i) => (
          <button
            key={i}
            className="fab-sub-btn"
            style={{ transitionDelay: expanded ? `${i * 60}ms` : '0ms' }}
            title={item.label}
            onClick={(e) => {
              e.stopPropagation();
              item.onClick();
            }}
          >
            {item.icon}
          </button>
        ))}
      </div>

      {/* Main button */}
      <button
        className="fab-main"
        onClick={() => setExpanded((v) => !v)}
        aria-label={expanded ? '收起' : '展开'}
      >
        <span className={`fab-icon ${expanded ? 'fab-icon-rotated' : ''}`}>
          {icon}
        </span>
      </button>
    </div>
  );
}
