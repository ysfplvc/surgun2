import { BUILDINGS } from '../data/buildings';
import { TICKS_PER_DAY, TICKS_PER_YEAR } from '../data/calendar';
import { ACHIEVEMENT_IDS, LORD_REWARD_IDS, LORD_REWARDS, TIER_KEYS, type LordRewardId } from '../data/progress';
import { TECH_IDS, TECHS, type TechId } from '../data/tech';
import { t } from '../i18n';
import { tierRequirements, techProblem } from '../sim/progress';
import type { GameState, LordRequest } from '../sim/state';
import { button, el } from './dom';
import { svgIcon } from './icons';
import { Panel, section, segmented, statRow } from './panel';

export type ProgressTab = 'tier' | 'lord' | 'knowledge' | 'achievements';

export interface ProgressActions {
  unlockTech(id: TechId): void;
  deliver(): void;
  spendFavor(id: LordRewardId): void;
  close(): void;
}

export function requestText(r: LordRequest): string {
  return r.kind === 'deliver'
    ? t('lord.deliver', { amount: r.amount, resource: `res.${r.resource}` })
    : t('lord.build', { building: BUILDINGS[r.building].nameKey });
}

export class ProgressPanel extends Panel {
  private tab: ProgressTab = 'tier';
  private readonly tabs = el('div');
  private readonly content = el('div');

  constructor(root: HTMLElement, private readonly actions: ProgressActions) {
    super(root, t('progress.title'), () => actions.close());
    this.index.append(this.tabs);
    this.body.append(this.content);
  }

  protected override key(state: GameState): string {
    const p = state.progress;
    return JSON.stringify([
      this.tab,
      Math.floor(state.tick / TICKS_PER_DAY),
      p.techs.length,
      p.favor,
      p.request,
      p.townRights,
      Math.floor(p.knowledge),
      state.merchant !== null,
    ]);
  }

  protected render(state: GameState): void {
    const seg = segmented<ProgressTab>(
      [
        { id: 'tier', label: t('progress.tab.tier') },
        { id: 'lord', label: t('progress.tab.lord') },
        { id: 'knowledge', label: t('progress.tab.knowledge') },
        { id: 'achievements', label: t('progress.tab.achievements') },
      ],
      this.tab,
      (tab) => {
        this.tab = tab;
        this.invalidate();
        this.body.scrollTop = 0;
      },
    );
    seg.classList.add('tabs-nowrap');
    this.tabs.replaceChildren(seg);

    if (this.tab === 'tier') this.renderTier(state);
    else if (this.tab === 'lord') this.renderLord(state);
    else if (this.tab === 'knowledge') this.renderKnowledge(state);
    else this.renderAchievements(state);
  }

  private renderTier(state: GameState): void {
    const p = state.progress;
    const parts: HTMLElement[] = [];
    const tierGrid = el('div', 'stat-grid');
    tierGrid.append(statRow(t('progress.current'), t(TIER_KEYS[p.tier]!)));
    parts.push(tierGrid);
    if (p.tier < 2) {
      const next = (p.tier + 1) as 1 | 2;
      parts.push(el('p', 'panel-hint', t('progress.nextTier', { tier: TIER_KEYS[next]! })));
      const reqGrid = el('div', 'stat-grid');
      for (const line of tierRequirements(state, next)) {
        const row = el('div', `stat-row${line.ok ? '' : ' warn'}`);
        const val = el('span', 'stat-value icon-row');
        val.append(svgIcon(line.ok ? 'check' : 'close', 'ui-svg inline-svg'));
        row.append(el('span', 'stat-label', t(line.key, line.params)), val);
        reqGrid.append(row);
      }
      parts.push(reqGrid);
    } else {
      parts.push(el('p', 'panel-hint', t('progress.maxTier')));
    }
    this.content.replaceChildren(...parts);
  }

  private renderKnowledge(state: GameState): void {
    const p = state.progress;
    const parts: HTMLElement[] = [
      statRow(t('progress.points'), String(Math.floor(p.knowledge))),
      el('p', 'panel-hint', t('progress.knowledgeHint')),
    ];
    const techList = el('div', 'tech-list');
    for (const id of TECH_IDS) {
      const def = TECHS[id];
      const problem = techProblem(state, id);
      const row = el('div', `tech-row${problem === 'tech.known' ? ' known' : ''}`);
      const info = el('div', 'tech-info');
      info.append(el('div', 'tech-name', t(def.nameKey)), el('div', 'tech-desc', t(def.descKey)));
      row.append(info);
      if (problem === 'tech.known') {
        const ok = el('span', 'tech-state good icon-row');
        ok.append(svgIcon('check', 'ui-svg inline-svg'));
        row.append(ok);
      } else {
        const b = button('', () => this.actions.unlockTech(id), 'btn btn-ok icon-label-btn');
        b.append(svgIcon('scroll', 'ui-svg inline-svg'), el('span', '', String(def.cost)));
        b.disabled = problem !== null;
        if (problem && problem !== 'tech.needKnowledge') {
          b.title = problem === 'tech.needTier' ? t(problem, { tier: TIER_KEYS[def.tier]! }) : t(problem);
          const locked = el('span', 'tech-state icon-row');
          locked.append(
            svgIcon('lock', 'ui-svg lock-svg'),
            el('span', '', problem === 'tech.needTier' ? t(TIER_KEYS[def.tier]!) : t('tech.needPrereq')),
          );
          row.append(locked);
        } else row.append(b);
      }
      techList.append(row);
    }
    parts.push(techList);
    this.content.replaceChildren(...parts);
  }

