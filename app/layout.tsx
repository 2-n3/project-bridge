import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Project Bridge",
  description: "A personal workspace for project knowledge, history, and AI context.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
