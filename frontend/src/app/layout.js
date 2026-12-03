import './globals.css';

export const metadata = {
  title: 'FreshMart Neighbourhood Supermarket | Retail Lead & CRM System',
  description:
    'FreshMart neighbourhood supermarket chain customer enquiry and retail CRM portal.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
