'use client';

import { useEffect } from 'react';

/** After the early access form is sent (or bounced back with an error), bring it back into view – the server redirect drops the #try. */
export default function ScrollTo({ id }: { id: string }) {
  useEffect(() => { document.getElementById(id)?.scrollIntoView({ block: 'start' }); }, [id]);
  return null;
}
