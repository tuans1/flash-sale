import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  layout("layouts/MainLayout.tsx", [
    index("routes/home.tsx"),
    route("login", "routes/login.tsx"),
    route("register", "routes/register.tsx"),
    route("flash-sales/:id", "routes/flash-sale.tsx"),
    route("orders", "routes/orders.tsx"),
    route("orders/:id", "routes/order.tsx"),
  ]),
  route("api/storefront", "routes/storefront-resource.ts"),
  route("logout", "routes/logout.tsx"),
] satisfies RouteConfig;
