import { QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { createQueryClient } from "~/shared/lib/query-client";

export function QueryProvider({ children }: { children: ReactNode }) {
  // One client per app instance; a module-level client would share cache between SSR requests.
  const [queryClient] = useState(createQueryClient);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
