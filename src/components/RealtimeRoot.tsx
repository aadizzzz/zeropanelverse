"use client";

import { useState, type ReactNode } from "react";
import { createRealtimeClient } from "@neon/realtime/client";
import { drizzleParsers } from "@neon/realtime-drizzle/client";
import { RealtimeProvider } from "@neon/realtime-react";

export function RealtimeRoot({
  realtimeUrl,
  children,
}: {
  realtimeUrl: string | null;
  children: ReactNode;
}) {
  const [client] = useState(() =>
    realtimeUrl
      ? createRealtimeClient({
          url: realtimeUrl,
          parsers: {
            ...drizzleParsers,
          },
        })
      : null
  );

  if (!client) {
    return <>{children}</>;
  }

  return <RealtimeProvider client={client}>{children}</RealtimeProvider>;
}
