import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "watchnext — movie recommendations",
  description: "Get movie recommendations based on the genre, vibe, directors, writers and cast of films you love.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
