<!-- A league's standings in full: the playoff picture, where the league has
     one, then every division. Shown in SportsDialog. -->
<script>
  import { hasPlayoffPicture } from "../lib/playoffs.js";
  import PlayoffPicture from "../standings/PlayoffPicture.svelte";
  import StandingsTables from "../standings/StandingsTables.svelte";
  import DetailSection from "./DetailSection.svelte";

  let { standings, header } = $props();
</script>

{@render header(`${standings.league} standings`)}

{#if hasPlayoffPicture(standings.league)}
  <DetailSection title="Playoff picture">
    <PlayoffPicture league={standings.league} divisions={standings.divisions} />
  </DetailSection>
{/if}
<DetailSection title="Divisions">
  <StandingsTables league={standings.league} divisions={standings.divisions} />
</DetailSection>
