import type { Metadata } from "next";
import { Montserrat } from "next/font/google";
import { getLang } from "@/lib/i18n";
import "./globals.css";

const montserrat = Montserrat({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-montserrat" });

export const metadata: Metadata = {
  title: "Action AI KPI dashboard",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} className={montserrat.variable}>
      <body>{children}</body>
    </html>
  );
}
