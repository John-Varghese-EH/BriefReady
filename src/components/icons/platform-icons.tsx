interface IconProps {
  className?: string;
}

export function EdgeIcon({ className = "h-7 w-7" }: IconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/browsers/edge.svg"
      alt=""
      width={28}
      height={28}
      aria-hidden="true"
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

export function FirefoxIcon({ className = "h-7 w-7" }: IconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/browsers/firefox.svg"
      alt=""
      width={28}
      height={28}
      aria-hidden="true"
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

export function OperaIcon({ className = "h-7 w-7" }: IconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/browsers/opera.svg"
      alt=""
      width={28}
      height={28}
      aria-hidden="true"
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

export function ChromiumIcon({ className = "h-7 w-7" }: IconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/browsers/chrome.svg"
      alt=""
      width={28}
      height={28}
      aria-hidden="true"
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

export function BraveIcon({ className = "h-7 w-7" }: IconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/browsers/brave.svg"
      alt=""
      width={28}
      height={28}
      aria-hidden="true"
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

export function ArcIcon({ className = "h-7 w-7" }: IconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/browsers/arc.svg"
      alt=""
      width={28}
      height={28}
      aria-hidden="true"
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

export function ZenIcon({ className = "h-7 w-7" }: IconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/browsers/zen.svg"
      alt=""
      width={28}
      height={28}
      aria-hidden="true"
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

export function GitHubIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
    </svg>
  );
}

export function MacOsIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 6.8c.95-1.5 2.5-2.4 4.1-2.55-.15 1.8-.95 3.45-2.35 4.3-.7.45-1.45.7-2.2.7-.2 0-.38-.02-.55-.06" />
      <path d="M12 7.5c-1.15 0-2.1-.6-3.15-.6-2.4 0-4.35 2.1-4.35 5.35 0 3.7 2.2 8.2 4.35 8.2.85 0 1.4-.55 2.4-.55s1.45.55 2.4.55c1.85 0 3.4-2.8 3.95-4.75a3.7 3.7 0 0 1-2.15-3.4c0-1.45.8-2.65 1.95-3.25-.75-1.05-1.95-1.6-3.2-1.6-1.05 0-1.4.55-2.2.55Z" />
    </svg>
  );
}

export function WindowsIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3.5 5.6 10.6 4.6v6.7H3.5V5.6Z" />
      <path d="M12.4 4.35 20.5 3.2v8.1h-8.1V4.35Z" />
      <path d="M3.5 12.7h7.1v6.7l-7.1-1V12.7Z" />
      <path d="M12.4 12.7h8.1v8.1l-8.1-1.15V12.7Z" />
    </svg>
  );
}

export function LinuxIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="m7.5 9.5 3 2.5-3 2.5" />
      <path d="M12.5 14.5h4" />
    </svg>
  );
}
