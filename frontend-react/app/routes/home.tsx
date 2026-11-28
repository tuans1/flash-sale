import type { Route } from "./+types/home";

export const meta: Route.MetaFunction = () => [
  { title: "Flash Sale" },
  { name: "description", content: "Flash Sale storefront" },
];

export default function Home() {
  return <h1 className="text-2xl font-semibold">Flash Sale</h1>;
}
