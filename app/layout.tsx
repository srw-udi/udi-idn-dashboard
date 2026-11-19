import type { Metadata } from "next";
import { Montserrat } from "next/font/google";
import { getLang } from "@/lib/i18n";
import { themeAttr } from "@/lib/theme";
import { getTheme } from "@/lib/theme-cookie";
import "./globals.css";

const montserrat = Montserrat({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-montserrat" });

export const metadata: Metadata = {
  title: "IDN Dashboard",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [lang, theme] = await Promise.all([getLang(), getTheme()]);
  return (
    <html lang={lang} data-theme={themeAttr(theme)} className={montserrat.variable}>
      <body>{children}</body>
    </html>
  );
}
