import { MkButton } from "../mk-button";
import { StageChapter } from "./chapter";

const rise = (i: number) => ({ "--i": i }) as React.CSSProperties;

export function Hero() {
  return (
    <StageChapter index={0} label="Introduction" className="min-h-[100svh]">
      <div className="mx-auto flex min-h-[100svh] max-w-7xl flex-col justify-end px-5 pb-[7svh] pt-28 sm:px-8 lg:justify-center lg:pb-10 lg:pt-24">
        <div className="max-w-[41rem]">
          <p className="mk-eyebrow mk-rise text-lime" style={rise(0)}>
            Food waste prevention &amp; sharing
          </p>
          <h1 className="font-display text-display-xl mt-5 text-porcelain sm:mt-7">
            <span className="mk-rise block" style={rise(1)}>
              Waste <em className="text-lime">less.</em>
            </span>
            <span className="mk-rise block" style={rise(2)}>
              Rescue <em className="text-lime">more.</em>
            </span>
            <span className="mk-rise block" style={rise(3)}>
              Measure
            </span>
            <span className="mk-rise block" style={rise(4)}>
              <em className="text-lime">everything.</em>
            </span>
          </h1>
          <p
            className="mk-rise mt-6 max-w-xl text-base leading-relaxed text-porcelain/75 sm:mt-8 sm:text-lg lg:max-w-[30rem] xl:max-w-xl"
            style={rise(5)}
          >
            REPLATE AI suggests how much to cook. It helps you give what&apos;s left to shelters, food banks and community kitchens that can
            use it. And food only counts as rescued once both sides confirm the handover.
          </p>
          <div className="mk-rise mt-7 flex flex-col gap-3 sm:mt-9 sm:flex-row" style={rise(6)}>
            <MkButton href="/signup" size="lg" arrow>
              Start reducing waste
            </MkButton>
            <MkButton href="#story" size="lg" variant="line-light">
              See how it works
            </MkButton>
          </div>
          <p className="mk-fade mk-eyebrow mt-8 hidden text-porcelain/45 sm:block" style={rise(8)}>
            For canteens · dining halls · hostels · bakeries · caterers · restaurants
          </p>
        </div>
      </div>
      <div aria-hidden className="mk-fade absolute bottom-6 right-8 hidden items-center gap-3 text-porcelain/45 lg:flex" style={rise(10)}>
        <span className="mk-eyebrow">Scroll to follow the food</span>
        <span className="relative block h-10 w-px overflow-hidden bg-porcelain/15">
          <span className="mk-scroll-cue absolute inset-x-0 top-0 h-4 bg-lime" />
        </span>
      </div>
    </StageChapter>
  );
}
