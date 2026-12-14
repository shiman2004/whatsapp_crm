import React from 'react';
import { DotSpinner } from './DotSpinner';

export interface PageLoaderProps {
  message?: string;
  size?: number | string;
  className?: string;
}

export const PageLoader: React.FC<PageLoaderProps> = ({
  message = 'Loading...',
  size = 38,
  className = '',
}) => (
  <div className={`flex flex-col items-center justify-center gap-3 py-12 px-4 ${className}`.trim()}>
    <DotSpinner size={size} label={message} />
    {message && (
      <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{message}</p>
    )}
  </div>
);

export default PageLoader;
