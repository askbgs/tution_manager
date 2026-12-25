export const metadata = { title: 'Student portal', robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="portal">{children}</div>;
}
