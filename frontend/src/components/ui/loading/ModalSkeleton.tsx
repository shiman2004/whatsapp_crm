import React from 'react';
import { SkeletonBlock } from './Skeleton';

export interface ModalSkeletonProps {
  className?: string;
}

export const ModalSkeleton: React.FC<ModalSkeletonProps> = ({ className = '' }) => (
  <div className={`space-y-4 p-4 ${className}`.trim()} role="status" aria-label="Loading modal">
    <SkeletonBlock className="h-6 w-48" />
    <div className="space-y-3">
      <SkeletonBlock className="h-10 w-full rounded-lg" />
      <SkeletonBlock className="h-10 w-full rounded-lg" />
      <SkeletonBlock className="h-20 w-full rounded-lg" />
    </div>
    <div className="flex justify-end gap-2 pt-2">
      <SkeletonBlock className="h-9 w-20 rounded-lg" />
      <SkeletonBlock className="h-9 w-24 rounded-lg" />
    </div>
    <span className="sr-only">Loading modal</span>
  </div>
);

export default ModalSkeleton;
