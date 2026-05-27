/**
 * Math utilities for Health Analytics
 * - Smoothing (period averaging)
 * - Linear regression (trend slope)
 * - Outlier detection (2-SD filter)
 * - Coefficient of variation (volatility)
 */

export interface DataPoint {
    timestamp: number; // ms epoch
    value: number;
}

/**
 * Calculate trend slope using Linear Regression (least squares).
 * Returns slope per DAY (i.e., how much the value changes per day on average).
 */
export function calculateTrendSlope(points: DataPoint[]): number {
    if (points.length < 2) return 0;

    const n = points.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;

    // Use day-since-first as X to make slope = "change per day"
    const startTs = points[0].timestamp;

    for (const p of points) {
        const x = (p.timestamp - startTs) / (1000 * 60 * 60 * 24); // days
        const y = p.value;
        sumX += x;
        sumY += y;
        sumXY += x * y;
        sumXX += x * x;
    }

    const denom = n * sumXX - sumX * sumX;
    if (denom === 0) return 0;
    return (n * sumXY - sumX * sumY) / denom;
}

/**
 * Filter outliers (values > 2 SD from mean).
 * Returns filtered values; if filtering removes all, returns original mean array.
 */
export function filterOutliers(values: number[]): number[] {
    if (values.length < 4) return values;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
    const sd = Math.sqrt(variance);
    if (sd === 0) return values;
    const filtered = values.filter(v => Math.abs(v - mean) <= 2 * sd);
    return filtered.length > 0 ? filtered : values;
}

/**
 * Get smoothed (outlier-removed mean) value.
 */
export function getSmoothedValue(values: number[]): number {
    if (values.length === 0) return 0;
    if (values.length <= 3) {
        return values.reduce((a, b) => a + b, 0) / values.length;
    }
    const filtered = filterOutliers(values);
    return filtered.reduce((a, b) => a + b, 0) / filtered.length;
}

/**
 * Detect volatility — true if coefficient of variation > 0.15 (15%).
 * Helps the AI know whether the trend is reliable.
 */
export function isVolatile(values: number[]): boolean {
    if (values.length < 3) return false;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    if (mean === 0) return false;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    const cv = Math.abs(sd / mean);
    return cv > 0.15;
}

/**
 * Compute Baseline + Latest using period averaging:
 *  - Use first ceil(30% of count) records (clamped 1-3) as Baseline group
 *  - Use last ceil(30% of count) records (clamped 1-3) as Latest group
 *  - Apply outlier filtering on each group
 */
export interface SmoothedComparison {
    baseline: number;
    latest: number;
    baselineCount: number;
    latestCount: number;
    weeklySlope: number; // value per week
    dailySlope: number;  // value per day
    volatile: boolean;
    method: 'single' | 'pair' | 'smoothed';
}

export function computeSmoothedComparison(sortedPoints: DataPoint[]): SmoothedComparison {
    const count = sortedPoints.length;
    if (count === 0) {
        return { baseline: 0, latest: 0, baselineCount: 0, latestCount: 0, weeklySlope: 0, dailySlope: 0, volatile: false, method: 'single' };
    }
    if (count === 1) {
        const v = sortedPoints[0].value;
        return { baseline: v, latest: v, baselineCount: 1, latestCount: 1, weeklySlope: 0, dailySlope: 0, volatile: false, method: 'single' };
    }
    if (count === 2) {
        return {
            baseline: sortedPoints[0].value,
            latest: sortedPoints[1].value,
            baselineCount: 1,
            latestCount: 1,
            weeklySlope: 0,
            dailySlope: 0,
            volatile: false,
            method: 'pair',
        };
    }

    // count >= 3: use smoothing
    const groupSize = Math.max(1, Math.min(3, Math.ceil(count * 0.3)));
    const firstGroup = sortedPoints.slice(0, groupSize).map(p => p.value);
    const lastGroup = sortedPoints.slice(-groupSize).map(p => p.value);

    const baseline = getSmoothedValue(firstGroup);
    const latest = getSmoothedValue(lastGroup);

    const dailySlope = calculateTrendSlope(sortedPoints);
    const weeklySlope = dailySlope * 7;

    const allValues = sortedPoints.map(p => p.value);
    const volatile = isVolatile(allValues);

    return {
        baseline,
        latest,
        baselineCount: firstGroup.length,
        latestCount: lastGroup.length,
        weeklySlope,
        dailySlope,
        volatile,
        method: 'smoothed',
    };
}
