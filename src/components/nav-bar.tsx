import Link from "next/link";
import Image from "next/image";
import { signOutAction } from "@/lib/actions/auth-actions";
import type { Role } from "@prisma/client";

const NAV_LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/accounts", label: "Accounts" },
  { href: "/config", label: "Configuration" },
  { href: "/import", label: "Import", adminOnly: true },
];

export function NavBar({ user }: { user: { name?: string | null; role: Role } }) {
  return (
    <header className="border-b border-brand-gold/30 bg-brand-navy">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <Image src="/brand/themilvet-logo.png" alt="The Mil Vet" width={28} height={28} className="h-7 w-7 shrink-0" />
          <span className="font-display text-base tracking-tight whitespace-nowrap text-white">
            TMV <span className="hidden text-brand-gold sm:inline">Customer Success</span>
          </span>
        </Link>
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {NAV_LINKS.filter((link) => !link.adminOnly || user.role === "ADMIN").map((link) => (
            <Link key={link.href} href={link.href} className="whitespace-nowrap text-slate-300 transition-colors hover:text-brand-gold">
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300">
          <span className="whitespace-nowrap">
            {user.name} <span className="hidden text-slate-400 sm:inline">· {user.role === "ADMIN" ? "Admin" : "Account Owner"}</span>
          </span>
          <form action={signOutAction}>
            <button type="submit" className="whitespace-nowrap text-slate-400 transition-colors hover:text-brand-gold">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
