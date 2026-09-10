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
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2">
            <Image src="/brand/themilvet-logo.png" alt="The Mil Vet" width={28} height={28} className="h-7 w-7" />
            <span className="font-display text-base tracking-tight text-white">
              TMV <span className="text-brand-gold">Customer Success</span>
            </span>
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            {NAV_LINKS.filter((link) => !link.adminOnly || user.role === "ADMIN").map((link) => (
              <Link key={link.href} href={link.href} className="text-slate-300 transition-colors hover:text-brand-gold">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm text-slate-300">
          <span>
            {user.name} <span className="text-slate-400">· {user.role === "ADMIN" ? "Admin" : "Account Owner"}</span>
          </span>
          <form action={signOutAction}>
            <button type="submit" className="text-slate-400 transition-colors hover:text-brand-gold">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
