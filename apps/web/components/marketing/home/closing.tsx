import { MkButton } from "../mk-button";
import { ChapterMark, StageChapter, stageBody } from "./chapter";

/** The final scene: the camera rises over the re-plated food, ring closed. Seen from above, it is the logo. */
export function Closing() {
  return (
    <StageChapter index={5} range="enter" label="Get started" className="min-h-[100svh]">
      <div className="mx-auto flex min-h-[100svh] max-w-7xl items-end px-5 pb-[10svh] sm:px-8 lg:items-center lg:pb-0">
        <div className="reveal max-w-[36rem]">
          <ChapterMark>Close the loop</ChapterMark>
          <h2 className="font-display text-display-lg mt-5 text-balance text-porcelain">
            Cook less. Give away the rest. <em className="text-lime">See what changed.</em>
          </h2>
          <p className={stageBody}>
            Sign up in a few minutes. An administrator checks every organization before it can give or receive food.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <MkButton href="/signup" size="lg" arrow>
              Create your organization
            </MkButton>
            <MkButton href="/login" size="lg" variant="line-light">
              Log in
            </MkButton>
          </div>
        </div>
      </div>
    </StageChapter>
  );
}
