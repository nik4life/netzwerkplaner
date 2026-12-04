import "./globals.css";
export const metadata = {
  title: "Netzwerkplaner",
  description:
    "PDF- und Excel-Planung für Netzwerk, Schuko, Zutrittskontrolle, Intercom und Video",
};
export default function RootLayout({ children }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
