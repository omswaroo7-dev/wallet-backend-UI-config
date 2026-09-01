export const DURATION_UNITS = Object.freeze(['days','weeks','months','years']);
export const DURATION_PRESETS = Object.freeze([
  { id:'1-day', label:'1 day', value:1, unit:'days' },
  { id:'1-week', label:'1 week', value:1, unit:'weeks' }, { id:'2-weeks', label:'2 weeks', value:2, unit:'weeks' }, { id:'3-weeks', label:'3 weeks', value:3, unit:'weeks' }, { id:'4-weeks', label:'4 weeks', value:4, unit:'weeks' }, { id:'5-weeks', label:'5 weeks', value:5, unit:'weeks' },
  { id:'1-month', label:'1 month', value:1, unit:'months' }, { id:'2-months', label:'2 months', value:2, unit:'months' }, { id:'3-months', label:'3 months', value:3, unit:'months' }, { id:'6-months', label:'6 months', value:6, unit:'months' },
  { id:'1-year', label:'1 year', value:1, unit:'years' }, { id:'2-years', label:'2 years', value:2, unit:'years' }, { id:'5-years', label:'5 years', value:5, unit:'years' }, { id:'10-years', label:'10 years', value:10, unit:'years' },
]);
const DATE_RE=/^(\d{4})-(\d{2})-(\d{2})$/;
const daysInMonth=(year,month)=>new Date(Date.UTC(year,month,0)).getUTCDate();
function parseDateOnly(value){ const match=String(value||'').match(DATE_RE); if(!match)throw new Error('Choose a valid AutoPay start date.'); const y=Number(match[1]),m=Number(match[2]),d=Number(match[3]); if(m<1||m>12||d<1||d>daysInMonth(y,m))throw new Error('Choose a valid AutoPay start date.'); return {y,m,d}; }
const fmt=({y,m,d})=>`${String(y).padStart(4,'0')}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
function normalize(value,unit){ const n=Number(value); if(!Number.isInteger(n)||n<=0)throw new Error('AutoPay duration must be a positive whole number.'); if(!DURATION_UNITS.includes(unit))throw new Error('Choose a valid AutoPay duration unit.'); if((unit==='years'&&n>10)||(unit==='months'&&n>120)||(unit==='weeks'&&n>522)||(unit==='days'&&n>3663))throw new Error('AutoPay duration cannot exceed 10 years.'); return n; }
export function addCalendarDuration(startDate,value,unit){ const n=normalize(value,unit); const p=parseDateOnly(startDate); let out;
  if(unit==='days'||unit==='weeks'){ const date=new Date(Date.UTC(p.y,p.m-1,p.d)); date.setUTCDate(date.getUTCDate()+n*(unit==='weeks'?7:1)); out={y:date.getUTCFullYear(),m:date.getUTCMonth()+1,d:date.getUTCDate()}; }
  else if(unit==='months'){ const zero=(p.m-1)+n; const y=p.y+Math.floor(zero/12),m=(zero%12)+1; out={y,m,d:Math.min(p.d,daysInMonth(y,m))}; }
  else { const y=p.y+n; out={y,m:p.m,d:Math.min(p.d,daysInMonth(y,p.m))}; }
  const end=fmt(out); assertWithinTenYears(startDate,end); return end;
}
export function tenYearMaximumEndDate(startDate){ const p=parseDateOnly(startDate); const y=p.y+10; return fmt({y,m:p.m,d:Math.min(p.d,daysInMonth(y,p.m))}); }
export function assertWithinTenYears(startDate,endDate){ parseDateOnly(endDate); if(String(endDate)>tenYearMaximumEndDate(startDate))throw new Error('AutoPay duration cannot exceed 10 years.'); return endDate; }
export function durationLabel(value,unit){ const n=normalize(value,unit); const singular=unit.slice(0,-1); return `${n} ${n===1?singular:unit}`; }
export function formatFriendlyDate(value){ const p=parseDateOnly(value); return new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(p.y,p.m-1,p.d))); }
