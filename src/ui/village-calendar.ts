import { TICKS_PER_DAY, SEASONS } from '../data/calendar';
import { harvestMonth, sowingMonth, cropCalendar } from '../data/crops';
import { FESTIVAL_MONTHS } from '../data/society';
import { MERCHANT_MONTHS, REPUTATION } from '../data/trade';
import { t } from '../i18n';
import { dateFromTick, monthDef } from '../sim/calendar';
import { reputation } from '../sim/trade';
import type { GameState } from '../sim/state';
import { el } from './dom';
import { svgIcon } from './icons';

export function calendarPages(state: GameState, left: HTMLElement, right: HTMLElement): void {
  const now = dateFromTick(state.tick);
  const post = state.buildings.some(b => b.type === 'trading_post' && b.complete);
  const extra = post && reputation(state) >= REPUTATION.extraMinRep;
  const today = el('div','calendar-date', t('calendar.today', {
    day: now.day + 1, month: t(monthDef(now.month).nameKey), year: now.year,
  }));
  left.replaceChildren(today);
  const feast = state.events.feast;
  if (feast && feast.until > state.tick) {
    left.append(el('strong','', t('calendar.live', { days: Math.ceil((feast.until-state.tick)/TICKS_PER_DAY) })));
  }
  left.append(el('div','panel-section', t('calendar.customs')));
  for (const kind of ['harvest','midwinter'] as const) {
    const history = state.events.traditions?.[kind];
    const missed = now.month > FESTIVAL_MONTHS[kind === 'harvest' ? 0 : 1]! && history?.year !== now.year;
    const streak = history && !missed && history.year >= now.year - 1 ? history.streak : 0;
    const row = el('div','tradition');
    const label = el('strong','',t('festival.' + kind));
    row.append(svgIcon(kind === 'harvest' ? 'food' : 'snowflake'), label,
      el('span','', t('calendar.record', { count: history?.count ?? 0, streak })));
    left.append(row);
  }
  left.append(el('p','panel-hint',t('calendar.bonus')));
  const list = el('div','calendar-list');
  for (let i=0; i<12; i++) {
    const month = (now.month + i) % 12;
    const def = monthDef(month);
    const row = el('div', 'calendar-month ' + def.season + (i === 0 ? ' current' : ''));
    const date = el('strong','',t(def.nameKey));
    date.append(el('small','', t(SEASONS[def.season].nameKey)));
    const events = el('div');
    const add = (key: string) => events.append(el('div','',t(key)));
    if (FESTIVAL_MONTHS.includes(month)) add(month === FESTIVAL_MONTHS[0] ? 'festival.harvest' : 'festival.midwinter');
    if (sowingMonth('vegetable',month)) add('calendar.sowVeg');
    if (sowingMonth('wheat',month)) add('calendar.sowGrain');
    if (cropCalendar('vegetable').sprout === month) add('calendar.hoe');
    if (cropCalendar('wheat').sprout === month) add('calendar.sprout');
    if (harvestMonth('vegetable',month)) add('calendar.harvestVeg');
    if (harvestMonth('wheat',month)) add('calendar.harvestGrain');
    if (month === 9) add('calendar.cold');
    if (!i && state.merchant) add('inbox.merchant');
    else if (post && (MERCHANT_MONTHS.includes(month) || (extra && REPUTATION.extraMonths.includes(month)))) add('calendar.trade');
    if (!events.childElementCount) add(def.cold ? 'calendar.fuel' : 'calendar.care');
    row.append(date,events);
    list.append(row);
  }
  right.replaceChildren(el('div','panel-section',t('calendar.title')),list);
}
