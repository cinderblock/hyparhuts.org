import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  // Prerendered at /404 and moved to build/client/404.html, which the host
  // serves with a 404 status on a miss (react-router.config.ts).
  route("*", "routes/404.tsx"),
] satisfies RouteConfig;
