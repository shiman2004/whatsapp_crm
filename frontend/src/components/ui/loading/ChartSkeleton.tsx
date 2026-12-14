import React from 'react';
import { SkeletonBlock } from './Skeleton';

export interface ChartSkeletonProps {
  className?: string;
}

export const ChartSkeleton: React.FC<ChartSkeletonProps> = ({ className = '' }) => (
  <div className={`p-4 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-4 ${className}`.trim()} role="status" aria-label="Loading chart">
    <div className="flex items-center justify-between">
      <SkeletonBlock className="h-5 w-36" />
      <SkeletonBlock className="h-4 w-20" />
    </div>
    <div className="flex items-end gap-2 h-44 pt-4">
      <SkeletonBlock className="flex-1 h-20" />
      <SkeletonBlock className="flex-1 h-32" />
      <SkeletonBlock className="flex-1 h-24" />
      <SkeletonBlock className="flex-1 h-40" />
      <SkeletonBlock className="flex-1 h-28" />
      <SkeletonBlock className="flex-1 h-36" />
    </div>
    <span className="sr-only">Loading chart</span>
  </div>
);

export default ChartSkeleton;
