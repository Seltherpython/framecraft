import React from 'react';

export interface CursorState {
  visible: boolean;
  x: number;
  y: number;
  label: string;
}

export const AgentCursorOverlay: React.FC<{ cursor: CursorState }> = ({ cursor }) => {
  if (!cursor.visible) return null;
  return (
    <div
      className="fc-cursor"
      style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
      aria-hidden="true"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="M2 2L14 7L8.5 9L6.5 14.5L2 2Z" fill="#D95D39" stroke="#1F1C18" strokeWidth="1.2" />
      </svg>
      <span className="fc-cursor-pill">{cursor.label}</span>
    </div>
  );
};
