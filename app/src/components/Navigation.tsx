"use client";

import { GraduationCap } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LIENS = [
  { href: "/question", libelle: "Questions" },
  { href: "/quiz", libelle: "Quiz" },
  { href: "/notation", libelle: "Notation" },
  { href: "/audit", libelle: "Audit" },
  { href: "/etude", libelle: "Étude" },
  { href: "/enseignant", libelle: "Enseignant" },
];

export function Navigation() {
  const chemin = usePathname();
  return (
    <header className="bg-teal-700 text-white">
      <nav className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <GraduationCap className="size-5" aria-hidden />
          EduTutor TN
        </Link>
        <ul className="flex flex-wrap gap-1 text-sm">
          {LIENS.map(({ href, libelle }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={chemin === href ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 transition-colors hover:bg-teal-600 ${
                  chemin === href ? "bg-teal-800" : ""
                }`}
              >
                {libelle}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
