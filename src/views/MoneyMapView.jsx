import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, ListTree, ReceiptText } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useGuardianStore } from '@/stores/guardianStore';
import { useServerStore } from '@/stores/serverStore';
import { useMoney } from '@/hooks/useMoney';

const moneyList = (record, formatMinorNative) => Object.entries(record || {}).map(([currency, amount]) => formatMinorNative(amount, currency)).join(' + ') || '—';

export default function MoneyMapView() {
  const navigate = useNavigate();
  const map = useGuardianStore((state) => state.moneyMap);
  const timeline = useGuardianStore((state) => state.timeline);
  const transactions = useServerStore((state) => state.transactions.data || []);
  const { formatMinorNative } = useMoney();
  const [categoryKey, setCategoryKey] = useState('');
  const [merchantKey, setMerchantKey] = useState('');
  const selectedCategory = map.find((item) => item.category === categoryKey) || map[0] || null;
  const selectedMerchant = selectedCategory?.merchants.find((item) => item.normalizedMerchant === merchantKey) || selectedCategory?.merchants[0] || null;
  const txMap = useMemo(() => new Map(transactions.map((tx) => [tx.id, tx])), [transactions]);
  const merchantIntel = useMemo(() => timeline.filter((item) => selectedMerchant && item.normalizedMerchant === selectedMerchant.normalizedMerchant), [timeline, selectedMerchant]);

  return <div className="money-map-page page-enter fintech-page"><button className="transfer-back" onClick={() => navigate('/guardian')}><ArrowLeft size={17} />Guardian</button>
    <header className="fintech-page-head"><div><span className="fintech-eyebrow"><ListTree size={14} /> MONEY MAP</span><h1>Spending tree</h1><p>Every branch is built from completed server transactions plus local Guardian merchant classification. No missing category is filled with fabricated spend.</p></div></header>
    {!map.length ? <section className="money-map-empty glass-surface"><ListTree size={30} /><h2>No completed analyzed spending yet</h2><p>Once Guardian analyzes authoritative transactions, categories and merchants will appear here.</p></section> : <div className="money-map-layout">
      <section className="money-map-categories glass-surface"><header><h2>Categories</h2><small>{map.length} active branches</small></header>{map.map((item) => <button key={item.category} className={selectedCategory?.category === item.category ? 'active' : ''} onClick={() => { setCategoryKey(item.category); setMerchantKey(''); }}><span><strong>{item.category}</strong><small>{item.transactionCount} transaction{item.transactionCount === 1 ? '' : 's'}</small></span><em>{moneyList(item.amountMinorByCurrency, formatMinorNative)}</em><ChevronRight size={17} /></button>)}</section>
      <section className="money-map-merchants glass-surface"><header><div><small>CATEGORY</small><h2>{selectedCategory?.category}</h2></div><strong>{moneyList(selectedCategory?.amountMinorByCurrency, formatMinorNative)}</strong></header>{selectedCategory?.merchants.map((merchant) => <button key={merchant.normalizedMerchant} className={selectedMerchant?.normalizedMerchant === merchant.normalizedMerchant ? 'active' : ''} onClick={() => setMerchantKey(merchant.normalizedMerchant)}><span className="money-map-node" /><span><strong>{merchant.canonicalName}</strong><small>{merchant.transactionCount} payment{merchant.transactionCount === 1 ? '' : 's'}</small></span><em>{moneyList(merchant.amountMinorByCurrency, formatMinorNative)}</em></button>)}</section>
      <section className="money-map-detail glass-surface"><header><span className="fintech-eyebrow">MERCHANT NODE</span><h2>{selectedMerchant?.canonicalName || 'Select merchant'}</h2></header>{selectedMerchant && <>{merchantIntel[0] && <div className="money-map-intel"><span><small>Category</small><strong>{merchantIntel[0].merchant.primaryCategory}</strong></span><span><small>Confidence</small><strong>{merchantIntel[0].confidence}</strong></span><p>{merchantIntel[0].merchant.description || merchantIntel[0].likelyPurpose}</p></div>}<div className="money-map-transactions">{merchantIntel.map((intel) => { const tx = txMap.get(intel.transactionId); return <button key={intel.transactionId} onClick={() => navigate(`/activity/${intel.transactionId}`)}><ReceiptText size={17} /><span><strong>{tx ? formatMinorNative(Math.abs(tx.amountMinor), tx.currency) : 'Transaction'}</strong><small>{tx ? new Date(tx.createdAt).toLocaleDateString() : intel.analyzedAt.slice(0, 10)} · {intel.subscription.possible ? 'possible recurring' : intel.confidence}</small></span><ChevronRight size={16} /></button>; })}</div></>}</section>
    </div>}
  </div>;
}
