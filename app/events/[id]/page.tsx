export const dynamic = 'force-dynamic';

import EventPageClient from './EventPageClient';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function EventPage({ params }: PageProps) {
  const { id } = await params;
  return <EventPageClient eventId={id} />;
}
