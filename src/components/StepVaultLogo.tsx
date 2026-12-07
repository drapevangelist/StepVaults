import React from 'react';

interface StepVaultLogoProps {
  className?: string;
}

export const StepVaultLogo: React.FC<StepVaultLogoProps> = ({ className = 'w-8 h-8' }) => {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#003c2a" />
      <path
        d="M10.5 23.5C10.5 16.8 14.8 11.5 22.5 10.5C22.5 17.5 18.4 23.5 10.5 23.5Z"
        fill="#b0f0d3"
      />
      <path
        d="M14.5 25.5C16.8 20.8 20.6 18 25.5 17.2C24.5 22.2 20.2 25.5 14.5 25.5Z"
        fill="#12543f"
        stroke="#b0f0d3"
        strokeWidth="1.2"
      />
      <circle cx="24.5" cy="11.5" r="2.6" fill="#fd5835" />
    </svg>
  );
};
