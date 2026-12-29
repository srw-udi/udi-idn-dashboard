import type { Metadata } from "next";
import { Hanken_Grotesk } from "next/font/google";
import { getLang } from "@/lib/i18n";
import { themeAttr } from "@/lib/theme";
import { getTheme } from "@/lib/theme-cookie";
import "./globals.css";
import "./fresh.css";

const ui = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-ui" });

export const metadata: Metadata = {
  title: "IDN Dashboard",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [lang, theme] = await Promise.all([getLang(), getTheme()]);
  return (
    <html lang={lang} data-theme={themeAttr(theme)} className={ui.variable}>
      <body>{children}</body>
    </html>
  );
}
