import { useState } from 'react';
import { fmtDateTime, title } from '../lib/format';
import { Badge, Card, ErrorBox, PageHeader, PageLoader, Pagination, Select, Table, useFetch } from '../components/ui';

const methodTone = { POST: 'green', PATCH: 'amber', PUT: 'amber', DELETE: 'red', EVENT: 'blue' };

export default function Audit() {
  const [method, setMethod] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useFetch('/audit', { method: method || undefined, page, limit: 30 });
  return (
    <>
      <PageHeader title="Audit Log" subtitle="Who did what, and when. Request bodies are never stored." />
      <Card>
        <div className="border-b border-ink-100 p-4"><Select placeholder="All actions" value={method} onChange={(e) => { setMethod(e.target.value); setPage(1); }} options={['POST', 'PUT', 'PATCH', 'DELETE', 'EVENT']} className="w-44" /></div>
        {loading && !data ? <PageLoader /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : (
          <>
            <Table rows={data.items} empty="No audit entries"
              columns={[
                { header: 'Time', render: (l) => <span className="whitespace-nowrap">{fmtDateTime(l.createdAt)}</span> },
                { header: 'User', render: (l) => <div><p className="font-medium">{l.userName}</p><p className="text-xs text-ink-500">{title(l.role)}</p></div> },
                { header: 'Action', render: (l) => <Badge tone={methodTone[l.method] || 'gray'}>{l.method}</Badge> },
                { header: 'Target', render: (l) => <span className="font-mono text-xs">{l.path}</span> },
                { header: 'Result', render: (l) => <Badge tone={l.status < 300 ? 'green' : l.status < 500 ? 'amber' : 'red'}>{l.status}</Badge> },
                { header: 'IP', key: 'ip' },
              ]} />
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>)}
      </Card>
    </>
  );
}
