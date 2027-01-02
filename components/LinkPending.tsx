'use client';

import { useLinkStatus } from 'next/link';

export default function LinkPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span className="ni-link-pending" aria-hidden="true">…</span>;
}
