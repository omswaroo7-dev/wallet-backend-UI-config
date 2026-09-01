import { FlaskConical } from 'lucide-react';
import { runtimeConfig } from '@/config/runtime';

export default function DemoBadge() {
  if (!runtimeConfig.demoMode) return null;
  return <span className="demo-preview-badge" title="Sample data only. Financial operations are disabled."><FlaskConical size={13} />DEMO / PREVIEW</span>;
}
