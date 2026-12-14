import React from 'react';
import { SkeletonBlock } from './Skeleton';

export interface FormSkeletonProps {
  fields?: number;
  className?: string;
}

export const FormSkeleton: React.FC<FormSkeletonProps> = ({
  fields = 4,
  className = '',
}) => (
  <div className={`space-y-4 ${className}`.trim()} role="status" aria-label="Loading form">
    {Array.from({ length: fields }).map((_, i) => (
      <div key={i} className="space-y-2">
        <SkeletonBlock className="h-3.5 w-28" />
        <SkeletonBlock className="h-10 w-full rounded-lg" />
      </div>
    ))}
    <div className="flex justify-end gap-2 pt-2">
      <SkeletonBlock className="h-9 w-24 rounded-lg" />
      <SkeletonBlock className="h-9 w-28 rounded-lg" />
    </div>
    <span className="sr-only">Loading form</span>
  </div>
);

export default FormSkeleton;
