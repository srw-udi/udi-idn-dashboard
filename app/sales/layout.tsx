// Sales has its own look (the Indonesia Sales Dashboard brief): every rule in
// sales.css is under .sx, so no other page changes with it.
import "./sales.css";

export default function SalesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
