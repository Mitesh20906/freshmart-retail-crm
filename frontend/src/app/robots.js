export default function robots() {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/enquiry'],
      disallow: ['/login', '/dashboard', '/api/'],
    },
  };
}
