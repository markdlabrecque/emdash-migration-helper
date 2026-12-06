export interface CachedNormalizedDates {
    date?: unknown;
    modified?: unknown;
}
export interface NativeNormalizedDates {
    date?: Date;
    modified?: Date;
}
export declare function restoreCachedNormalizedDates(input: CachedNormalizedDates): NativeNormalizedDates;
export declare function assertNativeNormalizedDates(input: CachedNormalizedDates): void;
