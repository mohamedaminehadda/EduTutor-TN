import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Navigation } from "@/components/Navigation";
import "./globals.css";

export const metadata: Metadata = {
  title: "EduTutor TN",
  description: "Tuteur du module NLP : questions citées, quiz et notation de réponses courtes.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900 antialiased">
        <Navigation />
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-slate-200 px-4 py-4 text-center text-xs text-slate-500">
          EduTutor TN · Projet P2 · Module NLP · Versions Bronze, Silver et Gold · Corpus d&apos;exemple
        </footer>
      </body>
    </html>
  );
}
