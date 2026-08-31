export default function CategorySpendChart({ group, formatMinorNative, selectedMerchant, onSelectMerchant }) {
  const max = Math.max(1, ...group.companies.map((company) => company.amountMinor));
  return <div className="category-spend-chart" aria-label={`${group.currency} spending by company`}>
    {group.companies.map((company) => <button key={company.normalizedMerchant} type="button" className={selectedMerchant === company.normalizedMerchant ? 'active' : ''} onClick={() => onSelectMerchant?.(company)} title={`${company.canonicalName}: ${formatMinorNative(company.amountMinor, group.currency)} · ${company.percentage.toFixed(1)}% · ${company.transactionCount} transaction${company.transactionCount === 1 ? '' : 's'}`}>
      <span className="category-spend-row-head"><strong>{company.canonicalName}</strong><small>{formatMinorNative(company.amountMinor, group.currency)}</small></span>
      <span className="category-spend-track"><i style={{ width: `${Math.max(3, (company.amountMinor / max) * 100)}%` }} /></span>
      <span className="category-spend-meta"><em>{company.percentage.toFixed(1)}%</em><em>{company.transactionCount} transaction{company.transactionCount === 1 ? '' : 's'}</em></span>
    </button>)}
  </div>;
}
