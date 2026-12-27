import "./globals.css";

export const metadata = {
  title: "My News AI — Personal Digest Builder",
  description: "Your personal AI-powered newsletter from trusted RSS and GitHub sources.",
};

export default function Layout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
