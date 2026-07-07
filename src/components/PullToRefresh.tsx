import React, { useState, useRef, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  onRefresh: () => Promise<void>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
  children: React.ReactNode;
}

export default function PullToRefresh({ onRefresh, scrollRef, onScroll, children }: Props) {
  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const startY = useRef(0);
  const pulling = useRef(false);
  const threshold = 50;

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const el = scrollRef.current;
    if (el && el.scrollTop <= 5) {
      startY.current = e.touches[0].clientY;
      pulling.current = true;
    }
  }, [scrollRef]);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!pulling.current) return;
    const dy = e.touches[0].clientY - startY.current;
    if (dy > 0) {
      setPullDistance(Math.min(dy * 0.7, 100));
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
    <div style={{ height: '100%', overflow: 'hidden', position: 'relative' }}>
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
      <div
        ref={scrollRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onScroll={onScroll}
        style={{
          height: '100%', overflow: 'auto',
          transform: pullDistance > 0 ? `translateY(${pullDistance}px)` : 'none',
          transition: pullDistance > 0 ? 'none' : 'transform 0.2s',
        }}
      >
        {children}
      </div>
    </div>
  );
}
