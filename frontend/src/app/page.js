import BackendStatus from '../components/BackendStatus';

// Use SSR so the homepage is rendered on the server on every request
// and displays live backend connectivity in the initial HTML.
export const dynamic = 'force-dynamic';

async function checkBackendHealth(apiUrl) {
  try {
    const response = await fetch(`${apiUrl}/api/health`, {
      cache: 'no-store',
    });
    const payload = await response.json();

    if (!response.ok || !payload.success) {
      return {
        connected: false,
        httpStatus: response.status,
        message: payload.message || 'Backend returned an error',
        timestamp: null,
      };
    }

    return {
      connected: true,
      httpStatus: response.status,
      message: payload.message,
      timestamp: payload.data?.timestamp || null,
    };
  } catch (error) {
    return {
      connected: false,
      httpStatus: null,
      message: `Unable to connect to backend at ${apiUrl}`,
      timestamp: null,
    };
  }
}

export default async function HomePage() {
  const serverApiUrl = process.env.API_URL || 'http://localhost:5000';
  const publicApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  const initialStatus = await checkBackendHealth(serverApiUrl);

  return (
    <main className="container">
      <h1>FreshMart Neighbourhood Supermarket</h1>
      <p>
        Welcome to the <strong>Retail Lead &amp; CRM Management System</strong> (Phase 1
        Workspace Setup).
      </p>

      <section className="card">
        <h2>About This Portal</h2>
        <p>
          This public homepage is rendered on the server using Next.js App Router (SSR)
          for search-engine visibility. Public enquiry submission, authentication, and CRM
          pipeline features will be built in upcoming phases.
        </p>
      </section>

      <BackendStatus initialStatus={initialStatus} apiUrl={publicApiUrl} />
    </main>
  );
}
