import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { THEME_SCRIPT } from "@/ui/theme-script";
import "./globals.css";

/** Mona Sans (Open Font License), cut down to Latin and Welsh letters. */
const mona = localFont({
  src: "../fonts/MonaSans.woff2",
  variable: "--font-mona",
  weight: "400 800",
  declarations: [{ prop: "font-stretch", value: "100% 125%" }],
});

export const metadata: Metadata = {
  title: { default: "Arnor", template: "%s | Arnor" },
  description: "Draw round a piece of land. See the homes that fit, the rules they meet and what the land is worth.",
  // The picture that goes with a shared link is opengraph-image.jpg, beside this file.
  openGraph: { siteName: "Arnor", locale: "en_GB", type: "website" },
  twitter: { card: "summary_large_image" },
  // Private until launch: the name isn't cleared yet (see CLAUDE.md).
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" data-theme="dark" className={`${mona.variable} antialiased`} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}
