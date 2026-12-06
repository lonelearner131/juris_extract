import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Noto_Sans } from "next/font/google";
import "./globals.css";

const notoSans = Noto_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "JurisExtract — Government of Karnataka | Judicial Compliance Monitoring Portal",
  description:
    "Official Judicial Directive Monitoring, Verification & Departmental Compliance Portal — Government of Karnataka.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${notoSans.variable} ${inter.variable} ${jetbrainsMono.variable} gov-font-md`}
    >
      <body className="min-h-screen bg-[#F4F6F9] text-[#0F172A] antialiased">
        {children}
      </body>
    </html>
  );
}
