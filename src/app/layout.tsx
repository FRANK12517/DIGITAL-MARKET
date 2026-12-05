import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Digital Market | Discover. Shop. Sell.",
  description: "A marketplace connecting independent traders with customers."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
