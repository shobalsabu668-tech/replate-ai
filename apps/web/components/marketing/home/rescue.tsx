import { Fragment } from "react";
import { DEFAULT_MATCH_WEIGHTS, WEIGHT_KEYS } from "@/lib/domain/matching/weights";
import { SCORE_PARTS } from "../score-parts";
import { Beat, ChapterMark, StageChapter, stageBody, stageH2, stageH3 } from "./chapter";
import { MatchExplainer } from "./match-explainer";
import { SCENARIO_RANKED } from "./match-scenario";

const RULES = [
  "Approved organization",
  "Takes this kind of food",
  "Diet needs",
  "Allergens to avoid",
  "Fridge, freezer or hot storage",
  "Room left today",
  "Can collect before the deadline",
  "Close enough to collect",
];

export function Rescue() {
  const ruledOut = SCENARIO_RANKED.filter((r) => !r.eligible);
  return (
    <StageChapter index={3} id="rescue" label="Classify AI and Match AI">
      <Beat>
        <ChapterMark n="02">Classify AI + Match AI · Share what&apos;s left</ChapterMark>
        <h2 className={stageH2}>
          What&apos;s left goes only where it can be <em className="text-lime">used.</em>
        </h2>
        <p className={stageBody}>
          Post your leftover food in a minute. Classify AI reads your description (or a photo, when that feature is on) and suggests the
          type of food, how to store it and <em>possible</em> allergens. You can change every suggestion, nothing is filled in without
          you, and it never decides whether food is safe.
        </p>
      </Beat>
      <Beat>
        <h3 className={stageH3}>First, who can take it. Then, who fits best.</h3>
        <p className={stageBody}>
          Before anything is scored, groups that can&apos;t safely take the food are ruled out, and you see why. Being close, or having
          lots of room, never outweighs a must-have rule.
        </p>
        <ul className="mt-6 flex flex-wrap gap-2" aria-label="Must-have rules">
          {RULES.map((rule) => (
            <li key={rule} className="rounded-full border border-porcelain/15 px-3 py-1 text-xs text-porcelain/70">
              {rule}
            </li>
          ))}
        </ul>
        <div className="mt-7 border-t border-porcelain/15 pt-5">
          <p className="mk-eyebrow text-porcelain/50">In the 3D scene · ruled out, not scored</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {ruledOut.map((r) => (
              <li key={r.recipientId} className="flex flex-wrap gap-x-2">
                <span className="text-porcelain">{r.recipient.name}</span>
                <span className="text-clay">{r.ineligibilityReasons.join("; ")}</span>
              </li>
            ))}
          </ul>
        </div>
      </Beat>
      <Beat tall>
        <h3 className={stageH3}>Then each one gets a score, with reasons.</h3>
        <p className="mt-5 font-mono text-sm leading-relaxed text-lime sm:text-[0.95rem]">
          Score ={" "}
          {WEIGHT_KEYS.map((k, i) => (
            // Each part stays on one line; the line can break at the plus signs between them.
            <Fragment key={k}>
              <span className="whitespace-nowrap">
                {Math.round(DEFAULT_MATCH_WEIGHTS[k] * 100)}% {SCORE_PARTS[k].name.toLowerCase()}
              </span>
              {i < WEIGHT_KEYS.length - 1 ? " + " : ""}
            </Fragment>
          ))}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-porcelain/60">
          Each part is scored from 0 to 1 and comes with a plain reason. Admins can change how much each part counts, and every change is
          logged.
        </p>
        <MatchExplainer />
      </Beat>
    </StageChapter>
  );
}
