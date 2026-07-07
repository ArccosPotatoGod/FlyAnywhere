import React, { useState, useRef, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  onRefresh: () => Promise<void>;
  children: React.ReactNode;
}

export default function PullToRefresh({ onRefresh, children }: Props) {
  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const startY = useRef(0);
  const pulling = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const threshold = 60;

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (containerRef.current && containerRef.current.scrollTop <= 0) {
      startY.current = e.touches[0].clientY;
      pulling.current = true;
    }
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!pulling.current) return;
    const dy = e.touches[0].clientY - startY.current;
    if (dy > 0) {
      setPullDistance(Math.min(dy * 0.5, 100));
    }
  }, []);

  const handleTouchEnd = useCallback(async () => {
    if (!pulling.current) return;
    pulling.current = false;
    if (pullDistance >= threshold && !refreshing) {
      setRefreshing(true);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        setPullDistance(0);
      }
    } else {
      setPullDistance(0);
    }
  }, [pullDistance, refreshing, onRefresh]);

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{ height: '100%', overflow: 'hidden', position: 'relative' }}
    >
      {/* Pull indicator */}
      {(pullDistance > 0 || refreshing) && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, zIndex: 50,
          height: pullDistance, display: 'flex', alignItems: 'center',
          justifyContent: 'center', overflow: 'hidden',
          transition: refreshing ? 'none' : 'height 0.2s',
          background: 'var(--bg)',
        }}>
          <RefreshCw
            size={20}
            style={{ color: 'var(--text-secondary)', opacity: Math.min(pullDistance / threshold, 1) }}
            className={refreshing ? 'spin-animation' : ''}
          />
        </div>
      )}
      {/* Content */}
      <div style={{
        height: '100%', overflow: 'auto',
        transform: pullDistance > 0 ? `translateY(${pullDistance}px)` : 'none',
        transition: pullDistance > 0 ? 'none' : 'transform 0.2s',
      }}>
        {children}
      </div>
    </div>
  );
}
