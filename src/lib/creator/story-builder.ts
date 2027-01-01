import { listTrades } from "@/lib/journal/repository";
import type { TradeApiModel } from "@/lib/journal/types";
import type { CreatorStorySuggestion } from "./episodes-types";
import type { EpisodeBuilderFilters } from "./episode-builder";

type RankedStory = Omit<CreatorStorySuggestion, "role" | "strength"> & {
  score: number;
};

function inRange(value: string | null, from: Date, to: Date) {
  if (!value) return false;
  const time = new Date(value).getTime();
  return time >= from.getTime() && time <= to.getTime();
}

function money(value: number) {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

function compactNote(value: string | null | undefined) {
  const note = value?.trim().replace(/\s+/g, " ");
  if (!note) return null;
  return note.length > 125 ? `${note.slice(0, 122)}...` : note;
}

function uniqueIds(values: string[]) {
  return [...new Set(values)].slice(0, 12);
}

function rankedTrades(trades: TradeApiModel[]) {
  return trades
    .filter((trade) => trade.netPnl != null)
    .slice()
    .sort((a, b) => (b.netPnl ?? 0) - (a.netPnl ?? 0));
}

function storyStrength(score: number): CreatorStorySuggestion["strength"] {
  if (score >= 82) return "STRONG";
  if (score >= 70) return "SOLID";
  return "SUPPORTING";
}

function finalizeStories(stories: RankedStory[]): CreatorStorySuggestion[] {
  const ranked = stories.slice().sort((a, b) => b.score - a.score);
  if (ranked.length === 0) return [];

  const primaryScore = ranked[0].score;
  let alternativeAssigned = false;

  return ranked.slice(0, 4).map((story, index) => {
    let role: CreatorStorySuggestion["role"] = "THREAD";
    if (index === 0) {
      role = "PRIMARY";
    } else if (!alternativeAssigned && story.score >= 72 && story.score >= primaryScore - 15) {
      role = "ALTERNATIVE";
      alternativeAssigned = true;
    }

    const { score, ...rest } = story;
    return {
      ...rest,
      role,
      strength: storyStrength(score),
    };
  });
}

function setupStory(trades: TradeApiModel[], periodNetPnl: number): RankedStory | null {
  const setups = new Map<string, { count: number; pnl: number; ids: string[] }>();
  for (const trade of trades) {
    const setup = trade.setup?.trim();
    if (!setup) continue;
    const current = setups.get(setup) ?? { count: 0, pnl: 0, ids: [] };
    current.count += 1;
    current.pnl += trade.netPnl ?? 0;
    current.ids.push(trade.id);
    setups.set(setup, current);
  }

  const ranked = [...setups.entries()]
    .filter(([, value]) => value.count >= 2)
    .sort((a, b) => {
      if (b[1].count !== a[1].count) return b[1].count - a[1].count;
      return Math.abs(b[1].pnl) - Math.abs(a[1].pnl);
    });

  const top = ranked[0];
  if (!top) return null;
  const [name, value] = top;
  const pnlWeight = Math.abs(periodNetPnl) > 0 && Math.abs(value.pnl) >= Math.abs(periodNetPnl) * 0.5 ? 5 : 0;
  const score = Math.min(82, 44 + value.count * 5 + pnlWeight);

  return {
    id: "setup-pattern",
    title: `${name} kept showing up — here is what I learned`,
    why: `You traded ${name} ${value.count} times for a combined ${money(value.pnl)}. That repetition makes the setup a useful thread, but it only becomes the episode's main story when the evidence is strong enough.`,
    keyMoments: [
      `${value.count} trades used the ${name} setup.`,
      `Combined result from the setup: ${money(value.pnl)}.`,
      "Compare what was consistent between the executions and what changed on the losing versions.",
    ],
    featuredTradeIds: uniqueIds(value.ids),
    tone: "LESSON",
    score,
  };
}

export async function buildCreatorStorySuggestions(
  userId: string,
  filters: EpisodeBuilderFilters,
): Promise<CreatorStorySuggestion[]> {
  const allTrades = await listTrades(userId);
  return createTradeStories(allTrades, filters);
}

export function createTradeStories(allTrades: TradeApiModel[], filters: EpisodeBuilderFilters): CreatorStorySuggestion[] {

  const trades = allTrades.filter((trade) => {
    if (trade.status !== "CLOSED") return false;
    if (!inRange(trade.closedAt ?? trade.openedAt, filters.from, filters.to)) return false;
    if (filters.challengeId && trade.challengeId !== filters.challengeId) return false;
    return true;
  });

  if (trades.length === 0) {
    return [{
      id: "no-trades-reset",
      title: "No closed trades this period",
      why: "There are no closed trades in this episode period, so forcing a performance story would be artificial. A reset, preparation or process episode is more honest and useful.",
      keyMoments: [
        "Explain why there were no trades instead of hiding the quiet period.",
        "Show any market context or preparation that you recorded.",
        "Describe the next period you plan to review.",
      ],
      featuredTradeIds: [],
      tone: "PROCESS",
      role: "PRIMARY",
      strength: "SOLID",
    }];
  }

  const netPnl = trades.reduce((sum, trade) => sum + (trade.netPnl ?? 0), 0);
  const ranked = rankedTrades(trades);
  const best = ranked[0] ?? null;
  const worst = ranked.length > 1 ? ranked[ranked.length - 1] : null;
  const stories: RankedStory[] = [];

  if (best && (best.netPnl ?? 0) > 0 && netPnl > 0 && netPnl - (best.netPnl ?? 0) <= 0) {
    stories.push({
      id: "one-trade-carried-period",
      title: "One trade carried the result — was the period actually good?",
      why: `The period made ${money(netPnl)}, but without the best trade (${money(best.netPnl ?? 0)}) the remaining trades would have been flat or negative. That creates a useful distinction between outcome and repeatable process.`,
      keyMoments: [
        `Best trade: ${best.instrument} ${best.direction} for ${money(best.netPnl ?? 0)}.`,
        `Result without that trade: ${money(netPnl - (best.netPnl ?? 0))}.`,
        compactNote(best.notes) ? `Journal note from the key trade: ${compactNote(best.notes)}` : "Review whether the best trade came from a repeatable setup or an exceptional move.",
      ],
      featuredTradeIds: uniqueIds([best.id, ...(worst ? [worst.id] : [])]),
      tone: "RESULT",
      score: 82,
    });
  }

  stories.push({
    id: "period-results",
    title: `Trading results: ${money(netPnl)} across ${trades.length} closed trades`,
    why: "Compare recorded results and chart examples without inferring process quality or motivation from the outcome.",
    keyMoments: [
      `Period result: ${money(netPnl)} across ${trades.length} closed trades.`,
      ...(best ? [`Highest P&L trade: ${best.instrument} ${best.direction} for ${money(best.netPnl ?? 0)}.`] : []),
      ...(worst ? [`Lowest P&L trade: ${worst.instrument} ${worst.direction} for ${money(worst.netPnl ?? 0)}.`] : []),
      "Review entry and exit details alongside any recorded trade notes.",
    ],
    featuredTradeIds: uniqueIds([...(best ? [best.id] : []), ...(worst ? [worst.id] : [])]),
    tone: "PROCESS",
    score: 76,
  });

  const setup = setupStory(trades, netPnl);
  if (setup) stories.push(setup);

  return finalizeStories(stories);
}
