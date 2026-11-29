// Centralized tunable gameplay balance parameters for 《花屿手记 · Flora Atelier》 V2.0
// Structured per Sakurai #11 (externalized parameters for rapid tuning)

export const BALANCE = {
  /** 1 game day at 1x speed (seconds) */
  dayDurationSec: 180,
  /** Maximum offline catch-up window (seconds, 2 hours) */
  maxOfflineSec: 7200,
  /** Minimum offline absence to trigger the Morning Report modal (seconds, 5 min) */
  morningReportThresholdSec: 300,

  /** Automation 3x3 facility intervals & magnitudes */
  automation: {
    sprinklerRatePerSec: 2.2,
    sprinklerTargetMoisture: 84,
    composterRatePerSec: 0.45,
    composterMaxFertility: 94,
    beehiveHoneyIntervalSec: 45,
    beehiveHoneyCoins: 18,
    beehiveMutationBonus: 0.22,
    lanternMinSunlight: 78,
    lanternMutationBonus: 0.12,
    trellisYieldMultiplier: 2,
    stoneBedFertilityCostMult: 0.5,
    stoneBedCareBonus: 15,
  },

  /** Mendelian field cross-breeding & genetic mutation probabilities */
  genetics: {
    baseFieldMutationChance: 0.25,
    partnerMutationBonus: 0.14,
    butterflyDayBonus: 0.20,
    catalystBonus: 0.35,
    maxMutationChance: 0.94,
    firstDiscoveryPetals: 15,
    firstDiscoveryExp: 45,
    dominantParentBias: 4.6,
    phColorBias: 4.2,
    microclimateTraitBias: 5.0,
  },

  /** Seasonal ecology & crop rotation balance (gentle, never kills flowers; Sakurai #245) */
  seasons: {
    inSeasonGrowthMult: 1.28,
    inSeasonCareBonus: 10,
    offSeasonOutdoorMult: 0.78,
    offSeasonGlasshouseSellMult: 1.35,
    rotationGrowthBonus: 1.14,
    rotationCareBonus: 8,
    monocultureThreshold: 3,
    monocultureGrowthMult: 0.76,
    monocultureExtraFertCost: 5,
  },

  /** Spiral Hand-Tied Bouquet & Haute Couture appraisal parameters */
  bouquet: {
    baseCraftMultiplier: 1.48,
    spiralTriadBonusScore: 10,
    spiralTriadValMult: 1.12,
    spiralPairBonusScore: 4,
    ittenAnalogousScore: 9,
    ittenComplementaryScore: 11,
    ittenTriadicScore: 12,
    ittenLunarBridgeScore: 10,
    maxHarmonyScore: 125,
    coutureTraitCoinBonusPerPt: 0.018,
    coutureMutantPetalBonus: 4,
    showMutantScorePerPt: 1.2,
  },

  /** Sakurai #003 / #047 Frame-table Micro Hit-Stop & Feel parameters (ms) */
  feel: {
    hitStopTillMs: 36,
    hitStopPruneMs: 36,
    hitStopHarvestNormalMs: 35,
    hitStopHarvestRareMs: 48,
    swipeHitStopScale: 0.45,
    springOmega: 26,
    springZeta: 0.42,
    edgeAutoPanMarginPx: 48,
    edgeAutoPanMaxPxPerSec: 320,
    edgeAutoPanDamping: 10,
    maxAudioVoices: 12,
  },

  /** Cozy non-destructive manor micro-events */
  microEvents: {
    spawnIntervalSec: 115,
    durationSec: 65,
    dewVisitorPetals: 6,
    petalBreezeCoins: 48,
    petalBreezePetals: 8,
    cartRushMult: 2.25,
    cartRushPetals: 10,
    cartGiftCoins: 38,
  },

  /** Tool tier upgrades & Petal shop prices */
  petalShop: {
    composterBlueprintPetals: 18,
    sprinklerBlueprintPetals: 28,
    beehiveBlueprintPetals: 34,
    catalystPackPetals: 12,
    catalystPackQty: 3,
    toolTier2Coins: 260,
    toolTier2Petals: 16,
    toolTier3Coins: 560,
    toolTier3Petals: 32,
    gardenerPetals: 45,
    gardenerCoins: 420,
  },
} as const;
