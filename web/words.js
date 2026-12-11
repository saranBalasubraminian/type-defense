/* Type Defense word lists (written for this game) and word picking.
   Tier by length: 1 = 3-4 letters, 2 = 5-6, 3 = 7-9, 4 = 10+ (bosses). */
(function (root) {
  'use strict';

  const RAW = `
ant arc axe bat bay bee bit bolt bot box bug cab cap cog cup dam dart dig dot dust ear echo elf emu fan fig fin
fizz flag fog fox fuel fuse gap gas gel gem glow goo gum hex hit hop hub ice ink ion jab jam jet jog joy key kit
lab lag lap lava leaf lid lime log loop map max mint mix mob mod moon mud nap neon net nib node nut oak oil orb owl
pad pal pen pin pip pod pop puck quiz rad ram ray rim rock rope ruby rune rust sap saw sky sled slot sock spy sub
sum tab tag tap tar tin toad top toy tube twig urn van vat vex vine volt wax web wig wing wisp yak yam yap yell
yolk zap zen zest zinc zip zone zoom
acorn agent alarm alien amber angle anvil apron arcade arrow atlas badge baker basil beacon blade blast blaze
blink block bloom bonus boost brave bread brick bridge buggy cable cactus camel candle canyon carrot castle charge
cheese cherry cipher circus cloud cobalt comet copper coral crane crater crowd cursor dagger dragon drift drone
eagle ember engine falcon fiber flame flash flint forest fossil frost galaxy garden gecko ghost giant glider globe
goblin gravel hammer harbor hatch hazard helmet honey hunter icicle igloo island jacket jelly jungle kettle knight
ladder laser lemon lever lizard magnet mango marble meteor mirror mortar nectar needle ninja nugget oasis ocean
orbit otter oxygen paddle panda parrot pebble pepper pilot pixel planet plasma pocket portal prism pulse puzzle
quartz quest rabbit radar raven rescue ribbon riddle robot rocket saddle salmon scroll shadow shield signal silver
sketch socket spark sphinx spider spiral sprite stone storm sugar sunny tablet target temple ticket tiger timber
tomato torch tower trophy tunnel turbo turtle valley vector velvet violin vortex wagon walrus wander whale wizard
yogurt zebra zipper
academy acrobat airship amplify asteroid backpack balloon battery blizzard buffalo cabinet capsule caravan cascade
champion chimney circuit compass console crystal cyclone diamond dinosaur dolphin elephant eruption explorer
firework flamingo fortress galactic gateway glacier gorilla granite gravity guardian hamster harmony headlight
hedgehog horizon iceberg infinity journey joystick kangaroo keyboard labyrinth lantern mammoth marathon mechanic
midnight monsoon mosquito mountain mushroom octopus outpost overload panther paradox pelican penguin pinball
platform pumpkin pyramid quantum raccoon rainbow reactor sandstorm satellite scorpion sentinel skeleton snowball
spaceship squirrel stardust starship sunflower teleport thunder tornado treasure triangle trombone umbrella
unicorn vampire volcano waterfall whirlwind wildfire
adventurer afterburner astronomer battleground blacksmith checkpoint constellation earthquake electricity
firefighter grasshopper hummingbird kaleidoscope lighthouse microphone motherboard nightingale observatory
overclocked powerhouse quarterback rattlesnake skyscraper spacecraft thunderbolt thunderstorm transformer
underground watermelon
`;

  const ALL = [...new Set(RAW.split(/\s+/).filter(Boolean))];
  const tierOf = (w) => (w.length <= 4 ? 1 : w.length <= 6 ? 2 : w.length <= 9 ? 3 : 4);
  const TIERS = { 1: [], 2: [], 3: [], 4: [] };
  for (const w of ALL) TIERS[tierOf(w)].push(w);

  /* Pick a word of the given tier. Prefers words whose first letter is not in `blocked`
     (the next letters of enemies already on screen, so a keypress is never ambiguous)
     and that were not used recently. Falls back step by step if the list runs dry. */
  function pickWord(rng, tier, blocked, recent) {
    const list = TIERS[tier] || TIERS[1];
    const tries = [
      (w) => !blocked.has(w[0]) && !recent.has(w),
      (w) => !blocked.has(w[0]),
      // Other tiers with a free first letter beat an ambiguous word.
      null,
      () => true,
    ];
    for (const ok of tries) {
      if (ok === null) {
        for (const t of [tier - 1, tier + 1, tier - 2, tier + 2]) {
          const alt = (TIERS[t] || []).filter((w) => !blocked.has(w[0]));
          if (alt.length) return alt[Math.floor(rng() * alt.length)];
        }
        continue;
      }
      const pool = list.filter(ok);
      if (pool.length) return pool[Math.floor(rng() * pool.length)];
    }
    return list[0];
  }

  const api = { ALL, TIERS, tierOf, pickWord };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Words = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
