/*
 * From Uiverse.io by abrahamcalsin - https://uiverse.io/abrahamcalsin/serious-turkey-52
 * MIT License, Copyright (c) abrahamcalsin (Abraham Calsin)
 */
import React from 'react';

export interface DotSpinnerProps {
  size?: number | string;
  color?: string;
  speed?: string;
  className?: string;
  label?: string;
}

export const DotSpinner: React.FC<DotSpinnerProps> = ({
  size = 24,
  color,
  speed = '0.9s',
  className = '',
  label = 'Loading',
}) => {
  const resolvedSize = typeof size === 'number' ? `${size}px` : size;
  const style = {
    '--uib-size': resolvedSize,
    '--uib-speed': speed,
    ...(color ? { '--uib-color': color } : {}),
  } as React.CSSProperties;

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`rw-dot-spinner ${className}`.trim()}
      style={style}
    >
      <span className="rw-dot-spinner__dot" aria-hidden="true" />
      <span className="rw-dot-spinner__dot" aria-hidden="true" />
      <span className="rw-dot-spinner__dot" aria-hidden="true" />
      <span className="rw-dot-spinner__dot" aria-hidden="true" />
      <span className="rw-dot-spinner__dot" aria-hidden="true" />
      <span className="rw-dot-spinner__dot" aria-hidden="true" />
      <span className="rw-dot-spinner__dot" aria-hidden="true" />
      <span className="rw-dot-spinner__dot" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
};

export default DotSpinner;
