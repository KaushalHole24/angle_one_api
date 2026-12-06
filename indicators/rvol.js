const {
    formatAPIDate
} = require('../src/intradayDataService');


const RVOL_THRESHOLD = 1.5;

const REQUIRED_HISTORICAL_SESSIONS = 20;

const MIN_VALID_SESSIONS = 15;

const INTERVAL_MS = 5 * 60 * 1000;

const MARKET_START = "09:15";

function getCandleTime(timestamp) {

    const parsedTimestamp =
        typeof timestamp === "number"

            ? timestamp

            : Date.parse(timestamp);

    if (!Number.isFinite(parsedTimestamp)) {

        throw new Error(
            `Invalid candle timestamp: ${timestamp}`
        );
    }

    return formatAPIDate(
        parsedTimestamp
    ).slice(11);
}

function getLatestCandleTime(candles) {

    if (!candles.length) {
        return null;
    }

    const latestTimestamp = Math.max(
        ...candles.map(candle =>
            Date.parse(candle.timestamp)
        )
    );

    return getCandleTime(
        latestTimestamp
    );
}

function calculateCumulativeVolume(
    candles,
    cutoffTime
) {

    const filteredCandles = candles.filter(
        candle => {

            const candleTime =
                getCandleTime(
                    candle.timestamp
                );

            return (
                candleTime >= MARKET_START &&
                candleTime <= cutoffTime
            );
        }
    );

    return filteredCandles.reduce(
        (total, candle) =>
            total + candle.volume,
        0
    );
}

function validateComparisonWindow(
    candles,
    cutoffTime
) {

    const tradingTimes = new Set();

    for (const candle of candles) {

        if (
            !Number.isFinite(candle.volume) ||
            candle.volume < 0
        ) {
            continue;
        }

        tradingTimes.add(
            getCandleTime(candle.timestamp)
        );
    }

    const start = Date.parse(
        `2000-01-01T${MARKET_START}:00+05:30`
    );

    const end = Date.parse(
        `2000-01-01T${cutoffTime}:00+05:30`
    );

    if (
        !Number.isFinite(end) ||
        end < start ||
        (end - start) % INTERVAL_MS !== 0
    ) {
        return false;
    }

    for (
        let time = start;
        time <= end;
        time += INTERVAL_MS
    ) {

        const expectedTime =
            formatAPIDate(time).slice(11);

        if (!tradingTimes.has(expectedTime)) {

            return false;
        }
    }

    return true;
}

function calculateHistoricalAverageVolume(
    historicalSessions,
    cutoffTime
) {

    const validSessions = [];

    const rejectedSessions = [];

    for (const session of historicalSessions) {

        const isValid =
            validateComparisonWindow(
                session.candles,
                cutoffTime
            );

        if (!isValid) {

            rejectedSessions.push({

                Date: session.date,

                Reason: "Incomplete comparison window"

            });

            continue;
        }

        const cumulativeVolume =
            calculateCumulativeVolume(
                session.candles,
                cutoffTime
            );

        validSessions.push({

            Date: session.date,

            CumulativeVolume: cumulativeVolume

        });
    }

    const totalVolume = validSessions.reduce(

        (sum, session) =>
            sum + session.CumulativeVolume,

        0
    );

    const averageVolume =
        validSessions.length > 0

            ? totalVolume / validSessions.length

            : 0;

    return {

        averageVolume,

        validSessions,

        rejectedSessions,

        validSessionCount:
            validSessions.length,

        rejectedSessionCount:
            rejectedSessions.length
    };
}

function calculateRVOL(
    todayCandles,
    historicalSessions,
    threshold = RVOL_THRESHOLD,
    requestedCutoffTime = null
) {

    // Step 1: Check today's data

    if (!todayCandles.length) {

        return {

            valid: false,

            qualified: false,

            rvol: null,

            reason: "No current session candles"
        };
    }


    // Step 2: Check historical data

    if (
        historicalSessions.length <
        REQUIRED_HISTORICAL_SESSIONS
    ) {

        return {

            valid: false,

            qualified: false,

            rvol: null,

            reason: "Insufficient historical sessions"
        };
    }


    // Step 3: Determine comparison cutoff

    const latestCandleTime =
        getLatestCandleTime(todayCandles);

    const cutoffTime =
        requestedCutoffTime || latestCandleTime;

    if (cutoffTime > latestCandleTime) {

        return {

            valid: false,

            qualified: false,

            rvol: null,

            reason: "Requested candle is not available"
        };
    }


    // Step 4: Validate today's comparison window

    const validToday =
        validateComparisonWindow(
            todayCandles,
            cutoffTime
        );

    if (!validToday) {

        return {

            valid: false,

            qualified: false,

            rvol: null,

            cutoffTime,

            reason: "Incomplete current session data"
        };
    }


    // Step 5: Calculate today's volume

    const todayVolume =
        calculateCumulativeVolume(
            todayCandles,
            cutoffTime
        );


    // Step 6: Calculate historical average

    const historicalResult =
        calculateHistoricalAverageVolume(
            historicalSessions,
            cutoffTime
        );


    // Step 7: Validate historical sample size

    if (
        historicalResult.validSessionCount <
        MIN_VALID_SESSIONS
    ) {

        return {

            valid: false,

            qualified: false,

            rvol: null,

            cutoffTime,

            todayVolume,

            ...historicalResult,

            reason: "Insufficient valid historical windows"
        };
    }


    // Step 8: Prevent division by zero

    if (
        historicalResult.averageVolume <= 0
    ) {

        return {

            valid: false,

            qualified: false,

            rvol: null,

            reason: "Invalid historical average volume"
        };
    }


    // Step 9: Calculate RVOL

    const rvol =
        todayVolume /
        historicalResult.averageVolume;


    // Step 10: Qualification

    const qualified =
        rvol >= threshold;


    // Step 11: Return final result

    return {

        valid: true,

        qualified,

        rvol,

        threshold,

        cutoffTime,

        todayVolume,

        ...historicalResult,

        reason: qualified

            ? "RVOL threshold satisfied"

            : "RVOL below threshold"
    };
}

module.exports = {

    getCandleTime,

    getLatestCandleTime,

    calculateCumulativeVolume,

    validateComparisonWindow,

    calculateHistoricalAverageVolume,

    calculateRVOL

};