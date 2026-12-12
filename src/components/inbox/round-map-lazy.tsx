'use client';

import dynamic from 'next/dynamic';

/** SR3: the map loads in the browser only, after the page – so the list shows straight away. */
export const RoundMapLazy = dynamic(() => import('./round-map'), { ssr: false });
