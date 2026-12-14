import React from 'react';
import { SkeletonBlock } from './Skeleton';

export interface DashboardSkeletonProps {
  cards?: number;
  className?: string;
}

export const DashboardSkeleton: React.FC<DashboardSkeletonProps> = ({
  cards = 4,
  className = '',
}) => (
  <div className={`space-y-6 ${className}`.trim()} role="status" aria-label="Loading dashboard">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="p-4 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-3">
          <SkeletonBlock className="h-4 w-24" />
          <SkeletonBlock className="h-8 w-20" />
          <SkeletonBlock className="h-3 w-32" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <SkeletonBlock className="h-64 w-full rounded-xl" />
      <SkeletonBlock className="h-64 w-full rounded-xl" />
    </div>
    <span className="sr-only">Loading dashboard</span>
  </div>
);

export default DashboardSkeleton;
