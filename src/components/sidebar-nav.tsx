"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { signOutAction } from "@/lib/actions/auth-actions";
import type { Role } from "@prisma/client";

type NavItem = { href: string; label: string; adminOnly?: boolean };

const OPERATE_LINKS: NavItem[] = [
  { href: "/", label: "The Book" },
  { href: "/playbooks", label: "Playbooks" },
  { href: "/accounts", label: "Accounts" },
];

const CONFIGURE_LINKS: NavItem[] = [
  { href: "/config", label: "Scoring & Playbooks" },
  { href: "/import", label: "Import", adminOnly: true },
];

function NavGroup({ label, links, role, pathname }: { label: string; links: NavItem[]; role: Role; pathname: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="px-2.5 pb-2 text-[10.5px] font-semibold tracking-[0.13em] text-sidebar-text-dim uppercase">{label}</div>
      {links
        .filter((link) => !link.adminOnly || role === "ADMIN")
        .map((link) => {
          const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`rounded-md border-l-2 px-2.5 py-2 text-[13.5px] transition-colors ${
                active
                  ? "border-brand-gold bg-sidebar-active font-medium text-white"
                  : "border-transparent text-sidebar-text hover:bg-sidebar-active hover:text-white"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
    </div>
  );
}

export function SidebarNav({ user }: { user: { name?: string | null; role: Role } }) {
  const pathname = usePathname();

  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col gap-6 overflow-y-auto border-r border-sidebar-line bg-sidebar-bg px-4 py-5 md:sticky md:top-0">
      <Link href="/" className="flex items-center gap-2.5 border-b border-sidebar-line pb-5">
        <Image src="/brand/themilvet-logo.png" alt="The Mil Vet" width={32} height={32} className="h-8 w-8 shrink-0" />
        <div>
          <div className="font-display text-lg leading-tight text-white">TheMilVet</div>
          <div className="text-[10px] tracking-[0.14em] text-sidebar-text-dim uppercase">Client Health</div>
        </div>
      </Link>

      <NavGroup label="Operate" links={OPERATE_LINKS} role={user.role} pathname={pathname} />
      <NavGroup label="Configure" links={CONFIGURE_LINKS} role={user.role} pathname={pathname} />

      <div className="mt-auto flex flex-col gap-2 border-t border-sidebar-line pt-4 text-xs text-sidebar-text-dim">
        <span>
          {user.name} <span className="text-sidebar-text-dim">· {user.role === "ADMIN" ? "Admin" : "Account Owner"}</span>
        </span>
        <form action={signOutAction}>
          <button type="submit" className="text-sidebar-text-dim transition-colors hover:text-brand-gold">
            Sign out
          </button>
        </form>
      </div>
    </aside>
  );
}
