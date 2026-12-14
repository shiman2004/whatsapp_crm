import React from 'react';
import { SkeletonBlock } from './Skeleton';

export interface PageSkeletonProps {
  className?: string;
}

export const PageSkeleton: React.FC<PageSkeletonProps> = ({ className = '' }) => (
  <div className={`space-y-6 p-4 md:p-6 ${className}`.trim()} role="status" aria-label="Loading page">
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-2">
        <SkeletonBlock className="h-7 w-48" />
        <SkeletonBlock className="h-4 w-72" />
      </div>
      <SkeletonBlock className="h-9 w-32 rounded-lg" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <SkeletonBlock key={i} className="h-24 w-full rounded-xl" />
      ))}
    </div>
    <SkeletonBlock className="h-64 w-full rounded-xl" />
    <span className="sr-only">Loading page</span>
  </div>
);

export default PageSkeleton;
