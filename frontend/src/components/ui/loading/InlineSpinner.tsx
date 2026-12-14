import React from 'react';
import { DotSpinner, DotSpinnerProps } from './DotSpinner';

export interface InlineSpinnerProps extends DotSpinnerProps {
  text?: string;
}

export const InlineSpinner: React.FC<InlineSpinnerProps> = ({
  size = 16,
  text,
  className = '',
  label,
  ...props
}) => (
  <span className={`inline-flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 ${className}`.trim()}>
    <DotSpinner size={size} label={label || text || 'Loading'} {...props} />
    {text && <span>{text}</span>}
  </span>
);

export default InlineSpinner;
