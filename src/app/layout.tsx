import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Caveat, Inter } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import { TextProvider } from "@/components/TextProvider";
import { requestLang } from "@/lib/lang";
import { TEXT } from "@/lib/text";
import "@/styles/align-ui/tokens.css";
import "@/styles/align-ui/bundle.css";
import "./globals.css";

// opsz gives Align UI's Title styles their "Inter Display" cut; cyrillic for the Bulgarian text
const inter = Inter({ subsets: ["latin", "cyrillic"], axes: ["opsz"], variable: "--font-inter" });
const caveat = Caveat({ subsets: ["latin", "cyrillic"], weight: "400", variable: "--font-hand" });

export async function generateMetadata(): Promise<Metadata> {
  const t = TEXT[await requestLang()];
  return { title: t.siteTitle, description: t.siteDescription };
}

/** Reads the visitor's country, so it waits for the request (Cache Components needs that inside Suspense). */
async function Localized({ children }: { children: ReactNode }) {
  return <TextProvider lang={await requestLang()}>{children}</TextProvider>;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="bg" className={`${inter.variable} ${caveat.variable} antialiased`}>
      <body className="aui">
        <Suspense>
          <Localized>{children}</Localized>
          <Analytics />
          <SpeedInsights />
        </Suspense>
      </body>
    </html>
  );
}
