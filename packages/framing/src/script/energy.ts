import { FUELS } from '@buildkit/norms';
import { outcome, ScriptError, type Json, type Language, type Query } from '@buildkit/script';
import { bestTogether, energyOf, improvementsOf, type EnergyReport, type Goal, type Improvement } from '../energy';
import { readEnergy } from '../file/file';
import { HEAT_SOURCES } from '../model/model';
import { moneyOf } from '../prices';
import { checked, oneOf, optionsOf } from './read';
import type { Project, Verbs } from './state';
import { reportFor } from './warmth';

/** What is said and asked about energy: what warms a house, what that costs, and what to make better. */

export const ENERGY = {
  energy: {
    says: 'what warms the house and makes hot water, and money for a kWh of each fuel, gas by its higher heating value. null: as is usual there, and with a loop() in the ground the heat pump on it',
    takes: `{ source?: ${HEAT_SOURCES.map((s) => `"${s}"`).join(' | ')} | null, prices?: { ${FUELS.map((f) => `${f}?`).join(', ')} } }`,
    example: 'energy({ source: "air", prices: { electricity: 0.3 } })',
    run: (p, [given]) => {
      const o = optionsOf(given, ['source', 'prices']);
      if (o.source != null) oneOf(o.source, HEAT_SOURCES, 'source');
      const typed = o.prices === undefined ? {} : optionsOf(o.prices, FUELS);
      const now = p.model.energy ?? {};
      const known = (all: object) => Object.fromEntries(Object.entries(all).filter(([, v]) => v !== null));
      const next = checked(() => readEnergy(known({ ...now, ...o, prices: o.prices === null ? {} : known({ ...now.prices, ...typed }) })));
      const { energy: _, ...model } = p.model;
      return { ...p, model: { ...model, ...(Object.keys(next).length && { energy: next }) } };
    },
  },
} as const satisfies Verbs;

const round = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d;
const maybe = (v: number | null, d = 0) => (v === null ? null : round(v, d));

const ratingSaid = ({ rating }: EnergyReport): Json =>
  rating &&
  (rating.kind === 'class'
    ? {
        class: rating.letter,
        by: rating.by === 'ru' ? 'SP 50.13330' : 'GEG, Anlage 10',
        value: round(rating.value, 1),
        ...(rating.next && { next: rating.next.letter, at: rating.next.most }),
      }
    : { value: round(rating.value), usualThere: rating.usual });

const improved = (i: Pick<Improvement, 'kWh' | 'carbon' | 'saves' | 'cost' | 'isGuess' | 'payback' | 'after' | 'commands'>) => ({
  kWh: round(i.kWh),
  carbon: round(i.carbon),
  saves: maybe(i.saves, 2),
  cost: maybe(i.cost),
  ...(i.isGuess && { guess: true }),
  years: maybe(i.payback, 1),
  after: ratingSaid(i.after),
  commands: i.commands.map(({ do: verb, args }) => ({ do: verb, args })),
});
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Json;

function goalOf(v: Json | undefined): Goal {
  if (v === 'class') return v;
  if (typeof v === 'number' && v > 0 && v <= 100) return { years: v };
  throw new ScriptError('the goal is "class" for the next better one, or a number of years to pay for itself within');
}

/** `language`: what improvements are tried with. */
export const energyQueries = (language: () => Language<Project>) =>
  ({
    bills: {
      says: 'what energy the house takes in a year and what that costs: kWh brought to it for rooms, hot water and air, `factor` kWh of heat for each of them, bills by fuel with the price of a kWh, kg of CO₂, and `rating`: the energy class where the country has one for houses (Russia by % over or under the norm; the EU by the scale of Germany, kWh for a m² of useful area), else beside what is `usualThere` for a m²',
      takes: 'house?',
      example: 'bills().cost',
      answer: ({ model }, [name]) => {
        const e = energyOf(model, reportFor(model, name));
        return json({
          source: e.warmer,
          factor: round(e.factor, 2),
          kWh: { rooms: round(e.rooms), water: round(e.water), air: round(e.air), total: round(e.total), perMetre: round(e.perMetre) },
          bills: e.bills.map((b) => ({
            fuel: b.fuel,
            kWh: round(b.kWh),
            price: b.price && round(b.price.value, 4),
            ...(b.price?.usual && { usual: `${b.price.usual.clause}, ${b.price.usual.seen}` }),
            cost: maybe(b.cost, 2),
          })),
          cost: maybe(e.cost, 2),
          money: moneyOf(model),
          carbon: round(e.carbon),
          rating: ratingSaid(e),
        });
      },
    },
    improvements: {
      says: 'what would make the house take less energy, each tried on it by itself, the soonest paid back first: { change, kWh, saves, cost, years, carbon, after, commands }, by year and in money of the project; `guess` when some of the cost is only a likely one, `after` the rating with it. `commands` do it',
      takes: 'house?',
      example: 'improvements().map((i) => i.change.part + " " + i.years)',
      answer: (p, [name]) => {
        const { house } = reportFor(p.model, name);
        return json(outcome(improvementsOf(p, house, language())).map((i) => ({ change: i.change, ...improved(i) })));
      },
    },
    bestTogether: {
      says: 'the improvements that are worth most for their money together: up to the next better energy class, or all that pay for themselves within so many years; each is counted with those before it done. null when there are none',
      takes: '"class" | years, house?',
      example: 'bestTogether(15)?.saves',
      answer: (p, [goal, name]) => {
        const { house } = reportFor(p.model, name);
        const found = outcome(bestTogether(p, house, language(), goalOf(goal)));
        return found && json({ changes: found.ways.map((w) => w.change), reached: found.reached, ...improved(found) });
      },
    },
  }) satisfies Record<string, Query<Project>>;
