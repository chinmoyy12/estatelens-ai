export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="32"
        height="32"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="14" className="fill-[#102A43] dark:fill-teal-600" />
        <path
          d="M16 31L32 17L48 31V47C48 48.1046 47.1046 49 46 49H18C16.8954 49 16 48.1046 16 47V31Z"
          stroke="#FAF9F6"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="34" r="6" stroke="#14B8A6" className="dark:stroke-slate-950" strokeWidth="3.2" />
        <path d="M36.5 38.5L41 43" stroke="#14B8A6" className="dark:stroke-slate-950" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
      {!compact && (
        <div className="leading-tight">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
            EstateLens <span className="text-teal-700 dark:text-teal-400">AI</span>
          </span>
          <p className="text-[10px] font-medium tracking-wide text-slate-500 dark:text-slate-400">
            REAL ESTATE INTELLIGENCE
          </p>
        </div>
      )}
    </div>
  );
}
