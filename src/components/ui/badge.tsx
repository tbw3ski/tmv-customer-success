import { cn } from "@/lib/cn";

export function Badge({
  children,
  className,
  colorClasses,
}: {
  children: React.ReactNode;
  className?: string;
  colorClasses?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        colorClasses ?? "bg-slate-100 text-slate-700 border-slate-200",
        className
      )}
    >
      {children}
    </span>
  );
}
