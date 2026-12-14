import React from 'react';
import { DotSpinner, DotSpinnerProps } from './DotSpinner';

export interface ButtonSpinnerProps extends Omit<DotSpinnerProps, 'size'> {
  size?: number | string;
}

export const ButtonSpinner: React.FC<ButtonSpinnerProps> = ({
  size = 16,
  color = 'currentColor',
  className = '',
  label = 'Processing',
  ...props
}) => (
  <DotSpinner
    size={size}
    color={color}
    label={label}
    className={`shrink-0 ${className}`.trim()}
    {...props}
  />
);

export default ButtonSpinner;
