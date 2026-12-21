import { DocsNav } from '@/components/docs/docs-nav';

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-10">
      <aside className="md:w-48 md:shrink-0">
        <div className="md:sticky md:top-6">
          <DocsNav />
        </div>
      </aside>
      <div className="min-w-0 max-w-3xl flex-1">{children}</div>
    </div>
  );
}
