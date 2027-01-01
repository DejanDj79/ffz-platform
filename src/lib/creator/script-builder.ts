import type {
  CreatorEpisodeApiModel,
  CreatorScriptDraft,
  CreatorScriptSection,
  CreatorStorySuggestion,
} from "./episodes-types";
import type { EpisodeSnapshot } from "./episode-builder";

type EpisodeTrade = EpisodeSnapshot["episodeTrades"][number];

function money(value: number) {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

function percent(value: number | null) {
  return value == null ? "—" : `${value.toFixed(1)}%`;
}

function wordCount(value: string) {
  const clean = value.trim();
  return clean ? clean.split(/\s+/).length : 0;
}

function talkingPointCount(value: string) {
  return (value.match(/^\[TALKING POINT:/gm) ?? []).length;
}

function durationFor(content: string, visualCue: CreatorScriptSection["visualCue"]) {
  const wordsPerMinute = visualCue === "CAMERA"
    ? 135
    : visualCue === "SCOREBOARD"
      ? 125
      : visualCue === "DEEPCHARTS"
        ? 110
        : 115;
  const spokenMinutes = wordCount(content) / wordsPerMinute;
  const guidedDiscussionMinutes = talkingPointCount(content) * 0.85;
  const minutes = spokenMinutes + guidedDiscussionMinutes;
  return Math.max(0.2, Math.round(minutes * 10) / 10);
}

function section(
  id: string,
  label: string,
  title: string,
  visualCue: CreatorScriptSection["visualCue"],
  content: string,
): CreatorScriptSection {
  return {
    id,
    label,
    title,
    durationMinutes: durationFor(content, visualCue),
    visualCue,
    content,
  };
}

function compactNote(value: string | null, maxLength = 240) {
  const note = value?.trim().replace(/\s+/g, " ");
  if (!note) return null;
  return note.length > maxLength ? `${note.slice(0, maxLength - 3)}...` : note;
}

function usableJournalNote(value: string | null) {
  const note = compactNote(value);
  if (!note) return null;

  const genericPatterns = [
    /\bdemo\b/i,
    /\bplaceholder\b/i,
    /\bsample\b/i,
    /\btest trade\b/i,
    /^test\b/i,
    /review entry quality, risk and execution rather than the result alone/i,
  ];

  return genericPatterns.some((pattern) => pattern.test(note)) ? null : note;
}

function selectKeyTradeIds(
  snapshot: EpisodeSnapshot,
  preferredIds: string[],
) {
  const preferred = new Set(preferredIds);
  const ranked = snapshot.episodeTrades.map((trade, index) => {
    let score = preferred.has(trade.id) ? 55 : 0;
    if (usableJournalNote(trade.notes)) score += 12;
    if (Math.abs(trade.rMultiple ?? 0) >= 1) score += 5;
    score += Math.min(6, Math.abs(trade.netPnl) / 40);
    return { id: trade.id, index, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index);

  const strong = ranked.filter((item) => item.score >= 55).slice(0, 3);
  if (strong.length > 0) return new Set(strong.map((item) => item.id));
  return new Set(ranked.slice(0, Math.min(2, ranked.length)).map((item) => item.id));
}

function quickTradeRecap(trade: EpisodeTrade, index: number) {
  const r = trade.rMultiple == null ? "R not recorded" : `${trade.rMultiple.toFixed(2)}R`;
  const setup = trade.setup ? ` using ${trade.setup}` : "";
  return `Trade ${index + 1}: ${trade.instrument} ${trade.direction.toLowerCase()}${setup}, ${money(trade.netPnl)}, ${r}.`;
}

function deepDiveBlock(trade: EpisodeTrade, index: number) {
  const note = usableJournalNote(trade.notes);
  const facts = [
    `Trade ${index + 1} is ${trade.instrument} ${trade.direction.toLowerCase()}${trade.setup ? ` using ${trade.setup}` : ""}. It finished ${money(trade.netPnl)}${trade.rMultiple == null ? "" : ` for ${trade.rMultiple.toFixed(2)}R`}.`,
  ];
  if (trade.initialRisk != null && trade.initialRisk > 0) facts.push(`Recorded initial risk was $${trade.initialRisk.toFixed(2)}.`);
  if (note) facts.push(`My journal note says: ${note}`);
  return [
    `KEY TRADE ${index + 1}`,
    ...facts,
    "",
    "[TALKING POINT: Show the chart context, entry and exit.]",
    "[TALKING POINT: Explain the recorded setup, position size and price movement.]",
    ...(note ? ["[TALKING POINT: Compare the chart with the recorded trade note.]"] : []),
  ].join("\n");
}

function buildDeepDiveCopy(snapshot: EpisodeSnapshot, keyTrades: Set<string>) {
  const blocks = snapshot.episodeTrades.flatMap((trade, index) => {
    if (!keyTrades.has(trade.id)) return [];
    return [deepDiveBlock(trade, index)];
  });

  if (blocks.length === 0) {
    return "There is no trade with enough journal context to justify a separate deep dive in this episode.";
  }

  return [
    "These are the trades where I want to stop the chart and explain the parts the database cannot know for me. The prompts are producer cues, not lines to read; they are there to keep the explanation specific without inventing a motive after the fact.",
    ...blocks,
  ].join("\n\n");
}

function firstPersonEvidence(value: string) {
  const text = value.trim();
  return text
    .replace(/^You traded /i, "I traded ")
    .replace(/^Your /i, "My ")
    .replace(/giving you/gi, "giving me");
}

function buildHook(
  snapshot: EpisodeSnapshot,
  selected: CreatorStorySuggestion | null,
  storyAngle: string,
) {

  if (selected?.tone === "RESULT") {
    return `The headline result for this period was ${money(snapshot.netPnl)}, but the number by itself gives the wrong impression. One part of the period carried much more weight than the rest, so I want to look past the P&L and ask whether the process was actually repeatable.`;
  }
  if (selected?.tone === "PROCESS") {
    return `This period finished ${money(snapshot.netPnl)}, but I do not want to judge the whole period from one number. I want to separate what happened from how I traded it, because that is the only way this review is useful for the next session.`;
  }
  return `This period finished ${money(snapshot.netPnl)}, and one pattern kept showing up when I reviewed the trades. The angle I want to test in this episode is: ${storyAngle}. I want to see whether the data really supports that lesson.`;
}

function buildPrimaryStory(
  snapshot: EpisodeSnapshot,
  selected: CreatorStorySuggestion | null,
  storyEvidence: string[],
  keyTrades: Set<string>,
) {
  const evidence = storyEvidence.map(firstPersonEvidence);
  const keyIndexes = snapshot.episodeTrades
    .map((trade, index) => keyTrades.has(trade.id) ? index + 1 : null)
    .filter((value): value is number => value != null);
  const keyReference = keyIndexes.length > 0
    ? `The clearest examples are ${keyIndexes.length === 1 ? `Trade ${keyIndexes[0]}` : `Trades ${keyIndexes.join(", ")}`}, so I want to go back into those charts in more detail.`
    : "The journal evidence is what needs to carry this section, not a general opinion about trading.";



  if (selected?.tone === "RESULT") {
    return [
      `The result was ${money(snapshot.netPnl)}, but I need to separate the headline number from the quality of the whole period.`,
      ...evidence,
      keyReference,
      "The deep dives should show whether the strongest result came from something I can repeat or whether it simply made the rest of the period look better than it really was.",
    ].join("\n\n");
  }

  if (selected?.tone === "PROCESS") {
    return [
      `This section is about process rather than trying to turn ${money(snapshot.netPnl)} into a bigger story than it is.`,
      ...evidence,
      keyReference,
      "I want the charts to show which decisions were repeatable and how the entries and exits differed.",
    ].join("\n\n");
  }

  return [
    ...evidence,
    keyReference,
    "I want to use repeated examples, not one isolated trade, to decide whether this is actually a pattern worth changing.",
  ].join("\n\n");
}

function lessonCopy(tone: CreatorStorySuggestion["tone"] | null) {

  if (tone === "RESULT") {
    return "The takeaway is that final P&L and execution quality are not the same thing. I want to know which parts of the result came from repeatable decisions and which parts came from one exceptional trade, because only the repeatable part deserves to influence the next plan.";
  }
  if (tone === "PROCESS") {
    return "The takeaway is to keep outcome and process separate. A green period does not prove every decision was good, and a red period does not prove every decision was wrong. The useful part of this review is identifying what I can repeat and what I can measure again next time.";
  }
  return "The takeaway is to look for repetition instead of reacting to one isolated trade. If the same setup, decision or mistake keeps appearing, that gives me something concrete to review again in the next sample.";
}

function nextStepCopy(tone: CreatorStorySuggestion["tone"] | null) {

  if (tone === "RESULT") {
    return "For the next period I want to track how much of the result comes from repeatable execution versus one exceptional trade. That gives me something concrete to compare without letting one winner or loser define the whole review.";
  }
  if (tone === "PROCESS") {
    return "For the next period I want to compare the same instruments, setups and trading results again before changing anything. One period is information, not proof, so the next step is another clean sample with the same measurements.";
  }
  return "For the next period I want to keep tracking the same setup and execution details so I can compare another sample instead of changing the plan because of one result.";
}

function renderSection(item: CreatorScriptSection) {
  const minutes = item.durationMinutes.toFixed(item.durationMinutes % 1 === 0 ? 0 : 1);
  return `[${item.label} · ~${minutes} MIN · ${item.visualCue}]\n${item.content}`;
}

export function buildCreatorScriptDraft(
  episode: CreatorEpisodeApiModel,
  snapshot: EpisodeSnapshot,
  suggestions: CreatorStorySuggestion[],
): CreatorScriptDraft {
  const primary = suggestions.find((item) => item.role === "PRIMARY") ?? suggestions[0] ?? null;
  const selected = suggestions.find((item) => item.title === episode.storyAngle) ?? primary;
  const storyAngle = episode.storyAngle?.trim() || primary?.title || "What this period taught me about my trading";
  const storyEvidence = selected?.keyMoments ?? primary?.keyMoments ?? [];
  const supporting = suggestions
    .filter((item) => item.id !== selected?.id && item.role === "THREAD")
    .slice(0, 2);
  const preferredTradeIds = episode.featuredTradeIds.length > 0
    ? episode.featuredTradeIds
    : selected?.featuredTradeIds ?? [];
  const tone = selected?.tone ?? primary?.tone ?? null;
  const keyTrades = selectKeyTradeIds(snapshot, preferredTradeIds);

  const challengeContext = snapshot.challenge
    ? `For this review I am looking at my ${snapshot.challenge.propFirm} ${snapshot.challenge.name} account. This period is scoped to that account.`
    : "For this review I am looking at all of my closed trading activity in the selected period rather than one specific account.";

  const overviewParts = [
    `There were ${snapshot.tradeCount} closed ${snapshot.tradeCount === 1 ? "trade" : "trades"}: ${snapshot.wins} wins, ${snapshot.losses} losses and ${snapshot.breakeven} breakeven.`,
    `Net P&L was ${money(snapshot.netPnl)} and the win rate was ${percent(snapshot.winRate)}${snapshot.averageR == null ? "" : `. Average result was ${snapshot.averageR.toFixed(2)}R across trades with recorded risk`}.`,
    snapshot.topSetup ? `${snapshot.topSetup} was the setup I used most often.` : "There was no single setup label that dominated the period.",
  ];

  const tradeCopy = snapshot.episodeTrades.length > 0
    ? [
        "I am keeping every closed trade in order, but this first pass is only the recap. The deeper explanation comes after the pattern is clear.",
        ...snapshot.episodeTrades.map(quickTradeRecap),
        `Out of ${snapshot.tradeCount} trades, ${keyTrades.size} ${keyTrades.size === 1 ? "trade has" : "trades have"} enough journal context to justify a deeper pause.`,
      ].join("\n\n")
    : "There were no closed trades in this period, so there is no trade sequence to force into the episode. The focus should stay on preparation, restraint and what I am waiting to see before trading again.";

  const threadCopy = supporting.length > 0
    ? supporting.map((item) => {
        const why = item.why.replace(/^You traded /i, "I traded ");
        return `${item.title}. ${why} I want to keep this as supporting context rather than let it compete with the main story.`;
      }).join("\n\n")
    : "";

  const sections: CreatorScriptSection[] = [
    section("hook", "HOOK", "Open on the real tension", "CAMERA", buildHook(snapshot, selected, storyAngle)),
    section(
      "context",
      "CONTEXT",
      "Set the episode in the FFZ journey",
      "CAMERA",
      `This is part of my Futures From Zero journey, and I am documenting the process while I am still learning it. I am not trying to make the period look cleaner than it was; I want the journal, the charts and the actual decisions to do the talking. ${challengeContext}`,
    ),
    section("overview", "PERIOD OVERVIEW", "Give the numbers once", "SCOREBOARD", overviewParts.join(" ")),
    section("trades", "TRADE BREAKDOWN", "Recap every closed trade in chronological order", "DEEPCHARTS", tradeCopy),
    section("story", "PRIMARY STORY", storyAngle, "JOURNAL", buildPrimaryStory(snapshot, selected, storyEvidence, keyTrades)),
  ];

  if (keyTrades.size > 0) {
    sections.push(section(
      "deep-dives",
      "KEY TRADE DEEP DIVES",
      "Use facts first, then answer only what you can know from memory and chart review",
      "DEEPCHARTS",
      buildDeepDiveCopy(snapshot, keyTrades),
    ));
  }

  if (supporting.length > 0) {
    sections.push(section(
      "threads",
      "OTHER THREADS",
      "Use supporting patterns without losing the main story",
      "DEEPCHARTS",
      threadCopy,
    ));
  }

  sections.push(
    section("lesson", "LESSON", "Say what changes because of the review", "CAMERA", lessonCopy(tone)),
    section("next-step", "NEXT STEP", "Describe the next measurable comparison", "JOURNAL", nextStepCopy(tone)),
    section(
      "outro",
      "OUTRO",
      "Close the loop without repeating the hook",
      "CAMERA",
      "In the next review I want to compare the results, setups and chart examples with this period. I will keep showing the wins and losses as they happen, because that is the point of documenting this from zero.",
    ),
  );

  const totalMinutes = Math.round(sections.reduce((sum, item) => sum + item.durationMinutes, 0) * 10) / 10;
  const text = sections.map(renderSection).join("\n\n");
  return { sections, totalMinutes, text };
}
