import React from 'react';

export const BrandMark: React.FC<{ className?: string }> = ({ className = 'h-7 w-7' }) => (
  <svg
    viewBox="0 0 40 40"
    className={className}
    aria-hidden="true"
  >
    <rect width="40" height="40" rx="10" fill="#4A2B1D" />
    <g transform="translate(20 20) rotate(-26)">
      <ellipse cx="0" cy="0" rx="7.6" ry="10.8" fill="#F7F3EE" />
      <path
        d="M 0.5 -10 C -2.2 -4.2, 2.8 2.4, -0.6 10"
        fill="none"
        stroke="#4A2B1D"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </g>
  </svg>
);
