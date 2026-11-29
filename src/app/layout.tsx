import type { Metadata } from "next";
import { Indie_Flower, Inter } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "@/styles/align-ui/tokens.css";
import "@/styles/align-ui/bundle.css";
import "./globals.css";

// opsz gives Align UI's Title styles their "Inter Display" cut
const inter = Inter({ subsets: ["latin"], axes: ["opsz"], variable: "--font-inter" });
const indieFlower = Indie_Flower({ subsets: ["latin"], weight: "400", variable: "--font-hand" });

export const metadata: Metadata = {
  title: "Christmas Card",
  description: "Write a Christmas card, add photos and stickers, and share it with a link.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${indieFlower.variable} antialiased`}>
      <body className="aui">
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
