import Image from "next/image";
import { LoginForm } from "@/components/login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const callbackUrl = typeof params.callbackUrl === "string" ? params.callbackUrl : "/";

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-navy">
      <div className="w-full max-w-sm rounded-lg border border-brand-gold/20 bg-white p-6 shadow-lg dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Image src="/brand/themilvet-logo.png" alt="The Mil Vet" width={32} height={32} className="h-8 w-8" />
          <h1 className="font-display text-xl text-brand-navy dark:text-white">TMV Customer Success</h1>
        </div>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Sign in to your account.</p>
        <LoginForm callbackUrl={callbackUrl} />
      </div>
    </div>
  );
}
