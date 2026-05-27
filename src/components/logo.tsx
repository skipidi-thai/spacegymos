import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <circle cx="16" cy="16" r="14" fill="hsl(var(--primary))" />
        <path
          d="M10 16L14 20L22 12"
          stroke="hsl(var(--primary-foreground))"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M16 6V10"
          stroke="hsl(var(--primary-foreground))"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M16 22V26"
          stroke="hsl(var(--primary-foreground))"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M23.0713 9.92871L20.2429 12.7571"
          stroke="hsl(var(--primary-foreground))"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M11.7573 19.2429L8.92896 22.0713"
          stroke="hsl(var(--primary-foreground))"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>

      <span className="text-lg font-bold text-sidebar-foreground truncate group-data-[state=collapsed]:hidden transition-all duration-200">
        SpaceGym OS
      </span>
    </div>
  );
}
