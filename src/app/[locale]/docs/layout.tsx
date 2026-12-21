import { DocsNav } from '@/components/docs/docs-nav';

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <DocsNav />
      <div className="max-w-3xl">{children}</div>
    </div>
  );
}
