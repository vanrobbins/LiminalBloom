// Caps for one weekly stock log file (spec §4.1 step 2).

export const MAX_FILE_MB = 2;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
export const MAX_DATA_ROWS = 5000;
/** The largest on hand or sold number a line may carry (db check, spec §3.3b). */
export const MAX_QUANTITY = 99999;
