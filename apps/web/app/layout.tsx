import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "QMS · Document control (prototype)" };
export const viewport = { width: "device-width", initialScale: 1 };

// Applies a saved theme before first paint (no light flash in dark mode).
const themeScript = `try{var t=localStorage.getItem("qms-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
