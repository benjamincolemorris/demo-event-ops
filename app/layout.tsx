import type { Metadata, Viewport } from 'next';
import { Josefin_Sans, Urbanist } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import './globals.css';
import ClientShell from '@/components/ClientShell';
import { SplashScreen } from '@/components/SplashScreen';

const josefin = Josefin_Sans({
  subsets: ['latin'],
  weight: ['100', '300', '400'],
  variable: '--font-josefin',
  display: 'swap',
});

const urbanist = Urbanist({
  subsets: ['latin'],
  weight: ['200', '300', '400', '500'],
  variable: '--font-urbanist',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://demo-event-ops.vercel.app'),
  title: {
    default: 'Demo Event Ops — Production Operations Platform',
    template: '%s · Demo Event Ops',
  },
  description:
    'A production-operations platform for an event lighting company: prep boards, inventory, bookings, receipts and payroll. Interactive demo with fictional data.',
  applicationName: 'Demo Event Ops',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Event Ops',
  },
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
    date: false,
  },
  icons: {
    icon: '/icon.png',
    apple: '/apple-icon.png',
    shortcut: '/icons/icon-192.png',
  },
  openGraph: {
    title: 'Demo Event Ops — Production Operations Platform',
    description: 'Prep boards, inventory, bookings, receipts and payroll for a multi-location event lighting company. Interactive demo — all data is fictional.',
    type: 'website',
    url: 'https://demo-event-ops.vercel.app',
    siteName: 'Demo Event Ops',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Demo Event Ops — Production Operations Platform',
    description: 'Interactive demo of a production-operations platform for event lighting crews.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover', // extend content under the notch on iOS
  themeColor: [
    { media: '(prefers-color-scheme: dark)',  color: '#11131a' },
    { media: '(prefers-color-scheme: light)', color: '#faf7f1' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${josefin.variable} ${urbanist.variable} h-full`}>
      <head>
        {/* Prevent FOUC: apply saved theme + status-bar color before first paint.
            Legacy 'system' values fall through to dark. */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var saved=localStorage.getItem('eo-theme');var t=saved==='light'?'light':'dark';document.documentElement.setAttribute('data-theme',t);document.documentElement.style.colorScheme=t;var c=t==='light'?'#faf7f1':'#11131a';var m=document.querySelector('meta[name=\"theme-color\"]');if(!m){m=document.createElement('meta');m.setAttribute('name','theme-color');document.head.appendChild(m);}m.setAttribute('content',c);}catch(e){}})();` }} />
        {/* Dancing Script for sign-off cursive */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Dancing+Script:wght@500&display=swap" rel="stylesheet" />
        {/* PWA */}
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />
      </head>
      <body className="min-h-full antialiased">
        <a href="#main-content" className="skip-to-content">Skip to content</a>
        <div className="grain-overlay" aria-hidden="true" />
        <SplashScreen />
        <ClientShell>{children}</ClientShell>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
