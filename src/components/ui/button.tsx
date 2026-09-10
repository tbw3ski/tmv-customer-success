import { cn } from "@/lib/cn";
import Link from "next/link";
import type { ButtonHTMLAttributes } from "react";

const VARIANTS = {
  primary: "bg-brand-navy text-white hover:bg-brand-navy-light dark:bg-brand-gold dark:text-brand-navy dark:hover:bg-brand-gold-light",
  secondary: "bg-white text-slate-900 border border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-800",
  ghost: "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
  danger: "bg-red-600 text-white hover:bg-red-700",
} as const;

type Variant = keyof typeof VARIANTS;

const baseClasses =
  "inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none";

export function Button({
  className,
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={cn(baseClasses, VARIANTS[variant], className)} {...props} />;
}

export function LinkButton({
  className,
  variant = "primary",
  href,
  children,
}: {
  className?: string;
  variant?: Variant;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={cn(baseClasses, VARIANTS[variant], className)}>
      {children}
    </Link>
  );
}