  private renderLord(state: GameState): void {
    const p = state.progress;
    if (p.tier < 1) {
      this.content.replaceChildren(el('p', 'panel-hint', t('lord.notYet')));
      return;
    }
    const parts: HTMLElement[] = [];
    const lordGrid = el('div', 'stat-grid');
    lordGrid.append(
      statRow(t('lord.favor'), String(p.favor), p.favor < 0 ? 'warn' : ''),
      statRow(t('lord.record'), t('lord.recordValue', { done: p.requestsDone, failed: p.requestsFailed })),
    );
    parts.push(lordGrid);

    const r = p.request;
    if (r) {
      const days = Math.max(0, Math.ceil((r.deadlineTick - state.tick) / TICKS_PER_DAY));
      const reqCard = el('div', 'lord-request-card');
      const reqTitle = el('div', 'lord-request-title icon-row');
      reqTitle.append(svgIcon('castle', 'ui-svg inline-svg'), el('span', '', requestText(r)));
      reqCard.append(reqTitle);
      if (r.kind === 'deliver') {
        reqCard.append(statRow(t('lord.delivered'), `${r.delivered} / ${r.amount}`));
        const bar = el('div', 'meter');
        const fill = el('div');
        fill.style.width = `${Math.min(100, Math.round((r.delivered / Math.max(1, r.amount)) * 100))}%`;
        bar.append(fill);
        const b = button(t('lord.deliverNow', { have: Math.floor(state.resources[r.resource]) }), () => this.actions.deliver(), 'btn btn-ok btn-wide');
        b.disabled = state.resources[r.resource] < 1;
        reqCard.append(bar, b);
      }
      reqCard.append(el('p', 'panel-hint', t('lord.deadline', { days })));
      parts.push(reqCard);
    } else parts.push(el('p', 'panel-hint', t('lord.noRequest')));

    if (p.discountUntil > state.tick) {
      parts.push(el('p', 'panel-hint', t('lord.discountLeft', { years: ((p.discountUntil - state.tick) / TICKS_PER_YEAR).toFixed(1) })));
    }
    parts.push(el('p', 'panel-hint', t('lord.rewardsHint')));
    const rewardList = el('div', 'tech-list');
    for (const id of LORD_REWARD_IDS) {
      if (id === 'town_rights' && p.townRights) continue;
      const def = LORD_REWARDS[id];
      const row = el('div', 'tech-row');
      const info = el('div', 'tech-info');
      info.append(el('div', 'tech-name', t(`favor.${id}`)), el('div', 'tech-desc', t(`favor.${id}.desc`)));
      const b = button('', () => this.actions.spendFavor(id), 'btn btn-ok icon-label-btn');
      b.append(svgIcon('star', 'ui-svg inline-svg'), el('span', '', String(def.cost)));
      b.disabled = p.favor < def.cost;
      row.append(info, b);
      rewardList.append(row);
    }
    parts.push(rewardList);
    if (p.tier >= 2) parts.push(el('p', 'panel-hint', t('lord.taxHint', { tax: Math.ceil(state.citizens.length * 0.3), silver: Math.floor(state.resources.silver) })));
    this.content.replaceChildren(...parts);
  }

  private renderAchievements(state: GameState): void {
    const p = state.progress;
    const got = ACHIEVEMENT_IDS.filter((id) => p.achievements[id] !== undefined).length;
    const achBar = el('div', 'meter');
    const achFill = el('div');
    achFill.style.width = `${Math.round((got / Math.max(1, ACHIEVEMENT_IDS.length)) * 100)}%`;
    achBar.append(achFill);
    const achGrid = el('div', 'stat-grid');
    for (const id of ACHIEVEMENT_IDS) {
      const done = p.achievements[id] !== undefined;
      const row = el('div', `stat-row${done ? '' : ' muted'}`);
      const label = el('span', 'stat-label icon-row');
      if (done) label.append(svgIcon('trophy', 'ui-svg inline-svg'));
      else label.append(el('span', '', '·'));
      label.append(el('span', '', t(`ach.${id}`)));
      const val = el('span', 'stat-value', done ? t('progress.year', { year: Math.floor(p.achievements[id]! / TICKS_PER_YEAR) + 1 }) : '');
      row.append(label, val);
      achGrid.append(row);
    }
    this.content.replaceChildren(
      section(t('progress.achievements', { got, total: ACHIEVEMENT_IDS.length })),
      achBar,
      achGrid,
    );
  }
}
