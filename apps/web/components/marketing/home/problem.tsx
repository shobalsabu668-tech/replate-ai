import { Beat, ChapterMark, StageChapter, stageBody, stageH2, stageH3 } from "./chapter";

export function Problem() {
  return (
    <StageChapter index={1} id="story" label="The problem">
      <Beat>
        <ChapterMark tone="saffron">The problem</ChapterMark>
        <h2 className={stageH2}>
          Food is wasted <em className="text-saffron">twice.</em>
        </h2>
        <p className={stageBody}>
          <strong className="font-medium text-porcelain">Once when too much is cooked.</strong> Kitchens cook by habit, plus extra just
          in case, because running out feels worse than throwing food away.
        </p>
      </Beat>
      <Beat>
        <h3 className={stageH3}>And again when the extra food can&apos;t find a home.</h3>
        <p className={stageBody}>
          Good food gets thrown away because finding someone who can take <em>this</em> food, in <em>this</em> amount, before{" "}
          <em>this</em> deadline is slow work, done by hand. Meanwhile, shelters get offers they can&apos;t use: the wrong kind of food,
          no fridge to keep it in, outside their pickup hours, or more than they can store.
        </p>
        <p className="mt-6 border-l border-porcelain/20 pl-4 text-porcelain/60">
          Later, the waste and donation numbers are guessed or counted twice, so nobody can tell if anything worked.
        </p>
      </Beat>
    </StageChapter>
  );
}
