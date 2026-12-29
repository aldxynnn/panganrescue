"use client";
import Image from "next/image";
import Link from "next/link";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { usePathname } from "next/navigation";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const id = useI18n().locale === "id",
    register = usePathname() === "/register";
  return (
    <div className="pr-auth">
      <aside className="pr-inverse">
        <Image
          alt=""
          src={register ? "/brand/kitchen.webp" : "/brand/arrival.webp"}
          fill
          priority
          unoptimized
          className="object-cover"
        />
        <Link href="/">
          <PanganRescueLogo />
        </Link>
        <p>
          {id ? "Setiap porsi" : "Every portion"} <em>{id ? "punya tujuan." : "has a purpose."}</em>
        </p>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
