import './globals.css';

export const metadata = {
  title: {
    default: 'FreshMart Neighbourhood Supermarket | Retail Lead & CRM Portal',
    template: '%s | FreshMart Neighbourhood Supermarket',
  },
  description:
    'FreshMart neighbourhood supermarket chain customer enquiry portal for bulk grocery orders, home delivery, and loyalty memberships.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
