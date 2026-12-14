import React from 'react';
import { SkeletonBlock } from './Skeleton';

export interface TableSkeletonProps {
  rows?: number;
  columns?: number;
  className?: string;
}

export const TableSkeleton: React.FC<TableSkeletonProps> = ({
  rows = 5,
  columns = 5,
  className = '',
}) => (
  <div className={`w-full space-y-3 ${className}`.trim()} role="status" aria-label="Loading table">
    <div className="flex items-center gap-3 pb-2 border-b border-slate-200 dark:border-slate-700/60">
      {Array.from({ length: columns }).map((_, i) => (
        <SkeletonBlock key={i} className="h-4 flex-1" />
      ))}
    </div>
    {Array.from({ length: rows }).map((_, r) => (
      <div key={r} className="flex items-center gap-3 py-2">
        {Array.from({ length: columns }).map((_, c) => (
          <SkeletonBlock key={c} className="h-5 flex-1" />
        ))}
      </div>
    ))}
    <span className="sr-only">Loading table</span>
  </div>
);

export default TableSkeleton;
