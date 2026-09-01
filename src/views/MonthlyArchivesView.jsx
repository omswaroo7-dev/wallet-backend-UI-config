import { Archive, ChevronLeft, FileText } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { listArchiveMetadata } from '@/archive/monthlyArchive';

export default function MonthlyArchivesView() {
  const navigate = useNavigate(); const archives = listArchiveMetadata();
  return <div className="monthly-archives-page page-enter fintech-page"><header className="fintech-page-head"><div><button className="page-back-link" onClick={() => navigate('/guardian')}><ChevronLeft size={16} />Guardian</button><span className="fintech-eyebrow"><Archive size={14} /> MONTHLY ARCHIVES</span><h1>Receipt archive history</h1><p>WALLET stores only archive metadata here. The private HTML files remain wherever you chose to save them.</p></div></header><section className="monthly-archive-list glass-surface">{archives.map((archive) => <article key={archive.period}><FileText size={20} /><div><strong>{archive.label}</strong><small>Created {new Date(archive.createdAt).toLocaleString()}</small></div><span>{archive.filename}</span></article>)}{!archives.length && <div className="guardian-empty"><Archive size={28} /><strong>No monthly archives created yet</strong><p>WALLET will offer an archive near month-end or after detecting a closed-app month transition.</p></div>}</section></div>;
}
