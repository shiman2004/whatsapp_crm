import React from 'react';

export interface SkeletonBlockProps {
  className?: string;
}

export const SkeletonBlock: React.FC<SkeletonBlockProps> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-md bg-slate-200/80 dark:bg-slate-700/60 ${className}`.trim()}
  />
);

export default SkeletonBlock;
