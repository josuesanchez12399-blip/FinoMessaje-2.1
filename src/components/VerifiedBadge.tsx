import React from 'react';

interface VerifiedBadgeProps {
  isVerified?: boolean;
  isCreator?: boolean;
  size?: number;
  className?: string;
}

/**
 * Insignia minimalista memoizada para usuarios verificados (azul/cian)
 * y creadores oficiales (dorado/ámbar).
 */
export const VerifiedBadge: React.FC<VerifiedBadgeProps> = React.memo(
  ({ isVerified = false, isCreator = false, size = 16, className = '' }) => {
    if (!isVerified && !isCreator) return null;

    const title = isCreator ? 'Creador Oficial · FinoMessage' : 'Cuenta Oficial Verificada';

    if (isCreator) {
      return (
        <span
          className={`fino-vbadge is-creator ${className}`}
          title={title}
          aria-label={title}
          style={{ width: size, height: size }}
        >
          <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
            <defs>
              <linearGradient id="finoGoldBadge" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="52%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#d97706" />
              </linearGradient>
            </defs>
            <path
              fill="url(#finoGoldBadge)"
              d="M12 1.8l2.5 2.3 3.4-.2 1.2 3.2 3.1 1.5-.8 3.3 1.4 3.1-2.5 2.3-.5 3.4-3.4.5-2.1 2.7L12 22.4l-2.3 1.5-2.1-2.7-3.4-.5-.5-3.4-2.5-2.3 1.4-3.1-.8-3.3 3.1-1.5 1.2-3.2 3.4.2L12 1.8z"
            />
            <path
              d="M8.1 12.2l2.6 2.6 5.2-5.4"
              fill="none"
              stroke="#111113"
              strokeWidth="2.35"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      );
    }

    return (
      <span
        className={`fino-vbadge is-verified ${className}`}
        title={title}
        aria-label={title}
        style={{ width: size, height: size }}
      >
        <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id="finoCyanBadge" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="55%" stopColor="#0ea5e9" />
              <stop offset="100%" stopColor="#2563eb" />
            </linearGradient>
          </defs>
          <path
            fill="url(#finoCyanBadge)"
            d="M12 1.8l2.5 2.3 3.4-.2 1.2 3.2 3.1 1.5-.8 3.3 1.4 3.1-2.5 2.3-.5 3.4-3.4.5-2.1 2.7L12 22.4l-2.3 1.5-2.1-2.7-3.4-.5-.5-3.4-2.5-2.3 1.4-3.1-.8-3.3 3.1-1.5 1.2-3.2 3.4.2L12 1.8z"
          />
          <path
            d="M8.1 12.2l2.6 2.6 5.2-5.4"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.35"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }
);

VerifiedBadge.displayName = 'VerifiedBadge';
