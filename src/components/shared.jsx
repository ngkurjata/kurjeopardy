import { useState } from 'react';
export const AV_COLORS = {
  Jonny: '#c0392b', Julia: '#cd6d3a', Jackie: '#a8478b', Paul: '#7d5a3c',
  Carmen: '#b5654d', Beckett: '#8e5a9e', Naomi: '#27ae60', Stevie: '#16895a',
  Nate: '#2980b9', Eberley: '#3a7bb5', Kirsten: '#5566c0', Helena: '#4a8fb0', Kevin: '#557799'
};

export const initials = n => n.slice(0, 2).toUpperCase();

// Build a YYYY-MM-DD string from local clock — never use new Date().toISOString() for dates.
export function localToday() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`;
}

// Format a points-vs-target value as e.g. "+3.4" or "-1.2".
// One decimal: raw point gaps are small, so whole numbers lose too much detail.
export function fmtIdx(v) {
  const r = +v.toFixed(1);
  const s = Math.abs(r).toFixed(1);
  return r > 0 ? `+${s}` : r < 0 ? `-${s}` : '0.0';
}
// A raw score: whole numbers as is, anything else to one decimal.
export const fmtScore = v => (Number.isInteger(+(+v).toFixed(6)) ? String(Math.round(v)) : (+v).toFixed(1));
// Green for at/above expectation, red for below.
export const idxColor = v => v >= 0 ? 'var(--green)' : 'var(--red)';

export function fmtDate(d) {
  const [y, m, day] = d.split('-');
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1];
  return `${mo} ${+day}, ${y}`;
}

// A game night in plain words: "Tonight", "Last night", or "Wed, Dec 16".
export function nightName(d) {
  if (d === localToday()) return 'Tonight';
  if (d === localDaysAgo(1)) return 'Last night';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d + 'T00:00:00').getDay()];
  return `${day}, ${d.slice(0, 4) === localToday().slice(0, 4) ? fmtShort(d) : fmtDate(d)}`;
}

// How a score compares with its target: "3.3 to go" or "0.4 over".
export function VsTarget({ score, target }) {
  const gap = Math.round((score - target) * 10) / 10;
  return <span style={{ color: gap >= 0 ? 'var(--green)' : '#f0938e' }}>
    {gap >= 0 ? `${gap.toFixed(1)} over` : `${(-gap).toFixed(1)} to go`}</span>;
}

export const Ico = {
  trophy: <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9H4.5a2.5 2.5 0 010-5H6m12 5h1.5a2.5 2.5 0 000-5H18M6 4h12v5a6 6 0 11-12 0V4z"/><path d="M9 18h6M10 22h4M12 18v4"/></svg>,
  plus: <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>,
  chart: <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="7"/><rect x="13" y="6" width="3" height="12"/><rect x="19" y="14" width="3" height="4" transform="translate(-1 0)"/></svg>,
  chat: <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 11.5a8.38 8.38 0 01-8.5 8.5 8.5 8.5 0 01-3.8-.9L3 21l1.9-5.7A8.38 8.38 0 014 11.5 8.5 8.5 0 1121 11.5z"/></svg>,
  city: <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6"/></svg>,
  gavel: <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 3.5l6 6M12 6l6 6M9.5 8.5l6 6M13 4.5L8 9.5l6.5 6.5 5-5"/><path d="M11 12.5L3.5 20"/><path d="M13 21h8"/></svg>,
  pencil: <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 3a2.828 2.828 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>,
};

export function Avatar({ name, size = 38 }) {
  return (
    <div className="avatar" style={{ background: AV_COLORS[name] || '#556',
      width: size, height: size, fontSize: size * 0.42 }}>
      {initials(name)}
    </div>
  );
}

export function CityTag({ city }) {
  return <span className={`citytag city-${city}`}>{city}</span>;
}

export function weekKey(d) {
  const dt = new Date(d + 'T00:00:00');
  const day = (dt.getDay() + 6) % 7; // Mon=0
  dt.setDate(dt.getDate() - day);
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
}

export const monthKey = d => d.slice(0, 7);
export const yearKey = d => d.slice(0, 4);

export function periodLabel(gran, key) {
  const MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  if (gran === 'day') return fmtDate(key);
  if (gran === 'year') return key + ' Season';
  if (gran === 'month') { const p = key.split('-'); return MO[+p[1] - 1] + ' ' + p[0]; }
  const start = new Date(key + 'T00:00:00');
  const end = new Date(start); end.setDate(end.getDate() + 6);
  const f = dt => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    [dt.getMonth()] + ' ' + dt.getDate();
  return 'Week of ' + f(start) + '–' + f(end);
}

// Local date string (YYYY-MM-DD) for `days` days before today.
export function localDaysAgo(days) {
  const n = new Date();
  n.setDate(n.getDate() - days);
  return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`;
}

// "Nov 27" (no year) for compact buttons.
export function fmtShort(d) {
  return fmtDate(d).replace(/, \d{4}$/, '');
}

// Today / Yesterday / Custom date picker. Custom reveals a regular date input.
export function DateChoice({ value, onChange, disabled = false }) {
  const today = localToday();
  const yesterday = localDaysAgo(1);
  const [custom, setCustom] = useState(value !== today && value !== yesterday);
  const pick = d => { setCustom(false); onChange(d); };
  return (
    <div>
      <div className="date-choice">
        <button type="button" className={`pp ${!custom && value === today ? 'sel' : ''}`}
          disabled={disabled} onClick={() => pick(today)}>
          Today<span className="dc-sub">{fmtShort(today)}</span></button>
        <button type="button" className={`pp ${!custom && value === yesterday ? 'sel' : ''}`}
          disabled={disabled} onClick={() => pick(yesterday)}>
          Yesterday<span className="dc-sub">{fmtShort(yesterday)}</span></button>
        <button type="button" className={`pp ${custom ? 'sel' : ''}`}
          disabled={disabled} onClick={() => setCustom(true)}>
          Custom<span className="dc-sub">{custom ? fmtShort(value) : 'Pick a date'}</span></button>
      </div>
      {custom && (
        <input className="date-in" type="date" value={value} max={today} style={{ marginTop: 8 }}
          disabled={disabled} onChange={e => e.target.value && onChange(e.target.value)} />
      )}
    </div>
  );
}
