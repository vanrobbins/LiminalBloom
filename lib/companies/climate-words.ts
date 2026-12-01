// The words for climates on screen (0.7.4 spec 5.3, 12.5). Client-safe: no database, no SQL.

export type ClimateWord = "hot" | "cold" | "temperate";

export const CLIMATE_CHOICES: readonly ClimateWord[] = ["hot", "cold", "temperate"];

export const CLIMATE_LABEL: Record<ClimateWord, string> = { hot: "Hot", cold: "Cold", temperate: "Temperate" };

/** "Cold", or "None" for a store or region with no climate. */
export const climateLabel = (climate: string | null): string => (climate && climate in CLIMATE_LABEL ? CLIMATE_LABEL[climate as ClimateWord] : "None");
