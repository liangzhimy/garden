// Centralized tunable gameplay balance parameters for 《花屿手记 · Flora Atelier》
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

  /** Field cross-breeding & genetic mutation probabilities */
  genetics: {
    baseFieldMutationChance: 0.25,
    butterflyDayBonus: 0.20,
    catalystBonus: 0.35,
    maxMutationChance: 0.92,
    firstDiscoveryPetals: 15,
    firstDiscoveryExp: 45,
  },

  /** Seasonal ecology tuning (gentle, never kills flowers) */
  seasons: {
    inSeasonGrowthMult: 1.25,
    inSeasonCareBonus: 10,
    offSeasonOutdoorMult: 0.82,
    offSeasonGlasshouseSellMult: 1.35,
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
