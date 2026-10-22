import Script from 'next/script';
import './globals.css';

export const metadata = {
  title: 'Watermark Studio — Free PDF Watermarker in Your Browser',
  description: 'Add text or logo watermarks to every page of a PDF privately in your browser.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Script src="/vendor/pdf-lib.min.js" strategy="beforeInteractive" />
        <Script src="/vendor/pdf.min.js" strategy="beforeInteractive" />
        <Script src="/watermark.js" strategy="beforeInteractive" />
        <Script src="/drape.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
