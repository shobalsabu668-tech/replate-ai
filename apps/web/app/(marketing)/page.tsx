import { Audiences } from "@/components/marketing/home/audiences";
import { Closing } from "@/components/marketing/home/closing";
import { Handover } from "@/components/marketing/home/handover";
import { Hero } from "@/components/marketing/home/hero";
import { Honesty } from "@/components/marketing/home/honesty";
import { InsideProduct } from "@/components/marketing/home/inside-product";
import { Ledger } from "@/components/marketing/home/ledger";
import { PlatformExtras } from "@/components/marketing/home/platform-extras";
import { Predict } from "@/components/marketing/home/predict";
import { Problem } from "@/components/marketing/home/problem";
import { Rescue } from "@/components/marketing/home/rescue";
import { HomeStage } from "@/components/marketing/stage/home-stage";
import { ScrollTimeline } from "@/components/marketing/stage/scroll-timeline";
import { StagePoster } from "@/components/marketing/stage/stage-poster";

/**
 * "Grain by Grain": one plate of food followed through REPLATE AI's loop,
 * from forecast to rescue to verified handover. The 3D stage is decoration
 * layered behind ordinary, readable sections; everything it shows is also said
 * in the text. See docs/WEBSITE_EXPERIENCE.md.
 */
export default function HomePage() {
  return (
    <>
      <HomeStage poster={<StagePoster />} />
      <ScrollTimeline />
      <div className="relative z-10">
        <Hero />
        <Problem />
        <Predict />
        <Rescue />
        <Handover />
        {/* Paper chapters: opaque, so the stage pauses while they fill the screen. */}
        <div data-stage-cover className="relative">
          <Ledger />
          <InsideProduct />
          <PlatformExtras />
          <Audiences />
          <Honesty />
        </div>
        <Closing />
      </div>
    </>
  );
}
