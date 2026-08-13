/**
 * One client-side reader for the live configuration.
 *
 * Every cost calculator and public price uses this hook, so an administrator
 * change reaches the whole application without a deployment. The shipped
 * defaults are used as placeholder data only, so a page never renders empty and
 * never renders a number the server would not charge for long.
 */
import { useQuery } from "@tanstack/react-query";
import { getPublicConfiguration } from "@/lib/config.functions";
import {
  DEFAULT_GENERATION_PRICING,
  type GenerationPricing,
} from "@/lib/generation-pricing";

export function publicConfigQueryOptions() {
  return {
    queryKey: ["public-configuration"],
    queryFn: () => getPublicConfiguration(),
    staleTime: 30_000,
    refetchOnMount: true as const,
  };
}

export function usePublicConfig() {
  const query = useQuery(publicConfigQueryOptions());
  const generation: GenerationPricing = query.data?.generation ?? DEFAULT_GENERATION_PRICING;
  return {
    ...query,
    generation,
    /** Live video-generation rates by quality tier. */
    videoRates: generation.video.rates,
    videoMaxSeconds: generation.video.maxSeconds,
    /** Live video-editing rates by output quality. */
    videoEditRates: generation.videoEdit.rates,
    videoEditMaxSeconds: generation.videoEdit.maxSeconds,
    /** Live cartoon rate (credits per generated second). */
    animationRate: generation.animation.creditsPerSecond,
    imageRates: generation.image,
    musicRates: generation.music,
    cameraRates: generation.camera,
  };
}
