import { Beat, ChapterMark, StageChapter, stageBody, stageH2, stageH3 } from "./chapter";
import { HandoverDemo } from "./handover-demo";

export function Handover() {
  return (
    <StageChapter index={4} id="handover" label="Redistribution and dual confirmation">
      <Beat>
        <ChapterMark n="03">Handover · Both sides confirm</ChapterMark>
        <h2 className={stageH2}>
          One group gets it. Both sides confirm. <em className="text-lime">Counted once.</em>
        </h2>
        <p className={stageBody}>
          Kitchens send offers, and groups can ask for food too. If two groups say yes at the same moment, only one gets it. If a group
          takes only part, the rest is posted again. Then a pickup time is set before the deadline.
        </p>
      </Beat>
      <Beat tall>
        <h3 className={stageH3}>Nothing counts until both sides confirm.</h3>
        <p className={stageBody}>
          The kitchen confirms how much it handed over, and the group confirms how much it received. Only then is the donation complete,
          and the smaller of the two numbers is counted, just once.
        </p>
        <HandoverDemo />
      </Beat>
    </StageChapter>
  );
}
