import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { LiveProvider } from "@/lib/live/live-context";
export const getRouter = () => {
    // Sensible caching defaults: data stays fresh for a minute, so revisiting a
    // page or remounting a component reuses the cache instead of refetching.
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 60000,
                gcTime: 5 * 60000,
                refetchOnWindowFocus: false,
                refetchOnReconnect: false,
                retry: 1,
            },
        },
    });
    const router = createRouter({
        routeTree,
        context: { queryClient },
        scrollRestoration: true,
        // Preload a route's code as soon as the user hovers or touches a link, so
        // navigation feels instant without changing any behaviour.
        defaultPreload: "intent",
        defaultPreloadDelay: 40,
        defaultPreloadStaleTime: 0,
        Wrap: ({ children }) => <LiveProvider>{children}</LiveProvider>,
    });
    return router;
};
