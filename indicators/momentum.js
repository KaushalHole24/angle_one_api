const {
    getCandleTime,
    getLatestCandleTime
} = require('./rvol');


const CANDLE_INTERVAL_MINUTES = 5;

const MIN_MOMENTUM_THRESHOLD = 0;

const MARKET_START = "09:15";

const MARKET_END = "15:25";

function calculateMomentumPercentage(
    currentPrice,
    previousPrice
) {

    if (
        !Number.isFinite(currentPrice) ||
        !Number.isFinite(previousPrice) ||
        currentPrice <= 0 ||
        previousPrice <= 0
    ) {

        return null;
    }

    return (

        (currentPrice - previousPrice) /
        previousPrice

    ) * 100;
}

function getMomentumDirection(
    momentumPercentage
) {

    if (momentumPercentage > 0) {

        return "BULLISH";
    }

    if (momentumPercentage < 0) {

        return "BEARISH";
    }

    return "NEUTRAL";
}

function getMomentumCandles(

    candles,

    cutoffTime,

    lookbackMinutes

) {

    const sessionCandles = candles.filter(
        candle => {

            const candleTime =
                getCandleTime(
                    candle.timestamp
                );

            return (

                candleTime >= MARKET_START &&

                candleTime <= MARKET_END &&

                candleTime <= cutoffTime

            );
        }
    );


    // Find the exact cutoff candle

    const currentCandle =
        sessionCandles.find(candle =>

            getCandleTime(
                candle.timestamp
            ) === cutoffTime

        );


    if (!currentCandle) {

        return {

            valid: false,

            reason: "Current candle not available"

        };
    }


    // Calculate required previous timestamp

    const currentTimestamp =
        Date.parse(
            currentCandle.timestamp
        );


    const previousTimestamp =
        currentTimestamp -
        lookbackMinutes * 60 * 1000;


    // Find the exact previous candle

    const previousCandle =
        sessionCandles.find(candle =>

            Date.parse(
                candle.timestamp
            ) === previousTimestamp

        );


    if (!previousCandle) {

        return {

            valid: false,

            reason:
                "Required previous candle not available"

        };
    }


    return {

        valid: true,

        currentCandle,

        previousCandle

    };
}

function calculateMomentum(

    todayCandles,

    lookbackMinutes = 5,

    expectedDirection = null,

    requestedCutoffTime = null,

    minimumThreshold = MIN_MOMENTUM_THRESHOLD

) {

    // Step 1: Validate lookback period

    if (

        !Number.isInteger(lookbackMinutes) ||

        lookbackMinutes <= 0 ||

        lookbackMinutes %
            CANDLE_INTERVAL_MINUTES !== 0

    ) {

        return {

            valid: false,

            qualified: false,

            reason: "Invalid momentum lookback period"

        };
    }


    // Step 2: Validate threshold

    if (

        !Number.isFinite(minimumThreshold) ||

        minimumThreshold < 0

    ) {

        return {

            valid: false,

            qualified: false,

            reason: "Invalid momentum threshold"

        };
    }


    // Step 3: Validate expected direction

    if (

        expectedDirection !== null &&

        !["BULLISH", "BEARISH"]
            .includes(expectedDirection)

    ) {

        return {

            valid: false,

            qualified: false,

            reason: "Invalid expected direction"

        };
    }


    // Step 4: Check current session data

    if (!todayCandles.length) {

        return {

            valid: false,

            qualified: false,

            momentumPercentage: null,

            reason: "No current session candles"

        };
    }


    // Step 5: Determine cutoff time

    const latestCandleTime =
        getLatestCandleTime(
            todayCandles
        );


    const cutoffTime =
        requestedCutoffTime ||
        latestCandleTime;


    if (cutoffTime > latestCandleTime) {

        return {

            valid: false,

            qualified: false,

            momentumPercentage: null,

            cutoffTime,

            reason: "Requested candle not available"

        };
    }


    // Step 6: Find required candles

    const candleResult =
        getMomentumCandles(

            todayCandles,

            cutoffTime,

            lookbackMinutes

        );


    if (!candleResult.valid) {

        return {

            valid: false,

            qualified: false,

            momentumPercentage: null,

            cutoffTime,

            lookbackMinutes,

            reason: candleResult.reason

        };
    }


    // Step 7: Extract closing prices

    const currentCandle =
        candleResult.currentCandle;

    const previousCandle =
        candleResult.previousCandle;


    const currentPrice =
        currentCandle.close;

    const previousPrice =
        previousCandle.close;


    // Step 8: Calculate momentum percentage

    const momentumPercentage =
        calculateMomentumPercentage(

            currentPrice,

            previousPrice

        );


    if (!Number.isFinite(momentumPercentage)) {

        return {

            valid: false,

            qualified: false,

            momentumPercentage: null,

            reason: "Invalid candle closing prices"

        };
    }


    // Step 9: Calculate absolute price change

    const priceChange =
        currentPrice - previousPrice;


    // Step 10: Determine momentum direction

    const direction =
        getMomentumDirection(
            momentumPercentage
        );


    // Step 11: Check minimum momentum strength

    const strengthQualified =

        direction !== "NEUTRAL" &&

        Math.abs(momentumPercentage) >=
            minimumThreshold;


    // Step 12: Check expected direction

    const directionQualified =

        expectedDirection === null

            ? null

            : direction === expectedDirection;


    // Step 13: Final qualification

    const qualified =

        expectedDirection === null

            ? null

            : strengthQualified &&
              directionQualified;


    // Step 14: Generate reason

    let reason;

    if (!strengthQualified) {

        reason =
            "Momentum strength below requirement";

    } else if (expectedDirection === null) {

        reason =
            "Momentum calculated successfully";

    } else if (!directionQualified) {

        reason =
            "Momentum does not confirm expected direction";

    } else {

        reason =
            "Momentum confirms expected direction";
    }


    // Step 15: Return structured result

    return {

        valid: true,

        qualified,

        lookbackMinutes,

        cutoffTime,

        currentCandleTime:
            getCandleTime(
                currentCandle.timestamp
            ),

        previousCandleTime:
            getCandleTime(
                previousCandle.timestamp
            ),

        currentPrice,

        previousPrice,

        priceChange,

        momentumPercentage,

        direction,

        expectedDirection,

        minimumThreshold,

        strengthQualified,

        directionQualified,

        reason

    };
}

function calculateFiveMinuteMomentum(

    todayCandles,

    expectedDirection = null,

    requestedCutoffTime = null,

    minimumThreshold = MIN_MOMENTUM_THRESHOLD

) {

    return calculateMomentum(

        todayCandles,

        5,

        expectedDirection,

        requestedCutoffTime,

        minimumThreshold

    );
}

module.exports = {

    calculateMomentumPercentage,

    getMomentumDirection,

    getMomentumCandles,

    calculateMomentum,

    calculateFiveMinuteMomentum

};