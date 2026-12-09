import {
  FinalCTASection,
  HeroSection,
  LocalSection,
  LocationTeaserSection,
  OccasionTeaserSection,
  ReviewTeaserSection,
  SignatureStorySection,
  SpaceTeaserSection,
  TourSection,
} from "@/components/sections/HomeSections";
import { SideSectionNav } from "@/components/ui/SideSectionNav";
import { HOME_SECTION_NAV } from "@/lib/section-nav";

export default function HomePage() {
  return (
    <>
      <SideSectionNav items={HOME_SECTION_NAV} />
      <HeroSection />
      <SignatureStorySection />
      <SpaceTeaserSection />
      <OccasionTeaserSection />
      <LocalSection />
      <TourSection />
      <ReviewTeaserSection />
      <LocationTeaserSection />
      <FinalCTASection />
    </>
  );
}
