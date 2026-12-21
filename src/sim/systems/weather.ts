import {
  CROP_VARIANCE,
  HARSH_WINTER_CHANCE,
  WINTER_FORECAST_MONTH,
  YEAR_TYPES,
  type YearType,
} from '../../data/weather';
import { addLog } from '../log';
import { nextFloat } from '../rng';
import type { GameState } from '../state';

/** Mart başında: yılın karakterini ve hasat çarpanını belirler. */
export function rollYearWeather(state: GameState): void {
  const r = nextFloat(state.rng);
  let acc = 0;
  let yearType: YearType = 'normal';
  for (const [type, def] of Object.entries(YEAR_TYPES) as [YearType, (typeof YEAR_TYPES)[YearType]][]) {
    acc += def.chance;
    if (r < acc) {
      yearType = type;
      break;
    }
  }
  const variance = 1 + (nextFloat(state.rng) * 2 - 1) * CROP_VARIANCE;
  state.weather = {
    yearType,
    cropMultiplier: YEAR_TYPES[yearType].cropMultiplier * variance,
    harshWinter: nextFloat(state.rng) < HARSH_WINTER_CHANCE,
    winterForecastDone: false,
  };
  if (yearType === 'dry') addLog(state, 'log.weather.dry', 'warn');
  if (yearType === 'wet') addLog(state, 'log.weather.wet', 'warn');
}

/** Her ay başında çalışır. */
export function monthlyWeather(state: GameState, month: number): void {
  if (month === 0) rollYearWeather(state);
  if (month === WINTER_FORECAST_MONTH && !state.weather.winterForecastDone) {
    state.weather.winterForecastDone = true;
    addLog(state, state.weather.harshWinter ? 'log.weather.harshWinter' : 'log.weather.mildWinter',
      state.weather.harshWinter ? 'warn' : 'info');
  }
}
