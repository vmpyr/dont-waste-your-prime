// Product logo mark (same path data as the shell `.logo-mark`).
export function LogoMark() {
  return (
    <svg className="logo-mark" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" fill="var(--accent)" />
      <circle cx="12" cy="12" r="6.5" fill="none" stroke="var(--on-accent)" strokeWidth="1.8" />
      <path d="M12 7.8V12l3 1.8" fill="none" stroke="var(--on-accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
