import React from 'react';
import { SkeletonBlock } from './Skeleton';

export interface DrawerSkeletonProps {
  className?: string;
}

export const DrawerSkeleton: React.FC<DrawerSkeletonProps> = ({ className = '' }) => (
  <div className={`space-y-5 p-4 ${className}`.trim()} role="status" aria-label="Loading drawer">
    <div className="flex items-center gap-3">
      <SkeletonBlock className="h-12 w-12 rounded-full" />
      <div className="space-y-2 flex-1">
        <SkeletonBlock className="h-5 w-40" />
        <SkeletonBlock className="h-3.5 w-28" />
      </div>
    </div>
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <SkeletonBlock key={i} className="h-10 w-full rounded-lg" />
      ))}
    </div>
    <span className="sr-only">Loading drawer</span>
  </div>
);

export default DrawerSkeleton;
