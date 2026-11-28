import "./globals.css";
import type { Metadata } from "next";
import { Shell } from "@/components/Shell";

export const metadata: Metadata = {
  title: "CampusFest Growth Center: Sponsorship",
  description: "Point-in-time sponsorship dashboard, deal and campaign manager, and tool-calling AI copilot (Challenge B).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans text-slate-800 antialiased">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
