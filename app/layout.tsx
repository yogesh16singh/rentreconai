import type { Metadata } from "next";
import { Fraunces, Noto_Sans_Devanagari, Source_Sans_3 } from "next/font/google";
import { Nav } from "@/components/nav";
import "./globals.css";

const source = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
});

const noto = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "600"],
  variable: "--font-noto",
});

export const metadata: Metadata = {
  title: "RentRecon AI",
  description: "Rent reconciliation for an Indian rental portfolio. The model recommends. The ledger decides.",
};

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${source.variable} ${fraunces.variable} ${noto.variable} h-full`}>
      <body className="min-h-full">
        <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-[0.18em] text-muted uppercase">Hyderabad portfolio</p>
              <div className="mt-1 flex items-center gap-2">
                <h1 className="font-serif text-3xl tracking-tight">RentRecon</h1>
                <span className="rounded-md border border-line bg-card px-1.5 py-0.5 text-xs font-semibold">AI</span>
              </div>
            </div>
            <p className="max-w-sm text-sm text-muted">December 2026. Money movement stays in code. The model only recommends.</p>
          </header>
          <Nav />
          <main className="flex-1">{children}</main>
        </div>
      </body>
    </html>
  );
}
