import type { Metadata } from "next";
import { Fraunces, IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { getCurrentUser } from "@/lib/auth-helpers";
import { SidebarNav } from "@/components/sidebar-nav";
import { MobileSidebarShell } from "@/components/mobile-sidebar-shell";

// Display serif (headlines, KPI numbers) — a characterful editorial serif in place of
// the previous EB Garamond, matching "The Book" dashboard design.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

// Body/UI sans — an engineered, institutional grotesk fitting an "operating toolkit",
// in place of the previous Poppins.
const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

// Tabular numerals for scores, dollars, and trend deltas.
const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "TMV Customer Success",
  description: "Account health and retention tracking for The Mil Vet",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();

  return (
    <html lang="en" className={`${plexSans.variable} ${fraunces.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        {user ? (
          <div className="flex min-h-full flex-col md:flex-row">
            <MobileSidebarShell>
              <SidebarNav user={user} />
            </MobileSidebarShell>
            <main className="min-w-0 flex-1">{children}</main>
          </div>
        ) : (
          <main>{children}</main>
        )}
      </body>
    </html>
  );
}
